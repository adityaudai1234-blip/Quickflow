import { BuildStructuredObjectConfig } from '../../workflow/schema';
import { ExecutionActionError } from '../ContentScriptBridge';
import {
  hasDynamicReferences,
  resolveDynamicString,
  resolveDynamicValue,
  VariableManager,
} from '../variables';

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_OBJECT_DEPTH = 32;
const DEFAULT_OBJECT_DEPTH = 16;
const MAX_OBJECT_BYTES = 262144; // 256 KB

export interface BuildStructuredObjectResult {
  value: Record<string, unknown> | unknown[] | unknown;
  warnings: string[];
  fieldCount: number;
  byteSize: number;
}

function clampMaxDepth(raw?: number): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_OBJECT_DEPTH;
  return Math.min(Math.max(Math.floor(raw), 2), MAX_OBJECT_DEPTH);
}

/**
 * Safely clones a value while detecting circular references and enforcing max nesting depth.
 */
export function cloneAndCheckStructure(
  value: unknown,
  seen = new WeakSet<object>(),
  depth = 0,
  maxDepth = DEFAULT_OBJECT_DEPTH
): unknown {
  if (depth > maxDepth) {
    throw new ExecutionActionError(
      'INVALID_STRUCTURE',
      `Structured object exceeds maximum allowed nesting depth (${maxDepth}).`
    );
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    throw new ExecutionActionError(
      'INVALID_STRUCTURE',
      'Circular reference detected while building structured object.'
    );
  }
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      return value.map((item) => cloneAndCheckStructure(item, seen, depth + 1, maxDepth));
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (RESERVED_KEYS.has(key)) continue;
      out[key] = cloneAndCheckStructure(
        (value as Record<string, unknown>)[key],
        seen,
        depth + 1,
        maxDepth
      );
    }
    return out;
  } finally {
    seen.delete(value);
  }
}

function setSafeNestedPath(
  target: Record<string, unknown>,
  dottedPath: string,
  value: unknown,
  maxDepth: number
): void {
  const segments = dottedPath
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean);

  if (segments.length === 0) {
    throw new ExecutionActionError('INVALID_STRUCTURE', 'Property key path cannot be empty.');
  }
  if (segments.length > maxDepth) {
    throw new ExecutionActionError(
      'INVALID_STRUCTURE',
      `Property path "${dottedPath}" exceeds max depth (${maxDepth}).`
    );
  }
  for (const seg of segments) {
    if (RESERVED_KEYS.has(seg)) {
      throw new ExecutionActionError(
        'INVALID_STRUCTURE',
        `Disallowed property segment "${seg}" in path "${dottedPath}".`
      );
    }
  }

  let curr: Record<string, unknown> = target;
  for (let i = 0; i < segments.length - 1; i++) {
    const seg = segments[i];
    const existing = curr[seg];
    if (existing === undefined || existing === null || typeof existing !== 'object' || Array.isArray(existing)) {
      curr[seg] = {};
    }
    curr = curr[seg] as Record<string, unknown>;
  }
  curr[segments[segments.length - 1]] = value;
}

function resolveTemplateValue(
  rawTemplate: string,
  valueType: 'auto' | 'string' | 'number' | 'boolean' | 'json',
  vm: VariableManager,
  warnings: string[],
  maxDepth: number,
  allowMissingAsNull: boolean
): unknown {
  const safeResolve = (expr: string, preserveSingle: boolean): unknown => {
    try {
      return preserveSingle
        ? resolveDynamicValue(expr, vm, { preserveSingleReferenceType: true })
        : resolveDynamicString(expr, vm);
    } catch (err) {
      if (allowMissingAsNull) {
        warnings.push(err instanceof Error ? err.message : `Unresolved variable in "${expr}"`);
        return preserveSingle && /^\{\{\s*[^}]+\s*\}\}$/.test(expr.trim()) ? null : '';
      }
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        err instanceof Error ? err.message : `Failed to resolve "${expr}".`
      );
    }
  };

  if (valueType === 'string') {
    const resolved = hasDynamicReferences(rawTemplate)
      ? safeResolve(rawTemplate, false)
      : rawTemplate;
    return resolved === null || resolved === undefined ? '' : String(resolved);
  }

  if (valueType === 'number') {
    const resolved = hasDynamicReferences(rawTemplate)
      ? safeResolve(rawTemplate, true)
      : rawTemplate;
    if (resolved === '' || resolved === null || resolved === undefined) {
      return null;
    }
    const num = typeof resolved === 'number' ? resolved : Number(String(resolved).trim());
    if (!Number.isFinite(num)) {
      throw new ExecutionActionError(
        'INVALID_STRUCTURE',
        `Cannot convert value "${String(resolved)}" to number.`
      );
    }
    return num;
  }

  if (valueType === 'boolean') {
    const resolved = hasDynamicReferences(rawTemplate)
      ? safeResolve(rawTemplate, true)
      : rawTemplate;
    if (typeof resolved === 'boolean') return resolved;
    const norm = String(resolved ?? '').trim().toLowerCase();
    if (norm === 'true' || norm === '1' || norm === 'yes') return true;
    if (norm === 'false' || norm === '0' || norm === 'no' || norm === '') return false;
    return Boolean(resolved);
  }

  if (valueType === 'json') {
    const resolved = hasDynamicReferences(rawTemplate)
      ? safeResolve(rawTemplate, true)
      : rawTemplate;
    if (typeof resolved === 'string') {
      const trimmed = resolved.trim();
      if (!trimmed) return null;
      try {
        return cloneAndCheckStructure(JSON.parse(trimmed), new WeakSet(), 0, maxDepth);
      } catch {
        throw new ExecutionActionError(
          'INVALID_STRUCTURE',
          `JSON field value is not valid JSON syntax: "${trimmed.slice(0, 60)}"`
        );
      }
    }
    return cloneAndCheckStructure(resolved, new WeakSet(), 0, maxDepth);
  }

  // 'auto'
  const resolved = hasDynamicReferences(rawTemplate)
    ? safeResolve(rawTemplate, true)
    : rawTemplate;
  return cloneAndCheckStructure(resolved, new WeakSet(), 0, maxDepth);
}

function resolveTemplateAst(
  node: unknown,
  vm: VariableManager,
  warnings: string[],
  depth: number,
  maxDepth: number,
  allowMissingAsNull: boolean
): unknown {
  if (depth > maxDepth) {
    throw new ExecutionActionError(
      'INVALID_STRUCTURE',
      `JSON template exceeds maximum nesting depth (${maxDepth}).`
    );
  }

  if (typeof node === 'string') {
    if (!hasDynamicReferences(node)) return node;
    return resolveTemplateValue(node, 'auto', vm, warnings, maxDepth - depth, allowMissingAsNull);
  }

  if (Array.isArray(node)) {
    return node.map((item) =>
      resolveTemplateAst(item, vm, warnings, depth + 1, maxDepth, allowMissingAsNull)
    );
  }

  if (node !== null && typeof node === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(node as Record<string, unknown>)) {
      if (RESERVED_KEYS.has(key)) {
        throw new ExecutionActionError(
          'INVALID_STRUCTURE',
          `Reserved key "${key}" is not allowed in structured object template.`
        );
      }
      out[key] = resolveTemplateAst(
        (node as Record<string, unknown>)[key],
        vm,
        warnings,
        depth + 1,
        maxDepth,
        allowMissingAsNull
      );
    }
    return out;
  }

  return node;
}

/**
 * Constructs a clean structured object or JSON payload purely from QuickFlow variables and templates
 * without eval(), new Function(), or DOM side effects.
 */
export function buildStructuredObject(
  config: Partial<BuildStructuredObjectConfig>,
  vm: VariableManager,
  options: { allowMissingAsNull?: boolean } = {}
): BuildStructuredObjectResult {
  const maxDepth = clampMaxDepth(config.maxDepth);
  const warnings: string[] = [];
  const allowMissingAsNull = Boolean(options.allowMissingAsNull);

  let built: unknown;
  let fieldCount = 0;

  if (config.sourceMode === 'json_template') {
    const rawJson = typeof config.jsonTemplate === 'string' ? config.jsonTemplate.trim() : '';
    if (!rawJson) {
      throw new ExecutionActionError(
        'INVALID_STRUCTURE',
        'Build Structured Object JSON template cannot be empty.'
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch (err) {
      throw new ExecutionActionError(
        'INVALID_STRUCTURE',
        `Invalid JSON template syntax: ${err instanceof Error ? err.message : 'Unable to parse JSON'}.`
      );
    }

    built = resolveTemplateAst(parsed, vm, warnings, 0, maxDepth, allowMissingAsNull);
    fieldCount =
      built && typeof built === 'object'
        ? Array.isArray(built)
          ? built.length
          : Object.keys(built as Record<string, unknown>).length
        : 1;
  } else {
    const fields = Array.isArray(config.fields) ? config.fields : [];
    const outputObj: Record<string, unknown> = {};

    for (const field of fields) {
      const key = (field.key || '').trim();
      if (!key) continue;

      const resolved = resolveTemplateValue(
        String(field.valueTemplate ?? ''),
        field.valueType || 'auto',
        vm,
        warnings,
        maxDepth,
        allowMissingAsNull
      );

      if (
        config.ignoreEmptyFields &&
        (resolved === '' || resolved === null || resolved === undefined)
      ) {
        continue;
      }

      setSafeNestedPath(outputObj, key, resolved, maxDepth);
      fieldCount++;
    }

    built = cloneAndCheckStructure(outputObj, new WeakSet(), 0, maxDepth);
  }

  let serialized = '';
  try {
    serialized = JSON.stringify(built) ?? 'null';
  } catch {
    throw new ExecutionActionError(
      'INVALID_STRUCTURE',
      'Built structured object contains non-serializable or circular data.'
    );
  }

  if (serialized.length > MAX_OBJECT_BYTES) {
    throw new ExecutionActionError(
      'OUTPUT_LIMIT_EXCEEDED',
      `Built structured object exceeds maximum size (${MAX_OBJECT_BYTES} bytes).`
    );
  }

  return {
    value: built,
    warnings,
    fieldCount,
    byteSize: serialized.length,
  };
}
