import { ExecutionActionError } from '../execution/ContentScriptBridge';
import { ExecutionErrorCode } from '../execution/types';

export const FORBIDDEN_PATH_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
export const MAX_FIELD_PATH_DEPTH = 12;
export const MAX_REGEX_LENGTH = 500;
export const MAX_REGEX_MATCHES = 10_000;
export const MAX_TRANSFORMATION_RECORDS = 25_000;
export const MAX_EXPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_REGEX_FLAGS = new Set(['g', 'i', 'm', 's', 'u']);
const RESERVED_WINDOWS_FILENAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const SAFE_HTML_ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
  '&apos;': "'",
  '&nbsp;': ' ',
  '&ndash;': '–',
  '&mdash;': '—',
  '&hellip;': '…',
  '&copy;': '©',
  '&reg;': '®',
  '&trade;': '™',
  '&euro;': '€',
  '&pound;': '£',
  '&yen;': '¥',
  '&cent;': '¢',
  '&laquo;': '«',
  '&raquo;': '»',
};

export class DataTransformationError extends ExecutionActionError {
  constructor(code: ExecutionErrorCode, message: string, details?: string) {
    super(code, message, false, details);
    this.name = 'DataTransformationError';
  }
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DataTransformationError('EXECUTION_CANCELLED', 'Transformation execution was cancelled.');
  }
}

export function parseSafeFieldPath(
  pathExpr: string,
  maxDepth = MAX_FIELD_PATH_DEPTH
): string[] {
  if (typeof pathExpr !== 'string') {
    throw new DataTransformationError('INVALID_FIELD_MAPPING', 'Field path must be a string.');
  }
  const trimmed = pathExpr.trim();
  if (!trimmed) {
    throw new DataTransformationError('INVALID_FIELD_MAPPING', 'Field path cannot be empty.');
  }

  const segments: string[] = [];
  let i = 0;
  const len = trimmed.length;

  while (i < len) {
    const ch = trimmed[i];
    if (ch === '.') {
      if (i === 0 || i === len - 1 || trimmed[i - 1] === '.') {
        throw new DataTransformationError(
          'INVALID_FIELD_MAPPING',
          `Invalid dot placement in field path "${pathExpr}".`
        );
      }
      i++;
      continue;
    }

    if (ch === '[') {
      const closeIdx = trimmed.indexOf(']', i + 1);
      if (closeIdx === -1) {
        throw new DataTransformationError(
          'INVALID_FIELD_MAPPING',
          `Unclosed bracket in field path "${pathExpr}".`
        );
      }
      const inner = trimmed.slice(i + 1, closeIdx).trim();
      const unquoted =
        (inner.startsWith('"') && inner.endsWith('"')) ||
        (inner.startsWith("'") && inner.endsWith("'"))
          ? inner.slice(1, -1)
          : inner;
      if (!unquoted || FORBIDDEN_PATH_KEYS.has(unquoted)) {
        throw new DataTransformationError(
          'INVALID_FIELD_MAPPING',
          `Unsafe or empty path segment "${unquoted}" in "${pathExpr}".`
        );
      }
      segments.push(unquoted);
      i = closeIdx + 1;
      continue;
    }

    let end = i;
    while (end < len && trimmed[end] !== '.' && trimmed[end] !== '[') {
      end++;
    }
    const seg = trimmed.slice(i, end).trim();
    if (!seg || FORBIDDEN_PATH_KEYS.has(seg)) {
      throw new DataTransformationError(
        'INVALID_FIELD_MAPPING',
        `Unsafe or invalid path segment "${seg}" in "${pathExpr}".`
      );
    }
    segments.push(seg);
    i = end;
  }

  if (segments.length === 0) {
    throw new DataTransformationError('INVALID_FIELD_MAPPING', 'Field path cannot be empty.');
  }
  if (segments.length > maxDepth) {
    throw new DataTransformationError(
      'INVALID_FIELD_MAPPING',
      `Field path "${pathExpr}" exceeds maximum nesting depth (${maxDepth}).`
    );
  }

  return segments;
}

export function validateFieldPathSyntax(pathExpr: string): { valid: boolean; error?: string } {
  try {
    parseSafeFieldPath(pathExpr);
    return { valid: true };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid field path.',
    };
  }
}

export function readSafePath(target: unknown, pathExpr: string): unknown {
  if (!pathExpr || !pathExpr.trim() || target === null || target === undefined) {
    return undefined;
  }
  let segments: string[];
  try {
    segments = parseSafeFieldPath(pathExpr);
  } catch {
    return undefined;
  }

  let current: unknown = target;
  for (const seg of segments) {
    if (current === null || current === undefined) return undefined;
    if (FORBIDDEN_PATH_KEYS.has(seg)) return undefined;
    if (Array.isArray(current)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) {
        return undefined;
      }
      current = current[idx];
    } else if (typeof current === 'object') {
      const rec = current as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg)) {
        return undefined;
      }
      current = rec[seg];
    } else {
      return undefined;
    }
  }
  return current;
}

export function hasSafePath(target: unknown, pathExpr: string): boolean {
  if (!pathExpr || !pathExpr.trim() || target === null || target === undefined) {
    return false;
  }
  let segments: string[];
  try {
    segments = parseSafeFieldPath(pathExpr);
  } catch {
    return false;
  }

  let current: unknown = target;
  for (const seg of segments) {
    if (current === null || current === undefined || FORBIDDEN_PATH_KEYS.has(seg)) {
      return false;
    }
    if (Array.isArray(current)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= current.length) return false;
      current = current[idx];
    } else if (typeof current === 'object') {
      const rec = current as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(rec, seg)) return false;
      current = rec[seg];
    } else {
      return false;
    }
  }
  return true;
}

/**
 * Non-mutating nested write that returns a shallow-cloned object along the modified path.
 */
export function writeSafePath(
  source: Record<string, unknown>,
  pathExpr: string,
  value: unknown,
  options?: { overwrite?: boolean; maxDepth?: number }
): Record<string, unknown> {
  const segments = parseSafeFieldPath(pathExpr, options?.maxDepth ?? MAX_FIELD_PATH_DEPTH);
  const overwrite = options?.overwrite !== false;

  const setRec = (node: Record<string, unknown>, idx: number): Record<string, unknown> => {
    const seg = segments[idx];
    if (FORBIDDEN_PATH_KEYS.has(seg)) {
      throw new DataTransformationError(
        'INVALID_FIELD_MAPPING',
        `Reserved key "${seg}" cannot be written.`
      );
    }

    const clone: Record<string, unknown> = Object.create(null);
    for (const k of Object.keys(node)) {
      if (!FORBIDDEN_PATH_KEYS.has(k)) {
        clone[k] = node[k];
      }
    }

    if (idx === segments.length - 1) {
      if (!overwrite && Object.prototype.hasOwnProperty.call(clone, seg)) {
        throw new DataTransformationError(
          'DUPLICATE_OUTPUT_FIELD',
          `Output field "${pathExpr}" already exists and overwrite is disabled.`
        );
      }
      clone[seg] = value;
      return { ...clone };
    }

    const existingChild = clone[seg];
    const nextParent: Record<string, unknown> =
      existingChild && typeof existingChild === 'object' && !Array.isArray(existingChild)
        ? (existingChild as Record<string, unknown>)
        : {};
    clone[seg] = setRec(nextParent, idx + 1);
    return { ...clone };
  };

  return setRec(source, 0);
}

/**
 * Non-mutating nested delete returning a cloned object.
 */
export function deleteSafePath(
  source: Record<string, unknown>,
  pathExpr: string
): Record<string, unknown> {
  const segments = parseSafeFieldPath(pathExpr);
  const delRec = (node: Record<string, unknown>, idx: number): Record<string, unknown> => {
    const seg = segments[idx];
    const clone: Record<string, unknown> = {};
    for (const k of Object.keys(node)) {
      if (!FORBIDDEN_PATH_KEYS.has(k)) {
        clone[k] = node[k];
      }
    }
    if (!Object.prototype.hasOwnProperty.call(clone, seg)) {
      return clone;
    }
    if (idx === segments.length - 1) {
      delete clone[seg];
      return clone;
    }
    const child = clone[seg];
    if (child && typeof child === 'object' && !Array.isArray(child)) {
      clone[seg] = delRec(child as Record<string, unknown>, idx + 1);
    }
    return clone;
  };
  return delRec(source, 0);
}

/**
 * Deep clones data safely while detecting circular references and stripping prototype pollution keys.
 */
export function cloneSafeData<T = unknown>(
  value: T,
  maxDepth = 24,
  seen = new WeakSet<object>(),
  depth = 0
): T {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (value instanceof Date) {
    return new Date(value.getTime()) as unknown as T;
  }
  if (depth > maxDepth) {
    throw new DataTransformationError(
      'INVALID_STRUCTURE',
      `Data nesting depth exceeds limit (${maxDepth}).`
    );
  }
  const obj = value as unknown as object;
  if (seen.has(obj)) {
    throw new DataTransformationError(
      'CIRCULAR_REFERENCE',
      'Circular object reference detected in input data.'
    );
  }
  seen.add(obj);

  try {
    if (Array.isArray(value)) {
      return value.map((item) => cloneSafeData(item, maxDepth, seen, depth + 1)) as unknown as T;
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (FORBIDDEN_PATH_KEYS.has(key)) continue;
      out[key] = cloneSafeData((value as Record<string, unknown>)[key], maxDepth, seen, depth + 1);
    }
    return out as T;
  } finally {
    seen.delete(obj);
  }
}

export function flattenRecordSafe(
  input: unknown,
  options?: {
    separator?: string;
    maxDepth?: number;
    arrayPolicy?: 'json' | 'join' | 'index';
  }
): Record<string, unknown> {
  const separator = options?.separator || '.';
  const maxDepth = options?.maxDepth ?? MAX_FIELD_PATH_DEPTH;
  const arrayPolicy = options?.arrayPolicy ?? 'json';

  if (input === null || input === undefined) return {};
  if (typeof input !== 'object' || Array.isArray(input)) {
    return { value: input };
  }

  const out: Record<string, unknown> = {};
  const seen = new WeakSet<object>();

  const walk = (curr: unknown, prefix: string, depth: number) => {
    if (curr === null || curr === undefined || typeof curr !== 'object') {
      if (prefix) out[prefix] = curr;
      return;
    }
    if (curr instanceof Date) {
      if (prefix) out[prefix] = curr.toISOString();
      return;
    }
    if (seen.has(curr as object)) {
      throw new DataTransformationError(
        'CIRCULAR_REFERENCE',
        'Circular reference encountered while flattening object.'
      );
    }
    if (depth >= maxDepth) {
      if (prefix) {
        out[prefix] = JSON.stringify(curr);
      }
      return;
    }

    seen.add(curr as object);
    try {
      if (Array.isArray(curr)) {
        if (arrayPolicy === 'join') {
          out[prefix || 'value'] = curr
            .map((v) => (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v)))
            .join('; ');
        } else if (arrayPolicy === 'index') {
          curr.forEach((item, idx) => {
            const key = prefix ? `${prefix}${separator}${idx}` : String(idx);
            walk(item, key, depth + 1);
          });
        } else {
          out[prefix || 'value'] = JSON.stringify(curr);
        }
        return;
      }

      const entries = Object.keys(curr as Record<string, unknown>);
      if (entries.length === 0 && prefix) {
        out[prefix] = {};
        return;
      }
      for (const k of entries) {
        if (FORBIDDEN_PATH_KEYS.has(k)) continue;
        const nextKey = prefix ? `${prefix}${separator}${k}` : k;
        walk((curr as Record<string, unknown>)[k], nextKey, depth + 1);
      }
    } finally {
      seen.delete(curr as object);
    }
  };

  walk(input, '', 0);
  return out;
}

/**
 * Validates and compiles regex safely without catastrophic backtracking (ReDoS).
 */
export function validateSafeRegex(
  pattern: string,
  flags = ''
): { valid: true; regex: RegExp; normalizedFlags: string } | { valid: false; error: string } {
  if (typeof pattern !== 'string' || pattern.length === 0) {
    return { valid: false, error: 'Regular expression pattern cannot be empty.' };
  }
  if (pattern.length > MAX_REGEX_LENGTH) {
    return {
      valid: false,
      error: `Regular expression exceeds maximum length of ${MAX_REGEX_LENGTH} characters.`,
    };
  }

  // Validate and deduplicate flags
  const flagSet = new Set<string>();
  for (const ch of flags) {
    if (!ALLOWED_REGEX_FLAGS.has(ch)) {
      return { valid: false, error: `Unsupported regex flag "${ch}". Allowed: g, i, m, s, u.` };
    }
    flagSet.add(ch);
  }
  const normalizedFlags = Array.from(flagSet).join('');

  // Heuristic ReDoS protection: detect nested quantifiers and excessive group nesting
  let depth = 0;
  let inCharClass = false;
  let escaped = false;
  const groupHadQuantifier: boolean[] = [];

  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '[' && !inCharClass) {
      inCharClass = true;
      continue;
    }
    if (ch === ']' && inCharClass) {
      inCharClass = false;
      continue;
    }
    if (inCharClass) continue;

    if (ch === '(') {
      depth++;
      if (depth > 12) {
        return { valid: false, error: 'Regex exceeds safe group nesting depth (12).' };
      }
      groupHadQuantifier.push(false);
    } else if (ch === ')') {
      const innerQuantified = groupHadQuantifier.pop() ?? false;
      depth = Math.max(0, depth - 1);
      const next = pattern[i + 1];
      if (innerQuantified && (next === '+' || next === '*' || next === '{')) {
        return {
          valid: false,
          error: 'Unsafe nested quantifier detected in regex pattern (ReDoS guard).',
        };
      }
      if (
        groupHadQuantifier.length > 0 &&
        (next === '+' || next === '*' || next === '{')
      ) {
        groupHadQuantifier[groupHadQuantifier.length - 1] = true;
      }
    } else if ((ch === '+' || ch === '*') && groupHadQuantifier.length > 0) {
      groupHadQuantifier[groupHadQuantifier.length - 1] = true;
    } else if (ch === '{' && /^\{\d+,?\d*\}/.test(pattern.slice(i))) {
      if (groupHadQuantifier.length > 0) {
        groupHadQuantifier[groupHadQuantifier.length - 1] = true;
      }
    }
  }

  // Catch adjacent quantifiers like a++ or .*.* inside repeated groups
  if (/(\([^)]*[+*][^)]*\))[+*{]/.test(pattern)) {
    return {
      valid: false,
      error: 'Unsafe nested quantifier pattern detected (ReDoS guard).',
    };
  }

  try {
    const regex = new RegExp(pattern, normalizedFlags);
    return { valid: true, regex, normalizedFlags };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? `Invalid regular expression: ${err.message}` : 'Invalid regular expression.',
    };
  }
}

export function compileSafeRegex(pattern: string, flags = ''): RegExp {
  const res = validateSafeRegex(pattern, flags);
  if (!res.valid) {
    throw new DataTransformationError('INVALID_REGEX', res.error);
  }
  return res.regex;
}

export function validateSafeFilename(
  rawFilename: string,
  requiredExtension?: 'csv' | 'json' | 'txt'
): { valid: true; filename: string } | { valid: false; error: string } {
  if (typeof rawFilename !== 'string') {
    return { valid: false, error: 'Filename must be a string.' };
  }
  const trimmed = rawFilename.trim();
  if (!trimmed) {
    return { valid: false, error: 'Filename cannot be empty.' };
  }
  if (trimmed.length > 180) {
    return { valid: false, error: 'Filename cannot exceed 180 characters.' };
  }
  if (/[\x00-\x1f\x7f]/.test(trimmed)) {
    return { valid: false, error: 'Filename contains disallowed control characters.' };
  }
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    return {
      valid: false,
      error: 'Filename cannot contain directory separators or ".." path segments.',
    };
  }
  if (/[<>:"|?*]/.test(trimmed)) {
    return {
      valid: false,
      error: 'Filename contains disallowed characters (< > : " | ? *).',
    };
  }
  if (trimmed.startsWith('.') || trimmed.endsWith('.')) {
    return { valid: false, error: 'Filename cannot start or end with a dot.' };
  }
  if (RESERVED_WINDOWS_FILENAMES.test(trimmed)) {
    return { valid: false, error: `Filename "${trimmed}" uses a reserved system name.` };
  }

  let finalName = trimmed;
  if (requiredExtension) {
    const expectedSuffix = `.${requiredExtension}`;
    if (!finalName.toLowerCase().endsWith(expectedSuffix)) {
      finalName = `${finalName}${expectedSuffix}`;
    }
  }
  return { valid: true, filename: finalName };
}

export function decodeSafeHtmlEntities(text: string): string {
  if (!text || !text.includes('&')) return text;
  return text.replace(/&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|([A-Za-z]+));/g, (full, dec, hex) => {
    if (dec) {
      const code = parseInt(dec, 10);
      if (code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
      return full;
    }
    if (hex) {
      const code = parseInt(hex, 16);
      if (code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
      return full;
    }
    return SAFE_HTML_ENTITIES[full.toLowerCase()] ?? full;
  });
}

export function stripHtmlTagsSafe(text: string): string {
  if (!text || !text.includes('<')) return text;
  let out = '';
  let inTag = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '<') {
      inTag = true;
      continue;
    }
    if (ch === '>' && inTag) {
      inTag = false;
      out += ' ';
      continue;
    }
    if (!inTag) out += ch;
  }
  return out;
}

export function safeResolveUrl(rawUrl: string, baseUrl?: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) {
    throw new DataTransformationError(
      'INVALID_URL',
      `Disallowed URL scheme in "${trimmed.slice(0, 40)}".`
    );
  }
  try {
    const resolved = baseUrl ? new URL(trimmed, baseUrl) : new URL(trimmed);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return trimmed;
    }
    return resolved.toString();
  } catch {
    return trimmed;
  }
}

export function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}
