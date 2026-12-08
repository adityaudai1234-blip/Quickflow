import { VariableDefinition, VariableType } from '../../workflow/schema';
import { ExecutionActionError } from '../ContentScriptBridge';
import { VariableEntry } from '../types';

const VARIABLE_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isValidVariableName(name: string): boolean {
  if (typeof name !== 'string') return false;
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (FORBIDDEN_KEYS.has(trimmed)) return false;
  if (/^quickflow_/i.test(trimmed)) return false;
  return VARIABLE_NAME_REGEX.test(trimmed);
}

export function inferVariableType(value: unknown): VariableType {
  if (value === null || value === undefined) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'boolean') return 'boolean';
  if (typeof value === 'number') return 'number';
  if (typeof value === 'object') return 'object';
  return 'string';
}

export function coerceVariableValue(raw: unknown, targetType: VariableType): unknown {
  if (targetType === 'null') {
    return null;
  }

  if (targetType === 'string') {
    if (raw === null || raw === undefined) return '';
    if (typeof raw === 'object') return JSON.stringify(raw);
    return String(raw);
  }

  if (targetType === 'number') {
    if (typeof raw === 'number') {
      if (!Number.isFinite(raw)) {
        throw new ExecutionActionError('INVALID_VARIABLE', 'Numeric variable cannot be NaN or Infinity.');
      }
      return raw;
    }
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    const str = String(raw ?? '').trim();
    if (!str) {
      throw new ExecutionActionError('INVALID_VARIABLE', 'Cannot convert empty value to a number.');
    }
    // Strip optional currency/comma formatting like "$19.99" or "1,250.50" only if strictly numeric after cleaning
    const normalized = str.replace(/,/g, '');
    const num = Number(normalized);
    if (!Number.isFinite(num)) {
      throw new ExecutionActionError('INVALID_VARIABLE', `Cannot convert "${str}" to a valid number.`);
    }
    return num;
  }

  if (targetType === 'boolean') {
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'number') return raw !== 0;
    const str = String(raw ?? '').trim().toLowerCase();
    if (['true', '1', 'yes', 'on'].includes(str)) return true;
    if (['false', '0', 'no', 'off', ''].includes(str)) return false;
    return Boolean(raw);
  }

  if (targetType === 'array') {
    if (Array.isArray(raw)) return [...raw];
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return [];
      try {
        const parsed = JSON.parse(trimmed);
        if (!Array.isArray(parsed)) {
          throw new ExecutionActionError(
            'INVALID_VARIABLE',
            'Expected a JSON array (e.g. ["a", "b"]) for array variable.'
          );
        }
        return parsed;
      } catch (err) {
        if (err instanceof ExecutionActionError) throw err;
        throw new ExecutionActionError(
          'INVALID_VARIABLE',
          `Invalid JSON array value: ${err instanceof Error ? err.message : 'parse error'}`
        );
      }
    }
    throw new ExecutionActionError('INVALID_VARIABLE', 'Value cannot be converted to an array.');
  }

  if (targetType === 'object') {
    if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
      return { ...(raw as Record<string, unknown>) };
    }
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      if (!trimmed) return {};
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new ExecutionActionError(
            'INVALID_VARIABLE',
            'Expected a JSON object (e.g. {"key": "value"}) for object variable.'
          );
        }
        return parsed;
      } catch (err) {
        if (err instanceof ExecutionActionError) throw err;
        throw new ExecutionActionError(
          'INVALID_VARIABLE',
          `Invalid JSON object value: ${err instanceof Error ? err.message : 'parse error'}`
        );
      }
    }
    throw new ExecutionActionError('INVALID_VARIABLE', 'Value cannot be converted to an object.');
  }

  return raw;
}

export function formatVariableForLog(value: unknown, sensitive?: boolean): string {
  if (sensitive) return '••••••••';
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') {
    const truncated = value.length > 80 ? `${value.slice(0, 77)}...` : value;
    return `"${truncated}"`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  try {
    const json = JSON.stringify(value);
    return json.length > 100 ? `${json.slice(0, 97)}...` : json;
  } catch {
    return '[Object]';
  }
}

export interface PathResolutionResult {
  found: boolean;
  value: unknown;
  rootName: string;
  entry?: VariableEntry;
}

interface PathSegment {
  type: 'prop' | 'index';
  key: string;
}

function tokenizeVariablePath(pathExpr: string): PathSegment[] {
  const segments: PathSegment[] = [];
  let i = 0;
  const len = pathExpr.length;

  while (i < len) {
    const ch = pathExpr[i];
    if (ch === '.' || ch === ' ') {
      i++;
      continue;
    }

    if (ch === '[') {
      const closeIdx = pathExpr.indexOf(']', i + 1);
      if (closeIdx === -1) {
        throw new ExecutionActionError(
          'INVALID_EXPRESSION',
          `Unclosed bracket in variable path "${pathExpr}".`
        );
      }
      const inner = pathExpr.slice(i + 1, closeIdx).trim();
      const unquoted =
        (inner.startsWith('"') && inner.endsWith('"')) ||
        (inner.startsWith("'") && inner.endsWith("'"))
          ? inner.slice(1, -1)
          : inner;
      if (!unquoted || FORBIDDEN_KEYS.has(unquoted)) {
        throw new ExecutionActionError(
          'INVALID_VARIABLE',
          `Disallowed property accessor "${unquoted}" in path "${pathExpr}".`
        );
      }
      segments.push({ type: 'index', key: unquoted });
      i = closeIdx + 1;
      continue;
    }

    let end = i;
    while (end < len && pathExpr[end] !== '.' && pathExpr[end] !== '[') {
      end++;
    }
    const token = pathExpr.slice(i, end).trim();
    if (token) {
      if (FORBIDDEN_KEYS.has(token)) {
        throw new ExecutionActionError(
          'INVALID_VARIABLE',
          `Disallowed property access "${token}" in path "${pathExpr}".`
        );
      }
      segments.push({ type: 'prop', key: token });
    }
    i = end;
  }

  return segments;
}

export class VariableManager {
  private readonly store = new Map<string, VariableEntry>();

  constructor(initialDefinitions?: VariableDefinition[]) {
    if (Array.isArray(initialDefinitions)) {
      for (const def of initialDefinitions) {
        if (def && isValidVariableName(def.name)) {
          const coerced = coerceVariableValue(def.value, def.type);
          this.store.set(def.name.trim(), {
            name: def.name.trim(),
            type: def.type,
            value: coerced,
            sensitive: def.sensitive,
            updatedAt: Date.now(),
          });
        }
      }
    }
  }

  createVariable(
    name: string,
    value: unknown,
    options?: { type?: VariableType; sensitive?: boolean; sourceNodeId?: string }
  ): VariableEntry {
    const trimmed = name.trim();
    if (!isValidVariableName(trimmed)) {
      throw new ExecutionActionError(
        'INVALID_VARIABLE',
        `Invalid variable name "${name}". Variable names must start with a letter or underscore and contain only letters, numbers, and underscores.`
      );
    }
    if (this.store.has(trimmed)) {
      throw new ExecutionActionError('INVALID_VARIABLE', `Variable "${trimmed}" already exists.`);
    }
    return this.setVariable(trimmed, value, options);
  }

  updateVariable(
    name: string,
    value: unknown,
    options?: { type?: VariableType; sensitive?: boolean; sourceNodeId?: string }
  ): VariableEntry {
    const trimmed = name.trim();
    if (!this.store.has(trimmed)) {
      throw new ExecutionActionError('MISSING_VARIABLE', `Variable "${trimmed}" does not exist.`);
    }
    return this.setVariable(trimmed, value, options);
  }

  setVariable(
    name: string,
    value: unknown,
    options?: { type?: VariableType; sensitive?: boolean; sourceNodeId?: string }
  ): VariableEntry {
    const trimmed = name.trim();
    if (!isValidVariableName(trimmed)) {
      throw new ExecutionActionError(
        'INVALID_VARIABLE',
        `Invalid variable name "${name}". Variable names must start with a letter or underscore and contain only letters, numbers, and underscores.`
      );
    }

    const existing = this.store.get(trimmed);
    const resolvedType = options?.type ?? inferVariableType(value);
    const finalValue = options?.type ? coerceVariableValue(value, options.type) : value;
    const entry: VariableEntry = {
      name: trimmed,
      type: resolvedType,
      value: finalValue,
      sensitive: options?.sensitive ?? existing?.sensitive,
      updatedAt: Date.now(),
      sourceNodeId: options?.sourceNodeId,
    };

    this.store.set(trimmed, entry);
    return entry;
  }

  hasVariable(name: string): boolean {
    return this.store.has(name.trim());
  }

  getEntry(name: string): VariableEntry | undefined {
    return this.store.get(name.trim());
  }

  getVariable(name: string): unknown {
    const entry = this.store.get(name.trim());
    return entry?.value;
  }

  deleteVariable(name: string): boolean {
    return this.store.delete(name.trim());
  }

  listVariables(): VariableEntry[] {
    return Array.from(this.store.values());
  }

  clearVariables(): void {
    this.store.clear();
  }

  /**
   * Resolves dot/bracket property paths such as:
   * - username
   * - user.email
   * - products[0].name
   * - products[idx].name (where idx is a numeric variable)
   * - items.length
   */
  resolvePath(pathExpr: string): PathResolutionResult {
    const trimmed = pathExpr.trim();
    if (!trimmed) {
      return { found: false, value: undefined, rootName: '' };
    }

    const segments = tokenizeVariablePath(trimmed);
    if (segments.length === 0) {
      return { found: false, value: undefined, rootName: '' };
    }

    const rootName = segments[0].key;
    const rootEntry = this.store.get(rootName);
    if (!rootEntry) {
      return { found: false, value: undefined, rootName };
    }

    let current: unknown = rootEntry.value;

    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i];
      if (current === null || current === undefined) {
        return { found: false, value: undefined, rootName, entry: rootEntry };
      }

      if (seg.type === 'prop' && seg.key === 'length') {
        if (typeof current === 'string' || Array.isArray(current)) {
          current = current.length;
          continue;
        }
      }

      let lookupKey = seg.key;
      if (seg.type === 'index' && !/^\d+$/.test(seg.key)) {
        // Check if bracket contains another variable holding an index or key
        const indexVar = this.store.get(seg.key);
        if (indexVar !== undefined) {
          lookupKey = String(indexVar.value);
        }
      }

      if (Array.isArray(current)) {
        const idx = Number(lookupKey);
        if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
          return { found: false, value: undefined, rootName, entry: rootEntry };
        }
        current = current[idx];
      } else if (typeof current === 'object') {
        const obj = current as Record<string, unknown>;
        if (!Object.prototype.hasOwnProperty.call(obj, lookupKey)) {
          return { found: false, value: undefined, rootName, entry: rootEntry };
        }
        current = obj[lookupKey];
      } else {
        return { found: false, value: undefined, rootName, entry: rootEntry };
      }
    }

    return { found: true, value: current, rootName, entry: rootEntry };
  }

  /**
   * Produces a plain serializable record for ExecutionSnapshot / ExecutionContext.
   * Sensitive values are masked unless includeSensitiveRaw is explicitly requested.
   */
  toRecord(includeSensitiveRaw = false): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, entry] of this.store.entries()) {
      out[k] = entry.sensitive && !includeSensitiveRaw ? '••••••••' : entry.value;
    }
    return out;
  }

  toEntryRecord(includeSensitiveRaw = false): Record<string, VariableEntry> {
    const out: Record<string, VariableEntry> = {};
    for (const [k, entry] of this.store.entries()) {
      out[k] = {
        ...entry,
        value: entry.sensitive && !includeSensitiveRaw ? '••••••••' : entry.value,
      };
    }
    return out;
  }
}
