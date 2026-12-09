import {
  PreviewStructuredExtractionPayload,
  PreviewStructuredExtractionResult,
} from '../../core/browser/messaging/messageTypes';
import { RepeatingRecordFieldConfig } from '../../core/workflow/schema';
import { JSONLDExtractionService } from './JSONLDExtractionService';
import { MetadataExtractionService } from './MetadataExtractionService';
import { MicrodataExtractionService } from './MicrodataExtractionService';
import { StructuredRecordExtractionService } from './StructuredRecordExtractionService';
import { TableExtractionService } from './TableExtractionService';

function splitListField(val: unknown): string[] {
  if (Array.isArray(val)) {
    return val.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof val === 'string') {
    return val
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Executes a non-destructive read-only structured extraction preview on the active DOM
 * for any of the 8 DOM-based Phase 12 structured extraction nodes.
 */
export async function runStructuredPreview(
  doc: Document,
  payload: PreviewStructuredExtractionPayload,
  signal?: AbortSignal
): Promise<PreviewStructuredExtractionResult> {
  const cfg = (payload.config || {}) as Record<string, unknown>;
  const pageUrl = typeof doc.location?.href === 'string' ? doc.location.href : undefined;

  try {
    switch (payload.nodeType) {
      case 'extract_html_table': {
        const res = await TableExtractionService.extractHtmlTable(
          doc,
          {
            selector: String(cfg.selector || 'table'),
            selectorType: cfg.selectorType === 'xpath' ? 'xpath' : 'css',
            hasHeaders: cfg.hasHeaders !== false,
            headerRowIndex: Number(cfg.headerRowIndex ?? 0),
            includeFooter: Boolean(cfg.includeFooter),
            outputFormat: 'structured',
            maxRows: Math.min(25, Number(cfg.maxRows ?? 25)),
            trimWhitespace: cfg.trimWhitespace !== false,
            normalizeWhitespace: cfg.normalizeWhitespace !== false,
            waitForElement: false,
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'HTML Table Preview',
          count: res.count ?? 0,
          headers: res.headers || [],
          columns: res.headers || [],
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }

      case 'extract_table_rows': {
        const res = await TableExtractionService.extractTableRows(
          doc,
          {
            selector: String(cfg.selector || 'table'),
            selectorType: cfg.selectorType === 'xpath' ? 'xpath' : 'css',
            hasHeaders: cfg.hasHeaders !== false,
            headerRowIndex: Number(cfg.headerRowIndex ?? 0),
            startRow: Number(cfg.startRow ?? 0),
            maxRows: Math.min(15, Number(cfg.maxRows ?? 15)),
            rowFormat: cfg.rowFormat === 'arrays' ? 'arrays' : 'objects',
            trimWhitespace: cfg.trimWhitespace !== false,
            normalizeWhitespace: cfg.normalizeWhitespace !== false,
            waitForElement: false,
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'Table Rows Preview',
          count: res.count ?? 0,
          headers: res.headers || [],
          columns: res.headers || [],
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }

      case 'extract_table_columns': {
        const res = await TableExtractionService.extractTableColumns(
          doc,
          {
            selector: String(cfg.selector || 'table'),
            selectorType: cfg.selectorType === 'xpath' ? 'xpath' : 'css',
            columnNames: splitListField(cfg.columnNames),
            hasHeaders: cfg.hasHeaders !== false,
            headerRowIndex: Number(cfg.headerRowIndex ?? 0),
            maxRows: Math.min(15, Number(cfg.maxRows ?? 15)),
            outputMode: cfg.outputMode === 'single_array' ? 'single_array' : 'map',
            trimWhitespace: cfg.trimWhitespace !== false,
            normalizeWhitespace: cfg.normalizeWhitespace !== false,
            waitForElement: false,
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'Table Columns Preview',
          count: res.count ?? 0,
          headers: res.headers || [],
          columns: res.headers || [],
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }

      case 'extract_json_ld': {
        const res = await JSONLDExtractionService.extractJsonLd(
          doc,
          {
            schemaType: typeof cfg.schemaType === 'string' ? cfg.schemaType : '',
            index: Number(cfg.index ?? 0),
            extractAll: Boolean(cfg.extractAll),
            jsonPath: typeof cfg.jsonPath === 'string' ? cfg.jsonPath : '',
            selectedFields: splitListField(cfg.selectedFields),
            flattenGraph: cfg.flattenGraph !== false,
            maxOutputBytes: 131072,
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'JSON-LD Preview',
          count: res.matchCount ?? 0,
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }

      case 'extract_microdata': {
        const res = await MicrodataExtractionService.extractMicrodata(
          doc,
          {
            itemTypeFilter: typeof cfg.itemTypeFilter === 'string' ? cfg.itemTypeFilter : '',
            rootSelector: typeof cfg.rootSelector === 'string' ? cfg.rootSelector : '',
            multiple: cfg.multiple !== false,
            maxItems: Math.min(10, Number(cfg.maxItems ?? 10)),
            includeAttributes: cfg.includeAttributes !== false,
            trimWhitespace: cfg.trimWhitespace !== false,
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'Microdata Preview',
          count: res.matchCount ?? 0,
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }

      case 'extract_open_graph': {
        const res = await MetadataExtractionService.extractOpenGraph(
          doc,
          {
            properties: splitListField(cfg.properties),
            resolveUrls: cfg.resolveUrls !== false,
            stripPrefix: Boolean(cfg.stripPrefix),
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'Open Graph Preview',
          count: res.count ?? 0,
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }

      case 'extract_meta_tags': {
        const res = await MetadataExtractionService.extractMetaTags(
          doc,
          {
            filterNames: splitListField(cfg.filterNames),
            includeStandard: cfg.includeStandard !== false,
            includeProperty: cfg.includeProperty !== false,
            includeHttpEquiv: Boolean(cfg.includeHttpEquiv),
            preserveMultiple: cfg.preserveMultiple !== false,
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'Meta Tags Preview',
          count: res.count ?? 0,
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }

      case 'extract_repeating_records': {
        const fields = Array.isArray(cfg.fields)
          ? (cfg.fields as RepeatingRecordFieldConfig[]).map((f) => ({
              ...f,
              // In preview mode treat fields softly so partial mappings still display diagnostics
              required: false,
            }))
          : [];
        const res = await StructuredRecordExtractionService.extractRepeatingRecords(
          doc,
          {
            containerSelector: String(cfg.containerSelector || '.product-card'),
            containerSelectorType: cfg.containerSelectorType === 'xpath' ? 'xpath' : 'css',
            fields,
            maxRecords: Math.min(10, Number(cfg.maxRecords ?? 10)),
            skipEmptyRecords: cfg.skipEmptyRecords !== false,
            waitForElement: false,
            required: false,
          },
          signal
        );
        return {
          found: Boolean(res.found),
          nodeType: payload.nodeType,
          summary: res.textPreview || 'Repeating Records Preview',
          count: res.matchCount ?? 0,
          headers: res.headers || [],
          columns: res.headers || [],
          sampleData: res.extractedValue,
          warnings: res.warnings || [],
          url: pageUrl,
        };
      }
    }
  } catch (err) {
    return {
      found: false,
      nodeType: payload.nodeType,
      summary: 'Preview failed',
      count: 0,
      sampleData: null,
      warnings: [],
      error: err instanceof Error ? err.message : 'Unable to preview structured extraction.',
      url: pageUrl,
    };
  }
}
