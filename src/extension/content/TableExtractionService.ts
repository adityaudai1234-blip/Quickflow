import {
  AutomationDomResultData,
  ExecuteExtractHtmlTablePayload,
  ExecuteExtractTableColumnsPayload,
  ExecuteExtractTableRowsPayload,
} from '../../core/browser/messaging/messageTypes';
import { ContentActionError } from './domActions';
import {
  assertNotAborted,
  clampMaxElements,
  processExtractedText,
  readElementText,
  waitForMatchedElements,
} from './DOMExtractionService';

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export interface ParsedTableResult {
  headers: string[];
  rows: string[][];
  records: Record<string, string>[];
  rowCount: number;
  columnCount: number;
  warnings: string[];
}

function getTagName(el: Element | null | undefined): string {
  return String(el?.tagName || '').toUpperCase();
}

function getChildrenArray(el: Element | null | undefined): HTMLElement[] {
  if (!el) return [];
  if (el.children && el.children.length >= 0) {
    return Array.from(el.children) as HTMLElement[];
  }
  return [];
}

/**
 * Checks whether a <tr> belongs directly to targetTable (ignoring any nested <table> inside a cell).
 */
function belongsDirectlyToTable(tr: HTMLElement, targetTable: HTMLElement): boolean {
  let curr: Element | null = (tr as unknown as { parentElement?: Element | null }).parentElement ?? null;
  while (curr) {
    const tag = getTagName(curr);
    if (tag === 'TABLE') {
      return curr === targetTable;
    }
    curr = (curr as unknown as { parentElement?: Element | null }).parentElement ?? null;
  }
  return true;
}

function collectTableRowSections(tableEl: HTMLElement): {
  headRows: HTMLElement[];
  bodyRows: HTMLElement[];
  footRows: HTMLElement[];
  hasNestedTable: boolean;
} {
  const headRows: HTMLElement[] = [];
  const bodyRows: HTMLElement[] = [];
  const footRows: HTMLElement[] = [];
  let hasNestedTable = false;

  const directChildren = getChildrenArray(tableEl);
  if (directChildren.length > 0) {
    for (const child of directChildren) {
      const tag = getTagName(child);
      if (tag === 'THEAD') {
        for (const sub of getChildrenArray(child)) {
          if (getTagName(sub) === 'TR') headRows.push(sub);
        }
      } else if (tag === 'TBODY') {
        for (const sub of getChildrenArray(child)) {
          if (getTagName(sub) === 'TR') bodyRows.push(sub);
        }
      } else if (tag === 'TFOOT') {
        for (const sub of getChildrenArray(child)) {
          if (getTagName(sub) === 'TR') footRows.push(sub);
        }
      } else if (tag === 'TR') {
        bodyRows.push(child);
      }
    }
    if (typeof tableEl.querySelector === 'function') {
      hasNestedTable = Boolean(tableEl.querySelector('table'));
    }
    if (headRows.length > 0 || bodyRows.length > 0 || footRows.length > 0) {
      return { headRows, bodyRows, footRows, hasNestedTable };
    }
  }

  // Fallback for minimal DOM environments without .children on table sections
  const allTr = typeof tableEl.querySelectorAll === 'function'
    ? (Array.from(tableEl.querySelectorAll('tr')) as HTMLElement[])
    : [];
  for (const tr of allTr) {
    if (!belongsDirectlyToTable(tr, tableEl)) {
      hasNestedTable = true;
      continue;
    }
    const parentTag = getTagName((tr as unknown as { parentElement?: Element | null }).parentElement);
    if (parentTag === 'THEAD') {
      headRows.push(tr);
    } else if (parentTag === 'TFOOT') {
      footRows.push(tr);
    } else {
      bodyRows.push(tr);
    }
  }

  return { headRows, bodyRows, footRows, hasNestedTable };
}

function getRowCells(tr: HTMLElement): HTMLElement[] {
  const children = getChildrenArray(tr).filter((el) => {
    const tag = getTagName(el);
    return tag === 'TH' || tag === 'TD';
  });
  if (children.length > 0) return children;
  const cellsProp = (tr as unknown as { cells?: ArrayLike<HTMLElement> }).cells;
  if (cellsProp && cellsProp.length > 0) {
    return Array.from(cellsProp);
  }
  return [];
}

function readCellText(
  cell: HTMLElement,
  options: { trimWhitespace: boolean; normalizeWhitespace: boolean }
): string {
  const raw = readElementText(cell, 'innerText');
  return processExtractedText(raw, {
    trimWhitespace: options.trimWhitespace,
    normalizeWhitespace: options.normalizeWhitespace,
  });
}

function expandRowMatrix(
  trList: HTMLElement[],
  options: { trimWhitespace: boolean; normalizeWhitespace: boolean }
): { matrix: string[][]; hasSpanningCells: boolean } {
  const activeRowspans = new Map<number, { remaining: number; value: string }>();
  const matrix: string[][] = [];
  let hasSpanningCells = false;

  for (const tr of trList) {
    const rowCells: string[] = [];
    const cells = getRowCells(tr);
    let colIdx = 0;

    const consumeSpansAtCol = () => {
      while (activeRowspans.has(colIdx)) {
        const span = activeRowspans.get(colIdx)!;
        rowCells[colIdx] = span.value;
        if (span.remaining <= 1) {
          activeRowspans.delete(colIdx);
        } else {
          activeRowspans.set(colIdx, { remaining: span.remaining - 1, value: span.value });
        }
        colIdx++;
      }
    };

    for (const cell of cells) {
      consumeSpansAtCol();
      const rawColspan = Number.parseInt(String(cell.getAttribute?.('colspan') ?? '1'), 10);
      const rawRowspan = Number.parseInt(String(cell.getAttribute?.('rowspan') ?? '1'), 10);
      const colspan = Number.isFinite(rawColspan) && rawColspan > 1 ? Math.min(rawColspan, 50) : 1;
      const rowspan = Number.isFinite(rawRowspan) && rawRowspan > 1 ? Math.min(rawRowspan, 50) : 1;
      if (colspan > 1 || rowspan > 1) {
        hasSpanningCells = true;
      }

      const val = readCellText(cell, options);
      for (let c = 0; c < colspan; c++) {
        rowCells[colIdx + c] = val;
        if (rowspan > 1) {
          activeRowspans.set(colIdx + c, { remaining: rowspan - 1, value: val });
        }
      }
      colIdx += colspan;
    }

    // Drain any trailing active rowspans past the last explicit cell in this row
    const maxSpanCol = activeRowspans.size > 0 ? Math.max(...Array.from(activeRowspans.keys())) : -1;
    while (colIdx <= maxSpanCol) {
      if (activeRowspans.has(colIdx)) {
        const span = activeRowspans.get(colIdx)!;
        rowCells[colIdx] = span.value;
        if (span.remaining <= 1) {
          activeRowspans.delete(colIdx);
        } else {
          activeRowspans.set(colIdx, { remaining: span.remaining - 1, value: span.value });
        }
      } else if (rowCells[colIdx] === undefined) {
        rowCells[colIdx] = '';
      }
      colIdx++;
    }

    matrix.push(rowCells);
  }

  return { matrix, hasSpanningCells };
}

function deduplicateHeaders(rawHeaders: string[], columnCount: number): {
  headers: string[];
  renamedDuplicates: string[];
} {
  const headers: string[] = [];
  const used = new Set<string>();
  const renamedDuplicates: string[] = [];

  for (let i = 0; i < columnCount; i++) {
    let base = (rawHeaders[i] || '').trim();
    if (!base) {
      base = `Column_${i + 1}`;
    }
    if (RESERVED_KEYS.has(base)) {
      base = `${base}_col`;
    }

    let candidate = base;
    if (used.has(candidate)) {
      let suffix = 2;
      while (used.has(`${base}_${suffix}`)) {
        suffix++;
      }
      candidate = `${base}_${suffix}`;
      renamedDuplicates.push(`"${base}" -> "${candidate}"`);
    }
    used.add(candidate);
    headers.push(candidate);
  }

  return { headers, renamedDuplicates };
}

export function parseHtmlTableElement(
  tableEl: HTMLElement,
  options: {
    hasHeaders?: boolean;
    headerRowIndex?: number;
    includeFooter?: boolean;
    maxRows?: number;
    trimWhitespace?: boolean;
    normalizeWhitespace?: boolean;
  } = {}
): ParsedTableResult {
  const trimWhitespace = options.trimWhitespace !== false;
  const normalizeWhitespace = options.normalizeWhitespace !== false;
  const hasHeaders = options.hasHeaders !== false;
  const headerRowIndex = Math.max(0, Math.floor(options.headerRowIndex ?? 0));
  const maxRows = clampMaxElements(options.maxRows ?? 200);
  const warnings: string[] = [];

  if (getTagName(tableEl) !== 'TABLE') {
    warnings.push(`Matched element <${getTagName(tableEl).toLowerCase() || 'unknown'}> is not a <table>.`);
  }

  const { headRows, bodyRows, footRows, hasNestedTable } = collectTableRowSections(tableEl);
  if (hasNestedTable) {
    warnings.push('Nested <table> detected inside cell; nested table rows were excluded from parent rows.');
  }

  let headerSourceRows: HTMLElement[] = [];
  let dataSourceRows: HTMLElement[] = [];

  if (hasHeaders) {
    if (headRows.length > 0) {
      headerSourceRows = headRows;
      dataSourceRows = [...bodyRows, ...(options.includeFooter ? footRows : [])];
    } else {
      const combined = [...bodyRows, ...(options.includeFooter ? footRows : [])];
      if (headerRowIndex < combined.length) {
        headerSourceRows = [combined[headerRowIndex]];
        dataSourceRows = combined.filter((_, idx) => idx !== headerRowIndex);
      } else {
        dataSourceRows = combined;
      }
    }
  } else {
    dataSourceRows = [...headRows, ...bodyRows, ...(options.includeFooter ? footRows : [])];
  }

  const totalDataAvailable = dataSourceRows.length;
  if (totalDataAvailable > maxRows) {
    dataSourceRows = dataSourceRows.slice(0, maxRows);
    warnings.push(`Table contained ${totalDataAvailable} data rows; truncated to maxRows (${maxRows}).`);
  }

  const combinedTrs = [...headerSourceRows, ...dataSourceRows];
  const { matrix, hasSpanningCells } = expandRowMatrix(combinedTrs, {
    trimWhitespace,
    normalizeWhitespace,
  });

  if (hasSpanningCells) {
    warnings.push('Table uses colspan/rowspan cells; grid cells were expanded for alignment.');
  }

  const headerMatrixCount = headerSourceRows.length;
  const columnCount = matrix.reduce((max, r) => Math.max(max, r.length), 0);

  let rawHeaderRow: string[] = [];
  if (hasHeaders && headerMatrixCount > 0) {
    const pickedIdx = headRows.length > 0
      ? Math.min(headerRowIndex, headerMatrixCount - 1)
      : 0;
    rawHeaderRow = matrix[pickedIdx] || [];
  } else if (columnCount > 0) {
    rawHeaderRow = Array.from({ length: columnCount }, (_, i) => `Column_${i + 1}`);
  }

  const { headers, renamedDuplicates } = deduplicateHeaders(rawHeaderRow, columnCount);
  if (renamedDuplicates.length > 0) {
    warnings.push(`Duplicate column headers normalized: ${renamedDuplicates.join(', ')}.`);
  }

  const dataMatrix = matrix.slice(headerMatrixCount).map((row) => {
    const padded = row.slice(0, columnCount);
    while (padded.length < columnCount) {
      padded.push('');
    }
    return padded;
  });

  const records = dataMatrix.map((row) => {
    const obj: Record<string, string> = {};
    for (let i = 0; i < headers.length; i++) {
      obj[headers[i]] = row[i] ?? '';
    }
    return obj;
  });

  return {
    headers,
    rows: dataMatrix,
    records,
    rowCount: dataMatrix.length,
    columnCount,
    warnings,
  };
}

export class TableExtractionService {
  static async extractHtmlTable(
    doc: Document,
    payload: ExecuteExtractHtmlTablePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const tableEl = matches[0] || null;
    if (!tableEl) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'TABLE_NOT_FOUND',
          `No HTML table matched selector "${payload.selector}".`
        );
      }
      const emptyVal =
        payload.outputFormat === 'objects' || payload.outputFormat === 'arrays'
          ? []
          : { headers: [], rows: [], records: [], rowCount: 0, columnCount: 0, warnings: [] };
      return {
        action: 'extract_html_table',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        count: 0,
        headers: [],
        warnings: [],
        extractedValue: emptyVal,
        textPreview: '0 rows',
      };
    }

    const parsed = parseHtmlTableElement(tableEl, {
      hasHeaders: payload.hasHeaders !== false,
      headerRowIndex: payload.headerRowIndex,
      includeFooter: Boolean(payload.includeFooter),
      maxRows: payload.maxRows ?? 200,
      trimWhitespace: payload.trimWhitespace !== false,
      normalizeWhitespace: payload.normalizeWhitespace !== false,
    });

    const extractedValue =
      payload.outputFormat === 'objects'
        ? parsed.records
        : payload.outputFormat === 'arrays'
        ? parsed.rows
        : parsed;

    return {
      action: 'extract_html_table',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      tagName: tableEl.tagName?.toLowerCase(),
      count: parsed.rowCount,
      headers: parsed.headers,
      warnings: parsed.warnings,
      extractedValue,
      textPreview: `${parsed.rowCount} rows × ${parsed.columnCount} cols (${parsed.headers.slice(0, 3).join(', ')})`.slice(0, 140),
    };
  }

  static async extractTableRows(
    doc: Document,
    payload: ExecuteExtractTableRowsPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const tableEl = matches[0] || null;
    if (!tableEl) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'TABLE_NOT_FOUND',
          `No HTML table matched selector "${payload.selector}" for Extract Table Rows.`
        );
      }
      return {
        action: 'extract_table_rows',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        count: 0,
        headers: [],
        warnings: [],
        extractedValue: [],
        textPreview: '0 rows',
      };
    }

    const startRow = Math.max(0, Math.floor(payload.startRow ?? 0));
    const maxRows = clampMaxElements(payload.maxRows ?? 100);
    const parsed = parseHtmlTableElement(tableEl, {
      hasHeaders: payload.hasHeaders !== false,
      headerRowIndex: payload.headerRowIndex,
      maxRows: Math.min(500, startRow + maxRows),
      trimWhitespace: payload.trimWhitespace !== false,
      normalizeWhitespace: payload.normalizeWhitespace !== false,
    });

    const slicedRows = parsed.rows.slice(startRow, startRow + maxRows);
    const slicedRecords = parsed.records.slice(startRow, startRow + maxRows);
    const extractedValue = payload.rowFormat === 'arrays' ? slicedRows : slicedRecords;

    return {
      action: 'extract_table_rows',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      tagName: tableEl.tagName?.toLowerCase(),
      count: extractedValue.length,
      headers: parsed.headers,
      warnings: parsed.warnings,
      extractedValue,
      textPreview: `${extractedValue.length} rows (${parsed.headers.slice(0, 3).join(', ')})`.slice(0, 140),
    };
  }

  static async extractTableColumns(
    doc: Document,
    payload: ExecuteExtractTableColumnsPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const tableEl = matches[0] || null;
    if (!tableEl) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'TABLE_NOT_FOUND',
          `No HTML table matched selector "${payload.selector}" for Extract Table Columns.`
        );
      }
      return {
        action: 'extract_table_columns',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        count: 0,
        headers: [],
        warnings: [],
        extractedValue: payload.outputMode === 'single_array' ? [] : {},
        textPreview: '0 columns',
      };
    }

    const parsed = parseHtmlTableElement(tableEl, {
      hasHeaders: payload.hasHeaders !== false,
      headerRowIndex: payload.headerRowIndex,
      maxRows: payload.maxRows ?? 200,
      trimWhitespace: payload.trimWhitespace !== false,
      normalizeWhitespace: payload.normalizeWhitespace !== false,
    });

    const requested = Array.isArray(payload.columnNames)
      ? payload.columnNames.map((s) => s.trim()).filter(Boolean)
      : [];

    const selectedIndices: number[] = [];
    const warnings = [...parsed.warnings];

    if (requested.length === 0) {
      for (let i = 0; i < parsed.headers.length; i++) {
        selectedIndices.push(i);
      }
    } else {
      for (const req of requested) {
        if (/^\d+$/.test(req)) {
          const idx = Number.parseInt(req, 10);
          if (idx >= 0 && idx < parsed.headers.length) {
            if (!selectedIndices.includes(idx)) selectedIndices.push(idx);
          } else {
            warnings.push(`Column index ${req} is out of range (0–${Math.max(0, parsed.headers.length - 1)}).`);
          }
        } else {
          const exactIdx = parsed.headers.findIndex((h) => h === req);
          const ciIdx = exactIdx >= 0
            ? exactIdx
            : parsed.headers.findIndex((h) => h.toLowerCase() === req.toLowerCase());
          if (ciIdx >= 0) {
            if (!selectedIndices.includes(ciIdx)) selectedIndices.push(ciIdx);
          } else {
            warnings.push(`Column header "${req}" was not found in table headers [${parsed.headers.join(', ')}].`);
          }
        }
      }
    }

    if (requested.length > 0 && selectedIndices.length === 0 && payload.required !== false) {
      throw new ContentActionError(
        'TABLE_NOT_FOUND',
        `None of the requested columns (${requested.join(', ')}) were found in table headers [${parsed.headers.join(', ')}].`
      );
    }

    const columnMap: Record<string, string[]> = {};
    for (const idx of selectedIndices) {
      const header = parsed.headers[idx];
      columnMap[header] = parsed.rows.map((r) => r[idx] ?? '');
    }

    const selectedHeaders = selectedIndices.map((idx) => parsed.headers[idx]);
    const extractedValue =
      payload.outputMode === 'single_array' && selectedHeaders.length > 0
        ? columnMap[selectedHeaders[0]]
        : payload.outputMode === 'single_array'
        ? []
        : columnMap;

    return {
      action: 'extract_table_columns',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      tagName: tableEl.tagName?.toLowerCase(),
      count: parsed.rowCount,
      headers: selectedHeaders,
      warnings,
      extractedValue,
      textPreview: `${selectedHeaders.length} column(s) × ${parsed.rowCount} rows`.slice(0, 140),
    };
  }
}
