import { GeneratedFileData } from '../execution/types';
import { resolveDynamicString, VariableManager } from '../execution/variables';
import { parseFieldList } from '../extraction/DuplicateDetectionService';
import {
  CsvColumnConfig,
  GenerateCsvConfig,
  GenerateJsonConfig,
  GenerateTextFileConfig,
} from '../workflow/schema';
import {
  cloneSafeData,
  DataTransformationError,
  deleteSafePath,
  flattenRecordSafe,
  FORBIDDEN_PATH_KEYS,
  hasSafePath,
  MAX_EXPORT_FILE_BYTES,
  MAX_TRANSFORMATION_RECORDS,
  readSafePath,
  throwIfAborted,
  utf8ByteLength,
  validateSafeFilename,
  writeSafePath,
} from './SafePathAndRegex';

export interface ExportGenerationResult {
  file: GeneratedFileData;
  recordCount: number;
  columnCount?: number;
  summary: string;
}

function escapeCsvCell(
  raw: unknown,
  delimiter: string,
  quoteChar: string,
  emptyBehavior: GenerateCsvConfig['emptyValueBehavior'],
  arrayPolicy: 'json' | 'join'
): string {
  if (raw === null || raw === undefined || (typeof raw === 'string' && raw === '')) {
    if (emptyBehavior === 'null_text') return 'null';
    if (emptyBehavior === 'na_text') return 'N/A';
    return '';
  }

  let str: string;
  if (raw instanceof Date) {
    str = raw.toISOString();
  } else if (Array.isArray(raw)) {
    str =
      arrayPolicy === 'join'
        ? raw.map((v) => (v === null || v === undefined ? '' : String(v))).join('; ')
        : JSON.stringify(raw);
  } else if (typeof raw === 'object') {
    str = JSON.stringify(raw);
  } else {
    str = String(raw);
  }

  const mustQuote =
    str.includes(delimiter) ||
    str.includes(quoteChar) ||
    str.includes('\n') ||
    str.includes('\r') ||
    str.startsWith(' ') ||
    str.endsWith(' ');

  if (!mustQuote) return str;
  const escaped = str.split(quoteChar).join(`${quoteChar}${quoteChar}`);
  return `${quoteChar}${escaped}${quoteChar}`;
}

export class DataExportService {
  generateCsv(
    input: unknown,
    cfg: GenerateCsvConfig,
    signal?: AbortSignal
  ): ExportGenerationResult {
    throwIfAborted(signal);
    const fnCheck = validateSafeFilename(cfg.filename || 'export.csv', 'csv');
    if (!fnCheck.valid) {
      throw new DataTransformationError('INVALID_FILENAME', fnCheck.error);
    }

    const recordsRaw: unknown[] = Array.isArray(input)
      ? input
      : input && typeof input === 'object'
      ? [input]
      : input !== undefined && input !== null
      ? [{ value: input }]
      : [];

    if (recordsRaw.length > MAX_TRANSFORMATION_RECORDS) {
      throw new DataTransformationError(
        'OUTPUT_LIMIT_EXCEEDED',
        `CSV export exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
      );
    }

    const flatten = cfg.flattenNestedObjects !== false;
    const arrayPolicy = cfg.arrayPolicy === 'join' ? 'join' : 'json';

    // Prepare normalized row objects
    const normalizedRows: Record<string, unknown>[] = recordsRaw.map((rec, idx) => {
      if (idx % 500 === 0) throwIfAborted(signal);
      if (rec === null || rec === undefined || typeof rec !== 'object') {
        return { value: rec };
      }
      if (Array.isArray(rec)) {
        const obj: Record<string, unknown> = {};
        rec.forEach((cell, cIdx) => {
          obj[`col_${cIdx + 1}`] = cell;
        });
        return obj;
      }
      return flatten
        ? flattenRecordSafe(rec, { arrayPolicy })
        : cloneSafeData(rec as Record<string, unknown>);
    });

    // Resolve columns in exact configured order or auto-discovered key order
    const configuredCols: CsvColumnConfig[] = Array.isArray(cfg.columns)
      ? cfg.columns.filter((c) => c.enabled !== false && (c.sourceField || '').trim())
      : [];

    let resolvedColumns: Array<{ sourceField: string; headerName: string }>;
    if (configuredCols.length > 0) {
      resolvedColumns = configuredCols.map((c) => ({
        sourceField: c.sourceField.trim(),
        headerName: (c.headerName || c.sourceField).trim(),
      }));
    } else {
      const discoveredKeys: string[] = [];
      const seenKeys = new Set<string>();
      for (const row of normalizedRows) {
        for (const k of Object.keys(row)) {
          if (!FORBIDDEN_PATH_KEYS.has(k) && !seenKeys.has(k)) {
            seenKeys.add(k);
            discoveredKeys.push(k);
          }
        }
      }
      resolvedColumns = discoveredKeys.map((k) => ({ sourceField: k, headerName: k }));
    }

    const delimiter = cfg.delimiter || ',';
    const quoteChar = cfg.quoteChar || '"';
    const lineEnding = cfg.lineEnding === '\n' ? '\n' : '\r\n';
    const emptyBehavior = cfg.emptyValueBehavior || 'empty_string';

    const lines: string[] = [];
    if (cfg.includeHeaders !== false && resolvedColumns.length > 0) {
      lines.push(
        resolvedColumns
          .map((col) => escapeCsvCell(col.headerName, delimiter, quoteChar, 'empty_string', arrayPolicy))
          .join(delimiter)
      );
    }

    for (let rIdx = 0; rIdx < normalizedRows.length; rIdx++) {
      if (rIdx % 500 === 0) throwIfAborted(signal);
      const row = normalizedRows[rIdx];
      const cells = resolvedColumns.map((col) => {
        const val = Object.prototype.hasOwnProperty.call(row, col.sourceField)
          ? row[col.sourceField]
          : readSafePath(row, col.sourceField);
        return escapeCsvCell(val, delimiter, quoteChar, emptyBehavior, arrayPolicy);
      });
      lines.push(cells.join(delimiter));
    }

    let content = lines.join(lineEnding);
    if (cfg.includeBom) {
      content = `\uFEFF${content}`;
    }

    const size = utf8ByteLength(content);
    if (size > MAX_EXPORT_FILE_BYTES) {
      throw new DataTransformationError(
        'CSV_GENERATION_ERROR',
        `Generated CSV exceeds maximum file size (${Math.round(MAX_EXPORT_FILE_BYTES / (1024 * 1024))} MB).`
      );
    }

    const file: GeneratedFileData = {
      filename: fnCheck.filename,
      mimeType: 'text/csv;charset=utf-8',
      content,
      encoding: 'utf-8',
      size,
      format: 'csv',
    };

    return {
      file,
      recordCount: normalizedRows.length,
      columnCount: resolvedColumns.length,
      summary: `Generated ${file.filename} (${normalizedRows.length} rows, ${resolvedColumns.length} cols, ${size} bytes)`,
    };
  }

  generateJson(
    input: unknown,
    cfg: GenerateJsonConfig,
    signal?: AbortSignal
  ): ExportGenerationResult {
    throwIfAborted(signal);
    const fnCheck = validateSafeFilename(cfg.filename || 'export.json', 'json');
    if (!fnCheck.valid) {
      throw new DataTransformationError('INVALID_FILENAME', fnCheck.error);
    }

    const includeFields = parseFieldList(cfg.includeFields);
    const excludeFields = parseFieldList(cfg.excludeFields);

    const processObject = (rec: unknown): unknown => {
      if (rec === null || rec === undefined || typeof rec !== 'object') return rec;
      if (Array.isArray(rec)) return cloneSafeData(rec);
      let next = cfg.flattenNestedObjects
        ? flattenRecordSafe(rec)
        : cloneSafeData(rec as Record<string, unknown>);

      if (includeFields.length > 0) {
        let projected: Record<string, unknown> = {};
        for (const path of includeFields) {
          if (hasSafePath(next, path)) {
            projected = writeSafePath(projected, path, readSafePath(next, path), {
              overwrite: true,
            });
          }
        }
        next = projected;
      }

      if (excludeFields.length > 0) {
        for (const path of excludeFields) {
          next = deleteSafePath(next, path);
        }
      }
      return next;
    };

    let payload: unknown;
    let recordCount = 0;

    if (Array.isArray(input)) {
      if (input.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `JSON export exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const processedArr = input.map((item, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        return processObject(item);
      });
      recordCount = processedArr.length;
      if (cfg.rootMode === 'object') {
        const key = (cfg.rootKey || 'records').trim();
        if (FORBIDDEN_PATH_KEYS.has(key)) {
          throw new DataTransformationError('JSON_SERIALIZATION_ERROR', `Invalid root key "${key}".`);
        }
        payload = { [key]: processedArr };
      } else {
        payload = processedArr;
      }
    } else {
      const safeSingle = processObject(input === undefined ? null : input);
      recordCount = safeSingle !== null && safeSingle !== undefined ? 1 : 0;
      if (cfg.rootMode === 'array') {
        payload = safeSingle === null ? [] : [safeSingle];
      } else if (cfg.rootMode === 'object') {
        const key = (cfg.rootKey || 'data').trim();
        if (FORBIDDEN_PATH_KEYS.has(key)) {
          throw new DataTransformationError('JSON_SERIALIZATION_ERROR', `Invalid root key "${key}".`);
        }
        payload = { [key]: safeSingle };
      } else {
        payload = safeSingle;
      }
    }

    let content: string;
    try {
      const indent = cfg.prettyPrint
        ? Math.min(8, Math.max(0, Math.floor(cfg.indentSpaces ?? 2)))
        : 0;
      content = indent > 0 ? JSON.stringify(payload, null, indent) : JSON.stringify(payload);
    } catch (err) {
      throw new DataTransformationError(
        'JSON_SERIALIZATION_ERROR',
        err instanceof Error ? err.message : 'Failed to serialize JSON payload.'
      );
    }

    const size = utf8ByteLength(content);
    if (size > MAX_EXPORT_FILE_BYTES) {
      throw new DataTransformationError(
        'JSON_SERIALIZATION_ERROR',
        `Generated JSON exceeds maximum file size (${Math.round(MAX_EXPORT_FILE_BYTES / (1024 * 1024))} MB).`
      );
    }

    const file: GeneratedFileData = {
      filename: fnCheck.filename,
      mimeType: 'application/json;charset=utf-8',
      content,
      encoding: 'utf-8',
      size,
      format: 'json',
    };

    return {
      file,
      recordCount,
      summary: `Generated ${file.filename} (${recordCount} record(s), ${size} bytes)`,
    };
  }

  generateTextFile(
    input: unknown,
    cfg: GenerateTextFileConfig,
    variableManager?: VariableManager,
    signal?: AbortSignal
  ): ExportGenerationResult {
    throwIfAborted(signal);
    const fnCheck = validateSafeFilename(cfg.filename || 'export.txt', 'txt');
    if (!fnCheck.valid) {
      throw new DataTransformationError('INVALID_FILENAME', fnCheck.error);
    }

    const lineEnding = cfg.lineEnding === '\r\n' ? '\r\n' : '\n';
    const resolveGlobal = (tpl: string | undefined): string => {
      if (!tpl) return '';
      if (!variableManager) return tpl;
      return resolveDynamicString(tpl, variableManager);
    };

    const resolveRecordTemplate = (tpl: string, item: unknown, index: number): string => {
      return tpl.replace(/\{\{\s*([^}]+)\s*\}\}/g, (_, tokenRaw: string) => {
        const key = tokenRaw.trim();
        if (key === 'index') return String(index);
        if (key === 'value' && (typeof item !== 'object' || item === null)) return String(item ?? '');
        if (item && typeof item === 'object') {
          const val = readSafePath(item, key);
          if (val !== undefined) {
            return val === null ? '' : typeof val === 'object' ? JSON.stringify(val) : String(val);
          }
        }
        if (variableManager) {
          const vRes = variableManager.resolvePath(key);
          if (vRes.found) {
            return vRes.value === null || vRes.value === undefined
              ? ''
              : typeof vRes.value === 'object'
              ? JSON.stringify(vRes.value)
              : String(vRes.value);
          }
        }
        return '';
      });
    };

    let body = '';
    let recordCount = 0;

    if (cfg.contentMode === 'static') {
      body = cfg.staticContent || '';
      recordCount = body ? 1 : 0;
    } else if (cfg.contentMode === 'template') {
      body = resolveGlobal(cfg.templateContent || '');
      recordCount = body ? 1 : 0;
    } else if (cfg.contentMode === 'variable') {
      if (input === null || input === undefined) {
        body = '';
      } else if (typeof input === 'object') {
        body = JSON.stringify(input, null, 2);
      } else {
        body = String(input);
      }
      recordCount = body ? 1 : 0;
    } else {
      // records mode
      const items = Array.isArray(input)
        ? input
        : input !== null && input !== undefined
        ? [input]
        : [];
      if (items.length > MAX_TRANSFORMATION_RECORDS) {
        throw new DataTransformationError(
          'OUTPUT_LIMIT_EXCEEDED',
          `Text export exceeds maximum record limit (${MAX_TRANSFORMATION_RECORDS}).`
        );
      }
      const tpl = cfg.recordTemplate || '';
      const sep = cfg.recordSeparator !== undefined ? cfg.recordSeparator : '\n';
      const formattedItems = items.map((item, idx) => {
        if (idx % 500 === 0) throwIfAborted(signal);
        if (tpl.trim()) {
          return resolveRecordTemplate(tpl, item, idx);
        }
        return typeof item === 'object' && item !== null ? JSON.stringify(item) : String(item ?? '');
      });
      body = formattedItems.join(sep);
      recordCount = items.length;
    }

    const parts: string[] = [];
    const header = resolveGlobal(cfg.headerText);
    const footer = resolveGlobal(cfg.footerText);
    if (header) parts.push(header);
    if (body) parts.push(body);
    if (footer) parts.push(footer);

    let content = parts.join(lineEnding);
    if (lineEnding === '\r\n') {
      content = content.replace(/\r?\n/g, '\r\n');
    } else {
      content = content.replace(/\r\n/g, '\n');
    }

    const size = utf8ByteLength(content);
    if (size > MAX_EXPORT_FILE_BYTES) {
      throw new DataTransformationError(
        'EXECUTION_LIMIT_EXCEEDED',
        `Generated text file exceeds maximum size (${Math.round(MAX_EXPORT_FILE_BYTES / (1024 * 1024))} MB).`
      );
    }

    const file: GeneratedFileData = {
      filename: fnCheck.filename,
      mimeType: 'text/plain;charset=utf-8',
      content,
      encoding: 'utf-8',
      size,
      format: 'txt',
    };

    return {
      file,
      recordCount,
      summary: `Generated ${file.filename} (${recordCount} item(s), ${size} bytes)`,
    };
  }
}

export const dataExportService = new DataExportService();
