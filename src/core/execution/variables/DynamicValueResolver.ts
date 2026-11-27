import { ExecutionActionError } from '../ContentScriptBridge';
import { evaluateSafeExpression } from './SafeExpressionEvaluator';
import { VariableManager } from './VariableManager';

const TEMPLATE_REGEX = /\{\{([^{}]*)\}\}/g;
const SINGLE_EXACT_TEMPLATE_REGEX = /^\s*\{\{([^{}]+)\}\}\s*$/;

export function hasDynamicReferences(input: string): boolean {
  if (typeof input !== 'string') return false;
  return input.includes('{{') && input.includes('}}');
}

export function extractVariableReferences(input: string): string[] {
  if (typeof input !== 'string' || !input.includes('{{')) return [];
  const refs: string[] = [];
  const seen = new Set<string>();
  let match: RegExpExecArray | null;
  const regex = new RegExp(TEMPLATE_REGEX.source, 'g');
  while ((match = regex.exec(input)) !== null) {
    const expr = match[1].trim();
    if (!expr) continue;
    // Extract identifier roots from the inner expression
    const rootMatch = expr.match(/^[A-Za-z_][A-Za-z0-9_.]*(?:\[[^\]]+\])*/);
    const key = rootMatch ? rootMatch[0] : expr;
    if (!seen.has(key)) {
      seen.add(key);
      refs.push(key);
    }
  }
  return refs;
}

export function validateTemplateSyntax(input: string): {
  valid: boolean;
  error?: string;
  references: string[];
} {
  if (typeof input !== 'string') {
    return { valid: true, references: [] };
  }

  let idx = 0;
  while (idx < input.length) {
    const open = input.indexOf('{{', idx);
    if (open === -1) {
      const strayClose = input.indexOf('}}', idx);
      if (strayClose !== -1) {
        return {
          valid: false,
          error: 'Unexpected closing "}}" without matching "{{".',
          references: extractVariableReferences(input),
        };
      }
      break;
    }

    const close = input.indexOf('}}', open + 2);
    if (close === -1) {
      return {
        valid: false,
        error: 'Unclosed variable reference "{{". Missing closing "}}".',
        references: extractVariableReferences(input),
      };
    }

    const inner = input.slice(open + 2, close).trim();
    if (!inner) {
      return {
        valid: false,
        error: 'Empty variable reference "{{}}" is not allowed.',
        references: extractVariableReferences(input),
      };
    }

    // Prevent nested braces inside a single placeholder
    if (inner.includes('{{') || inner.includes('}}')) {
      return {
        valid: false,
        error: 'Nested "{{ ... }}" braces are not supported inside a single reference.',
        references: extractVariableReferences(input),
      };
    }

    idx = close + 2;
  }

  return {
    valid: true,
    references: extractVariableReferences(input),
  };
}

function stringifyResolvedValue(val: unknown): string {
  if (val === null) return 'null';
  if (val === undefined) return '';
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function resolveSingleReferenceExpression(
  innerExpr: string,
  variables: VariableManager
): unknown {
  const trimmed = innerExpr.trim();
  if (!trimmed) {
    throw new ExecutionActionError(
      'INVALID_EXPRESSION',
      'Empty dynamic variable reference "{{}}" cannot be resolved.'
    );
  }

  // First try direct path lookup (handles user.email, products[0].name, items[idx])
  if (/^[A-Za-z_][A-Za-z0-9_.\[\]'"]*$/.test(trimmed)) {
    const pathResult = variables.resolvePath(trimmed);
    if (pathResult.found) {
      return pathResult.value;
    }
    throw new ExecutionActionError(
      'MISSING_VARIABLE',
      `Variable "${trimmed}" is not defined.`
    );
  }

  // Otherwise evaluate safe expression (e.g., {{counter + 1}})
  return evaluateSafeExpression(trimmed, variables);
}

export interface ResolveDynamicOptions {
  preserveSingleReferenceType?: boolean;
}

/**
 * Resolves dynamic `{{variable}}` / `{{path.to.prop}}` / `{{expr}}` placeholders.
 * Missing variables throw MISSING_VARIABLE cleanly rather than substituting blank strings silently.
 */
export function resolveDynamicValue(
  rawInput: string,
  variables: VariableManager,
  options: ResolveDynamicOptions = {}
): unknown {
  if (typeof rawInput !== 'string') return rawInput;

  const syntax = validateTemplateSyntax(rawInput);
  if (!syntax.valid) {
    throw new ExecutionActionError('INVALID_EXPRESSION', syntax.error || 'Invalid template syntax.');
  }

  if (!rawInput.includes('{{')) {
    return rawInput;
  }

  if (options.preserveSingleReferenceType) {
    const singleMatch = rawInput.match(SINGLE_EXACT_TEMPLATE_REGEX);
    if (singleMatch) {
      return resolveSingleReferenceExpression(singleMatch[1], variables);
    }
  }

  return rawInput.replace(TEMPLATE_REGEX, (_full, inner: string) => {
    const val = resolveSingleReferenceExpression(inner, variables);
    return stringifyResolvedValue(val);
  });
}

export function resolveDynamicString(
  rawInput: string,
  variables: VariableManager
): string {
  const resolved = resolveDynamicValue(rawInput, variables, {
    preserveSingleReferenceType: false,
  });
  return stringifyResolvedValue(resolved);
}
