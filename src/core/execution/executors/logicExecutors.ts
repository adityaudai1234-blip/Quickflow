import {
  BreakConfig,
  ConditionConfig,
  ContinueConfig,
  SetVariableConfig,
} from '../../workflow/schema';
import { ExecutionActionError } from '../ContentScriptBridge';
import { NodeActionResult, NodeExecutorContext } from '../types';
import {
  evaluateConditionConfig,
  evaluateSafeExpression,
  formatVariableForLog,
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicValue,
  VariableManager,
} from '../variables';

function getVarManager(ctx: NodeExecutorContext): VariableManager {
  if (ctx.variableManager) return ctx.variableManager;
  const fallback = new VariableManager();
  for (const [k, v] of Object.entries(ctx.context.variables || {})) {
    fallback.setVariable(k, v);
  }
  return fallback;
}

export async function executeSetVariableNode(
  ctx: NodeExecutorContext
): Promise<NodeActionResult> {
  const cfg = (ctx.node.data.config || {}) as Partial<SetVariableConfig>;
  const vm = getVarManager(ctx);
  const name = (cfg.variableName || '').trim();

  if (!isValidVariableName(name)) {
    throw new ExecutionActionError(
      'INVALID_VARIABLE',
      `Set Variable node has invalid variable name "${cfg.variableName || ''}".`
    );
  }

  const targetType = cfg.variableType || 'string';
  const source = cfg.valueSource || 'literal';
  const rawInput = cfg.value ?? '';

  let computedValue: unknown;

  switch (source) {
    case 'variable': {
      const refPath = rawInput.trim().replace(/^\{\{\s*|\s*\}\}$/g, '');
      if (!refPath) {
        throw new ExecutionActionError(
          'INVALID_VARIABLE',
          'Set Variable in "variable" source mode requires a source variable name.'
        );
      }
      const resolved = vm.resolvePath(refPath);
      if (!resolved.found) {
        throw new ExecutionActionError(
          'MISSING_VARIABLE',
          `Source variable "${refPath}" is not defined.`
        );
      }
      computedValue = resolved.value;
      break;
    }

    case 'action_result': {
      if (rawInput.trim()) {
        // Optional path/interpolation over action result or named variable
        computedValue = hasDynamicReferences(rawInput)
          ? resolveDynamicValue(rawInput, vm, { preserveSingleReferenceType: true })
          : ctx.context.lastActionOutput ?? rawInput;
      } else {
        computedValue = ctx.context.lastActionOutput ?? null;
      }
      break;
    }

    case 'expression': {
      if (!rawInput.trim()) {
        throw new ExecutionActionError(
          'INVALID_EXPRESSION',
          'Set Variable in "expression" source mode requires an expression.'
        );
      }
      computedValue = evaluateSafeExpression(rawInput, vm);
      break;
    }

    case 'literal':
    default: {
      computedValue = hasDynamicReferences(rawInput)
        ? resolveDynamicValue(rawInput, vm, { preserveSingleReferenceType: true })
        : rawInput;
      break;
    }
  }

  const existed = vm.hasVariable(name);
  const entry = vm.setVariable(name, computedValue, {
    type: targetType,
    sensitive: cfg.sensitive,
    sourceNodeId: ctx.node.id,
  });

  ctx.context.variables = vm.toRecord();
  ctx.context.variableEntries = vm.toEntryRecord();

  const formatted = formatVariableForLog(entry.value, entry.sensitive);
  ctx.log(
    'success',
    `Variable ${existed ? 'updated' : 'created'}: "${entry.name}" (${entry.type}) = ${formatted}`,
    undefined,
    'variable'
  );

  return {
    ok: true,
    summary: `${entry.name} = ${formatted}`,
    data: {
      variableName: entry.name,
      variableType: entry.type,
      value: entry.sensitive ? '••••••••' : entry.value,
      sensitive: Boolean(entry.sensitive),
    },
    signal: { type: 'NEXT' },
  };
}

export async function executeConditionNode(
  ctx: NodeExecutorContext
): Promise<NodeActionResult> {
  const cfg = (ctx.node.data.config || {}) as Partial<ConditionConfig>;
  const vm = getVarManager(ctx);

  const evalResult = evaluateConditionConfig(cfg, vm);
  const branch: 'true' | 'false' = evalResult.result ? 'true' : 'false';

  ctx.context.branchDecisions[ctx.node.id] = {
    nodeId: ctx.node.id,
    nodeLabel: ctx.node.data?.label || 'Condition',
    result: evalResult.result,
    selectedHandle: branch,
    summary: evalResult.summary,
    evaluatedAt: Date.now(),
  };

  ctx.log(
    'info',
    `Condition evaluated (${evalResult.summary}) -> taking ${branch.toUpperCase()} branch.`,
    undefined,
    'condition'
  );

  return {
    ok: true,
    summary: `${branch.toUpperCase()}: ${evalResult.summary}`,
    data: {
      result: evalResult.result,
      branch,
      evaluatedRules: evalResult.evaluatedRules,
    },
    signal: { type: 'BRANCH', branch },
  };
}

export async function executeBreakNode(
  ctx: NodeExecutorContext
): Promise<NodeActionResult> {
  if (!ctx.context.loopStack || ctx.context.loopStack.length === 0) {
    throw new ExecutionActionError(
      'BREAK_OUTSIDE_LOOP',
      'Break block executed outside of an active Loop.'
    );
  }

  const cfg = (ctx.node.data.config || {}) as Partial<BreakConfig>;
  const reason = cfg.reason?.trim() || 'Break loop early';
  ctx.log('warning', `Break executed: ${reason}`, undefined, 'control');

  return {
    ok: true,
    summary: reason,
    data: { reason },
    signal: { type: 'BREAK', reason },
  };
}

export async function executeContinueNode(
  ctx: NodeExecutorContext
): Promise<NodeActionResult> {
  if (!ctx.context.loopStack || ctx.context.loopStack.length === 0) {
    throw new ExecutionActionError(
      'CONTINUE_OUTSIDE_LOOP',
      'Continue block executed outside of an active Loop.'
    );
  }

  const cfg = (ctx.node.data.config || {}) as Partial<ContinueConfig>;
  const reason = cfg.reason?.trim() || 'Continue to next loop iteration';
  ctx.log('info', `Continue executed: ${reason}`, undefined, 'control');

  return {
    ok: true,
    summary: reason,
    data: { reason },
    signal: { type: 'CONTINUE', reason },
  };
}
