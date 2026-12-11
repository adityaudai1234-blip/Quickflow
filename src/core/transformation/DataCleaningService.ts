import { parseFieldList } from '../extraction/DuplicateDetectionService';
import {
  CleanTextConfig,
  NormalizeDataConfig,
  RemoveEmptyRecordsConfig,
  RemoveEmptyValuesConfig,
} from '../workflow/schema';
import {
  cloneSafeData,
  compileSafeRegex,
  DataTransformationError,
  decodeSafeHtmlEntities,
  FORBIDDEN_PATH_KEYS,
  MAX_TRANSFORMATION_RECORDS,
  readSafePath,
  safeResolveUrl,
  stripHtmlTagsSafe,
  throwIfAborted,
  writeSafePath,
} from './SafePathAndRegex';

export interface TransformationStats {
  inputCount: number;
  outputCount: number;
  modifiedCount: number;
  removedCount: number;
}

export interface TransformationServiceResult<T = unknown> {
  data: T;
  stats: TransformationStats;
  summary: string;
}

function toTitleCase(input: string): string {
  return input.replace(/\S+/g, (word) =>
    word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
  );
}

export function cleanSingleString(raw: string, cfg: CleanTextConfig): string {
  let value = raw;

  if (cfg.stripHtmlTags) {
    value = stripHtmlTagsSafe(value);
  }
  if (cfg.decodeHtmlEntities) {
    value = decodeSafeHtmlEntities(value);
  }
  if (cfg.unicodeNormalize && cfg.unicodeNormalize !== 'none') {
    value = value.normalize(cfg.unicodeNormalize);
  }
  if (cfg.stripMode === 'regex' && cfg.stripPattern) {
    const rx = compileSafeRegex(cfg.stripPattern, 'g');
    value = value.replace(rx, '');
  } else if (cfg.stripMode === 'characters' && cfg.stripCharacters) {
    const chars = new Set(Array.from(cfg.stripCharacters));
    value = Array.from(value)
      .filter((ch) => !chars.has(ch))
      .join('');
  }
  if (cfg.removeLineBreaks) {
    value = value.replace(/[\r\n]+/g, ' ');
  }
  if (cfg.collapseSpaces) {
    value = cfg.removeLineBreaks
      ? value.replace(/\s+/g, ' ')
      : value.replace(/[^\S\r\n]+/g, ' ');
  }
  if (cfg.trimWhitespace) {
    value = value.trim();
  }
  if (cfg.caseTransform === 'lowercase') {
    value = value.toLowerCase();
  } else if (cfg.caseTransform === 'uppercase') {
    value = value.toUpperCase();
  } else if (cfg.caseTransform === 'titlecase') {
    value = toTitleCase(value);
  }

  return value;
}

export class DataCleaningService {
  cleanText(
    input: unknown,
    cfg: CleanTextConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const fields = parseFieldList(cfg.targetFields);
    let modifiedCount = 0;

    const cleanValue = (val: unknown): unknown => {
      if (typeof val === 'string') {
        const cleaned = cleanSingleString(val, cfg);
        if (cleaned !== val) modifiedCount++;
        return cleaned;
      }
      return val;
    };

    const cleanRecord = (record: unknown): unknown => {
      if (typeof record === 'string') return cleanValue(record);
      if (record === null || typeof record !== 'object' || Array.isArray(record)) {
        return record;
      }
      let nextRec = cloneSafeData(record as Record<string, unknown>);
      if (fields.length > 0) {
        for (const path of fields) {
          const cur = readSafePath(nextRec, path);
          if (typeof cur === 'string') {
            nextRec = writeSafePath(nextRec, path, cleanValue(cur), { overwrite: true });
          } else if (Array.isArray(cur)) {
            nextRec = writeSafePath(
              nextRec,
              path,
              cur.map((entry) => (typeof entry === 'string' ? cleanValue(entry) : entry)),
              { overwrite: true }
            );
          }
        }
        return nextRec;
      }

      const walkObj = (obj: Record<string, unknown>): Record<string, unknown> => {
        const out: Record<string, unknown> = {};
        for (const key of Object.keys(obj)) {
          if (FORBIDDEN_PATH_KEYS.has(key)) continue;
          const v = obj[key];
          if (typeof v === 'string') {
            out[key] = cleanValue(v);
          } else if (Array.isArray(v)) {
            out[key] = v.map((item) =>
              typeof item === 'string'
                ? cleanValue(item)
                : item && typeof item === 'object' && !Array.isArray(item)
                ? walkObj(item as Record<string, unknown>)
                : item
            );
          } else if (v && typeof v === 'object') {
            out[key] = walkObj(v as Record<string, unknown>);
          } else {
            out[key] = v;
          }
        }
        return out;
      };

      return walkObj(nextRec);
    };

    if (typeof input === 'string') {
      const cleaned = cleanValue(input);
      return {
        data: cleaned,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: modifiedCount > 0 ? 'Cleaned text string' : 'Text unchanged',
      };
    }

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((item, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return cleanRecord(item);
      });
      return {
        data: out,
        stats: { inputCount: input.length, outputCount: out.length, modifiedCount, removedCount: 0 },
        summary: `Cleaned text across ${out.length} item(s) (${modifiedCount} field modification${modifiedCount === 1 ? '' : 's'})`,
      };
    }

    if (input && typeof input === 'object') {
      const out = cleanRecord(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Cleaned object fields (${modifiedCount} modification${modifiedCount === 1 ? '' : 's'})`,
      };
    }

    throw new DataTransformationError(
      'INVALID_INPUT_TYPE',
      'Clean Text expects a string, object, or array of strings/records.'
    );
  }

  private isValueConsideredEmpty(
    val: unknown,
    opts: {
      removeNull: boolean;
      removeUndefined: boolean;
      removeEmptyStrings: boolean;
      removeWhitespaceStrings: boolean;
      removeEmptyArrays: boolean;
      removeEmptyObjects: boolean;
      preserveZero: boolean;
      preserveFalse: boolean;
    }
  ): boolean {
    if (val === 0) return !opts.preserveZero;
    if (val === false) return !opts.preserveFalse;
    if (val === null) return opts.removeNull;
    if (val === undefined) return opts.removeUndefined;
    if (typeof val === 'string') {
      if (val === '') return opts.removeEmptyStrings;
      if (val.trim() === '') return opts.removeWhitespaceStrings;
      return false;
    }
    if (Array.isArray(val)) {
      return opts.removeEmptyArrays && val.length === 0;
    }
    if (typeof val === 'object') {
      return opts.removeEmptyObjects && Object.keys(val as Record<string, unknown>).length === 0;
    }
    return false;
  }

  removeEmptyValues(
    input: unknown,
    cfg: RemoveEmptyValuesConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const targetFields = new Set(parseFieldList(cfg.targetFields));
    const opts = {
      removeNull: cfg.removeNull !== false,
      removeUndefined: cfg.removeUndefined !== false,
      removeEmptyStrings: cfg.removeEmptyStrings !== false,
      removeWhitespaceStrings: cfg.removeWhitespaceStrings !== false,
      removeEmptyArrays: Boolean(cfg.removeEmptyArrays),
      removeEmptyObjects: Boolean(cfg.removeEmptyObjects),
      preserveZero: cfg.preserveZero !== false,
      preserveFalse: cfg.preserveFalse !== false,
    };

    let removedCount = 0;

    const cleanObj = (obj: Record<string, unknown>, depth = 0): Record<string, unknown> => {
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(obj)) {
        if (FORBIDDEN_PATH_KEYS.has(key)) continue;
        let val = obj[key];
        const enforceTargetFilter = targetFields.size === 0 || targetFields.has(key);

        if (cfg.recursive !== false && depth < 12) {
          if (Array.isArray(val)) {
            val = val
              .map((item) =>
                item && typeof item === 'object' && !Array.isArray(item)
                  ? cleanObj(item as Record<string, unknown>, depth + 1)
                  : item
              )
              .filter((item) => {
                if (enforceTargetFilter && this.isValueConsideredEmpty(item, opts)) {
                  removedCount++;
                  return false;
                }
                return true;
              });
          } else if (val && typeof val === 'object' && !(val instanceof Date)) {
            val = cleanObj(val as Record<string, unknown>, depth + 1);
          }
        }

        if (enforceTargetFilter && this.isValueConsideredEmpty(val, opts)) {
          removedCount++;
          continue;
        }
        out[key] = val;
      }
      return out;
    };

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out: unknown[] = [];
      for (let i = 0; i < input.length; i++) {
        if (i % 500 === 0) throwIfAborted(signal);
        const item = input[i];
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          out.push(cleanObj(item as Record<string, unknown>));
        } else if (this.isValueConsideredEmpty(item, opts)) {
          removedCount++;
        } else {
          out.push(item);
        }
      }
      return {
        data: out,
        stats: {
          inputCount: input.length,
          outputCount: out.length,
          modifiedCount: removedCount > 0 ? out.length : 0,
          removedCount,
        },
        summary: `Removed ${removedCount} empty value(s) from ${input.length} item(s)`,
      };
    }

    if (input && typeof input === 'object') {
      const cleaned = cleanObj(cloneSafeData(input as Record<string, unknown>));
      return {
        data: cleaned,
        stats: { inputCount: 1, outputCount: 1, modifiedCount: removedCount > 0 ? 1 : 0, removedCount },
        summary: `Removed ${removedCount} empty property value(s)`,
      };
    }

    throw new DataTransformationError(
      'INVALID_INPUT_TYPE',
      'Remove Empty Values expects an array or object.'
    );
  }

  removeEmptyRecords(
    input: unknown,
    cfg: RemoveEmptyRecordsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult<unknown[]> {
    throwIfAborted(signal);
    if (!Array.isArray(input)) {
      throw new DataTransformationError(
        'INVALID_INPUT_TYPE',
        'Remove Empty Records expects an array input.'
      );
    }
    if (input.length > MAX_TRANSFORMATION_RECORDS) {
      throw new DataTransformationError(
        'OUTPUT_LIMIT_EXCEEDED',
        `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
      );
    }

    const requiredFields = parseFieldList(cfg.requiredFields);
    const opts = {
      removeNull: true,
      removeUndefined: true,
      removeEmptyStrings: true,
      removeWhitespaceStrings: true,
      removeEmptyArrays: true,
      removeEmptyObjects: true,
      preserveZero: cfg.preserveZero !== false,
      preserveFalse: cfg.preserveFalse !== false,
    };

    const kept: unknown[] = [];
    let removedCount = 0;

    for (let i = 0; i < input.length; i++) {
      if (i % 500 === 0) throwIfAborted(signal);
      const record = input[i];

      if (record === null || record === undefined) {
        removedCount++;
        continue;
      }

      if (typeof record !== 'object' || Array.isArray(record)) {
        if (this.isValueConsideredEmpty(record, opts)) {
          removedCount++;
        } else {
          kept.push(record);
        }
        continue;
      }

      const obj = record as Record<string, unknown>;
      if (cfg.checkMode === 'any_required_empty' && requiredFields.length > 0) {
        const missingRequired = requiredFields.some((fieldPath) =>
          this.isValueConsideredEmpty(readSafePath(obj, fieldPath), opts)
        );
        if (missingRequired) {
          removedCount++;
        } else {
          kept.push(cloneSafeData(obj));
        }
      } else {
        const keys = Object.keys(obj).filter((k) => !FORBIDDEN_PATH_KEYS.has(k));
        if (keys.length === 0) {
          removedCount++;
          continue;
        }
        const allEmpty = keys.every((k) => this.isValueConsideredEmpty(obj[k], opts));
        if (allEmpty) {
          removedCount++;
        } else {
          kept.push(cloneSafeData(obj));
        }
      }
    }

    return {
      data: kept,
      stats: {
        inputCount: input.length,
        outputCount: kept.length,
        modifiedCount: 0,
        removedCount,
      },
      summary: `Kept ${kept.length} record(s), removed ${removedCount} empty record(s)`,
    };
  }

  normalizeData(
    input: unknown,
    cfg: NormalizeDataConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const targetFields = new Set(parseFieldList(cfg.targetFields));
    let modifiedCount = 0;

    const normalizeValue = (val: unknown, key?: string): unknown => {
      if (targetFields.size > 0 && key && !targetFields.has(key)) {
        return val;
      }
      if (typeof val === 'string') {
        let next: unknown = val;
        if (cfg.normalizeStrings !== false) {
          let s = val.replace(/\s+/g, ' ').trim();
          if (cfg.unicodeForm && cfg.unicodeForm !== 'none') {
            s = s.normalize(cfg.unicodeForm);
          }
          next = s;
        }

        if (cfg.normalizeUrls && typeof next === 'string' && /^(https?:\/\/|\/)/i.test(next)) {
          try {
            const resolved = safeResolveUrl(next, cfg.baseUrl || undefined);
            if (resolved) next = resolved;
          } catch {
            // Preserve invalid URL as normalized string unless invalid scheme caught cleanly
          }
        }

        if (cfg.normalizeBooleans && typeof next === 'string') {
          const lower = next.trim().toLowerCase();
          if (['true', 'yes', 'on'].includes(lower)) next = true;
          else if (['false', 'no', 'off'].includes(lower)) next = false;
        }

        if (cfg.normalizeNumbers && typeof next === 'string') {
          const cleanedNum = next.replace(/[\s,]+/g, '').replace(/^[$€£¥]/, '');
          if (/^-?\d+(\.\d+)?$/.test(cleanedNum)) {
            const parsed = Number(cleanedNum);
            if (Number.isFinite(parsed)) next = parsed;
          }
        }

        if (cfg.normalizeDates && typeof next === 'string' && next.trim()) {
          if (/^\d{4}-\d{2}-\d{2}(?:[T\s]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/.test(next.trim())) {
            const d = new Date(next.trim());
            if (!Number.isNaN(d.getTime())) {
              if (cfg.dateOutputFormat === 'date_only') {
                next = d.toISOString().slice(0, 10);
              } else if (cfg.dateOutputFormat === 'timestamp_ms') {
                next = d.getTime();
              } else {
                next = d.toISOString();
              }
            }
          }
        }

        if (next !== val) modifiedCount++;
        return next;
      }
      return val;
    };

    const normalizeRecord = (rec: unknown): unknown => {
      if (typeof rec === 'string') return normalizeValue(rec);
      if (rec === null || typeof rec !== 'object' || Array.isArray(rec)) {
        return rec;
      }
      const obj = rec as Record<string, unknown>;
      const out: Record<string, unknown> = {};
      for (const rawKey of Object.keys(obj)) {
        if (FORBIDDEN_PATH_KEYS.has(rawKey)) continue;
        const cleanKey = cfg.trimFieldNames !== false ? rawKey.trim() : rawKey;
        if (!cleanKey || FORBIDDEN_PATH_KEYS.has(cleanKey)) continue;
        if (cleanKey !== rawKey) modifiedCount++;
        const rawVal = obj[rawKey];
        if (rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal) && !(rawVal instanceof Date)) {
          out[cleanKey] = normalizeRecord(rawVal);
        } else {
          out[cleanKey] = normalizeValue(rawVal, cleanKey);
        }
      }
      return out;
    };

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((item, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return normalizeRecord(item);
      });
      return {
        data: out,
        stats: {
          inputCount: input.length,
          outputCount: out.length,
          modifiedCount,
          removedCount: 0,
        },
        summary: `Normalized ${out.length} record(s) (${modifiedCount} value update${modifiedCount === 1 ? '' : 's'})`,
      };
    }

    if (input && typeof input === 'object') {
      const out = normalizeRecord(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Normalized object (${modifiedCount} update${modifiedCount === 1 ? '' : 's'})`,
      };
    }

    if (typeof input === 'string') {
      const out = normalizeValue(input);
      return {
        data: out,
        stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
        summary: `Normalized value`,
      };
    }

    throw new DataTransformationError(
      'INVALID_INPUT_TYPE',
      'Normalize Data expects an array, object, or string.'
    );
  }
}

export const dataCleaningService = new DataCleaningService();
