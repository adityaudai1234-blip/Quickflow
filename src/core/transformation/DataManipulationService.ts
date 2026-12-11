import { parseFieldList } from '../extraction/DuplicateDetectionService';
import {
  AggregateDataConfig,
  AggregationOperation,
  FilterRecordGroup,
  FilterRecordRule,
  FilterRecordsConfig,
  GroupRecordsConfig,
  MergeObjectsConfig,
  RenameFieldsConfig,
  SelectFieldsConfig,
  SortRecordsConfig,
  SplitDataConfig,
} from '../workflow/schema';
import { TransformationServiceResult } from './DataCleaningService';
import {
  cloneSafeData,
  compileSafeRegex,
  DataTransformationError,
  deleteSafePath,
  FORBIDDEN_PATH_KEYS,
  hasSafePath,
  MAX_TRANSFORMATION_RECORDS,
  readSafePath,
  throwIfAborted,
  writeSafePath,
} from './SafePathAndRegex';

function parseComparableNumber(val: unknown): number | null {
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val !== 'string') return null;
  const cleaned = val.trim().replace(/,/g, '').replace(/^[$€£¥]/, '');
  if (!cleaned || !/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function parseComparableDate(val: unknown): number | null {
  if (val instanceof Date) {
    const t = val.getTime();
    return Number.isNaN(t) ? null : t;
  }
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  // Require ISO-like YYYY-MM-DD or explicit month name to avoid guessing DD/MM vs MM/DD
  if (
    !/^\d{4}-\d{2}-\d{2}/.test(trimmed) &&
    !/^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{4}/.test(trimmed)
  ) {
    return null;
  }
  const ts = Date.parse(trimmed);
  return Number.isNaN(ts) ? null : ts;
}

function isEmptyForFilter(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'string') return val.trim() === '';
  if (Array.isArray(val)) return val.length === 0;
  if (typeof val === 'object') return Object.keys(val as Record<string, unknown>).length === 0;
  return false;
}

function evaluateFilterRule(
  record: unknown,
  rule: FilterRecordRule,
  defaultCaseSensitive: boolean
): boolean {
  const actual =
    record && typeof record === 'object'
      ? readSafePath(record, rule.field)
      : rule.field === '.' || rule.field === 'value'
      ? record
      : undefined;

  const caseSensitive = rule.caseSensitive ?? defaultCaseSensitive;
  const op = rule.operator;
  const targetStr = String(rule.value ?? '');

  switch (op) {
    case 'is_empty':
      return isEmptyForFilter(actual);
    case 'is_not_empty':
      return !isEmptyForFilter(actual);
    case 'is_true':
      return actual === true || String(actual).trim().toLowerCase() === 'true';
    case 'is_false':
      return actual === false || String(actual).trim().toLowerCase() === 'false';
    case 'equals':
    case 'not_equals': {
      const aNum = parseComparableNumber(actual);
      const bNum = parseComparableNumber(targetStr);
      let eq: boolean;
      if (aNum !== null && bNum !== null) {
        eq = aNum === bNum;
      } else {
        const aStr = actual === null || actual === undefined ? '' : String(actual);
        eq = caseSensitive ? aStr === targetStr : aStr.toLowerCase() === targetStr.toLowerCase();
      }
      return op === 'equals' ? eq : !eq;
    }
    case 'contains':
    case 'not_contains': {
      const aStr = actual === null || actual === undefined ? '' : String(actual);
      const match = caseSensitive
        ? aStr.includes(targetStr)
        : aStr.toLowerCase().includes(targetStr.toLowerCase());
      return op === 'contains' ? match : !match;
    }
    case 'starts_with': {
      const aStr = actual === null || actual === undefined ? '' : String(actual);
      return caseSensitive
        ? aStr.startsWith(targetStr)
        : aStr.toLowerCase().startsWith(targetStr.toLowerCase());
    }
    case 'ends_with': {
      const aStr = actual === null || actual === undefined ? '' : String(actual);
      return caseSensitive
        ? aStr.endsWith(targetStr)
        : aStr.toLowerCase().endsWith(targetStr.toLowerCase());
    }
    case 'greater_than':
    case 'greater_than_or_equal':
    case 'less_than':
    case 'less_than_or_equal': {
      const aNum = parseComparableNumber(actual);
      const bNum = parseComparableNumber(targetStr);
      if (aNum !== null && bNum !== null) {
        if (op === 'greater_than') return aNum > bNum;
        if (op === 'greater_than_or_equal') return aNum >= bNum;
        if (op === 'less_than') return aNum < bNum;
        return aNum <= bNum;
      }
      const aDate = parseComparableDate(actual);
      const bDate = parseComparableDate(targetStr);
      if (aDate !== null && bDate !== null) {
        if (op === 'greater_than') return aDate > bDate;
        if (op === 'greater_than_or_equal') return aDate >= bDate;
        if (op === 'less_than') return aDate < bDate;
        return aDate <= bDate;
      }
      return false;
    }
    case 'matches_regex': {
      const rx = compileSafeRegex(targetStr, caseSensitive ? '' : 'i');
      const aStr = actual === null || actual === undefined ? '' : String(actual);
      return rx.test(aStr);
    }
    default:
      return false;
  }
}

function deepMergeObjects(
  base: Record<string, unknown>,
  incoming: Record<string, unknown>,
  arrayPolicy: 'replace' | 'concat' | 'unique',
  conflictStrategy: 'keep_first' | 'keep_last' | 'prefer_non_empty' | 'error'
): Record<string, unknown> {
  const result = cloneSafeData(base);
  for (const key of Object.keys(incoming)) {
    if (FORBIDDEN_PATH_KEYS.has(key)) continue;
    const inVal = cloneSafeData(incoming[key]);
    if (!Object.prototype.hasOwnProperty.call(result, key)) {
      result[key] = inVal;
      continue;
    }

    const curVal = result[key];
    if (
      curVal &&
      inVal &&
      typeof curVal === 'object' &&
      typeof inVal === 'object' &&
      !Array.isArray(curVal) &&
      !Array.isArray(inVal)
    ) {
      result[key] = deepMergeObjects(
        curVal as Record<string, unknown>,
        inVal as Record<string, unknown>,
        arrayPolicy,
        conflictStrategy
      );
      continue;
    }

    if (Array.isArray(curVal) && Array.isArray(inVal)) {
      if (arrayPolicy === 'concat') {
        result[key] = [...curVal, ...inVal];
      } else if (arrayPolicy === 'unique') {
        const seen = new Set<string>();
        const merged: unknown[] = [];
        for (const item of [...curVal, ...inVal]) {
          const sig = typeof item === 'object' && item !== null ? JSON.stringify(item) : `${typeof item}:${String(item)}`;
          if (!seen.has(sig)) {
            seen.add(sig);
            merged.push(item);
          }
        }
        result[key] = merged;
      } else {
        result[key] = conflictStrategy === 'keep_first' ? curVal : inVal;
      }
      continue;
    }

    if (conflictStrategy === 'error') {
      if (curVal !== inVal) {
        throw new DataTransformationError(
          'DATA_CONFLICT',
          `Merge conflict on field "${key}" while conflictStrategy is "error".`
        );
      }
    } else if (conflictStrategy === 'keep_first') {
      result[key] = curVal;
    } else if (conflictStrategy === 'prefer_non_empty') {
      result[key] = isEmptyForFilter(curVal) && !isEmptyForFilter(inVal) ? inVal : curVal;
    } else {
      result[key] = inVal;
    }
  }
  return result;
}

export class DataManipulationService {
  filterRecords(
    input: unknown,
    cfg: FilterRecordsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult<unknown[]> {
    throwIfAborted(signal);
    if (!Array.isArray(input)) {
      throw new DataTransformationError(
        'INVALID_INPUT_TYPE',
        'Filter Records expects an array input.'
      );
    }
    if (input.length > MAX_TRANSFORMATION_RECORDS) {
      throw new DataTransformationError(
        'OUTPUT_LIMIT_EXCEEDED',
        `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
      );
    }

    const hasGroups = Array.isArray(cfg.groups) && cfg.groups.length > 0;
    const defaultCase = Boolean(cfg.caseSensitive);

    // Pre-validate any regex rules upfront
    const allRules = [
      ...(Array.isArray(cfg.rules) ? cfg.rules : []),
      ...(hasGroups ? cfg.groups!.flatMap((g) => g.rules || []) : []),
    ];
    for (const r of allRules) {
      if (r.operator === 'matches_regex') {
        compileSafeRegex(String(r.value ?? ''), (r.caseSensitive ?? defaultCase) ? '' : 'i');
      }
    }

    const evaluateGroup = (rec: unknown, group: FilterRecordGroup): boolean => {
      const rules = group.rules || [];
      if (rules.length === 0) return true;
      return group.logicOperator === 'OR'
        ? rules.some((r) => evaluateFilterRule(rec, r, defaultCase))
        : rules.every((r) => evaluateFilterRule(rec, r, defaultCase));
    };

    const out: unknown[] = [];
    for (let i = 0; i < input.length; i++) {
      if (i % 500 === 0) throwIfAborted(signal);
      const rec = input[i];
      let matched = true;
      if (hasGroups) {
        const groups = cfg.groups!;
        matched =
          cfg.groupLogicOperator === 'OR'
            ? groups.some((g) => evaluateGroup(rec, g))
            : groups.every((g) => evaluateGroup(rec, g));
      } else if (Array.isArray(cfg.rules) && cfg.rules.length > 0) {
        matched =
          cfg.logicOperator === 'OR'
            ? cfg.rules.some((r) => evaluateFilterRule(rec, r, defaultCase))
            : cfg.rules.every((r) => evaluateFilterRule(rec, r, defaultCase));
      }
      if (matched) {
        out.push(cloneSafeData(rec));
      }
    }

    const removed = input.length - out.length;
    return {
      data: out,
      stats: {
        inputCount: input.length,
        outputCount: out.length,
        modifiedCount: 0,
        removedCount: removed,
      },
      summary: `Matched ${out.length} of ${input.length} record(s)`,
    };
  }

  sortRecords(
    input: unknown,
    cfg: SortRecordsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult<unknown[]> {
    throwIfAborted(signal);
    if (!Array.isArray(input)) {
      throw new DataTransformationError(
        'INVALID_INPUT_TYPE',
        'Sort Records expects an array input.'
      );
    }
    if (input.length > MAX_TRANSFORMATION_RECORDS) {
      throw new DataTransformationError(
        'OUTPUT_LIMIT_EXCEEDED',
        `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
      );
    }

    const rules = cfg.sortRules || [];
    const clonedWithIdx = input.map((item, idx) => ({ item: cloneSafeData(item), idx }));

    const collatorCache = new Map<string, Intl.Collator>();
    const getCollator = (caseInsensitive: boolean): Intl.Collator => {
      const k = caseInsensitive ? 'ci' : 'cs';
      let col = collatorCache.get(k);
      if (!col) {
        col = new Intl.Collator('en-US', {
          sensitivity: caseInsensitive ? 'base' : 'variant',
          numeric: false,
        });
        collatorCache.set(k, col);
      }
      return col;
    };

    clonedWithIdx.sort((aWrap, bWrap) => {
      for (const rule of rules) {
        const aRaw =
          aWrap.item && typeof aWrap.item === 'object'
            ? readSafePath(aWrap.item, rule.field)
            : rule.field === '.' || rule.field === 'value'
            ? aWrap.item
            : undefined;
        const bRaw =
          bWrap.item && typeof bWrap.item === 'object'
            ? readSafePath(bWrap.item, rule.field)
            : rule.field === '.' || rule.field === 'value'
            ? bWrap.item
            : undefined;

        const aMissing = aRaw === null || aRaw === undefined || (typeof aRaw === 'string' && aRaw.trim() === '');
        const bMissing = bRaw === null || bRaw === undefined || (typeof bRaw === 'string' && bRaw.trim() === '');

        if (aMissing && bMissing) continue;
        const missingPos = rule.missingPosition || 'last';
        if (aMissing) return missingPos === 'first' ? -1 : 1;
        if (bMissing) return missingPos === 'first' ? 1 : -1;

        let cmp = 0;
        if (rule.dataType === 'number') {
          const an = parseComparableNumber(aRaw);
          const bn = parseComparableNumber(bRaw);
          if (an !== null && bn !== null) cmp = an - bn;
          else if (an !== null) cmp = -1;
          else if (bn !== null) cmp = 1;
          else cmp = String(aRaw).localeCompare(String(bRaw));
        } else if (rule.dataType === 'date') {
          const ad = parseComparableDate(aRaw);
          const bd = parseComparableDate(bRaw);
          if (ad !== null && bd !== null) cmp = ad - bd;
          else if (ad !== null) cmp = -1;
          else if (bd !== null) cmp = 1;
          else cmp = String(aRaw).localeCompare(String(bRaw));
        } else if (rule.dataType === 'auto') {
          const an = parseComparableNumber(aRaw);
          const bn = parseComparableNumber(bRaw);
          if (an !== null && bn !== null) {
            cmp = an - bn;
          } else {
            const ad = parseComparableDate(aRaw);
            const bd = parseComparableDate(bRaw);
            if (ad !== null && bd !== null) {
              cmp = ad - bd;
            } else {
              cmp = getCollator(rule.caseInsensitive !== false).compare(String(aRaw), String(bRaw));
            }
          }
        } else {
          cmp = getCollator(rule.caseInsensitive !== false).compare(String(aRaw), String(bRaw));
        }

        if (cmp !== 0) {
          return rule.direction === 'desc' ? -cmp : cmp;
        }
      }
      return aWrap.idx - bWrap.idx; // Stable tie-breaker
    });

    const out = clonedWithIdx.map((w) => w.item);
    return {
      data: out,
      stats: { inputCount: input.length, outputCount: out.length, modifiedCount: out.length, removedCount: 0 },
      summary: `Sorted ${out.length} record(s)`,
    };
  }

  selectFields(
    input: unknown,
    cfg: SelectFieldsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const rules = cfg.fields || [];

    const projectRecord = (record: unknown): Record<string, unknown> => {
      if (!record || typeof record !== 'object' || Array.isArray(record)) {
        throw new DataTransformationError(
          'INVALID_INPUT_TYPE',
          'Select Fields requires object records.'
        );
      }
      let out: Record<string, unknown> = {};
      for (const f of rules) {
        const src = f.sourceField.trim();
        const exists = hasSafePath(record, src);
        const val = exists ? cloneSafeData(readSafePath(record, src)) : undefined;

        const targetPath = f.alias?.trim()
          ? f.alias.trim()
          : cfg.preserveNestedStructure
          ? src
          : src.split('.').pop() || src;

        if (!exists) {
          if (cfg.missingFieldBehavior === 'error') {
            throw new DataTransformationError(
              'INVALID_FIELD_MAPPING',
              `Required source field "${src}" is missing from record.`
            );
          }
          if (cfg.missingFieldBehavior === 'null') {
            out = writeSafePath(out, targetPath, null, { overwrite: false });
          } else if (cfg.missingFieldBehavior === 'empty_string') {
            out = writeSafePath(out, targetPath, '', { overwrite: false });
          }
          continue;
        }

        out = writeSafePath(out, targetPath, val, { overwrite: false });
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
      const out = input.map((rec, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return projectRecord(rec);
      });
      return {
        data: out,
        stats: { inputCount: input.length, outputCount: out.length, modifiedCount: out.length, removedCount: 0 },
        summary: `Selected ${rules.length} field(s) across ${out.length} record(s)`,
      };
    }

    const projected = projectRecord(input);
    return {
      data: projected,
      stats: { inputCount: 1, outputCount: 1, modifiedCount: 1, removedCount: 0 },
      summary: `Selected ${rules.length} field(s) from object`,
    };
  }

  renameFields(
    input: unknown,
    cfg: RenameFieldsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    const mappings = cfg.mappings || [];
    let modifiedCount = 0;

    const renameInObj = (obj: unknown): Record<string, unknown> => {
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        throw new DataTransformationError(
          'INVALID_INPUT_TYPE',
          'Rename Fields requires an object or array of object records.'
        );
      }
      let next = cloneSafeData(obj as Record<string, unknown>);
      for (const m of mappings) {
        const fromPath = m.from.trim();
        const toPath = m.to.trim();
        if (fromPath === toPath || !hasSafePath(next, fromPath)) continue;

        const targetExists = hasSafePath(next, toPath);
        if (targetExists) {
          if (cfg.conflictPolicy === 'error') {
            throw new DataTransformationError(
              'DUPLICATE_OUTPUT_FIELD',
              `Cannot rename "${fromPath}" to "${toPath}": target field already exists.`
            );
          }
          if (cfg.conflictPolicy === 'skip') {
            continue;
          }
        }

        const val = readSafePath(next, fromPath);
        next = deleteSafePath(next, fromPath);
        next = writeSafePath(next, toPath, val, { overwrite: true });
        modifiedCount++;
      }
      return next;
    };

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const out = input.map((rec, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return renameInObj(rec);
      });
      return {
        data: out,
        stats: { inputCount: input.length, outputCount: out.length, modifiedCount, removedCount: 0 },
        summary: `Renamed fields across ${out.length} record(s)`,
      };
    }

    const out = renameInObj(input);
    return {
      data: out,
      stats: { inputCount: 1, outputCount: 1, modifiedCount, removedCount: 0 },
      summary: `Renamed fields on object`,
    };
  }

  mergeObjects(
    inputs: unknown[],
    cfg: MergeObjectsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    if (inputs.length < 2) {
      throw new DataTransformationError(
        'INVALID_INPUT_TYPE',
        'Merge Objects requires at least two resolved source variables.'
      );
    }

    const selected = new Set(parseFieldList(cfg.selectedFields));
    const filterSelected = (obj: Record<string, unknown>): Record<string, unknown> => {
      if (selected.size === 0) return cloneSafeData(obj);
      const out: Record<string, unknown> = {};
      for (const k of selected) {
        if (!FORBIDDEN_PATH_KEYS.has(k) && Object.prototype.hasOwnProperty.call(obj, k)) {
          out[k] = cloneSafeData(obj[k]);
        }
      }
      return out;
    };

    if (cfg.mergeMode === 'append_arrays') {
      const combined: unknown[] = [];
      for (const src of inputs) {
        throwIfAborted(signal);
        if (Array.isArray(src)) combined.push(...cloneSafeData(src));
        else if (src !== undefined && src !== null) combined.push(cloneSafeData(src));
      }
      return {
        data: combined,
        stats: { inputCount: inputs.length, outputCount: combined.length, modifiedCount: combined.length, removedCount: 0 },
        summary: `Combined ${inputs.length} source(s) into ${combined.length} items`,
      };
    }

    if (cfg.mergeMode === 'records_by_key') {
      const matchKey = (cfg.matchKey || '').trim();
      if (!matchKey) {
        throw new DataTransformationError(
          'INVALID_FIELD_MAPPING',
          'Match key field is required for records_by_key merge.'
        );
      }

      const keyedMap = new Map<string, Record<string, unknown>>();
      const order: string[] = [];
      let totalIn = 0;

      for (const src of inputs) {
        const list = Array.isArray(src) ? src : src && typeof src === 'object' ? [src] : [];
        for (const rec of list) {
          throwIfAborted(signal);
          totalIn++;
          if (!rec || typeof rec !== 'object' || Array.isArray(rec)) {
            throw new DataTransformationError(
              'INVALID_INPUT_TYPE',
              'records_by_key merge expects object records.'
            );
          }
          const keyVal = readSafePath(rec, matchKey);
          if (keyVal === null || keyVal === undefined || String(keyVal).trim() === '') {
            continue;
          }
          const normKey = String(keyVal);
          const candidate = filterSelected(rec as Record<string, unknown>);
          if (!keyedMap.has(normKey)) {
            keyedMap.set(normKey, candidate);
            order.push(normKey);
          } else {
            keyedMap.set(
              normKey,
              deepMergeObjects(
                keyedMap.get(normKey)!,
                candidate,
                cfg.arrayMergePolicy || 'concat',
                cfg.conflictStrategy || 'keep_last'
              )
            );
          }
        }
      }

      const merged = order.map((k) => keyedMap.get(k)!);
      return {
        data: merged,
        stats: {
          inputCount: totalIn,
          outputCount: merged.length,
          modifiedCount: merged.length,
          removedCount: Math.max(0, totalIn - merged.length),
        },
        summary: `Merged ${totalIn} record(s) into ${merged.length} keyed record(s)`,
      };
    }

    // deep_object or shallow_object
    let acc: Record<string, unknown> = {};
    for (const src of inputs) {
      throwIfAborted(signal);
      if (src === null || typeof src !== 'object' || Array.isArray(src)) {
        throw new DataTransformationError(
          'INVALID_INPUT_TYPE',
          `Merge mode "${cfg.mergeMode}" requires object inputs.`
        );
      }
      const next = filterSelected(src as Record<string, unknown>);
      if (cfg.mergeMode === 'shallow_object') {
        for (const k of Object.keys(next)) {
          if (FORBIDDEN_PATH_KEYS.has(k)) continue;
          if (!Object.prototype.hasOwnProperty.call(acc, k)) {
            acc[k] = next[k];
          } else if (cfg.conflictStrategy === 'error' && acc[k] !== next[k]) {
            throw new DataTransformationError(
              'DATA_CONFLICT',
              `Shallow merge conflict on field "${k}".`
            );
          } else if (cfg.conflictStrategy === 'keep_first') {
            // retain existing
          } else if (cfg.conflictStrategy === 'prefer_non_empty') {
            if (isEmptyForFilter(acc[k]) && !isEmptyForFilter(next[k])) {
              acc[k] = next[k];
            }
          } else {
            acc[k] = next[k];
          }
        }
      } else {
        acc = deepMergeObjects(
          acc,
          next,
          cfg.arrayMergePolicy || 'concat',
          cfg.conflictStrategy || 'keep_last'
        );
      }
    }

    return {
      data: acc,
      stats: { inputCount: inputs.length, outputCount: 1, modifiedCount: 1, removedCount: 0 },
      summary: `Merged ${inputs.length} objects via ${cfg.mergeMode}`,
    };
  }

  splitData(
    input: unknown,
    cfg: SplitDataConfig,
    signal?: AbortSignal
  ): TransformationServiceResult {
    throwIfAborted(signal);
    if (!Array.isArray(input)) {
      throw new DataTransformationError(
        'INVALID_INPUT_TYPE',
        'Split Data expects an array input.'
      );
    }
    if (input.length > MAX_TRANSFORMATION_RECORDS) {
      throw new DataTransformationError(
        'OUTPUT_LIMIT_EXCEEDED',
        `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
      );
    }

    if (cfg.splitMode === 'by_field') {
      const field = (cfg.splitField || '').trim();
      if (!field) {
        throw new DataTransformationError(
          'INVALID_FIELD_MAPPING',
          'Split field path is required in by_field mode.'
        );
      }
      const buckets: Record<string, unknown[]> = Object.create(null);
      for (let i = 0; i < input.length; i++) {
        if (i % 500 === 0) throwIfAborted(signal);
        const item = input[i];
        const raw = item && typeof item === 'object' ? readSafePath(item, field) : undefined;
        let bucketKey =
          raw === null || raw === undefined || String(raw).trim() === ''
            ? cfg.emptyFieldGroupName || 'Uncategorized'
            : String(raw);
        if (FORBIDDEN_PATH_KEYS.has(bucketKey)) {
          bucketKey = `group_${bucketKey}`;
        }
        if (!buckets[bucketKey]) buckets[bucketKey] = [];
        buckets[bucketKey].push(cloneSafeData(item));
      }
      const safeOut = { ...buckets };
      const groupCount = Object.keys(safeOut).length;
      return {
        data: safeOut,
        stats: { inputCount: input.length, outputCount: groupCount, modifiedCount: 0, removedCount: 0 },
        summary: `Split ${input.length} item(s) into ${groupCount} field group(s)`,
      };
    }

    if (cfg.splitMode === 'group_count') {
      const totalGroups = Math.max(1, Math.floor(cfg.groupCount || 2));
      const groups: unknown[][] = [];
      if (input.length === 0) {
        return {
          data: [],
          stats: { inputCount: 0, outputCount: 0, modifiedCount: 0, removedCount: 0 },
          summary: 'Split 0 items into 0 groups',
        };
      }
      const baseSize = Math.floor(input.length / totalGroups);
      let remainder = input.length % totalGroups;
      let cursor = 0;
      for (let g = 0; g < totalGroups && cursor < input.length; g++) {
        const size = baseSize + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder--;
        groups.push(cloneSafeData(input.slice(cursor, cursor + size)));
        cursor += size;
      }
      return {
        data: groups,
        stats: { inputCount: input.length, outputCount: groups.length, modifiedCount: 0, removedCount: 0 },
        summary: `Split ${input.length} item(s) into ${groups.length} group(s)`,
      };
    }

    // fixed_size
    const size = Math.max(1, Math.floor(cfg.chunkSize || 10));
    const chunks: unknown[][] = [];
    for (let i = 0; i < input.length; i += size) {
      throwIfAborted(signal);
      chunks.push(cloneSafeData(input.slice(i, i + size)));
    }
    return {
      data: chunks,
      stats: { inputCount: input.length, outputCount: chunks.length, modifiedCount: 0, removedCount: 0 },
      summary: `Split ${input.length} item(s) into ${chunks.length} chunk(s) of up to ${size}`,
    };
  }

  groupRecords(
    input: unknown,
    cfg: GroupRecordsConfig,
    signal?: AbortSignal
  ): TransformationServiceResult<Record<string, unknown>> {
    throwIfAborted(signal);
    if (!Array.isArray(input)) {
      throw new DataTransformationError(
        'INVALID_INPUT_TYPE',
        'Group Records expects an array input.'
      );
    }
    if (input.length > MAX_TRANSFORMATION_RECORDS) {
      throw new DataTransformationError(
        'OUTPUT_LIMIT_EXCEEDED',
        `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
      );
    }

    const fields = parseFieldList(cfg.groupByFields);
    if (fields.length === 0) {
      throw new DataTransformationError(
        'INVALID_FIELD_MAPPING',
        'Provide at least one grouping field.'
      );
    }

    const missingLabel = cfg.missingValueLabel || 'Missing';
    const sanitizeKey = (val: unknown): string => {
      const s = val === null || val === undefined || String(val).trim() === '' ? missingLabel : String(val).trim();
      return FORBIDDEN_PATH_KEYS.has(s) ? `key_${s}` : s;
    };

    if (cfg.nestedGrouping && fields.length > 1) {
      const root: Record<string, unknown> = {};
      for (let i = 0; i < input.length; i++) {
        if (i % 500 === 0) throwIfAborted(signal);
        const rec = input[i];
        let cursor = root;
        for (let f = 0; f < fields.length; f++) {
          const key = sanitizeKey(
            rec && typeof rec === 'object' ? readSafePath(rec, fields[f]) : undefined
          );
          if (f === fields.length - 1) {
            if (!Array.isArray(cursor[key])) cursor[key] = [];
            (cursor[key] as unknown[]).push(cloneSafeData(rec));
          } else {
            if (!cursor[key] || typeof cursor[key] !== 'object' || Array.isArray(cursor[key])) {
              cursor[key] = {};
            }
            cursor = cursor[key] as Record<string, unknown>;
          }
        }
      }
      return {
        data: root,
        stats: {
          inputCount: input.length,
          outputCount: Object.keys(root).length,
          modifiedCount: 0,
          removedCount: 0,
        },
        summary: `Nested-grouped ${input.length} record(s) across ${fields.length} level(s)`,
      };
    }

    const buckets: Record<string, unknown[]> = {};
    for (let i = 0; i < input.length; i++) {
      if (i % 500 === 0) throwIfAborted(signal);
      const rec = input[i];
      const compositeKey = fields
        .map((fieldPath) =>
          sanitizeKey(rec && typeof rec === 'object' ? readSafePath(rec, fieldPath) : undefined)
        )
        .join(' | ');
      const safeKey = FORBIDDEN_PATH_KEYS.has(compositeKey) ? `key_${compositeKey}` : compositeKey;
      if (!buckets[safeKey]) buckets[safeKey] = [];
      buckets[safeKey].push(cloneSafeData(rec));
    }

    const output: Record<string, unknown> = cfg.includeCounts
      ? Object.fromEntries(
          Object.entries(buckets).map(([k, list]) => [k, { count: list.length, items: list }])
        )
      : buckets;

    const keyCount = Object.keys(output).length;
    return {
      data: output,
      stats: { inputCount: input.length, outputCount: keyCount, modifiedCount: 0, removedCount: 0 },
      summary: `Grouped ${input.length} record(s) into ${keyCount} group(s)`,
    };
  }

  private computeMetric(
    records: unknown[],
    op: AggregationOperation,
    field: string,
    invalidPolicy: 'ignore' | 'fail'
  ): number | null {
    if (op === 'count') {
      if (!field || field === '*' || field === '.') return records.length;
      return records.filter((r) => {
        const val = r && typeof r === 'object' ? readSafePath(r, field) : r;
        return val !== null && val !== undefined && String(val).trim() !== '';
      }).length;
    }

    if (op === 'unique_count') {
      const seen = new Set<string>();
      for (const r of records) {
        const val = r && typeof r === 'object' ? readSafePath(r, field) : r;
        if (val === null || val === undefined) continue;
        seen.add(typeof val === 'object' ? JSON.stringify(val) : String(val));
      }
      return seen.size;
    }

    const nums: number[] = [];
    for (const r of records) {
      const raw = r && typeof r === 'object' ? readSafePath(r, field) : r;
      if (raw === null || raw === undefined || String(raw).trim() === '') {
        if (invalidPolicy === 'fail') {
          throw new DataTransformationError(
            'INVALID_NUMBER',
            `Missing or empty numeric value for "${field}" during ${op}.`
          );
        }
        continue;
      }
      const n = parseComparableNumber(raw);
      if (n === null) {
        if (invalidPolicy === 'fail') {
          throw new DataTransformationError(
            'INVALID_NUMBER',
            `Invalid numeric value "${String(raw)}" for field "${field}" during ${op}.`
          );
        }
        continue;
      }
      nums.push(n);
    }

    if (nums.length === 0) return null;

    switch (op) {
      case 'sum':
        return nums.reduce((acc, n) => acc + n, 0);
      case 'average':
        return nums.reduce((acc, n) => acc + n, 0) / nums.length;
      case 'minimum':
        return Math.min(...nums);
      case 'maximum':
        return Math.max(...nums);
      case 'median': {
        const sorted = [...nums].sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        return sorted.length % 2 === 0
          ? (sorted[mid - 1] + sorted[mid]) / 2
          : sorted[mid];
      }
      default:
        return null;
    }
  }

  aggregateData(
    input: unknown,
    cfg: AggregateDataConfig,
    signal?: AbortSignal
  ): TransformationServiceResult<Record<string, unknown>> {
    throwIfAborted(signal);
    if (!Array.isArray(input)) {
      throw new DataTransformationError(
        'INVALID_INPUT_TYPE',
        'Aggregate Data expects an array input.'
      );
    }
    if (input.length > MAX_TRANSFORMATION_RECORDS) {
      throw new DataTransformationError(
        'OUTPUT_LIMIT_EXCEEDED',
        `Input array exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
      );
    }

    const metrics = cfg.metrics || [];
    const invalidPolicy = cfg.invalidNumericPolicy || 'ignore';

    if (cfg.groupByField && cfg.groupByField.trim()) {
      const grouped = this.groupRecords(
        input,
        {
          sourceVariable: cfg.sourceVariable,
          variableName: cfg.variableName,
          groupByFields: [cfg.groupByField.trim()],
          nestedGrouping: false,
          missingValueLabel: 'Missing',
          includeCounts: false,
        },
        signal
      ).data as Record<string, unknown[]>;

      const out: Record<string, unknown> = {};
      for (const [groupKey, list] of Object.entries(grouped)) {
        throwIfAborted(signal);
        const summaryObj: Record<string, unknown> = {};
        for (const m of metrics) {
          const outName = m.outputField.trim();
          if (!FORBIDDEN_PATH_KEYS.has(outName)) {
            summaryObj[outName] = this.computeMetric(list, m.operation, m.field, invalidPolicy);
          }
        }
        out[groupKey] = summaryObj;
      }

      return {
        data: out,
        stats: {
          inputCount: input.length,
          outputCount: Object.keys(out).length,
          modifiedCount: 0,
          removedCount: 0,
        },
        summary: `Computed ${metrics.length} metric(s) across ${Object.keys(out).length} group(s)`,
      };
    }

    const summaryObj: Record<string, unknown> = {};
    for (const m of metrics) {
      throwIfAborted(signal);
      const outName = m.outputField.trim();
      if (!FORBIDDEN_PATH_KEYS.has(outName)) {
        summaryObj[outName] = this.computeMetric(input, m.operation, m.field, invalidPolicy);
      }
    }

    return {
      data: summaryObj,
      stats: { inputCount: input.length, outputCount: 1, modifiedCount: 0, removedCount: 0 },
      summary: `Computed ${metrics.length} aggregation metric(s) over ${input.length} record(s)`,
    };
  }
}

export const dataManipulationService = new DataManipulationService();
