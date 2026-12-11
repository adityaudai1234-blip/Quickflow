import { GeneratedFileData } from '../execution/types';
import { VariableManager } from '../execution/variables';
import {
  DuplicateDetectionService,
  parseFieldList,
} from '../extraction/DuplicateDetectionService';
import { NodeType } from '../workflow/schema';
import { dataCleaningService } from './DataCleaningService';
import { dataExportService } from './DataExportService';
import { dataFormattingService } from './DataFormattingService';
import { dataManipulationService } from './DataManipulationService';
import { FORBIDDEN_PATH_KEYS } from './SafePathAndRegex';

export interface TransformationPreviewOutput {
  ok: boolean;
  summary: string;
  previewKind: 'records' | 'json' | 'csv' | 'text' | 'scalar';
  inputCount?: number;
  outputCount?: number;
  removedCount?: number;
  previewData: unknown;
  csvHeaders?: string[];
  csvRows?: string[][];
  generatedFile?: Omit<GeneratedFileData, 'content'> & { contentPreview: string; truncated: boolean };
  error?: string;
}

const MAX_PREVIEW_ITEMS = 20;
const MAX_PREVIEW_TEXT_CHARS = 4000;
const MAX_CELL_CHARS = 120;

const SAMPLE_FALLBACK_RECORDS = [
  {
    title: '  Wireless   Mechanical Keyboard  ',
    price: '$129.99',
    category: 'Electronics',
    url: '/products/keyboard-pro',
    createdAt: '2026-03-14',
    inStock: 'true',
  },
  {
    title: '  USB-C   Docking Station &amp; Hub ',
    price: '$89.50',
    category: 'Accessories',
    url: '/products/usbc-dock',
    createdAt: '2026-03-18',
    inStock: 'false',
  },
  {
    title: '  Ergonomic   Mouse ',
    price: '$45.00',
    category: 'Electronics',
    url: '/products/ergo-mouse',
    createdAt: '2026-03-20',
    inStock: 'true',
  },
];

export function discoverFieldSuggestions(
  sourceData: unknown,
  fallbackRecords = SAMPLE_FALLBACK_RECORDS
): string[] {
  const candidates =
    Array.isArray(sourceData) && sourceData.length > 0
      ? sourceData.slice(0, 15)
      : sourceData && typeof sourceData === 'object'
      ? [sourceData]
      : fallbackRecords;

  const keys = new Set<string>();
  const walk = (obj: unknown, prefix: string, depth: number) => {
    if (depth > 3 || !obj || typeof obj !== 'object' || Array.isArray(obj)) return;
    for (const k of Object.keys(obj as Record<string, unknown>)) {
      if (FORBIDDEN_PATH_KEYS.has(k)) continue;
      const path = prefix ? `${prefix}.${k}` : k;
      keys.add(path);
      const val = (obj as Record<string, unknown>)[k];
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        walk(val, path, depth + 1);
      }
    }
  };
  for (const rec of candidates) {
    walk(rec, '', 0);
  }
  return Array.from(keys);
}

function truncateCsvPreview(content: string, delimiter: string): { headers: string[]; rows: string[][] } {
  const lines = content
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.length > 0)
    .slice(0, 16);

  const parseLine = (line: string): string[] => {
    const cells: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (line.slice(i, i + delimiter.length) === delimiter && !inQuotes) {
        cells.push(current.slice(0, MAX_CELL_CHARS));
        current = '';
        i += delimiter.length - 1;
      } else {
        current += ch;
      }
    }
    cells.push(current.slice(0, MAX_CELL_CHARS));
    return cells;
  };

  if (lines.length === 0) return { headers: [], rows: [] };
  const parsed = lines.map(parseLine);
  return {
    headers: parsed[0] || [],
    rows: parsed.slice(1),
  };
}

export function runBoundedTransformationPreview(
  nodeType: NodeType,
  config: Record<string, any>,
  variables: Record<string, unknown>
): TransformationPreviewOutput {
  try {
    const rawSource =
      config.sourceVariable && config.sourceVariable in variables
        ? variables[config.sourceVariable]
        : SAMPLE_FALLBACK_RECORDS;

    const boundedSource = Array.isArray(rawSource)
      ? rawSource.slice(0, MAX_PREVIEW_ITEMS)
      : rawSource;

    const vm = new VariableManager();
    for (const [k, v] of Object.entries(variables)) {
      try {
        vm.setVariable(k, v);
      } catch {
        // Ignore invalid sample keys
      }
    }

    switch (nodeType) {
      case 'clean_text': {
        const res = dataCleaningService.cleanText(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'scalar',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: res.stats.removedCount,
          previewData: res.data,
        };
      }
      case 'remove_empty_values': {
        const res = dataCleaningService.removeEmptyValues(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: res.stats.removedCount,
          previewData: res.data,
        };
      }
      case 'remove_empty_records': {
        const res = dataCleaningService.removeEmptyRecords(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'records',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: res.stats.removedCount,
          previewData: res.data,
        };
      }
      case 'normalize_data': {
        const res = dataCleaningService.normalizeData(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: res.stats.removedCount,
          previewData: res.data,
        };
      }
      case 'remove_duplicate_records': {
        const arr = Array.isArray(boundedSource) ? boundedSource : [];
        const res = DuplicateDetectionService.deduplicate(arr, {
          strategy: config.strategy || 'exact',
          keyFields: config.keyFields,
          idField: config.idField,
          urlField: config.urlField,
          caseSensitive: Boolean(config.caseSensitive),
          trimWhitespace: config.trimWhitespace !== false,
          normalizeUrls: config.normalizeUrls !== false,
          ignoreEmptyKeys: Boolean(config.ignoreEmptyKeys),
          conflictResolution: config.conflictResolution || 'keep_first',
        });
        return {
          ok: true,
          summary: `Kept ${res.uniqueRecords.length} unique (${res.stats.duplicateCount} duplicate(s) removed)`,
          previewKind: 'records',
          inputCount: res.stats.totalInput,
          outputCount: res.uniqueRecords.length,
          removedCount: res.stats.duplicateCount,
          previewData: res.uniqueRecords,
        };
      }
      case 'filter_records': {
        const res = dataManipulationService.filterRecords(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'records',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: res.stats.removedCount,
          previewData: res.data,
        };
      }
      case 'sort_records': {
        const res = dataManipulationService.sortRecords(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'records',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'select_fields': {
        const res = dataManipulationService.selectFields(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'rename_fields': {
        const res = dataManipulationService.renameFields(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'merge_objects': {
        const names = parseFieldList(config.sourceVariables);
        const inputs = names.map((n, idx) =>
          n in variables ? variables[n] : idx === 0 ? { id: 1, title: 'Sample A' } : { id: 1, price: 29 }
        );
        const res = dataManipulationService.mergeObjects(inputs, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: res.stats.removedCount,
          previewData: res.data,
        };
      }
      case 'split_data': {
        const res = dataManipulationService.splitData(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'group_records': {
        const res = dataManipulationService.groupRecords(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'aggregate_data': {
        const res = dataManipulationService.aggregateData(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'format_numbers': {
        const res = dataFormattingService.formatNumbers(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'scalar',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'format_dates': {
        const res = dataFormattingService.formatDates(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'scalar',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'replace_text': {
        const res = dataFormattingService.replaceText(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'scalar',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'extract_text_patterns': {
        const res = dataFormattingService.extractTextPatterns(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'scalar',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'convert_data_types': {
        const res = dataFormattingService.convertDataTypes(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'map_columns': {
        const res = dataFormattingService.mapColumns(boundedSource, config as any);
        return {
          ok: true,
          summary: res.summary,
          previewKind: Array.isArray(res.data) ? 'records' : 'json',
          inputCount: res.stats.inputCount,
          outputCount: res.stats.outputCount,
          removedCount: 0,
          previewData: res.data,
        };
      }
      case 'generate_csv': {
        const res = dataExportService.generateCsv(boundedSource, config as any);
        const table = truncateCsvPreview(res.file.content, config.delimiter || ',');
        const truncated = res.file.content.length > MAX_PREVIEW_TEXT_CHARS;
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'csv',
          inputCount: res.recordCount,
          outputCount: res.recordCount,
          csvHeaders: table.headers,
          csvRows: table.rows,
          previewData: res.file.content.slice(0, MAX_PREVIEW_TEXT_CHARS),
          generatedFile: {
            filename: res.file.filename,
            mimeType: res.file.mimeType,
            encoding: res.file.encoding,
            size: res.file.size,
            format: res.file.format,
            contentPreview: res.file.content.slice(0, MAX_PREVIEW_TEXT_CHARS),
            truncated,
          },
        };
      }
      case 'generate_json': {
        const res = dataExportService.generateJson(boundedSource, config as any);
        const truncated = res.file.content.length > MAX_PREVIEW_TEXT_CHARS;
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'json',
          inputCount: res.recordCount,
          outputCount: res.recordCount,
          previewData: res.file.content.slice(0, MAX_PREVIEW_TEXT_CHARS),
          generatedFile: {
            filename: res.file.filename,
            mimeType: res.file.mimeType,
            encoding: res.file.encoding,
            size: res.file.size,
            format: res.file.format,
            contentPreview: res.file.content.slice(0, MAX_PREVIEW_TEXT_CHARS),
            truncated,
          },
        };
      }
      case 'generate_text_file': {
        const res = dataExportService.generateTextFile(boundedSource, config as any, vm);
        const truncated = res.file.content.length > MAX_PREVIEW_TEXT_CHARS;
        return {
          ok: true,
          summary: res.summary,
          previewKind: 'text',
          inputCount: res.recordCount,
          outputCount: res.recordCount,
          previewData: res.file.content.slice(0, MAX_PREVIEW_TEXT_CHARS),
          generatedFile: {
            filename: res.file.filename,
            mimeType: res.file.mimeType,
            encoding: res.file.encoding,
            size: res.file.size,
            format: res.file.format,
            contentPreview: res.file.content.slice(0, MAX_PREVIEW_TEXT_CHARS),
            truncated,
          },
        };
      }
      default:
        return {
          ok: false,
          summary: 'Preview unavailable for this block type.',
          previewKind: 'text',
          previewData: null,
        };
    }
  } catch (err) {
    return {
      ok: false,
      summary: 'Preview failed',
      previewKind: 'text',
      previewData: null,
      error: err instanceof Error ? err.message : 'Unable to generate transformation preview.',
    };
  }
}
