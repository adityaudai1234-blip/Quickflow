import {
  DeduplicationStrategy,
  DuplicateConflictResolution,
} from '../workflow/schema';

const DISALLOWED_PATH_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

export interface DeduplicationOptions {
  strategy: DeduplicationStrategy;
  keyFields?: string[] | string;
  idField?: string;
  urlField?: string;
  caseSensitive?: boolean;
  trimWhitespace?: boolean;
  normalizeUrls?: boolean;
  ignoreEmptyKeys?: boolean;
  conflictResolution?: DuplicateConflictResolution;
}

export interface DeduplicationStats {
  totalInput: number;
  uniqueCount: number;
  duplicateCount: number;
  emptyKeyCount: number;
  strategy: DeduplicationStrategy;
  conflictResolution: DuplicateConflictResolution;
}

export interface DeduplicationResult<T = unknown> {
  uniqueRecords: T[];
  stats: DeduplicationStats;
}

export function parseFieldList(fields?: string[] | string): string[] {
  if (Array.isArray(fields)) {
    return fields.map((f) => String(f || '').trim()).filter(Boolean);
  }
  if (typeof fields === 'string') {
    return fields
      .split(',')
      .map((f) => f.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Safely reads a nested dot/bracket property path without touching prototype properties.
 */
export function readSafeFieldPath(record: unknown, path: string): unknown {
  if (!path || record === null || record === undefined || typeof record !== 'object') {
    return undefined;
  }

  const segments: Array<string | number> = [];
  const parts = path.split('.');
  for (const part of parts) {
    if (!part) continue;
    const regex = /^([^[\]]+)(?:\[(\d+)\])?$/;
    const match = part.match(regex);
    if (!match) {
      if (DISALLOWED_PATH_SEGMENTS.has(part)) return undefined;
      segments.push(part);
      continue;
    }
    const key = match[1];
    if (DISALLOWED_PATH_SEGMENTS.has(key)) return undefined;
    segments.push(key);
    if (match[2] !== undefined) {
      segments.push(Number(match[2]));
    }
  }

  let cursor: unknown = record;
  for (const seg of segments) {
    if (cursor === null || cursor === undefined) return undefined;
    if (typeof seg === 'number') {
      if (!Array.isArray(cursor) || seg < 0 || seg >= cursor.length) return undefined;
      cursor = cursor[seg];
    } else {
      if (typeof cursor !== 'object' || Array.isArray(cursor)) return undefined;
      if (!Object.prototype.hasOwnProperty.call(cursor, seg)) return undefined;
      cursor = (cursor as Record<string, unknown>)[seg];
    }
  }

  return cursor;
}

export function normalizeUrlForDedupe(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';

  try {
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
    const parsed = new URL(trimmed, hasScheme ? undefined : 'https://placeholder.local');
    parsed.hash = '';
    if ((parsed.protocol === 'http:' && parsed.port === '80') || (parsed.protocol === 'https:' && parsed.port === '443')) {
      parsed.port = '';
    }
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith('/')) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    }
    if (parsed.search) {
      const params = Array.from(parsed.searchParams.entries()).sort(([aKey, aVal], [bKey, bVal]) => {
        if (aKey === bKey) return aVal.localeCompare(bVal);
        return aKey.localeCompare(bKey);
      });
      parsed.search = '';
      for (const [k, v] of params) {
        parsed.searchParams.append(k, v);
      }
    }
    if (!hasScheme) {
      return `${parsed.pathname}${parsed.search}`;
    }
    return parsed.toString();
  } catch {
    return trimmed.replace(/#.*$/, '').replace(/\/+$/, '');
  }
}

function stableStringify(
  value: unknown,
  options: { caseSensitive: boolean; trimWhitespace: boolean }
): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') {
    const s = options.trimWhitespace ? value.trim() : value;
    return JSON.stringify(options.caseSensitive ? s : s.toLowerCase());
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((v) => stableStringify(v, options)).join(',')}]`;
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value as Record<string, unknown>)
      .filter((k) => !DISALLOWED_PATH_SEGMENTS.has(k))
      .sort();
    const pairs = keys.map(
      (k) =>
        `${JSON.stringify(k)}:${stableStringify(
          (value as Record<string, unknown>)[k],
          options
        )}`
    );
    return `{${pairs.join(',')}}`;
  }
  return String(value);
}

function normalizeScalarValue(
  value: unknown,
  options: {
    caseSensitive: boolean;
    trimWhitespace: boolean;
    normalizeUrls: boolean;
    treatAsUrl?: boolean;
  }
): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'object') {
    return stableStringify(value, options);
  }
  let text = String(value);
  if (options.trimWhitespace) {
    text = text.trim();
  }
  if (options.treatAsUrl && options.normalizeUrls && text) {
    text = normalizeUrlForDedupe(text);
  }
  if (!options.caseSensitive) {
    text = text.toLowerCase();
  }
  return text;
}

function computeRecordCompleteness(record: unknown): number {
  if (record === null || record === undefined) return 0;
  if (typeof record !== 'object') {
    return String(record).trim() ? 1 : 0;
  }
  if (Array.isArray(record)) {
    return record.filter((item) => item !== null && item !== undefined && String(item).trim() !== '').length;
  }
  let score = 0;
  for (const [k, v] of Object.entries(record as Record<string, unknown>)) {
    if (DISALLOWED_PATH_SEGMENTS.has(k)) continue;
    if (v === null || v === undefined) continue;
    if (typeof v === 'string') {
      if (v.trim()) score += 1;
    } else if (Array.isArray(v)) {
      if (v.length > 0) score += 1;
    } else if (typeof v === 'object') {
      score += Object.keys(v as Record<string, unknown>).length > 0 ? 1 : 0;
    } else {
      score += 1;
    }
  }
  return score;
}

function extractKeyForRecord(record: unknown, options: Required<DeduplicationOptions>): {
  key: string;
  isEmpty: boolean;
} {
  const { strategy, keyFields, idField, urlField, caseSensitive, trimWhitespace, normalizeUrls } = options;

  if (strategy === 'exact') {
    if (record === null || record === undefined) {
      return { key: '', isEmpty: true };
    }
    if (typeof record !== 'object') {
      const normalized = normalizeScalarValue(record, {
        caseSensitive,
        trimWhitespace,
        normalizeUrls: false,
      });
      return { key: normalized, isEmpty: normalized === '' };
    }
    return {
      key: stableStringify(record, { caseSensitive, trimWhitespace }),
      isEmpty: Object.keys(record as Record<string, unknown>).length === 0,
    };
  }

  if (strategy === 'unique_id') {
    const fieldName = idField || 'id';
    const raw =
      typeof record === 'object' && record !== null
        ? readSafeFieldPath(record, fieldName)
        : record;
    const normalized = normalizeScalarValue(raw, {
      caseSensitive,
      trimWhitespace,
      normalizeUrls: false,
    });
    return { key: `id:${normalized}`, isEmpty: normalized === '' };
  }

  if (strategy === 'url') {
    const fieldName = urlField || 'url';
    const raw =
      typeof record === 'object' && record !== null
        ? readSafeFieldPath(record, fieldName) ??
          readSafeFieldPath(record, 'href') ??
          readSafeFieldPath(record, 'link')
        : record;
    const normalized = normalizeScalarValue(raw, {
      caseSensitive,
      trimWhitespace,
      normalizeUrls,
      treatAsUrl: true,
    });
    return { key: `url:${normalized}`, isEmpty: normalized === '' };
  }

  // selected_fields or composite_key
  const fields = parseFieldList(keyFields);
  if (fields.length === 0) {
    return {
      key: stableStringify(record, { caseSensitive, trimWhitespace }),
      isEmpty: false,
    };
  }

  const values = fields.map((field) => {
    const raw =
      typeof record === 'object' && record !== null ? readSafeFieldPath(record, field) : record;
    const looksLikeUrl = /(url|href|link|src)/i.test(field);
    return normalizeScalarValue(raw, {
      caseSensitive,
      trimWhitespace,
      normalizeUrls,
      treatAsUrl: looksLikeUrl,
    });
  });

  const allEmpty = values.every((v) => v === '');
  const key =
    strategy === 'composite_key'
      ? `composite:${values.join('||')}`
      : `fields:${JSON.stringify(values)}`;

  return { key, isEmpty: allEmpty };
}

export class DuplicateDetectionService {
  static deduplicate<T = unknown>(
    records: T[],
    rawOptions: Partial<DeduplicationOptions> = {}
  ): DeduplicationResult<T> {
    if (!Array.isArray(records)) {
      throw new Error('DuplicateDetectionService expects an array of records.');
    }

    const options: Required<DeduplicationOptions> = {
      strategy: rawOptions.strategy || 'exact',
      keyFields: parseFieldList(rawOptions.keyFields),
      idField: (rawOptions.idField || 'id').trim() || 'id',
      urlField: (rawOptions.urlField || 'url').trim() || 'url',
      caseSensitive: Boolean(rawOptions.caseSensitive),
      trimWhitespace: rawOptions.trimWhitespace !== false,
      normalizeUrls: rawOptions.normalizeUrls !== false,
      ignoreEmptyKeys: Boolean(rawOptions.ignoreEmptyKeys),
      conflictResolution: rawOptions.conflictResolution || 'keep_first',
    };

    interface BucketEntry {
      index: number;
      record: T;
      completeness: number;
    }

    const seenByKey = new Map<string, BucketEntry>();
    const unkeyedRecords: BucketEntry[] = [];
    let emptyKeyCount = 0;

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const { key, isEmpty } = extractKeyForRecord(record, options);

      if (isEmpty) {
        emptyKeyCount += 1;
        if (options.ignoreEmptyKeys) {
          unkeyedRecords.push({
            index: i,
            record,
            completeness: computeRecordCompleteness(record),
          });
          continue;
        }
      }

      const existing = seenByKey.get(key);
      if (!existing) {
        seenByKey.set(key, {
          index: i,
          record,
          completeness: computeRecordCompleteness(record),
        });
        continue;
      }

      if (options.conflictResolution === 'keep_last') {
        seenByKey.set(key, {
          index: i,
          record,
          completeness: computeRecordCompleteness(record),
        });
      } else if (options.conflictResolution === 'most_complete') {
        const candidateScore = computeRecordCompleteness(record);
        if (candidateScore > existing.completeness) {
          seenByKey.set(key, {
            index: existing.index,
            record,
            completeness: candidateScore,
          });
        }
      }
      // keep_first keeps initial entry untouched
    }

    const combinedEntries = [...seenByKey.values(), ...unkeyedRecords].sort(
      (a, b) => a.index - b.index
    );
    const uniqueRecords = combinedEntries.map((e) => e.record);

    return {
      uniqueRecords,
      stats: {
        totalInput: records.length,
        uniqueCount: uniqueRecords.length,
        duplicateCount: records.length - uniqueRecords.length,
        emptyKeyCount,
        strategy: options.strategy,
        conflictResolution: options.conflictResolution,
      },
    };
  }
}
