import {
  FORBIDDEN_PATH_KEYS,
  readSafePath,
  hasSafePath,
} from '../../../core/transformation/SafePathAndRegex';
import { getFileProcessingLimits } from '../FileLimits';
import { FileProcessingError, throwIfFileAborted } from '../FileProcessingErrors';
import { ReadJsonOptions, ReadJsonResult } from '../FileTypes';

function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function offsetToLineColumn(text: string, offset: number): { line: number; column: number } {
  const safeOffset = Math.max(0, Math.min(text.length, offset));
  let line = 1;
  let column = 1;
  for (let i = 0; i < safeOffset; i++) {
    if (text[i] === '\n') {
      line++;
      column = 1;
    } else {
      column++;
    }
  }
  return { line, column };
}

function describeJsonSyntaxError(text: string, err: unknown): string {
  const rawMessage = err instanceof Error ? err.message : 'Malformed JSON syntax.';
  const posMatch = /position\s+(\d+)/i.exec(rawMessage);
  if (posMatch) {
    const pos = parseInt(posMatch[1], 10);
    if (Number.isFinite(pos)) {
      const loc = offsetToLineColumn(text, pos);
      return `${rawMessage} (line ${loc.line}, column ${loc.column})`;
    }
  }
  return rawMessage;
}

/**
 * Traverses parsed JSON, measuring nesting depth against maxDepth and stripping
 * prototype-pollution keys (__proto__, constructor, prototype).
 */
function sanitizeAndMeasureJson(
  value: unknown,
  maxDepth: number,
  depth = 0
): { sanitized: unknown; maxDepthObserved: number } {
  if (depth > maxDepth) {
    throw new FileProcessingError(
      'JSON_DEPTH_EXCEEDED',
      `JSON nesting depth exceeds maximum allowed limit (${maxDepth}).`
    );
  }

  if (value === null || typeof value !== 'object') {
    return { sanitized: value, maxDepthObserved: depth };
  }

  let deepest = depth;

  if (Array.isArray(value)) {
    const nextArr: unknown[] = new Array(value.length);
    for (let i = 0; i < value.length; i++) {
      const child = sanitizeAndMeasureJson(value[i], maxDepth, depth + 1);
      nextArr[i] = child.sanitized;
      if (child.maxDepthObserved > deepest) deepest = child.maxDepthObserved;
    }
    return { sanitized: nextArr, maxDepthObserved: deepest };
  }

  const out: Record<string, unknown> = {};
  const src = value as Record<string, unknown>;
  for (const key of Object.keys(src)) {
    if (FORBIDDEN_PATH_KEYS.has(key)) continue;
    const child = sanitizeAndMeasureJson(src[key], maxDepth, depth + 1);
    out[key] = child.sanitized;
    if (child.maxDepthObserved > deepest) deepest = child.maxDepthObserved;
  }
  return { sanitized: out, maxDepthObserved: deepest };
}

function normalizeJsonPath(rawPath: string | undefined): string {
  if (!rawPath) return '';
  let trimmed = rawPath.trim();
  if (trimmed === '$') return '';
  if (trimmed.startsWith('$.')) trimmed = trimmed.slice(2);
  else if (trimmed.startsWith('$[')) trimmed = trimmed.slice(1);
  return trimmed.trim();
}

/**
 * Safely parses JSON text using native JSON.parse() only (never eval/Function).
 */
export function parseJsonText(
  rawText: string,
  options: ReadJsonOptions = {}
): ReadJsonResult {
  throwIfFileAborted(options.signal, 'JSON parsing');
  const limits = getFileProcessingLimits();
  const maxDepth =
    typeof options.maxDepth === 'number' && options.maxDepth > 0
      ? Math.floor(options.maxDepth)
      : limits.maxJsonDepth;

  const text = stripUtf8Bom(rawText ?? '');
  if (!text.trim()) {
    throw new FileProcessingError(
      'JSON_PARSE_ERROR',
      'JSON content is empty and cannot be parsed.'
    );
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(text);
  } catch (err) {
    throw new FileProcessingError(
      'JSON_PARSE_ERROR',
      `Invalid JSON syntax: ${describeJsonSyntaxError(text, err)}`
    );
  }

  const { sanitized, maxDepthObserved } = sanitizeAndMeasureJson(parsedRaw, maxDepth);

  let resultData: unknown = sanitized;
  const normalizedPath = normalizeJsonPath(options.jsonPath);
  if (normalizedPath) {
    if (!hasSafePath(sanitized, normalizedPath)) {
      throw new FileProcessingError(
        'JSON_PATH_NOT_FOUND',
        `JSON path "${options.jsonPath}" was not found in parsed JSON payload.`
      );
    }
    resultData = readSafePath(sanitized, normalizedPath);
  }

  const rootType: ReadJsonResult['rootType'] = Array.isArray(resultData)
    ? 'array'
    : resultData !== null && typeof resultData === 'object'
    ? 'object'
    : 'primitive';

  const expected = options.expectedRootType || 'any';
  if (expected === 'array' && rootType !== 'array') {
    throw new FileProcessingError(
      'INVALID_STRUCTURE',
      `Expected JSON array, but parsed value is ${rootType}.`
    );
  }
  if (expected === 'object' && rootType !== 'object') {
    throw new FileProcessingError(
      'INVALID_STRUCTURE',
      `Expected JSON object, but parsed value is ${rootType}.`
    );
  }

  const topLevelCount = Array.isArray(resultData)
    ? resultData.length
    : resultData !== null && typeof resultData === 'object'
    ? Object.keys(resultData as Record<string, unknown>).length
    : 1;

  return {
    data: resultData,
    rootType,
    extractedFromPath: normalizedPath || undefined,
    topLevelCount,
    maxDepthObserved,
  };
}
