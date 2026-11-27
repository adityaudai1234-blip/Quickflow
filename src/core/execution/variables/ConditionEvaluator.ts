import {
  ConditionConfig,
  ConditionGroup,
  ConditionOperator,
  ConditionRule,
} from '../../workflow/schema';
import { ExecutionActionError } from '../ContentScriptBridge';
import { hasDynamicReferences, resolveDynamicValue } from './DynamicValueResolver';
import { evaluateSafeExpression } from './SafeExpressionEvaluator';
import { formatVariableForLog, VariableManager } from './VariableManager';

export const UNARY_CONDITION_OPERATORS = new Set<ConditionOperator>([
  'is_true',
  'is_false',
  'exists',
  'not_exists',
  'is_empty',
  'is_not_empty',
]);

export function isUnaryConditionOperator(op: ConditionOperator): boolean {
  return UNARY_CONDITION_OPERATORS.has(op);
}

export interface ConditionEvaluationResult {
  result: boolean;
  summary: string;
  evaluatedRules: string[];
}

function parseAutoTypedLiteral(raw: string, explicitType?: 'auto' | 'string' | 'number' | 'boolean'): unknown {
  const trimmed = raw.trim();
  if (explicitType === 'string') return raw;
  if (explicitType === 'number') {
    const n = Number(trimmed.replace(/,/g, ''));
    return Number.isFinite(n) ? n : NaN;
  }
  if (explicitType === 'boolean') {
    return ['true', '1', 'yes'].includes(trimmed.toLowerCase());
  }

  // Auto inference for literal operands
  if (trimmed === 'true') return true;
  if (trimmed === 'false') return false;
  if (trimmed === 'null') return null;
  if (trimmed !== '' && /^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return Number(trimmed);
  }
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return raw;
}

function coerceNumeric(val: unknown): number {
  if (typeof val === 'number') return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'string') {
    // Strip currency symbols like "$19.99" if present? Better: parse clean numbers first, or currency with single numeric match
    const cleaned = val.trim().replace(/,/g, '');
    if (cleaned === '') return NaN;
    const direct = Number(cleaned);
    if (Number.isFinite(direct)) return direct;
    // Allow optional currency prefix like $49.99 -> 49.99 for practical price checks
    const currencyMatch = cleaned.match(/^[$€£¥]?\s*(-?\d+(?:\.\d+)?)$/);
    if (currencyMatch) return Number(currencyMatch[1]);
    return NaN;
  }
  return NaN;
}

function resolveLeftOperand(
  rawLeft: string,
  operator: ConditionOperator,
  variables: VariableManager
): { exists: boolean; value: unknown; sensitive?: boolean } {
  const trimmed = (rawLeft || '').trim();
  if (!trimmed) {
    throw new ExecutionActionError(
      'INVALID_EXPRESSION',
      'Condition rule is missing a left operand / variable name.'
    );
  }

  if (hasDynamicReferences(trimmed)) {
    // Special case: for exists/not_exists, a single {{var}} reference should safely return exists=false when missing
    if (operator === 'exists' || operator === 'not_exists') {
      const single = trimmed.match(/^\{\{([^{}]+)\}\}$/);
      if (single) {
        const res = variables.resolvePath(single[1].trim());
        return { exists: res.found, value: res.value, sensitive: res.entry?.sensitive };
      }
    }
    const val = resolveDynamicValue(trimmed, variables, { preserveSingleReferenceType: true });
    return { exists: val !== undefined && val !== null, value: val };
  }

  // Check if literal string or number was explicitly entered
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return { exists: true, value: trimmed.slice(1, -1) };
  }
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) {
    return { exists: true, value: Number(trimmed) };
  }

  const resolved = variables.resolvePath(trimmed);
  if (!resolved.found) {
    if (operator === 'exists' || operator === 'not_exists' || operator === 'is_empty' || operator === 'is_not_empty') {
      return { exists: false, value: undefined };
    }
    throw new ExecutionActionError(
      'MISSING_VARIABLE',
      `Condition references undefined variable "${trimmed}".`
    );
  }

  return {
    exists: true,
    value: resolved.value,
    sensitive: resolved.entry?.sensitive,
  };
}

function resolveRightOperand(
  rawRight: string | undefined,
  explicitType: 'auto' | 'string' | 'number' | 'boolean' | undefined,
  variables: VariableManager
): unknown {
  const val = rawRight ?? '';
  if (hasDynamicReferences(val)) {
    return resolveDynamicValue(val, variables, { preserveSingleReferenceType: true });
  }
  return parseAutoTypedLiteral(val, explicitType);
}

function evaluateSingleRule(
  rule: ConditionRule,
  variables: VariableManager
): { passed: boolean; summary: string } {
  const left = resolveLeftOperand(rule.leftOperand, rule.operator, variables);
  const op = rule.operator;
  const leftVal = left.value;
  const rightVal = isUnaryConditionOperator(op)
    ? undefined
    : resolveRightOperand(rule.rightOperand, rule.rightValueType, variables);

  let passed = false;

  switch (op) {
    case 'exists':
      passed = left.exists && leftVal !== undefined && leftVal !== null;
      break;
    case 'not_exists':
      passed = !left.exists || leftVal === undefined || leftVal === null;
      break;
    case 'is_true':
      passed = leftVal === true || String(leftVal).toLowerCase() === 'true';
      break;
    case 'is_false':
      passed = leftVal === false || String(leftVal).toLowerCase() === 'false';
      break;
    case 'is_empty':
      if (!left.exists || leftVal === null || leftVal === undefined) passed = true;
      else if (typeof leftVal === 'string') passed = leftVal.length === 0;
      else if (Array.isArray(leftVal)) passed = leftVal.length === 0;
      else if (typeof leftVal === 'object') passed = Object.keys(leftVal as object).length === 0;
      else passed = false;
      break;
    case 'is_not_empty':
      if (!left.exists || leftVal === null || leftVal === undefined) passed = false;
      else if (typeof leftVal === 'string') passed = leftVal.length > 0;
      else if (Array.isArray(leftVal)) passed = leftVal.length > 0;
      else if (typeof leftVal === 'object') passed = Object.keys(leftVal as object).length > 0;
      else passed = true;
      break;
    case 'equals':
      if (typeof leftVal === 'number' || typeof rightVal === 'number') {
        const lNum = coerceNumeric(leftVal);
        const rNum = coerceNumeric(rightVal);
        passed = !Number.isNaN(lNum) && !Number.isNaN(rNum) ? lNum === rNum : String(leftVal) === String(rightVal);
      } else {
        passed = leftVal === rightVal || String(leftVal) === String(rightVal);
      }
      break;
    case 'not_equals':
      if (typeof leftVal === 'number' || typeof rightVal === 'number') {
        const lNum = coerceNumeric(leftVal);
        const rNum = coerceNumeric(rightVal);
        passed = !Number.isNaN(lNum) && !Number.isNaN(rNum) ? lNum !== rNum : String(leftVal) !== String(rightVal);
      } else {
        passed = leftVal !== rightVal && String(leftVal) !== String(rightVal);
      }
      break;
    case 'greater_than': {
      const l = coerceNumeric(leftVal);
      const r = coerceNumeric(rightVal);
      passed = !Number.isNaN(l) && !Number.isNaN(r) && l > r;
      break;
    }
    case 'less_than': {
      const l = coerceNumeric(leftVal);
      const r = coerceNumeric(rightVal);
      passed = !Number.isNaN(l) && !Number.isNaN(r) && l < r;
      break;
    }
    case 'greater_than_or_equal': {
      const l = coerceNumeric(leftVal);
      const r = coerceNumeric(rightVal);
      passed = !Number.isNaN(l) && !Number.isNaN(r) && l >= r;
      break;
    }
    case 'less_than_or_equal': {
      const l = coerceNumeric(leftVal);
      const r = coerceNumeric(rightVal);
      passed = !Number.isNaN(l) && !Number.isNaN(r) && l <= r;
      break;
    }
    case 'contains':
      passed = Array.isArray(leftVal)
        ? leftVal.some((item) => item === rightVal || String(item) === String(rightVal))
        : String(leftVal ?? '').includes(String(rightVal ?? ''));
      break;
    case 'not_contains':
      passed = Array.isArray(leftVal)
        ? !leftVal.some((item) => item === rightVal || String(item) === String(rightVal))
        : !String(leftVal ?? '').includes(String(rightVal ?? ''));
      break;
    case 'starts_with':
      passed = String(leftVal ?? '').startsWith(String(rightVal ?? ''));
      break;
    case 'ends_with':
      passed = String(leftVal ?? '').endsWith(String(rightVal ?? ''));
      break;
    case 'matches_regex': {
      const pattern = String(rightVal ?? '');
      if (pattern.length > 256) {
        throw new ExecutionActionError('INVALID_EXPRESSION', 'Regex pattern exceeds maximum allowed length (256).');
      }
      try {
        const re = new RegExp(pattern);
        passed = re.test(String(leftVal ?? ''));
      } catch (err) {
        throw new ExecutionActionError(
          'INVALID_EXPRESSION',
          `Invalid regex pattern "${pattern}": ${err instanceof Error ? err.message : 'syntax error'}`
        );
      }
      break;
    }
    case 'contains_item':
      if (!Array.isArray(leftVal)) {
        passed = false;
      } else {
        passed = leftVal.some((item) => item === rightVal || String(item) === String(rightVal));
      }
      break;
    case 'not_contains_item':
      if (!Array.isArray(leftVal)) {
        passed = true;
      } else {
        passed = !leftVal.some((item) => item === rightVal || String(item) === String(rightVal));
      }
      break;
    case 'length_equals': {
      const targetLen = coerceNumeric(rightVal);
      const len = typeof leftVal === 'string' || Array.isArray(leftVal) ? leftVal.length : -1;
      passed = len >= 0 && !Number.isNaN(targetLen) && len === targetLen;
      break;
    }
    case 'length_greater_than': {
      const targetLen = coerceNumeric(rightVal);
      const len = typeof leftVal === 'string' || Array.isArray(leftVal) ? leftVal.length : -1;
      passed = len >= 0 && !Number.isNaN(targetLen) && len > targetLen;
      break;
    }
    case 'length_less_than': {
      const targetLen = coerceNumeric(rightVal);
      const len = typeof leftVal === 'string' || Array.isArray(leftVal) ? leftVal.length : -1;
      passed = len >= 0 && !Number.isNaN(targetLen) && len < targetLen;
      break;
    }
    default:
      throw new ExecutionActionError('INVALID_EXPRESSION', `Unsupported condition operator "${String(op)}".`);
  }

  const leftDesc = `${rule.leftOperand}(${formatVariableForLog(leftVal, left.sensitive)})`;
  const summary = isUnaryConditionOperator(op)
    ? `${leftDesc} ${op} -> ${passed}`
    : `${leftDesc} ${op} ${formatVariableForLog(rightVal)} -> ${passed}`;

  return { passed, summary };
}

export function evaluateRuleSet(
  rules: ConditionRule[],
  logicOperator: 'AND' | 'OR',
  variables: VariableManager
): ConditionEvaluationResult {
  if (!rules || rules.length === 0) {
    throw new ExecutionActionError('INVALID_EXPRESSION', 'Condition requires at least one evaluation rule.');
  }

  const evaluatedRules: string[] = [];
  if (logicOperator === 'OR') {
    let anyPassed = false;
    for (const rule of rules) {
      const res = evaluateSingleRule(rule, variables);
      evaluatedRules.push(res.summary);
      if (res.passed) {
        anyPassed = true;
        break;
      }
    }
    return {
      result: anyPassed,
      summary: `${evaluatedRules.join(' OR ')} => ${anyPassed}`,
      evaluatedRules,
    };
  }

  // AND logic
  let allPassed = true;
  for (const rule of rules) {
    const res = evaluateSingleRule(rule, variables);
    evaluatedRules.push(res.summary);
    if (!res.passed) {
      allPassed = false;
      break;
    }
  }
  return {
    result: allPassed,
    summary: `${evaluatedRules.join(' AND ')} => ${allPassed}`,
    evaluatedRules,
  };
}

function evaluateGroup(group: ConditionGroup, variables: VariableManager): ConditionEvaluationResult {
  return evaluateRuleSet(group.rules, group.logicOperator || 'AND', variables);
}

export function evaluateConditionConfig(
  config: Partial<ConditionConfig>,
  variables: VariableManager
): ConditionEvaluationResult {
  const mode = config.conditionMode || (config.conditions?.length || config.groups?.length ? 'group' : 'simple');

  if (mode === 'expression') {
    const expr = (config.expression || '').trim();
    if (!expr) {
      throw new ExecutionActionError('INVALID_EXPRESSION', 'Condition expression cannot be empty.');
    }
    const rawResult = evaluateSafeExpression(expr, variables);
    const result = Boolean(rawResult);
    return {
      result,
      summary: `Expression (${expr}) => ${result}`,
      evaluatedRules: [`${expr} => ${result}`],
    };
  }

  if (mode === 'group') {
    // Support multi-group if groups[] is defined, or single flat rule list in conditions[]
    if (config.groups && config.groups.length > 0) {
      const groupOp = config.groupLogicOperator || 'AND';
      const summaries: string[] = [];
      let overall = groupOp === 'AND';

      for (const grp of config.groups) {
        const res = evaluateGroup(grp, variables);
        summaries.push(`(${res.summary})`);
        if (groupOp === 'AND' && !res.result) {
          overall = false;
          break;
        }
        if (groupOp === 'OR' && res.result) {
          overall = true;
          break;
        }
      }

      return {
        result: overall,
        summary: `${summaries.join(` ${groupOp} `)} => ${overall}`,
        evaluatedRules: summaries,
      };
    }

    if (config.conditions && config.conditions.length > 0) {
      return evaluateRuleSet(config.conditions, config.logicOperator || 'AND', variables);
    }
  }

  // Default simple mode
  const singleRule: ConditionRule = {
    id: 'simple_rule',
    leftOperand: config.variableName || '',
    operandType: config.operandType,
    operator: config.operator || 'equals',
    rightOperand: config.compareValue ?? '',
    rightValueType: config.rightValueType,
  };

  const evaluated = evaluateSingleRule(singleRule, variables);
  return {
    result: evaluated.passed,
    summary: evaluated.summary,
    evaluatedRules: [evaluated.summary],
  };
}
