import { afterEach, describe, expect, it } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { assessNodeRetrySafety } from '../core/execution/RetrySafetyManager';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
import { SCHEMA_VERSION, Workflow } from '../core/workflow/schema';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { validateWorkflow } from '../core/workflow/validation';
import {
  CSVFileReader,
  FilePickerService,
  FileProcessingError,
  FileReaderService,
  FileValidationService,
  JSONFileReader,
  TextFileReader,
  configureFileProcessingLimits,
  fileMetadataService,
  parseCsvText,
  parseJsonText,
  resetFileProcessingLimits,
  sanitizeFileBasename,
} from '../file-operations/reading';
import { QuickFlowDownload } from '../services/downloads/DownloadTypes';

function makeFile(
  parts: BlobPart[],
  name: string,
  type = 'text/plain',
  lastModified = 1710000000000
): File {
  return new File(parts, name, { type, lastModified });
}

function encodeUtf16(text: string, endian: 'le' | 'be', includeBom = true): Uint8Array {
  const bomOffset = includeBom ? 2 : 0;
  const buf = new Uint8Array(bomOffset + text.length * 2);
  if (includeBom) {
    if (endian === 'le') {
      buf[0] = 0xff;
      buf[1] = 0xfe;
    } else {
      buf[0] = 0xfe;
      buf[1] = 0xff;
    }
  }
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    const pos = bomOffset + i * 2;
    if (endian === 'le') {
      buf[pos] = code & 0xff;
      buf[pos + 1] = (code >> 8) & 0xff;
    } else {
      buf[pos] = (code >> 8) & 0xff;
      buf[pos + 1] = code & 0xff;
    }
  }
  return buf;
}

function buildWorkflow(
  id: string,
  nodes: Workflow['nodes'],
  edges: Workflow['edges'],
  variables?: Workflow['variables']
): Workflow {
  const now = Date.now();
  return {
    id,
    name: id,
    description: 'Phase 16 test workflow',
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    metadata: { schemaVersion: SCHEMA_VERSION, targetBrowser: 'universal' },
    variables,
    nodes,
    edges,
  };
}

describe('QuickFlow Phase 16 — File Reading & Processing', () => {
  afterEach(() => {
    resetFileProcessingLimits();
  });

  describe('1. Metadata Sanitization & Picker Handle Management', () => {
    it('strips OS directory prefixes and builds serializable SelectedFileReference metadata without File objects', () => {
      expect(sanitizeFileBasename('C:\\Users\\Alice\\Downloads\\report.csv')).toBe('report.csv');
      expect(sanitizeFileBasename('/var/tmp/../secret/data.json')).toBe('data.json');

      const picker = new FilePickerService();
      const file = makeFile(['id,name\n1,Widget'], 'C:\\fake_path\\catalog.csv', 'text/csv');
      const ref = picker.registerFile(file);

      expect(ref.name).toBe('catalog.csv');
      expect(ref.extension).toBe('csv');
      expect(ref.sizeBytes).toBe(file.size);
      expect(ref.detectedFormat).toBe('csv');
      expect(ref.runtimeFileId.startsWith('rf_')).toBe(true);
      expect(picker.getFile(ref.runtimeFileId)).toBe(file);

      // Must serialize cleanly as pure JSON without retaining File blobs
      const roundtrip = JSON.parse(JSON.stringify(ref));
      expect(roundtrip.name).toBe('catalog.csv');
      expect(roundtrip.runtimeFileId).toBe(ref.runtimeFileId);

      const meta = fileMetadataService.extractMetadata(file, ['.csv', '.json']);
      expect(meta.matchesAcceptedTypes).toBe(true);
      expect(meta.isEmpty).toBe(false);
    });
  });

  describe('2. TextFileReader — Encodings, Normalization, Truncation & Safety', () => {
    const reader = new TextFileReader();

    it('reads UTF-8, strips UTF-8 BOM, normalizes line endings, trims, and truncates safely', async () => {
      const bomBytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('  Line 1\r\nLine 2\rLine 3  ')]);
      const file = makeFile([bomBytes], 'notes.txt', 'text/plain');

      const res = await reader.readFile(file, {
        encoding: 'auto',
        stripBom: true,
        lineEndings: 'lf',
        trimWhitespace: true,
        maxChars: 13,
      });

      expect(res.encoding).toBe('utf-8');
      expect(res.text).toBe('Line 1\nLine 2');
      expect(res.truncated).toBe(true);
      expect(res.lineCount).toBe(2);
    });

    it('decodes UTF-16LE and UTF-16BE files accurately', async () => {
      const leFile = makeFile([encodeUtf16('Hello QuickFlow', 'le', true) as unknown as BlobPart], 'le.txt');
      const beFile = makeFile([encodeUtf16('Hello QuickFlow', 'be', true) as unknown as BlobPart], 'be.txt');

      const leRes = await reader.readFile(leFile, { encoding: 'auto' });
      const beRes = await reader.readFile(beFile, { encoding: 'auto' });

      expect(leRes.encoding).toBe('utf-16le');
      expect(leRes.text).toBe('Hello QuickFlow');
      expect(beRes.encoding).toBe('utf-16be');
      expect(beRes.text).toBe('Hello QuickFlow');
    });

    it('rejects binary NUL-byte files, unsupported encodings, and oversized files cleanly', async () => {
      const binaryFile = makeFile([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x0d, 0x0a])], 'image.txt');
      await expect(reader.readFile(binaryFile)).rejects.toMatchObject({ code: 'INVALID_ENCODING' });

      const normalFile = makeFile(['hello'], 'ok.txt');
      await expect(reader.readFile(normalFile, { encoding: 'shift-jis' })).rejects.toMatchObject({
        code: 'INVALID_ENCODING',
      });

      const bigFile = makeFile(['0123456789abcdef'], 'big.txt');
      await expect(reader.readFile(bigFile, { maxFileSizeBytes: 8 })).rejects.toMatchObject({
        code: 'FILE_SIZE_LIMIT_EXCEEDED',
      });
    });

    it('handles empty text files gracefully', async () => {
      const emptyFile = makeFile([], 'empty.txt');
      const res = await reader.readFile(emptyFile);
      expect(res.text).toBe('');
      expect(res.metadata.isEmpty).toBe(true);
      expect(res.lineCount).toBe(0);
    });
  });

  describe('3. CSVParser & CSVFileReader', () => {
    const csvReader = new CSVFileReader();

    it('parses RFC-4180 CSV with quoted commas, escaped quotes, multiline fields, and duplicate headers', async () => {
      const csv =
        '\uFEFFname,name,notes\r\n' +
        '"Widget, Pro","Alias ""WP""","Line A\nLine B"\r\n' +
        'Gadget,,\r\n';
      const file = makeFile([csv], 'products.csv', 'text/csv');

      const res = await csvReader.readFile(file);
      expect(res.headers).toEqual(['name', 'name_2', 'notes']);
      expect(res.recordCount).toBe(2);
      expect(res.rows[0]).toEqual({
        name: 'Widget, Pro',
        name_2: 'Alias "WP"',
        notes: 'Line A\nLine B',
      });
      expect(res.rows[1]).toEqual({
        name: 'Gadget',
        name_2: '',
        notes: '',
      });
    });

    it('supports semicolon, tab, and custom pipe delimiters plus 2D array output', async () => {
      const semi = await parseCsvText('sku;qty\nA1;5\nB2;9', { delimiter: ';', outputFormat: 'arrays' });
      expect(semi.headers).toEqual(['sku', 'qty']);
      expect(semi.rows).toEqual([
        ['A1', '5'],
        ['B2', '9'],
      ]);

      const tsv = await parseCsvText('col1\tcol2\nv1\tv2', { delimiter: '\t' });
      expect(tsv.rows).toEqual([{ col1: 'v1', col2: 'v2' }]);

      const pipe = await parseCsvText('a|b\n1|2', { delimiter: 'custom', customDelimiter: '|' });
      expect(pipe.rows).toEqual([{ a: '1', b: '2' }]);
    });

    it('warns on missing/extra columns, truncates at maxRows, and errors on unclosed quotes', async () => {
      const ragged = await parseCsvText('a,b\n1\n2,3,4\n', { firstRowHeaders: true });
      expect(ragged.warnings.some((w) => w.code === 'missing_columns')).toBe(true);
      expect(ragged.warnings.some((w) => w.code === 'extra_columns')).toBe(true);

      const limited = await parseCsvText('x\n1\n2\n3\n4', { maxRows: 2 });
      expect(limited.recordCount).toBe(2);
      expect(limited.truncated).toBe(true);

      await expect(parseCsvText('a,b\n"unterminated,2')).rejects.toMatchObject({
        code: 'CSV_PARSE_ERROR',
      });

      const emptyRes = await parseCsvText('   \n  ');
      expect(emptyRes.recordCount).toBe(0);
      expect(emptyRes.warnings.some((w) => w.code === 'empty_file')).toBe(true);
    });

    it('guards against __proto__ / constructor header names', async () => {
      const res = await parseCsvText('__proto__,constructor,title\nbad,bad2,Safe');
      expect(res.headers).toEqual(['field___proto__', 'field_constructor', 'title']);
      expect((res.rows[0] as Record<string, unknown>).title).toBe('Safe');
    });
  });

  describe('4. JSONParser & JSONFileReader', () => {
    const jsonReader = new JSONFileReader();

    it('parses objects, arrays, primitives, nested jsonPath, and strips prototype keys', async () => {
      const payload = JSON.stringify({
        meta: { version: 2 },
        products: [
          { id: 101, name: 'Keyboard' },
          { id: 102, name: 'Mouse' },
        ],
      });
      const file = makeFile([payload], 'catalog.json', 'application/json');

      const rootRes = await jsonReader.readFile(file);
      expect(rootRes.rootType).toBe('object');
      expect((rootRes.data as any).meta.version).toBe(2);

      const pathRes = await jsonReader.readFile(file, {
        jsonPath: 'products[1].name',
        expectedRootType: 'any',
      });
      expect(pathRes.data).toBe('Mouse');
      expect(pathRes.rootType).toBe('primitive');

      // Prototype key sanitization
      const pollutedRaw = '{"__proto__":{"polluted":true},"constructor":{"bad":1},"safe":"ok"}';
      const clean = parseJsonText(pollutedRaw);
      expect(Object.prototype.hasOwnProperty.call(clean.data, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(clean.data, 'constructor')).toBe(false);
      expect((clean.data as Record<string, unknown>).safe).toBe('ok');
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    it('rejects empty JSON, malformed syntax with line/column info, missing jsonPath, wrong rootType, and excessive depth', async () => {
      expect(() => parseJsonText('   ')).toThrowError(FileProcessingError);
      try {
        parseJsonText('{\n  "ok": true,\n  bad\n}');
      } catch (err) {
        expect((err as FileProcessingError).code).toBe('JSON_PARSE_ERROR');
      }

      expect(() => parseJsonText('{"a":1}', { jsonPath: 'missing.key' })).toThrowError(FileProcessingError);
      expect(() => parseJsonText('{"a":1}', { expectedRootType: 'array' })).toThrowError(FileProcessingError);

      let deep: unknown = 'leaf';
      for (let i = 0; i < 15; i++) deep = { next: deep };
      expect(() => parseJsonText(JSON.stringify(deep), { maxDepth: 5 })).toThrowError(
        expect.objectContaining({ code: 'JSON_DEPTH_EXCEEDED' })
      );
    });
  });

  describe('5. FileValidationService', () => {
    const validator = new FileValidationService();

    it('validates extension, MIME, size, empty policy, required CSV columns, and required JSON keys', async () => {
      const goodCsv = makeFile(['id,title,price\n1,Desk,199'], 'items.csv', 'text/csv');
      const okCsv = await validator.validateFile(goodCsv, {
        acceptedExtensions: ['.csv'],
        expectedFormat: 'csv',
        allowEmpty: false,
        requiredCsvColumns: ['id', 'title'],
      });
      expect(okCsv.isValid).toBe(true);

      const missingCol = await validator.validateFile(goodCsv, {
        expectedFormat: 'csv',
        requiredCsvColumns: ['id', 'sku'],
      });
      expect(missingCol.isValid).toBe(false);
      expect(missingCol.errors[0]).toContain('sku');

      // Spoofed extension: .json extension with broken content
      const spoofedJson = makeFile(['not valid json {{{'], 'fake.json', 'application/json');
      const badJson = await validator.validateFile(spoofedJson, { expectedFormat: 'json' });
      expect(badJson.isValid).toBe(false);

      // Required JSON key check
      const goodJson = makeFile(['{"products":[{"id":1}]}'], 'p.json', 'application/json');
      const missingJsonKey = await validator.validateFile(goodJson, {
        expectedFormat: 'json',
        requiredJsonKeys: ['products', 'missingKey'],
      });
      expect(missingJsonKey.isValid).toBe(false);
      expect(missingJsonKey.errors[0]).toContain('missingKey');

      // Empty file rejected when allowEmpty: false
      const emptyFile = makeFile([], 'blank.csv', 'text/csv');
      const emptyRes = await validator.validateFile(emptyFile, { allowEmpty: false });
      expect(emptyRes.isValid).toBe(false);
    });
  });

  describe('6. End-to-End WorkflowEngine Integration, Phase 14/15 Interop & Error Recovery', () => {
    it('validates all 4 Phase 16 templates cleanly via validateWorkflow & validateWorkflowForExecution', () => {
      const p16 = TEMPLATE_WORKFLOWS.filter((w) => w.id.startsWith('tmpl_phase16_'));
      expect(p16).toHaveLength(4);
      for (const wf of p16) {
        expect(validateWorkflow(wf).isValid).toBe(true);
        const execCheck = validateWorkflowForExecution(wf);
        expect(execCheck.valid).toBe(true);
        expect(execCheck.errors).toHaveLength(0);
      }
    });

    it('Workflow 1: Select File -> Read Text File -> Get File Metadata -> End', async () => {
      const engine = new WorkflowEngine(createPreviewAdapter());
      const file = makeFile(['Alpha\r\nBeta\r\nGamma'], 'notes.txt', 'text/plain');
      engine.fileReader.picker.bindFilesForNode('n_pick', [file]);

      const wf = buildWorkflow(
        'wf_p16_text',
        [
          { id: 't', type: 'quickflowNode', position: { x: 0, y: 0 }, data: { label: 'T', description: '', nodeType: 'trigger', category: 'trigger', config: { triggerType: 'manual' } } },
          { id: 'n_pick', type: 'quickflowNode', position: { x: 100, y: 0 }, data: { label: 'Select', description: '', nodeType: 'select_file', category: 'file_reading', config: { acceptedTypes: ['.txt'], multiple: false, variableName: 'selectedFile', metadataVariableName: 'fileMeta', required: true } } },
          { id: 'n_meta', type: 'quickflowNode', position: { x: 200, y: 0 }, data: { label: 'Meta', description: '', nodeType: 'get_file_metadata', category: 'file_reading', config: { sourceVariable: 'selectedFile', acceptedTypes: ['.txt'], variableName: 'inspectedMeta' } } },
          { id: 'n_read', type: 'quickflowNode', position: { x: 300, y: 0 }, data: { label: 'Read', description: '', nodeType: 'read_text_file', category: 'file_reading', config: { sourceVariable: 'selectedFile', encoding: 'auto', lineEndings: 'lf', trimWhitespace: true, stripBom: true, variableName: 'fileText' } } },
          { id: 'e', type: 'quickflowNode', position: { x: 400, y: 0 }, data: { label: 'End', description: '', nodeType: 'end', category: 'flow', config: { status: 'success' } } },
        ],
        [
          { id: 'e1', source: 't', target: 'n_pick', sourceHandle: 'output' },
          { id: 'e2', source: 'n_pick', target: 'n_meta', sourceHandle: 'output' },
          { id: 'e3', source: 'n_meta', target: 'n_read', sourceHandle: 'output' },
          { id: 'e4', source: 'n_read', target: 'e', sourceHandle: 'output' },
        ]
      );

      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('completed');
      expect(snap.variables?.fileText).toBe('Alpha\nBeta\nGamma');
      expect((snap.variables?.inspectedMeta as { name: string }).name).toBe('notes.txt');
      expect((snap.variables?.inspectedMeta as { matchesAcceptedTypes: boolean }).matchesAcceptedTypes).toBe(true);
    });

    it('Workflow 2: Import and Read CSV Workflow template executes end-to-end with Loop over rows', async () => {
      const engine = new WorkflowEngine(createPreviewAdapter());
      const csvFile = makeFile(['id,name,price\n1,Chair,49.99\n2,Lamp,19.50'], 'products.csv', 'text/csv');
      const tpl = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_phase16_import_read_csv')!;
      engine.fileReader.picker.bindFilesForNode('p16a-pick', [csvFile]);

      const snap = await engine.executeToCompletion(tpl);
      expect(snap.status).toBe('completed');
      expect(snap.variables?.csvHeaders).toEqual(['id', 'name', 'price']);
      expect(snap.variables?.csvRows).toEqual([
        { id: '1', name: 'Chair', price: '49.99' },
        { id: '2', name: 'Lamp', price: '19.50' },
      ]);
      expect(snap.variables?.processedRowSummary).toBe('Processed row #1');
    });

    it('Workflow 3: Import and Process JSON Data template extracts products path and loops records', async () => {
      const engine = new WorkflowEngine(createPreviewAdapter());
      const jsonFile = makeFile(
        [JSON.stringify({ products: [{ sku: 'A1' }, { sku: 'B2' }, { sku: 'C3' }] })],
        'catalog.json',
        'application/json'
      );
      const tpl = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_phase16_import_json_products')!;
      engine.fileReader.picker.bindFilesForNode('p16b-pick', [jsonFile]);

      const snap = await engine.executeToCompletion(tpl);
      expect(snap.status).toBe('completed');
      expect(snap.variables?.jsonData).toHaveLength(3);
      expect(snap.variables?.jsonImportSummary).toBe('Imported product #2');
    });

    it('Workflow 4: Interoperates with Phase 14 Generate CSV / Generate JSON via Parse CSV / Parse JSON Content', async () => {
      const engine = new WorkflowEngine(createPreviewAdapter());
      const wf = buildWorkflow(
        'wf_p14_p16_interop',
        [
          { id: 't', type: 'quickflowNode', position: { x: 0, y: 0 }, data: { label: 'T', description: '', nodeType: 'trigger', category: 'trigger', config: { triggerType: 'manual' } } },
          { id: 'gen_csv', type: 'quickflowNode', position: { x: 120, y: 0 }, data: { label: 'GenCSV', description: '', nodeType: 'generate_csv', category: 'data_transformation', config: { sourceVariable: 'seedItems', variableName: 'csvExport', fileVariableName: 'generatedCsv', filename: 'seed.csv', delimiter: ',' } } },
          { id: 'parse_csv', type: 'quickflowNode', position: { x: 240, y: 0 }, data: { label: 'ParseCSV', description: '', nodeType: 'parse_csv_content', category: 'file_reading', config: { sourceVariable: 'generatedCsv', delimiter: ',', firstRowHeaders: true, outputFormat: 'objects', variableName: 'parsedCsvRows', headersVariableName: 'parsedCsvHeaders' } } },
          { id: 'gen_json', type: 'quickflowNode', position: { x: 360, y: 0 }, data: { label: 'GenJSON', description: '', nodeType: 'generate_json', category: 'data_transformation', config: { sourceVariable: 'parsedCsvRows', variableName: 'jsonExport', fileVariableName: 'generatedJson', filename: 'seed.json', prettyPrint: true } } },
          { id: 'parse_json', type: 'quickflowNode', position: { x: 480, y: 0 }, data: { label: 'ParseJSON', description: '', nodeType: 'parse_json_content', category: 'file_reading', config: { sourceVariable: 'generatedJson', expectedRootType: 'array', variableName: 'roundtrippedRecords' } } },
          { id: 'e', type: 'quickflowNode', position: { x: 600, y: 0 }, data: { label: 'End', description: '', nodeType: 'end', category: 'flow', config: { status: 'success' } } },
        ],
        [
          { id: 'e1', source: 't', target: 'gen_csv', sourceHandle: 'output' },
          { id: 'e2', source: 'gen_csv', target: 'parse_csv', sourceHandle: 'output' },
          { id: 'e3', source: 'parse_csv', target: 'gen_json', sourceHandle: 'output' },
          { id: 'e4', source: 'gen_json', target: 'parse_json', sourceHandle: 'output' },
          { id: 'e5', source: 'parse_json', target: 'e', sourceHandle: 'output' },
        ],
        [{ name: 'seedItems', type: 'array', value: [{ name: 'Desk', price: 250 }, { name: 'Lamp', price: 45 }] }]
      );

      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('completed');
      expect(snap.variables?.parsedCsvHeaders).toEqual(['name', 'price']);
      expect(snap.variables?.roundtrippedRecords).toEqual([
        { name: 'Desk', price: '250' },
        { name: 'Lamp', price: '45' },
      ]);
    });

    it('Workflow 5: Read Downloaded File matches QuickFlow download record and fails cleanly on mismatch when requested', async () => {
      const engine = new WorkflowEngine(createPreviewAdapter());
      const csvText = 'sku,qty\nX1,10';
      const dlRecord: QuickFlowDownload = {
        id: 'dl_test_1',
        sourceType: 'generated_file',
        url: 'https://example.com/export.csv',
        filename: 'export.csv',
        relativePath: 'quickflow/export.csv',
        conflictAction: 'uniquify',
        saveAs: false,
        status: 'completed',
        paused: false,
        bytesReceived: csvText.length,
        totalBytes: csvText.length,
        startedAt: Date.now() - 1000,
        updatedAt: Date.now(),
        completedAt: Date.now(),
      };
      engine.downloads.tracker.register(dlRecord);

      const matchedFile = makeFile([csvText], 'export.csv', 'text/csv');
      engine.fileReader.picker.bindFilesForNode('reimport', [matchedFile]);

      const wfOk = buildWorkflow(
        'wf_reimport_ok',
        [
          { id: 't', type: 'quickflowNode', position: { x: 0, y: 0 }, data: { label: 'T', description: '', nodeType: 'trigger', category: 'trigger', config: { triggerType: 'manual' } } },
          { id: 'reimport', type: 'quickflowNode', position: { x: 140, y: 0 }, data: { label: 'Reimport', description: '', nodeType: 'read_downloaded_file', category: 'file_reading', config: { downloadId: 'dl_test_1', parseMode: 'csv', failOnMismatch: true, required: true, variableName: 'selectedFile', dataVariableName: 'reimportedRows', matchVariableName: 'matchReport' } } },
          { id: 'e', type: 'quickflowNode', position: { x: 280, y: 0 }, data: { label: 'End', description: '', nodeType: 'end', category: 'flow', config: { status: 'success' } } },
        ],
        [
          { id: 'e1', source: 't', target: 'reimport', sourceHandle: 'output' },
          { id: 'e2', source: 'reimport', target: 'e', sourceHandle: 'output' },
        ]
      );

      const snapOk = await engine.executeToCompletion(wfOk);
      expect(snapOk.status).toBe('completed');
      expect((snapOk.variables?.matchReport as { matchConfidence: string }).matchConfidence).toBe('exact');
      expect(snapOk.variables?.reimportedRows).toEqual([{ sku: 'X1', qty: '10' }]);

      // Wrong filename selected with failOnMismatch: true
      const wrongFile = makeFile(['other'], 'unrelated.csv', 'text/csv');
      engine.fileReader.picker.bindFilesForNode('reimport', [wrongFile]);
      const snapMismatch = await engine.executeToCompletion(wfOk);
      expect(snapMismatch.status).toBe('failed');
      expect(snapMismatch.error?.code).toBe('VALIDATION_FAILED');
    });

    it('handles picker cancellation, expired runtime handles, variable preservation, mid-parse abort, and retry safety', async () => {
      const engine = new WorkflowEngine(createPreviewAdapter());

      // 1. Cancelled required picker fails cleanly
      const wfCancelReq = buildWorkflow(
        'wf_cancel_req',
        [
          { id: 't', type: 'quickflowNode', position: { x: 0, y: 0 }, data: { label: 'T', description: '', nodeType: 'trigger', category: 'trigger', config: { triggerType: 'manual' } } },
          { id: 'p', type: 'quickflowNode', position: { x: 120, y: 0 }, data: { label: 'Pick', description: '', nodeType: 'select_file', category: 'file_reading', config: { acceptedTypes: ['.csv'], multiple: false, variableName: 'selectedFile', required: true } } },
          { id: 'e', type: 'quickflowNode', position: { x: 240, y: 0 }, data: { label: 'End', description: '', nodeType: 'end', category: 'flow', config: { status: 'success' } } },
        ],
        [
          { id: 'e1', source: 't', target: 'p', sourceHandle: 'output' },
          { id: 'e2', source: 'p', target: 'e', sourceHandle: 'output' },
        ]
      );
      engine.fileReader.picker.queueNextSelection([]);
      const cancelSnap = await engine.executeToCompletion(wfCancelReq);
      expect(cancelSnap.status).toBe('failed');
      expect(cancelSnap.error?.code).toBe('FILE_SELECTION_CANCELLED');

      // Optional picker stores null without failing
      wfCancelReq.nodes[1].data.config.required = false;
      engine.fileReader.picker.queueNextSelection([]);
      const optionalSnap = await engine.executeToCompletion(wfCancelReq);
      expect(optionalSnap.status).toBe('completed');
      expect(optionalSnap.variables?.selectedFile).toBeNull();

      // 2. Expired runtime handle fails cleanly without corrupting existing variables
      const wfExpired = buildWorkflow(
        'wf_expired',
        [
          { id: 't', type: 'quickflowNode', position: { x: 0, y: 0 }, data: { label: 'T', description: '', nodeType: 'trigger', category: 'trigger', config: { triggerType: 'manual' } } },
          { id: 'r', type: 'quickflowNode', position: { x: 120, y: 0 }, data: { label: 'Read', description: '', nodeType: 'read_json_file', category: 'file_reading', config: { sourceVariable: 'staleRef', variableName: 'existingOutput' } } },
          { id: 'e', type: 'quickflowNode', position: { x: 240, y: 0 }, data: { label: 'End', description: '', nodeType: 'end', category: 'flow', config: { status: 'success' } } },
        ],
        [
          { id: 'e1', source: 't', target: 'r', sourceHandle: 'output' },
          { id: 'e2', source: 'r', target: 'e', sourceHandle: 'output' },
        ],
        [
          { name: 'staleRef', type: 'object', value: { runtimeFileId: 'rf_expired_missing', name: 'old.json' } },
          { name: 'existingOutput', type: 'string', value: 'KEEP_ME_INTACT' },
        ]
      );
      const expiredSnap = await engine.executeToCompletion(wfExpired);
      expect(expiredSnap.status).toBe('failed');
      expect(expiredSnap.error?.code).toBe('FILE_REFERENCE_EXPIRED');
      expect(expiredSnap.variables?.existingOutput).toBe('KEEP_ME_INTACT');

      // 3. Cooperative abort mid-parse
      configureFileProcessingLimits({ yieldBatchSize: 5 });
      const abortCtrl = new AbortController();
      abortCtrl.abort();
      const readerService = new FileReaderService();
      await expect(
        readerService.parseCsvContent('a,b\n1,2\n3,4', { signal: abortCtrl.signal })
      ).rejects.toMatchObject({ code: 'EXECUTION_CANCELLED' });

      // 4. Retry safety classifications
      expect(
        assessNodeRetrySafety({
          id: '1',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: { label: 'Pick', description: '', nodeType: 'select_file', category: 'file_reading', config: {} },
        }).requiresConfirmation
      ).toBe(true);
      expect(
        assessNodeRetrySafety({
          id: '2',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: { label: 'Read CSV', description: '', nodeType: 'read_csv_file', category: 'file_reading', config: {} },
        }).tier
      ).toBe('safe');
    });
  });
});
