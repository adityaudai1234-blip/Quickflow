import { FORBIDDEN_PATH_KEYS } from '../../../core/transformation/SafePathAndRegex';
import { getFileProcessingLimits } from '../FileLimits';
import { FileProcessingError, throwIfFileAborted, yieldToEventLoop } from '../FileProcessingErrors';
import { CsvParseWarning, ReadCsvOptions, ReadCsvResult } from '../FileTypes';

function normalizeCustomHeaders(input: string[] | string | undefined): string[] {
  if (!input) return [];
  const raw = Array.isArray(input) ? input : input.split(',');
  return raw.map((h) => String(h).trim()).filter(Boolean);
}

function resolveDelimiter(delimiter: ReadCsvOptions['delimiter'], customDelimiter?: string): string {
  if (!delimiter || delimiter === ',') return ',';
  if (delimiter === ';' || delimiter === '\t') return delimiter;
  if (delimiter === '\\t') return '\t';
  if (delimiter === 'custom') {
    const d = customDelimiter ?? '';
    if (!d) {
      throw new FileProcessingError(
        'CSV_PARSE_ERROR',
        'Custom CSV delimiter is selected, but no delimiter character was provided.'
      );
    }
    return d[0];
  }
  return String(delimiter)[0] || ',';
}

function deduplicateHeaders(rawHeaders: string[], warnings: CsvParseWarning[]): string[] {
  const seen = new Map<string, number>();
  return rawHeaders.map((raw, idx) => {
    const cleaned = raw.trim() || `column_${idx + 1}`;
    const safeBase = FORBIDDEN_PATH_KEYS.has(cleaned) ? `field_${cleaned}` : cleaned;
    const count = seen.get(safeBase) ?? 0;
    seen.set(safeBase, count + 1);
    if (count === 0) return safeBase;
    const deduplicated = `${safeBase}_${count + 1}`;
    warnings.push({
      row: 1,
      code: 'duplicate_header',
      message: `Duplicate CSV header "${safeBase}" renamed to "${deduplicated}".`,
    });
    return deduplicated;
  });
}

function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * RFC-4180 compliant CSV parser with support for custom delimiters, escaped quotes,
 * multiline quoted fields, duplicate headers, missing/extra columns, and cooperative yielding.
 */
export async function parseCsvText(
  rawText: string,
  options: ReadCsvOptions = {}
): Promise<ReadCsvResult> {
  const limits = getFileProcessingLimits();
  const delimiter = resolveDelimiter(options.delimiter, options.customDelimiter);
  const quoteChar = (options.quoteChar || '"')[0];
  const escapeChar = (options.escapeChar || quoteChar)[0];
  const firstRowHeaders = options.firstRowHeaders !== false;
  const skipEmptyRows = options.skipEmptyRows !== false;
  const trimCellValues = Boolean(options.trimCellValues);
  const maxRows =
    typeof options.maxRows === 'number' && options.maxRows > 0
      ? Math.floor(options.maxRows)
      : limits.maxCsvRows;
  const outputFormat = options.outputFormat === 'arrays' ? 'arrays' : 'objects';
  const customHeaders = normalizeCustomHeaders(options.customHeaders);

  if (delimiter === quoteChar) {
    throw new FileProcessingError(
      'CSV_PARSE_ERROR',
      'CSV delimiter and quote character cannot be identical.'
    );
  }

  const text = stripUtf8Bom(rawText ?? '');
  const warnings: CsvParseWarning[] = [];

  if (!text.trim()) {
    warnings.push({
      row: 0,
      code: 'empty_file',
      message: 'CSV content is empty; returning zero rows.',
    });
    return {
      rows: [],
      headers: customHeaders.length > 0 ? deduplicateHeaders(customHeaders, warnings) : [],
      rawRowCount: 0,
      recordCount: 0,
      truncated: false,
      warnings,
      delimiterUsed: delimiter,
    };
  }

  const parsedRows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;
  let cellStartedWithQuote = false;
  let justClosedQuote = false;
  let lineNumber = 1;
  let quoteStartLine = 1;
  let rowIndexCounter = 0;

  const finalizeCell = () => {
    currentRow.push(trimCellValues ? currentCell.trim() : currentCell);
    currentCell = '';
    cellStartedWithQuote = false;
    justClosedQuote = false;
  };

  const finalizeRow = () => {
    finalizeCell();
    rowIndexCounter++;
    const isEmptyRow = currentRow.length === 1 && currentRow[0].trim() === '';
    if (!(skipEmptyRows && isEmptyRow)) {
      parsedRows.push(currentRow);
    }
    currentRow = [];
  };

  const len = text.length;
  for (let i = 0; i < len; i++) {
    if (i > 0 && i % 50_000 === 0) {
      await yieldToEventLoop(options.signal);
    } else {
      throwIfFileAborted(options.signal, 'CSV parsing');
    }

    const ch = text[i];

    if (inQuotes) {
      if (escapeChar !== quoteChar && ch === escapeChar) {
        const next = text[i + 1];
        if (next === quoteChar || next === escapeChar) {
          currentCell += next;
          i++;
          continue;
        }
      }

      if (ch === quoteChar) {
        if (escapeChar === quoteChar && text[i + 1] === quoteChar) {
          currentCell += quoteChar;
          i++;
          continue;
        }
        inQuotes = false;
        justClosedQuote = true;
        continue;
      }

      if (ch === '\r') {
        if (text[i + 1] === '\n') i++;
        currentCell += '\n';
        lineNumber++;
        continue;
      }
      if (ch === '\n') {
        currentCell += '\n';
        lineNumber++;
        continue;
      }

      currentCell += ch;
      continue;
    }

    // Outside quotes
    if (justClosedQuote) {
      if (ch === delimiter) {
        finalizeCell();
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        finalizeRow();
        lineNumber++;
        continue;
      }
      if (ch === ' ' || ch === '\t') {
        // Tolerate trailing whitespace between closing quote and delimiter/EOL
        continue;
      }
      throw new FileProcessingError(
        'CSV_PARSE_ERROR',
        `Malformed CSV on line ${lineNumber}: unexpected character "${ch}" after closing quote.`
      );
    }

    if (ch === quoteChar) {
      const canStartQuote =
        currentCell.length === 0 || (trimCellValues && currentCell.trim().length === 0);
      if (canStartQuote && !cellStartedWithQuote) {
        currentCell = '';
        inQuotes = true;
        cellStartedWithQuote = true;
        quoteStartLine = lineNumber;
        continue;
      }
      throw new FileProcessingError(
        'CSV_PARSE_ERROR',
        `Malformed CSV on line ${lineNumber}: unescaped quote character inside unquoted field.`
      );
    }

    if (ch === delimiter) {
      finalizeCell();
      continue;
    }

    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      finalizeRow();
      lineNumber++;
      continue;
    }

    currentCell += ch;
  }

  if (inQuotes) {
    throw new FileProcessingError(
      'CSV_PARSE_ERROR',
      `Malformed CSV: unclosed quoted field starting on line ${quoteStartLine}.`
    );
  }

  // Final trailing row (avoid creating phantom blank row right after trailing newline)
  if (currentCell.length > 0 || currentRow.length > 0 || cellStartedWithQuote || justClosedQuote) {
    finalizeRow();
  }

  if (parsedRows.length === 0) {
    warnings.push({
      row: 0,
      code: 'empty_file',
      message: 'CSV contains no data rows after skipping empty lines.',
    });
    return {
      rows: [],
      headers: customHeaders.length > 0 ? deduplicateHeaders(customHeaders, warnings) : [],
      rawRowCount: rowIndexCounter,
      recordCount: 0,
      truncated: false,
      warnings,
      delimiterUsed: delimiter,
    };
  }

  let headers: string[] = [];
  let dataStartIndex = 0;

  if (firstRowHeaders) {
    headers = deduplicateHeaders(parsedRows[0], warnings);
    dataStartIndex = 1;
  } else if (customHeaders.length > 0) {
    headers = deduplicateHeaders(customHeaders, warnings);
  } else {
    const colCount = parsedRows[0].length;
    headers = Array.from({ length: colCount }, (_, idx) => `column_${idx + 1}`);
  }

  const totalAvailableDataRows = Math.max(0, parsedRows.length - dataStartIndex);
  const truncated = totalAvailableDataRows > maxRows;
  const rowsToProcess = parsedRows.slice(dataStartIndex, dataStartIndex + maxRows);

  const normalizedArrays: string[][] = [];
  const normalizedObjects: Array<Record<string, string>> = [];

  for (let idx = 0; idx < rowsToProcess.length; idx++) {
    if (idx > 0 && idx % limits.yieldBatchSize === 0) {
      await yieldToEventLoop(options.signal);
    }

    const row = rowsToProcess[idx];
    const displayRowNum = idx + dataStartIndex + 1;

    if (row.length < headers.length) {
      warnings.push({
        row: displayRowNum,
        code: 'missing_columns',
        message: `Row ${displayRowNum} has ${row.length} column(s); expected ${headers.length}. Missing cells filled as empty.`,
      });
    } else if (row.length > headers.length) {
      warnings.push({
        row: displayRowNum,
        code: 'extra_columns',
        message: `Row ${displayRowNum} has ${row.length} column(s); expected ${headers.length}. Extra column headers generated.`,
      });
      while (headers.length < row.length) {
        const nextName = `column_${headers.length + 1}`;
        headers.push(nextName);
      }
    }

    if (outputFormat === 'arrays') {
      const padded = [...row];
      while (padded.length < headers.length) padded.push('');
      normalizedArrays.push(padded);
    } else {
      const record: Record<string, string> = {};
      for (let c = 0; c < headers.length; c++) {
        record[headers[c]] = row[c] ?? '';
      }
      normalizedObjects.push(record);
    }
  }

  // Pad earlier rows if later rows expanded headers
  if (outputFormat === 'arrays') {
    for (const arr of normalizedArrays) {
      while (arr.length < headers.length) arr.push('');
    }
  }

  return {
    rows: outputFormat === 'arrays' ? normalizedArrays : normalizedObjects,
    headers,
    rawRowCount: parsedRows.length,
    recordCount: outputFormat === 'arrays' ? normalizedArrays.length : normalizedObjects.length,
    truncated,
    warnings,
    delimiterUsed: delimiter,
  };
}
