import {
  AutomationDomResultData,
  ExecuteExtractJsonLdPayload,
} from '../../core/browser/messaging/messageTypes';
import { ContentActionError } from './domActions';
import { assertNotAborted } from './DOMExtractionService';

const DEFAULT_MAX_OUTPUT_BYTES = 262144; // 256 KB
const MAX_SANITIZE_DEPTH = 40;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function sanitizeJsonData(value: unknown, depth = 0): unknown {
  if (depth > MAX_SANITIZE_DEPTH) {
    return '[Max depth truncated]';
  }
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeJsonData(item, depth + 1));
  }
  const clean: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (RESERVED_KEYS.has(key)) continue;
    clean[key] = sanitizeJsonData((value as Record<string, unknown>)[key], depth + 1);
  }
  return clean;
}

type PathSegment = { type: 'key'; value: string } | { type: 'index'; value: number };

/**
 * Safely tokenizes a JSON path like "offers[0].price" or "$.author.name" without eval or dynamic code execution.
 */
export function parseSafeJsonPath(rawPath: string): PathSegment[] {
  const cleaned = rawPath.trim().replace(/^\$\.?/, '');
  if (!cleaned) return [];

  const segments: PathSegment[] = [];
  let cursor = 0;

  while (cursor < cleaned.length) {
    if (cleaned[cursor] === '.') {
      cursor++;
      continue;
    }

    if (cleaned[cursor] === '[') {
      const closeIdx = cleaned.indexOf(']', cursor);
      if (closeIdx === -1) {
        throw new ContentActionError('INVALID_SELECTOR', `Invalid JSON-LD path syntax: "${rawPath}".`);
      }
      const inside = cleaned.slice(cursor + 1, closeIdx).trim();
      if (/^\d+$/.test(inside)) {
        segments.push({ type: 'index', value: Number.parseInt(inside, 10) });
      } else {
        const unquoted = inside.replace(/^['"]|['"]$/g, '');
        if (!unquoted || RESERVED_KEYS.has(unquoted)) {
          throw new ContentActionError('INVALID_SELECTOR', `Invalid JSON-LD path key: "${inside}".`);
        }
        segments.push({ type: 'key', value: unquoted });
      }
      cursor = closeIdx + 1;
      continue;
    }

    let end = cursor;
    while (end < cleaned.length && cleaned[end] !== '.' && cleaned[end] !== '[') {
      end++;
    }
    const key = cleaned.slice(cursor, end).trim();
    if (key) {
      if (RESERVED_KEYS.has(key)) {
        throw new ContentActionError('INVALID_SELECTOR', `Disallowed JSON-LD path segment: "${key}".`);
      }
      segments.push({ type: 'key', value: key });
    }
    cursor = end;
  }

  return segments;
}

export function resolveSafeJsonPath(target: unknown, rawPath: string): unknown {
  const segments = parseSafeJsonPath(rawPath);
  let curr: unknown = target;

  for (const seg of segments) {
    if (curr === null || curr === undefined) return undefined;
    if (seg.type === 'index') {
      if (!Array.isArray(curr) || seg.value < 0 || seg.value >= curr.length) {
        return undefined;
      }
      curr = curr[seg.value];
    } else {
      if (typeof curr !== 'object' || Array.isArray(curr)) {
        return undefined;
      }
      const record = curr as Record<string, unknown>;
      if (!Object.prototype.hasOwnProperty.call(record, seg.value)) {
        return undefined;
      }
      curr = record[seg.value];
    }
  }

  return curr;
}

function matchesSchemaType(item: unknown, schemaType: string): boolean {
  if (!schemaType) return true;
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;

  const target = schemaType.trim().toLowerCase();
  const rawType = (item as Record<string, unknown>)['@type'];
  const types = Array.isArray(rawType) ? rawType : rawType ? [rawType] : [];

  return types.some((t) => {
    const s = String(t || '').trim().toLowerCase();
    if (!s) return false;
    if (s === target) return true;
    const shortName = s.split(/[/:]/).pop();
    return shortName === target;
  });
}

function projectSelectedFields(item: unknown, selectedFields: string[]): unknown {
  if (!selectedFields || selectedFields.length === 0) return item;
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item;

  const projected: Record<string, unknown> = {};
  for (const fieldPath of selectedFields) {
    const trimmed = fieldPath.trim();
    if (!trimmed || RESERVED_KEYS.has(trimmed)) continue;
    const val = resolveSafeJsonPath(item, trimmed);
    if (val !== undefined) {
      projected[trimmed] = val;
    }
  }
  return projected;
}

function collectJsonLdScripts(doc: Document): HTMLElement[] {
  const scripts = Array.from(doc.querySelectorAll('script')) as HTMLElement[];
  return scripts.filter((s) => {
    const rawType = String(s.getAttribute?.('type') || '').trim().toLowerCase();
    return rawType === 'application/ld+json' || rawType.startsWith('application/ld+json;');
  });
}

export class JSONLDExtractionService {
  static async extractJsonLd(
    doc: Document,
    payload: ExecuteExtractJsonLdPayload = {},
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    assertNotAborted(signal);

    const scriptTags = collectJsonLdScripts(doc);
    const warnings: string[] = [];
    const malformedErrors: string[] = [];
    const flattenedNodes: unknown[] = [];

    for (let i = 0; i < scriptTags.length; i++) {
      assertNotAborted(signal);
      const rawText = (scriptTags[i].textContent || '').trim();
      if (!rawText) {
        warnings.push(`JSON-LD script #${i + 1} is empty.`);
        continue;
      }

      let parsed: unknown;
      try {
        parsed = sanitizeJsonData(JSON.parse(rawText));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
        malformedErrors.push(`Script #${i + 1}: ${msg}`);
        warnings.push(`Malformed JSON-LD in script #${i + 1}: ${msg}`);
        continue;
      }

      const pushEntry = (entry: unknown) => {
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          const rec = entry as Record<string, unknown>;
          if (payload.flattenGraph !== false && Array.isArray(rec['@graph'])) {
            for (const gItem of rec['@graph']) {
              flattenedNodes.push(gItem);
            }
            return;
          }
        }
        flattenedNodes.push(entry);
      };

      if (Array.isArray(parsed)) {
        for (const el of parsed) pushEntry(el);
      } else {
        pushEntry(parsed);
      }
    }

    if (scriptTags.length > 0 && flattenedNodes.length === 0 && malformedErrors.length > 0) {
      throw new ContentActionError(
        'INVALID_JSON_LD',
        `Malformed JSON-LD detected on page (${malformedErrors[0]}).`,
        malformedErrors.join('; ')
      );
    }

    const schemaFilter = (payload.schemaType || '').trim();
    const filtered = schemaFilter
      ? flattenedNodes.filter((item) => matchesSchemaType(item, schemaFilter))
      : flattenedNodes;

    if (filtered.length === 0) {
      if (payload.required) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          schemaFilter
            ? `No JSON-LD data matching @type "${schemaFilter}" found on page.`
            : 'No JSON-LD data found on page.'
        );
      }
      return {
        action: 'extract_json_ld',
        selector: 'script[type="application/ld+json"]',
        found: false,
        matchCount: 0,
        count: 0,
        warnings,
        extractedValue: payload.extractAll ? [] : null,
        textPreview: schemaFilter ? `No JSON-LD (@type=${schemaFilter})` : 'No JSON-LD found',
      };
    }

    const selectedFields = Array.isArray(payload.selectedFields)
      ? payload.selectedFields.filter(Boolean)
      : [];
    const jsonPath = (payload.jsonPath || '').trim();

    const transformItem = (item: unknown): unknown => {
      let current = item;
      if (jsonPath) {
        current = resolveSafeJsonPath(current, jsonPath);
      } else if (selectedFields.length > 0) {
        current = projectSelectedFields(current, selectedFields);
      }
      return current;
    };

    let output: unknown;
    if (payload.extractAll) {
      const results = filtered.map(transformItem);
      if (jsonPath && results.every((r) => r === undefined)) {
        warnings.push(`JSON-LD path "${jsonPath}" returned undefined for all ${filtered.length} entries.`);
        if (payload.required) {
          throw new ContentActionError('JSON_PATH_NOT_FOUND', `JSON-LD path "${jsonPath}" did not match any property.`);
        }
      }
      output = results.filter((r) => r !== undefined);
    } else {
      const idx = Math.max(0, Math.floor(payload.index ?? 0));
      if (idx >= filtered.length) {
        warnings.push(`JSON-LD index ${idx} exceeds available matches (${filtered.length}); returning null.`);
        if (payload.required) {
          throw new ContentActionError('ELEMENT_NOT_FOUND', `JSON-LD block index ${idx} not found (${filtered.length} available).`);
        }
        output = null;
      } else {
        const transformed = transformItem(filtered[idx]);
        if (jsonPath && transformed === undefined) {
          warnings.push(`JSON-LD path "${jsonPath}" did not resolve on matched entry.`);
          if (payload.required) {
            throw new ContentActionError('JSON_PATH_NOT_FOUND', `JSON-LD path "${jsonPath}" did not match any property.`);
          }
          output = null;
        } else {
          output = transformed;
        }
      }
    }

    const maxBytes = Math.min(Math.max(payload.maxOutputBytes ?? DEFAULT_MAX_OUTPUT_BYTES, 1024), 524288);
    let serialized = '';
    try {
      serialized = JSON.stringify(output) ?? 'null';
    } catch {
      throw new ContentActionError('INVALID_STRUCTURE', 'Extracted JSON-LD payload could not be serialized.');
    }

    if (serialized.length > maxBytes) {
      throw new ContentActionError(
        'OUTPUT_LIMIT_EXCEEDED',
        `Extracted JSON-LD size (${serialized.length} bytes) exceeds limit (${maxBytes} bytes). Filter with @type, path, or selected fields.`
      );
    }

    return {
      action: 'extract_json_ld',
      selector: 'script[type="application/ld+json"]',
      found: true,
      matchCount: filtered.length,
      count: Array.isArray(output) ? output.length : output === null ? 0 : 1,
      warnings,
      extractedValue: output,
      textPreview: serialized.slice(0, 140),
    };
  }
}
