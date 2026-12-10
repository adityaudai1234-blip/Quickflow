import {
  DeduplicationStrategy,
  DuplicateConflictResolution,
} from '../workflow/schema';
import {
  DuplicateDetectionService,
  parseFieldList,
  readSafeFieldPath,
} from './DuplicateDetectionService';

export type ResultCombineMode =
  | 'append_arrays'
  | 'merge_arrays'
  | 'flatten_grouped_pages'
  | 'merge_objects_by_key';

export interface CombineResultsOptions {
  combineMode: ResultCombineMode;
  mergeKey?: string;
  preservePageMetadata?: boolean;
  deduplicate?: boolean;
  dedupeStrategy?: DeduplicationStrategy;
  dedupeFields?: string[] | string;
  conflictResolution?: DuplicateConflictResolution;
}

export interface CombineResultsOutput {
  combined: unknown[];
  stats: {
    inputGroupsCount: number;
    totalInputItems: number;
    outputCount: number;
    duplicatesRemoved: number;
    mode: ResultCombineMode;
  };
}

export class ResultCombineError extends Error {
  readonly code = 'INVALID_STRUCTURE' as const;

  constructor(message: string) {
    super(message);
    this.name = 'ResultCombineError';
  }
}

const DISALLOWED_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function clonePlainObjectSafe(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (DISALLOWED_OBJECT_KEYS.has(key)) continue;
    out[key] = value;
  }
  return out;
}

function attachMetadataIfNeeded(
  item: unknown,
  meta: { pageNumber?: unknown; sourceUrl?: unknown; extractedAt?: unknown },
  preservePageMetadata: boolean
): unknown {
  if (!preservePageMetadata) return item;
  if (!item || typeof item !== 'object' || Array.isArray(item)) return item;

  const copy = clonePlainObjectSafe(item as Record<string, unknown>);
  if (meta.pageNumber !== undefined && !('pageNumber' in copy)) {
    copy.pageNumber = meta.pageNumber;
  }
  if (meta.sourceUrl !== undefined && !('sourceUrl' in copy)) {
    copy.sourceUrl = meta.sourceUrl;
  }
  if (meta.extractedAt !== undefined && !('extractedAt' in copy)) {
    copy.extractedAt = meta.extractedAt;
  }
  return copy;
}

export class ResultCombinerService {
  static combine(
    inputs: unknown[],
    options: CombineResultsOptions
  ): CombineResultsOutput {
    if (!Array.isArray(inputs)) {
      throw new ResultCombineError('ResultCombinerService expects an array of input collections.');
    }

    const mode: ResultCombineMode = options.combineMode || 'append_arrays';
    const preservePageMetadata = options.preservePageMetadata !== false;
    let combined: unknown[] = [];
    let totalInputItems = 0;

    if (mode === 'append_arrays' || mode === 'merge_arrays') {
      for (let idx = 0; idx < inputs.length; idx++) {
        const input = inputs[idx];
        if (input === undefined || input === null) continue;
        if (!Array.isArray(input)) {
          throw new ResultCombineError(
            `Cannot combine input #${idx + 1} in "${mode}" mode: expected an array but received ${typeof input}.`
          );
        }
        totalInputItems += input.length;
        for (const item of input) {
          combined.push(item);
        }
      }
    } else if (mode === 'flatten_grouped_pages') {
      for (let idx = 0; idx < inputs.length; idx++) {
        const input = inputs[idx];
        if (input === undefined || input === null) continue;

        if (!Array.isArray(input) && typeof input !== 'object') {
          throw new ResultCombineError(
            `Cannot flatten input #${idx + 1}: expected grouped page objects or nested arrays, received ${typeof input}.`
          );
        }

        const groups = Array.isArray(input) ? input : [input];
        for (const group of groups) {
          if (group === null || group === undefined) continue;

          if (Array.isArray(group)) {
            totalInputItems += group.length;
            combined.push(...group);
            continue;
          }

          if (typeof group === 'object') {
            const g = group as Record<string, unknown>;
            const nested =
              (Array.isArray(g.records) && g.records) ||
              (Array.isArray(g.items) && g.items) ||
              (Array.isArray(g.rows) && g.rows) ||
              (Array.isArray(g.data) && g.data) ||
              null;

            if (nested) {
              const meta = {
                pageNumber: g.pageNumber ?? g.page,
                sourceUrl: g.sourceUrl ?? g.url,
                extractedAt: g.extractedAt,
              };
              totalInputItems += nested.length;
              for (const child of nested) {
                combined.push(attachMetadataIfNeeded(child, meta, preservePageMetadata));
              }
            } else {
              // Single non-grouped record inside array
              totalInputItems += 1;
              combined.push(group);
            }
            continue;
          }

          throw new ResultCombineError(
            `Incompatible item inside grouped page list at input #${idx + 1}: expected page object or array, received ${typeof group}.`
          );
        }
      }
    } else if (mode === 'merge_objects_by_key') {
      const mergeKey = (options.mergeKey || '').trim();
      if (!mergeKey) {
        throw new ResultCombineError(
          'Mode "merge_objects_by_key" requires a non-empty mergeKey.'
        );
      }

      const mergedByKey = new Map<string, Record<string, unknown>>();
      const unkeyedObjects: Record<string, unknown>[] = [];

      for (let idx = 0; idx < inputs.length; idx++) {
        const input = inputs[idx];
        if (input === undefined || input === null) continue;

        const items = Array.isArray(input) ? input : [input];
        for (const item of items) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) {
            throw new ResultCombineError(
              `Cannot merge non-object item at input #${idx + 1} using key "${mergeKey}".`
            );
          }
          totalInputItems += 1;
          const record = item as Record<string, unknown>;
          const rawKey = readSafeFieldPath(record, mergeKey);
          const safeCopy = clonePlainObjectSafe(record);

          if (rawKey === undefined || rawKey === null || String(rawKey).trim() === '') {
            unkeyedObjects.push(safeCopy);
            continue;
          }

          const normalizedKey = String(rawKey).trim();
          const existing = mergedByKey.get(normalizedKey);
          if (!existing) {
            mergedByKey.set(normalizedKey, safeCopy);
          } else {
            const merged = clonePlainObjectSafe(existing);
            for (const [k, v] of Object.entries(safeCopy)) {
              if (DISALLOWED_OBJECT_KEYS.has(k)) continue;
              if (v !== undefined && v !== null && v !== '') {
                merged[k] = v;
              } else if (!(k in merged)) {
                merged[k] = v;
              }
            }
            mergedByKey.set(normalizedKey, merged);
          }
        }
      }

      combined = [...mergedByKey.values(), ...unkeyedObjects];
    } else {
      throw new ResultCombineError(`Unsupported combine mode "${String(mode)}".`);
    }

    let duplicatesRemoved = 0;
    const shouldDedupe = Boolean(options.deduplicate) || mode === 'merge_arrays';
    if (shouldDedupe && combined.length > 0) {
      const dedupeResult = DuplicateDetectionService.deduplicate(combined, {
        strategy: options.dedupeStrategy || 'exact',
        keyFields: parseFieldList(options.dedupeFields),
        conflictResolution: options.conflictResolution || 'keep_first',
      });
      duplicatesRemoved = dedupeResult.stats.duplicateCount;
      combined = dedupeResult.uniqueRecords;
    }

    return {
      combined,
      stats: {
        inputGroupsCount: inputs.filter((x) => x !== undefined && x !== null).length,
        totalInputItems,
        outputCount: combined.length,
        duplicatesRemoved,
        mode,
      },
    };
  }
}
