import { describe, expect, it } from 'vitest';
import { validateIncomingMessage } from '../core/browser/messaging/messageValidation';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import {
  dataCleaningService,
  dataExportService,
  dataFormattingService,
  dataManipulationService,
  DataTransformationError,
  runBoundedTransformationPreview,
  validateSafeFilename,
  validateSafeRegex,
} from '../core/transformation';
import { SCHEMA_VERSION, Workflow } from '../core/workflow/schema';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { validateWorkflow } from '../core/workflow/validation';

function createPhase14BrowserAdapter(target: 'chrome' | 'firefox'): {
  adapter: IBrowserCompatibilityAdapter;
  downloadsCalled: boolean;
} {
  const base = createPreviewAdapter();
  const state = { downloadsCalled: false };
  const tabs = new Map<number, NormalizedTab>();
  let nextTabId = target === 'chrome' ? 100 : 200;

  const catalogRecords = [
    {
      title: '  <b>Alpha</b>   Mouse &amp; Pad  ',
      category: 'Peripherals',
      price: ' $49.99 ',
      url: 'https://example.com/products/alpha?b=2&a=1#top',
      note: '',
    },
    {
      title: '  Beta   Keyboard  ',
      category: 'Peripherals',
      price: ' $19.50 ',
      url: '/products/beta',
      note: '   ',
    },
    {
      title: '  Alpha Mouse &amp; Pad  ',
      category: 'Peripherals',
      price: ' $49.99 ',
      url: 'https://example.com/products/alpha?a=1&b=2',
      note: null,
      inStock: false,
      ratingCount: 0,
    },
    {
      title: '  Gamma Monitor 4K  ',
      category: 'Displays',
      price: ' $299.00 ',
      url: '/products/gamma',
      note: 'Flagship',
    },
  ];

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    getBrowserInfo() {
      const info = base.getBrowserInfo();
      return {
        ...info,
        name: target === 'chrome' ? 'Chrome' : 'Firefox',
        target,
        platform: target === 'chrome' ? 'chrome-mv3' : 'firefox-webext',
        extensionId: target === 'chrome' ? 'chrome-phase14-id' : 'quickflow@automation.dev',
      };
    },
    tabs: {
      ...base.tabs,
      async createTab(options) {
        const id = nextTabId++;
        const tab: NormalizedTab = {
          id,
          windowId: 1,
          index: 0,
          url: options.url || 'https://example.com/catalog',
          title: 'Catalog Page',
          active: options.active ?? true,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabs.set(id, tab);
        return tab;
      },
      async getActiveTab() {
        return Array.from(tabs.values())[0] ?? null;
      },
      async getTabInfo(tabId: number) {
        const t = tabs.get(tabId);
        if (!t) throw new Error(`Tab ${tabId} not found`);
        return t;
      },
      async navigateTab(tabId, url) {
        const current = tabs.get(tabId);
        if (!current) throw new Error(`Tab ${tabId} not found`);
        const updated = { ...current, url, status: 'complete' as const };
        tabs.set(tabId, updated);
        return updated;
      },
      async listTabs() {
        return Array.from(tabs.values());
      },
      async sendMessage<TResponse = unknown>(_tabId: number, rawMsg: any): Promise<TResponse> {
        const check = validateIncomingMessage(rawMsg);
        if (!check.valid || !check.data) {
          return {
            ok: false,
            error: { code: 'INVALID_MESSAGE', message: check.error || 'Invalid message' },
          } as TResponse;
        }
        const { type, payload } = check.data as { type: string; payload: any };

        if (type === 'EXECUTE_EXTRACT_REPEATING_RECORDS') {
          return {
            ok: true,
            data: {
              action: 'extract_repeating_records',
              selector: payload.containerSelector,
              found: true,
              matchCount: catalogRecords.length,
              count: catalogRecords.length,
              extractedValue: structuredClone(catalogRecords),
              warnings: [],
              textPreview: `${catalogRecords.length} records`,
            },
          } as TResponse;
        }

        return {
          ok: true,
          data: { url: 'https://example.com/catalog', title: 'Catalog Page' },
        } as TResponse;
      },
    },
  };

  return {
    adapter,
    get downloadsCalled() {
      return state.downloadsCalled;
    },
  };
}

describe('Phase 14 — Data Transformation & Local Export', () => {
  describe('DataCleaningService', () => {
    it('cleans text safely without DOM/eval, decoding entities, stripping HTML, normalizing unicode & stripping patterns', () => {
      const input = [
        {
          title: '  <b>Pro\u00A0Mouse</b>\n\n  Edition &amp; More  ',
          sku: 'SKU-[#99]',
          unchanged: 42,
        },
      ];
      const before = JSON.stringify(input);

      const res = dataCleaningService.cleanText(input, {
        sourceVariable: 'items',
        variableName: 'cleaned',
        targetFields: 'title',
        trimWhitespace: true,
        collapseSpaces: true,
        removeLineBreaks: true,
        stripHtmlTags: true,
        decodeHtmlEntities: true,
        unicodeNormalize: 'NFKC',
        caseTransform: 'titlecase',
        stripMode: 'none',
      });

      expect((res.data as any[])[0].title).toBe('Pro Mouse Edition & More');
      expect((res.data as any[])[0].sku).toBe('SKU-[#99]');
      expect(JSON.stringify(input)).toBe(before);

      const stripped = dataCleaningService.cleanText('Code: [ABC-123]!!', {
        sourceVariable: 's',
        variableName: 'out',
        trimWhitespace: true,
        collapseSpaces: true,
        removeLineBreaks: false,
        stripHtmlTags: false,
        decodeHtmlEntities: false,
        unicodeNormalize: 'NFC',
        caseTransform: 'uppercase',
        stripMode: 'regex',
        stripPattern: '\\[.*?\\]|!',
      });
      expect(stripped.data).toBe('CODE:');

      const charsStripped = dataCleaningService.cleanText('($1,299.00)', {
        sourceVariable: 's',
        variableName: 'out',
        trimWhitespace: true,
        collapseSpaces: false,
        removeLineBreaks: false,
        stripHtmlTags: false,
        decodeHtmlEntities: false,
        caseTransform: 'none',
        stripMode: 'characters',
        stripCharacters: '()$,',
      });
      expect(charsStripped.data).toBe('1299.00');
    });

    it('removes empty values recursively while preserving 0 and false when configured', () => {
      const payload = [
        {
          name: 'Widget',
          zeroPrice: 0,
          inStock: false,
          emptyStr: '',
          wsOnly: '   ',
          nullField: null,
          undefField: undefined,
          emptyArr: [],
          emptyObj: {},
          nested: { note: '   ', keep: 'ok', count: 0 },
        },
      ];

      const res = dataCleaningService.removeEmptyValues(payload, {
        sourceVariable: 'raw',
        variableName: 'compact',
        removeNull: true,
        removeUndefined: true,
        removeEmptyStrings: true,
        removeWhitespaceStrings: true,
        removeEmptyArrays: true,
        removeEmptyObjects: true,
        preserveZero: true,
        preserveFalse: true,
        recursive: true,
      });

      const first = (res.data as any[])[0];
      expect(first.zeroPrice).toBe(0);
      expect(first.inStock).toBe(false);
      expect('emptyStr' in first).toBe(false);
      expect('wsOnly' in first).toBe(false);
      expect('nullField' in first).toBe(false);
      expect('emptyArr' in first).toBe(false);
      expect('emptyObj' in first).toBe(false);
      expect(first.nested).toEqual({ keep: 'ok', count: 0 });
    });

    it('removes empty records in all_fields_empty and any_required_empty modes while respecting 0/false', () => {
      const rows = [
        { title: '', price: null },
        { title: '', price: 0, active: false },
        { title: 'Monitor', price: 299 },
      ];

      const allEmpty = dataCleaningService.removeEmptyRecords(rows, {
        sourceVariable: 'rows',
        variableName: 'kept',
        checkMode: 'all_fields_empty',
        preserveZero: true,
        preserveFalse: true,
      });
      expect(allEmpty.data).toHaveLength(2);

      const reqEmpty = dataCleaningService.removeEmptyRecords(rows, {
        sourceVariable: 'rows',
        variableName: 'keptReq',
        checkMode: 'any_required_empty',
        requiredFields: ['title', 'price'],
        preserveZero: true,
        preserveFalse: true,
      });
      expect(reqEmpty.data).toEqual([{ title: 'Monitor', price: 299 }]);
    });

    it('normalizes trimmed field names, numbers, booleans, ISO dates, and relative URLs safely', () => {
      const rows = [
        {
          ' title ': '  Café   Latte  ',
          price: ' $12.50 ',
          available: 'yes',
          added: '2026-04-15',
          link: '/items/1',
        },
      ];

      const res = dataCleaningService.normalizeData(rows, {
        sourceVariable: 'rows',
        variableName: 'norm',
        normalizeStrings: true,
        unicodeForm: 'NFC',
        normalizeNumbers: true,
        normalizeDates: true,
        dateInputFormat: 'yyyy-mm-dd',
        dateOutputFormat: 'date_only',
        dateTimezone: 'UTC',
        normalizeBooleans: true,
        normalizeUrls: true,
        baseUrl: 'https://shop.example.com',
        trimFieldNames: true,
      });

      const out = (res.data as any[])[0];
      expect(out.title).toBe('Café Latte');
      expect(out.price).toBe(12.5);
      expect(out.available).toBe(true);
      expect(out.added).toBe('2026-04-15');
      expect(out.link).toBe('https://shop.example.com/items/1');
    });
  });

  describe('DataManipulationService', () => {
    const sample = [
      { id: '1', category: 'Audio', title: 'Speaker Mini', price: 35, active: true, meta: { rating: 4.2 } },
      { id: '2', category: 'Audio', title: 'Headphones Pro', price: 120, active: false, meta: { rating: 4.8 } },
      { id: '3', category: 'Video', title: 'Webcam HD', price: 60, active: true, meta: { rating: null } },
      { id: '4', category: 'Video', title: 'Tripod Basic', price: 15, active: true, meta: { rating: 4.0 } },
    ];

    it('filters records using operators, rule groups, and AND/OR logic', () => {
      const simpleAnd = dataManipulationService.filterRecords(sample, {
        sourceVariable: 'sample',
        variableName: 'out',
        logicOperator: 'AND',
        rules: [
          { id: 'r1', field: 'active', operator: 'is_true' },
          { id: 'r2', field: 'price', operator: 'greater_than_or_equal', value: '35' },
        ],
      });
      expect((simpleAnd.data as any[]).map((r) => r.id)).toEqual(['1', '3']);

      const groupedOr = dataManipulationService.filterRecords(sample, {
        sourceVariable: 'sample',
        variableName: 'out',
        logicOperator: 'AND',
        rules: [],
        groupLogicOperator: 'OR',
        groups: [
          {
            id: 'g1',
            logicOperator: 'AND',
            rules: [
              { id: 'gr1', field: 'category', operator: 'equals', value: 'Audio' },
              { id: 'gr2', field: 'price', operator: 'less_than', value: '50' },
            ],
          },
          {
            id: 'g2',
            logicOperator: 'AND',
            rules: [{ id: 'gr3', field: 'meta.rating', operator: 'is_empty' }],
          },
        ],
      });
      expect((groupedOr.data as any[]).map((r) => r.id)).toEqual(['1', '3']);
    });

    it('performs stable multi-field non-mutating sort with missingPosition handling', () => {
      const before = JSON.stringify(sample);
      const sorted = dataManipulationService.sortRecords(sample, {
        sourceVariable: 'sample',
        variableName: 'sorted',
        sortRules: [
          { id: 's1', field: 'meta.rating', direction: 'desc', dataType: 'number', missingPosition: 'last' },
          { id: 's2', field: 'title', direction: 'asc', dataType: 'text', caseInsensitive: true },
        ],
      });
      expect((sorted.data as any[]).map((r) => r.id)).toEqual(['2', '1', '4', '3']);
      expect(JSON.stringify(sample)).toBe(before);
    });

    it('selects nested fields with aliases, renames fields with conflict policies, and merges objects', () => {
      const selected = dataManipulationService.selectFields(sample, {
        sourceVariable: 'sample',
        variableName: 'sel',
        fields: [
          { id: '1', sourceField: 'title', alias: 'name' },
          { id: '2', sourceField: 'meta.rating', alias: 'rating' },
        ],
        missingFieldBehavior: 'null',
        preserveNestedStructure: false,
      });
      expect((selected.data as any[])[2]).toEqual({ name: 'Webcam HD', rating: null });

      expect(() =>
        dataManipulationService.renameFields([{ a: 1, b: 2 }], {
          sourceVariable: 's',
          variableName: 'out',
          mappings: [{ id: '1', from: 'a', to: 'b' }],
          conflictPolicy: 'error',
        })
      ).toThrowError(DataTransformationError);

      const renamed = dataManipulationService.renameFields([{ a: 1, b: 2 }], {
        sourceVariable: 's',
        variableName: 'out',
        mappings: [{ id: '1', from: 'a', to: 'b' }],
        conflictPolicy: 'overwrite',
      });
      expect(renamed.data).toEqual([{ b: 1 }]);

      const mergedByKey = dataManipulationService.mergeObjects(
        [
          [{ id: '1', title: 'Mouse', tags: ['usb'] }],
          [{ id: '1', price: 29, tags: ['wireless'] }],
        ],
        {
          sourceVariables: ['a', 'b'],
          variableName: 'merged',
          mergeMode: 'records_by_key',
          matchKey: 'id',
          arrayMergePolicy: 'unique',
          conflictStrategy: 'keep_last',
        }
      );
      expect(mergedByKey.data).toEqual([{ id: '1', title: 'Mouse', price: 29, tags: ['usb', 'wireless'] }]);
    });

    it('splits, groups, and computes sum/average/min/max/median/unique_count metrics safely', () => {
      const splitChunks = dataManipulationService.splitData(sample, {
        sourceVariable: 'sample',
        variableName: 'chunks',
        splitMode: 'fixed_size',
        chunkSize: 3,
      });
      expect(splitChunks.data).toHaveLength(2);
      expect((splitChunks.data as any[][])[0]).toHaveLength(3);

      const splitByProtoField = dataManipulationService.splitData(
        [{ key: '__proto__' }, { key: 'safe' }],
        {
          sourceVariable: 'arr',
          variableName: 'byField',
          splitMode: 'by_field',
          splitField: 'key',
        }
      );
      expect(Object.keys(splitByProtoField.data as object)).toContain('group___proto__');

      const grouped = dataManipulationService.groupRecords(sample, {
        sourceVariable: 'sample',
        variableName: 'grouped',
        groupByFields: ['category'],
        nestedGrouping: false,
        missingValueLabel: 'Missing',
        includeCounts: true,
      });
      expect((grouped.data as any).Audio.count).toBe(2);

      const agg = dataManipulationService.aggregateData(sample, {
        sourceVariable: 'sample',
        variableName: 'agg',
        invalidNumericPolicy: 'ignore',
        metrics: [
          { id: 'm1', operation: 'count', field: 'id', outputField: 'total' },
          { id: 'm2', operation: 'unique_count', field: 'category', outputField: 'uniqueCategories' },
          { id: 'm3', operation: 'sum', field: 'price', outputField: 'sumPrice' },
          { id: 'm4', operation: 'average', field: 'price', outputField: 'avgPrice' },
          { id: 'm5', operation: 'minimum', field: 'price', outputField: 'minPrice' },
          { id: 'm6', operation: 'maximum', field: 'price', outputField: 'maxPrice' },
          { id: 'm7', operation: 'median', field: 'price', outputField: 'medianPrice' },
        ],
      });
      expect(agg.data).toEqual({
        total: 4,
        uniqueCategories: 2,
        sumPrice: 230,
        avgPrice: 57.5,
        minPrice: 15,
        maxPrice: 120,
        medianPrice: 47.5,
      });
    });
  });

  describe('DataFormattingService & Column Mapping', () => {
    it('formats numbers, validates explicit dates (no guessing ambiguous dates), replaces text & extracts patterns', () => {
      const numFormatted = dataFormattingService.formatNumbers(
        [{ total: '1234.5' }],
        {
          sourceVariable: 'rows',
          variableName: 'fmtNum',
          targetFields: ['total'],
          locale: 'en-US',
          style: 'currency',
          currencyCode: 'USD',
          decimals: 2,
          useGrouping: true,
          keepOriginalField: true,
          originalSuffix: '_raw',
          invalidValueBehavior: 'fail',
        }
      );
      expect((numFormatted.data as any[])[0].total).toBe('$1,234.50');
      expect((numFormatted.data as any[])[0].total_raw).toBe('1234.5');

      const dateFormatted = dataFormattingService.formatDates(
        [{ dt: '25/12/2026' }],
        {
          sourceVariable: 'rows',
          variableName: 'fmtDate',
          targetFields: ['dt'],
          inputFormat: 'dd/mm/yyyy',
          outputFormat: 'date_only',
          timezone: 'UTC',
          locale: 'en-US',
          invalidDateBehavior: 'fail',
        }
      );
      expect((dateFormatted.data as any[])[0].dt).toBe('2026-12-25');

      // Invalid calendar date (Feb 30) and mismatched ambiguous slash format must fail explicitly
      expect(() =>
        dataFormattingService.formatDates(
          [{ dt: '2026-02-30' }],
          {
            sourceVariable: 'rows',
            variableName: 'fmtDate',
            targetFields: ['dt'],
            inputFormat: 'yyyy-mm-dd',
            outputFormat: 'iso',
            timezone: 'UTC',
            locale: 'en-US',
            invalidDateBehavior: 'fail',
          }
        )
      ).toThrowError(DataTransformationError);

      expect(() =>
        dataFormattingService.formatDates(
          [{ dt: '15/03/2026' }],
          {
            sourceVariable: 'rows',
            variableName: 'fmtDate',
            targetFields: ['dt'],
            inputFormat: 'mm/dd/yyyy',
            outputFormat: 'date_only',
            timezone: 'UTC',
            locale: 'en-US',
            invalidDateBehavior: 'fail',
          }
        )
      ).toThrowError(DataTransformationError);

      const extractedEmails = dataFormattingService.extractTextPatterns(
        'Reach support@quickflow.dev or billing@quickflow.dev',
        {
          sourceVariable: 'msg',
          variableName: 'emails',
          preset: 'emails',
          pattern: '',
          flags: 'gi',
          extractAll: true,
          captureGroup: 0,
          includeNamedGroups: false,
          outputMode: 'matches',
        }
      );
      expect(extractedEmails.data).toEqual(['support@quickflow.dev', 'billing@quickflow.dev']);

      const attachedNumbers = dataFormattingService.extractTextPatterns(
        [{ caption: 'Order #482 total $95' }],
        {
          sourceVariable: 'rows',
          variableName: 'out',
          sourceField: 'caption',
          preset: 'custom',
          pattern: 'Order #(?<orderId>\\d+)',
          flags: 'i',
          extractAll: false,
          captureGroup: 1,
          includeNamedGroups: true,
          outputMode: 'attach_to_records',
          outputFieldName: 'orderMatch',
        }
      );
      expect((attachedNumbers.data as any[])[0].orderMatch).toEqual({
        orderId: '482',
      });
    });

    it('converts explicit data types and maps columns cleanly while rejecting duplicate output columns', () => {
      const converted = dataFormattingService.convertDataTypes(
        [{ price: '49.95', count: '7', active: 'true', tags: '["a","b"]' }],
        {
          sourceVariable: 'rows',
          variableName: 'typed',
          emptyValuePolicy: 'keep_null',
          strictValidation: true,
          rules: [
            { id: '1', field: 'price', targetType: 'number' },
            { id: '2', field: 'count', targetType: 'integer' },
            { id: '3', field: 'active', targetType: 'boolean' },
            { id: '4', field: 'tags', targetType: 'array' },
          ],
        }
      );
      expect((converted.data as any[])[0]).toEqual({
        price: 49.95,
        count: 7,
        active: true,
        tags: ['a', 'b'],
      });

      const mapped = dataFormattingService.mapColumns(
        [{ item: { title: '  <b>USB Hub</b> ' }, href: '/usb-hub', price: '$24.50' }],
        {
          sourceVariable: 'rows',
          variableName: 'mapped',
          mappings: [
            { id: '1', sourceField: 'item.title', outputField: 'product_name', transform: 'keep_text' },
            {
              id: '2',
              sourceField: 'href',
              outputField: 'product_url',
              transform: 'resolve_url',
              baseUrl: 'https://shop.test',
            },
            { id: '3', sourceField: 'price', outputField: 'amount', transform: 'to_number' },
          ],
        }
      );
      expect((mapped.data as any[])[0]).toEqual({
        product_name: 'USB Hub',
        product_url: 'https://shop.test/usb-hub',
        amount: 24.5,
      });

      expect(() =>
        dataFormattingService.mapColumns([{ a: 1, b: 2 }], {
          sourceVariable: 'rows',
          variableName: 'dup',
          mappings: [
            { id: '1', sourceField: 'a', outputField: 'col', transform: 'none' },
            { id: '2', sourceField: 'b', outputField: 'col', transform: 'none' },
          ],
        })
      ).toThrowError(DataTransformationError);
    });
  });

  describe('DataExportService (CSV / JSON / TXT Generation Only)', () => {
    it('generates RFC-4180 CSV with BOM, custom delimiters, array policies, and GeneratedFileData metadata', () => {
      const records = [
        {
          name: 'Pro "Studio", Mic',
          notes: 'Line 1\nLine 2',
          tags: ['audio', 'usb'],
          meta: { brand: 'QF' },
          discount: '',
        },
      ];

      const res = dataExportService.generateCsv(records, {
        sourceVariable: 'records',
        variableName: 'csvContent',
        fileVariableName: 'generatedFile',
        filename: 'products.csv',
        includeHeaders: true,
        columns: [
          { id: '1', sourceField: 'name', headerName: 'Product Name', enabled: true },
          { id: '2', sourceField: 'notes', headerName: 'Notes', enabled: true },
          { id: '3', sourceField: 'tags', headerName: 'Tags', enabled: true },
          { id: '4', sourceField: 'meta.brand', headerName: 'Brand', enabled: true },
          { id: '5', sourceField: 'discount', headerName: 'Discount', enabled: true },
        ],
        delimiter: ',',
        quoteChar: '"',
        lineEnding: '\r\n',
        includeBom: true,
        emptyValueBehavior: 'na_text',
        flattenNestedObjects: true,
        arrayPolicy: 'join',
      });

      expect(res.file.filename).toBe('products.csv');
      expect(res.file.format).toBe('csv');
      expect(res.file.mimeType).toBe('text/csv;charset=utf-8');
      expect(res.file.encoding).toBe('utf-8');
      expect(res.file.content.startsWith('\uFEFF')).toBe(true);
      expect(res.file.content).toContain('"Pro ""Studio"", Mic"');
      expect(res.file.content).toContain('"Line 1\nLine 2"');
      expect(res.file.content).toContain('audio; usb');
      expect(res.file.content).toContain('N/A');
    });

    it('generates JSON (pretty/compact, rootMode, circular protection) and TXT reports cleanly', () => {
      const circular: any = { a: 1 };
      circular.self = circular;
      expect(() =>
        dataExportService.generateJson(circular, {
          sourceVariable: 'circ',
          variableName: 'jsonContent',
          filename: 'bad.json',
          prettyPrint: true,
          indentSpaces: 2,
          flattenNestedObjects: false,
          rootMode: 'object',
          rootKey: 'data',
        })
      ).toThrowError(DataTransformationError);

      const jsonRes = dataExportService.generateJson(
        [{ title: 'Alpha', secret: 'hidden' }],
        {
          sourceVariable: 'items',
          variableName: 'jsonContent',
          filename: 'report.json',
          prettyPrint: true,
          indentSpaces: 2,
          excludeFields: ['secret'],
          flattenNestedObjects: false,
          rootMode: 'object',
          rootKey: 'products',
        }
      );
      expect(jsonRes.file.format).toBe('json');
      expect(JSON.parse(jsonRes.file.content)).toEqual({ products: [{ title: 'Alpha' }] });

      const txtRes = dataExportService.generateTextFile(
        [{ title: 'Mouse', price: 49 }],
        {
          sourceVariable: 'items',
          variableName: 'textContent',
          filename: 'summary.txt',
          contentMode: 'records',
          recordTemplate: '- {{title}}: ${{price}}',
          recordSeparator: '\n',
          headerText: '=== REPORT ===',
          footerText: '=== END ===',
          lineEnding: '\n',
        }
      );
      expect(txtRes.file.format).toBe('txt');
      expect(txtRes.file.content).toBe('=== REPORT ===\n- Mouse: $49\n=== END ===');
    });
  });

  describe('Security Guards, Resource Caps, Cancellation & Bounded Preview', () => {
    it('rejects ReDoS patterns, path-traversal filenames, giant inputs, and respects AbortSignal', () => {
      const redos = validateSafeRegex('(a+)+$', 'g');
      expect(redos.valid).toBe(false);

      expect(validateSafeFilename('../evil.csv', 'csv').valid).toBe(false);
      expect(validateSafeFilename('sub/file.csv', 'csv').valid).toBe(false);
      expect(validateSafeFilename('safe-report_01.csv', 'csv')).toMatchObject({
        valid: true,
        filename: 'safe-report_01.csv',
      });

      const oversized = new Array(25001).fill({ x: 1 });
      expect(() =>
        dataCleaningService.removeEmptyRecords(oversized, {
          sourceVariable: 'big',
          variableName: 'out',
          checkMode: 'all_fields_empty',
          preserveZero: true,
          preserveFalse: true,
        })
      ).toThrowError(DataTransformationError);

      const ctrl = new AbortController();
      ctrl.abort();
      expect(() =>
        dataManipulationService.filterRecords([{ a: 1 }], {
          sourceVariable: 'a',
          variableName: 'b',
          logicOperator: 'AND',
          rules: [{ id: '1', field: 'a', operator: 'is_not_empty' }],
        }, ctrl.signal)
      ).toThrowError(DataTransformationError);
    });

    it('bounds TransformationPreviewService to <= 20 items cleanly without throwing on missing fields', () => {
      const large = Array.from({ length: 45 }, (_, i) => ({ title: ` Item ${i} `, price: i * 10 }));
      const preview = runBoundedTransformationPreview(
        'clean_text',
        { sourceVariable: 'items', variableName: 'cleaned', trimWhitespace: true, collapseSpaces: true },
        { items: large }
      );
      expect(preview.ok).toBe(true);
      expect(preview.inputCount).toBe(20);
      expect(preview.outputCount).toBe(20);
      expect((preview.previewData as any[])).toHaveLength(20);
    });
  });

  describe('Workflow Validation & Cross-Browser E2E Execution (Chrome + Firefox Adapters)', () => {
    const phase14TemplateIds = [
      'tmpl_phase14_product_data_cleaner',
      'tmpl_phase14_product_data_mapping',
      'tmpl_phase14_filter_sort_products',
      'tmpl_phase14_generate_csv',
      'tmpl_phase14_generate_json_report',
    ] as const;

    it('validates all 5 Phase 14 sample workflows cleanly via validateWorkflow()', () => {
      for (const id of phase14TemplateIds) {
        const wf = TEMPLATE_WORKFLOWS.find((t) => t.id === id);
        expect(wf).toBeDefined();
        const res = validateWorkflow(wf as Workflow);
        expect({ id, isValid: res.isValid, errors: res.errors }).toEqual({
          id,
          isValid: true,
          errors: [],
        });
      }
    });

    it.each(['chrome', 'firefox'] as const)(
      'executes all 5 Phase 14 workflows end-to-end under %s adapter without calling downloads or dumping raw exports in logs',
      async (browserTarget) => {
        for (const id of phase14TemplateIds) {
          const wf = structuredClone(TEMPLATE_WORKFLOWS.find((t) => t.id === id)!);
          const { adapter, downloadsCalled } = createPhase14BrowserAdapter(browserTarget);
          const engine = new WorkflowEngine(adapter);
          const snap = await engine.executeToCompletion(wf);

          expect({ id, status: snap.status, error: snap.error }).toEqual({
            id,
            status: 'completed',
            error: null,
          });
          expect(downloadsCalled).toBe(false);

          if (id === 'tmpl_phase14_product_data_cleaner') {
            expect(Array.isArray(snap.variables?.rawProducts)).toBe(true);
            expect((snap.variables?.rawProducts as any[])).toHaveLength(4);
            expect((snap.variables?.uniqueProducts as any[])).toHaveLength(3);
            expect((snap.variables?.uniqueProducts as any[])[0].title).toBe('Alpha Mouse & Pad');
            // Original extracted variable remains untouched
            expect((snap.variables?.rawProducts as any[])[0].title).toContain('<b>Alpha</b>');
          } else if (id === 'tmpl_phase14_product_data_mapping') {
            const mapped = snap.variables?.mappedProducts as any[];
            expect(mapped).toHaveLength(4);
            expect(mapped[0]).toEqual({
              productName: 'Alpha Mouse & Pad',
              priceAmount: 49.99,
              productUrl: 'https://example.com/products/alpha?b=2&a=1#top',
            });
          } else if (id === 'tmpl_phase14_filter_sort_products') {
            const sorted = snap.variables?.sortedItems as any[];
            // Gamma (299), Alpha (49.99), Alpha dup (49.99) — Beta ($19.50) filtered out
            expect(sorted).toHaveLength(3);
            expect(sorted.map((item) => item.price)).toEqual([49.99, 49.99, 299]);
          } else if (id === 'tmpl_phase14_generate_csv') {
            const csv = snap.variables?.csvContent as string;
            const file = snap.generatedFiles?.generatedFile;
            expect(typeof csv).toBe('string');
            expect(csv.startsWith('\uFEFFProduct Name,Price,URL')).toBe(true);
            expect(file).toBeDefined();
            expect(file?.filename).toBe('products.csv');
            expect(file?.format).toBe('csv');
            // Logs must contain metadata only, never raw multi-line CSV dump
            const exportLogs = snap.logs.filter((l) => l.category === 'export');
            expect(exportLogs).toHaveLength(1);
            expect(JSON.stringify(exportLogs[0])).not.toContain('Product Name,Price,URL');
          } else if (id === 'tmpl_phase14_generate_json_report') {
            const jsonStr = snap.variables?.jsonContent as string;
            const parsed = JSON.parse(jsonStr);
            expect(parsed.categories.Peripherals.itemCount).toBe(3);
            expect(parsed.categories.Displays.totalValue).toBe(299);
            expect(snap.generatedFiles?.generatedFile?.filename).toBe('product-report.json');
          }
        }
      }
    );
  });
});
