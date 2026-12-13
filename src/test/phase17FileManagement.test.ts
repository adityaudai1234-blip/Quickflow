import { describe, expect, it, vi } from 'vitest';
import { ChromeDownloadsAdapter } from '../core/browser/chrome/chromeDownloads';
import { FirefoxDownloadsAdapter } from '../core/browser/firefox/firefoxDownloads';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter } from '../core/browser/types';
import { ExecutionActionError } from '../core/execution/ContentScriptBridge';
import { assessNodeRetrySafety } from '../core/execution/RetrySafetyManager';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
import { BUILT_IN_TEMPLATES } from '../core/templates/builtInTemplates';
import { SCHEMA_VERSION, Workflow } from '../core/workflow/schema';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { validateWorkflow } from '../core/workflow/validation';
import {
  DownloadCleanupService,
  DownloadOrganizationService,
  DownloadSearchService,
  FileConflictResolver,
  FileManagementService,
  FilenameTemplateEngine,
} from '../file-operations/management';
import { DownloadManager } from '../services/downloads/DownloadManager';
import {
  DOWNLOAD_HISTORY_STORAGE_KEY,
  QuickFlowDownload,
} from '../services/downloads/DownloadTypes';

function createMemoryAdapter(): {
  adapter: IBrowserCompatibilityAdapter;
  downloadsMock: {
    download: ReturnType<typeof vi.fn>;
    search: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    erase: ReturnType<typeof vi.fn>;
    show: ReturnType<typeof vi.fn>;
    showDefaultFolder: ReturnType<typeof vi.fn>;
    open: ReturnType<typeof vi.fn>;
    removeFile: ReturnType<typeof vi.fn>;
  };
  storeMap: Map<string, unknown>;
} {
  const storeMap = new Map<string, unknown>();
  const base = createPreviewAdapter();
  const downloadsMock = {
    download: vi.fn(async () => 701),
    search: vi.fn(async () => [
      {
        id: 701,
        url: 'https://example.com/file.csv',
        filename: 'file.csv',
        state: 'completed' as const,
        rawState: 'complete' as const,
        paused: false,
        bytesReceived: 2048,
        totalBytes: 2048,
        startTime: new Date().toISOString(),
        exists: true,
      },
    ]),
    get: vi.fn(async () => null),
    cancel: vi.fn(async () => {}),
    erase: vi.fn(async (q: { id?: number }) => (q.id ? [q.id] : [])),
    show: vi.fn(async () => {}),
    showDefaultFolder: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    removeFile: vi.fn(async () => {}),
  };

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    target: 'chrome',
    isExtensionContext: true,
    permissions: {
      ...base.permissions,
      contains: vi.fn(async () => true),
      request: vi.fn(async () => true),
    },
    storage: {
      local: {
        get: async (keys) => {
          const out: Record<string, unknown> = {};
          const keyArr = Array.isArray(keys) ? keys : keys ? [keys] : Array.from(storeMap.keys());
          for (const k of keyArr) {
            if (storeMap.has(k)) out[k] = storeMap.get(k);
          }
          return out as any;
        },
        set: async (items) => {
          for (const [k, v] of Object.entries(items)) {
            storeMap.set(k, v);
          }
        },
        remove: async (keys) => {
          const keyArr = Array.isArray(keys) ? keys : [keys];
          for (const k of keyArr) storeMap.delete(k);
        },
        clear: async () => {
          storeMap.clear();
        },
      },
      session: base.storage.session,
    },
    downloads: {
      download: downloadsMock.download,
      search: downloadsMock.search,
      get: downloadsMock.get,
      cancel: downloadsMock.cancel,
      erase: downloadsMock.erase,
      show: downloadsMock.show,
      showDefaultFolder: downloadsMock.showDefaultFolder,
      open: downloadsMock.open,
      removeFile: downloadsMock.removeFile,
      getCapabilities: () => ({
        show: true,
        showDefaultFolder: true,
        open: true,
        removeFile: true,
        erase: true,
        renameCompletedFile: false as const,
      }),
      onChanged: () => () => {},
      onCreated: () => () => {},
    },
  };

  return { adapter, downloadsMock, storeMap };
}

function sampleRecord(overrides: Partial<QuickFlowDownload> = {}): QuickFlowDownload {
  const now = Date.now();
  return {
    id: `qf_${Math.random().toString(36).slice(2, 8)}`,
    browserDownloadId: 101,
    sourceType: 'url',
    url: 'https://example.com/report.csv',
    filename: 'report.csv',
    relativePath: 'quickflow/report.csv',
    subfolder: 'quickflow',
    conflictAction: 'uniquify',
    saveAs: false,
    status: 'completed',
    paused: false,
    bytesReceived: 1024,
    totalBytes: 1024,
    percentage: 100,
    startedAt: now - 10_000,
    updatedAt: now - 5_000,
    completedAt: now - 5_000,
    workflowId: 'wf_test',
    workflowName: 'Sales Export',
    canRetry: true,
    exists: true,
    ...overrides,
  };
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
    description: 'Phase 17 test workflow',
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    metadata: { schemaVersion: SCHEMA_VERSION, targetBrowser: 'universal' },
    variables,
    nodes,
    edges,
  };
}

describe('QuickFlow Phase 17 — Advanced File Management', () => {
  describe('1. FilenameTemplateEngine & FileNamingService', () => {
    it('evaluates built-in tokens, variables, zero-padded counters, case styles, and safe subfolders', () => {
      const engine = new FilenameTemplateEngine();
      const fixedDate = new Date(2026, 2, 14, 9, 5, 7);

      const res = engine.render(
        '{{workflowName}}-{{date}}-{{counter:4}}-{{region}}.{{extension}}',
        {
          baseFilename: 'Catalog Dump.csv',
          workflowName: 'Weekly Products',
          counter: 7,
          date: fixedDate,
          variables: { region: 'EU West' },
        },
        {
          subfolder: 'quickflow/reports',
          caseStyle: 'kebab',
        }
      );

      expect(res.filename).toBe('weekly-products-2026-03-14-0007-eu-west.csv');
      expect(res.subfolder).toBe('quickflow/reports');
      expect(res.relativePath).toBe('quickflow/reports/weekly-products-2026-03-14-0007-eu-west.csv');
      expect(res.truncated).toBe(false);
    });

    it('sanitizes Windows reserved names, invalid chars, and truncates safely preserving extension', () => {
      const engine = new FilenameTemplateEngine();
      const reserved = engine.render('CON', {}, {});
      expect(reserved.filename).toBe('file_CON');

      const dirty = engine.render('bad<>name:*?.json', {}, {});
      expect(dirty.filename).toBe('bad__name___.json');

      const long = engine.render(`${'a'.repeat(240)}.csv`, {}, { maxLength: 60 });
      expect(long.filename.length).toBeLessThanOrEqual(60);
      expect(long.filename.endsWith('.csv')).toBe(true);
      expect(long.truncated).toBe(true);
    });

    it('rejects unclosed tokens, arbitrary JS expressions, and path traversal sequences', () => {
      const engine = new FilenameTemplateEngine();
      expect(() => engine.render('{{date', {}, {})).toThrowError(ExecutionActionError);
      expect(() => engine.render('{{eval("1+1")}}.txt', {}, {})).toThrowError(ExecutionActionError);
      expect(() => engine.render('{{a}}{{b', {}, {})).toThrowError(ExecutionActionError);
      expect(() =>
        engine.render('{{folder}}/report.csv', { variables: { folder: '../../etc' } }, {})
      ).toThrowError(ExecutionActionError);
      expect(() => engine.render('report.csv', {}, { subfolder: '../secret' })).toThrowError(
        ExecutionActionError
      );
    });
  });

  describe('2. FileConflictResolver', () => {
    const resolver = new FileConflictResolver();
    const existing = [
      sampleRecord({ id: 'dl1', filename: 'export.csv', relativePath: 'exports/export.csv' }),
      sampleRecord({ id: 'dl2', filename: 'export (1).csv', relativePath: 'exports/export (1).csv' }),
    ];

    it('resolves numeric_suffix, timestamp, unique_id, replace, skip, and error deterministically', () => {
      const num = resolver.resolve({
        filename: 'export.csv',
        subfolder: 'exports',
        strategy: 'numeric_suffix',
        existingDownloads: existing,
      });
      expect(num.hasConflict).toBe(true);
      expect(num.resolvedFilename).toBe('export (2).csv');
      expect(num.shouldDownload).toBe(true);
      expect(num.caveat.toLowerCase()).toContain('history');

      const ts = resolver.resolve({
        filename: 'export.csv',
        subfolder: 'exports',
        strategy: 'timestamp',
        existingDownloads: existing,
      });
      expect(ts.hasConflict).toBe(true);
      expect(ts.resolvedFilename).toMatch(/^export_\d{8}_\d{6}\.csv$/);

      const uid = resolver.resolve({
        filename: 'export.csv',
        subfolder: 'exports',
        strategy: 'unique_id',
        existingDownloads: existing,
      });
      expect(uid.resolvedFilename).toMatch(/^export_[a-z0-9-]+\.csv$/);

      const rep = resolver.resolve({
        filename: 'export.csv',
        subfolder: 'exports',
        strategy: 'replace',
        existingDownloads: existing,
      });
      expect(rep.browserConflictAction).toBe('overwrite');

      const skp = resolver.resolve({
        filename: 'export.csv',
        subfolder: 'exports',
        strategy: 'skip',
        existingDownloads: existing,
      });
      expect(skp.shouldDownload).toBe(false);

      expect(() =>
        resolver.resolve({
          filename: 'export.csv',
          subfolder: 'exports',
          strategy: 'error',
          existingDownloads: existing,
        })
      ).toThrowError(ExecutionActionError);
    });
  });

  describe('3. DownloadOrganizationService & DownloadSearchService', () => {
    it('creates categories, assigns tags/notes/pinned state, filters, sorts, and reports unknown sizes honestly', async () => {
      const { adapter } = createMemoryAdapter();
      const org = new DownloadOrganizationService(adapter.storage.local);
      await org.init();

      const customCat = await org.createCategory('Invoices', 'Monthly PDFs');
      expect(customCat.name).toBe('Invoices');

      const dlA = sampleRecord({
        id: 'dl_a',
        filename: 'alpha-invoice.pdf',
        relativePath: 'invoices/alpha-invoice.pdf',
        totalBytes: 4096,
        startedAt: 1000,
      });
      const dlB = sampleRecord({
        id: 'dl_b',
        filename: 'beta-stream.csv',
        relativePath: 'exports/beta-stream.csv',
        sourceType: 'generated_file',
        totalBytes: -1,
        startedAt: 2000,
      });

      await org.updateDownloadOrganization('dl_a', {
        category: 'Invoices',
        addTags: ['q1', 'verified'],
        notes: 'Checked PDF header',
        pinned: true,
      });
      await org.updateDownloadOrganization('dl_b', {
        category: 'Exports',
        addTags: ['csv'],
      });

      const enriched = await org.enrichDownloads([dlA, dlB]);
      const search = new DownloadSearchService();

      const byTag = search.search(enriched, { tags: ['verified'] });
      expect(byTag.map((r) => r.id)).toEqual(['dl_a']);

      const byGlob = search.search(enriched, { filenamePattern: '*.csv' });
      expect(byGlob.map((r) => r.id)).toEqual(['dl_b']);

      const sortedAz = search.search(enriched, { sortBy: 'filename_az' });
      expect(sortedAz.map((r) => r.id)).toEqual(['dl_a', 'dl_b']);

      const stats = search.computeStatistics(enriched);
      expect(stats.totalCount).toBe(2);
      expect(stats.knownSizeBytes).toBe(4096);
      expect(stats.knownSizeCount).toBe(1);
      expect(stats.unknownSizeCount).toBe(1);

      expect(() =>
        search.search(enriched, { filenamePattern: '(a+)+$', useRegex: true })
      ).toThrowError(ExecutionActionError);

      await org.deleteCategory(customCat.id);
      const afterCatDelete = await org.getMetadata('dl_a');
      expect(afterCatDelete?.categoryName).toBeUndefined();
    });
  });

  describe('4. DownloadCleanupService Dry Run & Pinned/Active Protection', () => {
    it('supports dry-run previews, preserves pinned and active items, and cleans history safely', async () => {
      const { adapter, downloadsMock, storeMap } = createMemoryAdapter();
      const now = Date.now();
      const oldUnpinned = sampleRecord({
        id: 'dl_old',
        browserDownloadId: 201,
        filename: 'old.csv',
        startedAt: now - 40 * 86_400_000,
      });
      const oldPinned = sampleRecord({
        id: 'dl_pinned',
        browserDownloadId: 202,
        filename: 'pinned.csv',
        startedAt: now - 45 * 86_400_000,
      });
      const activeDl = sampleRecord({
        id: 'dl_active',
        browserDownloadId: 203,
        filename: 'running.zip',
        status: 'in_progress',
        startedAt: now - 50 * 86_400_000,
      });
      storeMap.set(DOWNLOAD_HISTORY_STORAGE_KEY, [oldUnpinned, oldPinned, activeDl]);
      (adapter.downloads!.get as ReturnType<typeof vi.fn>).mockImplementation(async (id: number) =>
        id === 203
          ? {
              id: 203,
              url: 'https://example.com/running.zip',
              filename: 'running.zip',
              state: 'in_progress',
              rawState: 'in_progress',
              paused: false,
              bytesReceived: 512,
              totalBytes: 2048,
              startTime: new Date(now - 50 * 86_400_000).toISOString(),
              exists: true,
            }
          : null
      );

      const dm = new DownloadManager(adapter);
      const org = new DownloadOrganizationService(adapter.storage.local);
      await org.updateDownloadOrganization('dl_pinned', { pinned: true });
      const cleanup = new DownloadCleanupService(dm, org);

      const dry = await cleanup.executeCleanup({ olderThanDays: 30 }, { dryRun: true });
      expect(dry.dryRun).toBe(true);
      expect(dry.preview.matchedIds).toEqual(['dl_old']);
      expect(dry.preview.skippedPinnedCount).toBe(1);
      expect(dry.preview.skippedActiveCount).toBe(1);
      expect(dry.removedHistoryCount).toBe(0);

      const applied = await cleanup.executeCleanup(
        { olderThanDays: 30 },
        { dryRun: false, removeFilesFromDisk: false }
      );
      expect(applied.removedHistoryCount).toBe(1);
      expect(applied.removedFilesCount).toBe(0);
      expect(downloadsMock.removeFile).not.toHaveBeenCalled();
    });
  });

  describe('5. Honest Browser Rename, Confirmation-Guarded removeFile & Adapters', () => {
    it('Chrome and Firefox adapters expose honest capabilities and delegate folder/open/removeFile cleanly', async () => {
      const chromeMock = {
        download: vi.fn((_opts: any, cb: (id: number) => void) => cb(11)),
        search: vi.fn((_q: any, cb: (res: any[]) => void) => cb([{ id: 11, state: 'complete' }])),
        cancel: vi.fn((_id: number, cb: () => void) => cb()),
        erase: vi.fn((_q: any, cb: (ids: number[]) => void) => cb([11])),
        show: vi.fn(),
        showDefaultFolder: vi.fn(),
        open: vi.fn((_id: number, cb: () => void) => cb()),
        removeFile: vi.fn((_id: number, cb: () => void) => cb()),
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
      };
      const chromeNs = {
        runtime: { lastError: undefined },
        downloads: chromeMock,
      };
      const chromeAdapter = new ChromeDownloadsAdapter(chromeNs);
      expect(chromeAdapter.getCapabilities().renameCompletedFile).toBe(false);
      expect(chromeAdapter.getCapabilities().removeFile).toBe(true);
      await chromeAdapter.show(11);
      await chromeAdapter.open(11);
      await chromeAdapter.removeFile(11);
      expect(chromeMock.show).toHaveBeenCalledWith(11);
      expect(chromeMock.open).toHaveBeenCalledWith(11, expect.any(Function));
      expect(chromeMock.removeFile).toHaveBeenCalledWith(11, expect.any(Function));

      const fxMock = {
        download: vi.fn(async () => 22),
        search: vi.fn(async () => [{ id: 22, state: 'complete' }]),
        cancel: vi.fn(async () => {}),
        erase: vi.fn(async () => [22]),
        show: vi.fn(async () => true),
        showDefaultFolder: vi.fn(async () => {}),
        open: vi.fn(async () => {}),
        removeFile: vi.fn(async () => {}),
        onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
        onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
      };
      const fxAdapter = new FirefoxDownloadsAdapter({ downloads: fxMock });
      expect(fxAdapter.getCapabilities().renameCompletedFile).toBe(false);
      expect(fxAdapter.getCapabilities().show).toBe(true);
      await fxAdapter.show(22);
      await fxAdapter.removeFile(22);
      expect(fxMock.show).toHaveBeenCalledWith(22);
      expect(fxMock.removeFile).toHaveBeenCalledWith(22);
    });

    it('enforces honest rename behavior, strict removeDownloadedFile confirmation, and history-only delete', async () => {
      const { adapter, downloadsMock, storeMap } = createMemoryAdapter();
      const rec = sampleRecord({ id: 'dl_target', browserDownloadId: 701, filename: 'file.csv' });
      const incompleteRec = sampleRecord({
        id: 'dl_running',
        browserDownloadId: 702,
        status: 'in_progress',
      });
      storeMap.set(DOWNLOAD_HISTORY_STORAGE_KEY, [rec, incompleteRec]);

      const dm = new DownloadManager(adapter);
      const fm = new FileManagementService(dm, adapter);

      const nonBreaking = await fm.renameDownload({
        downloadId: 'dl_target',
        newFilename: 'renamed.csv',
        strategy: 'attempt_browser_rename',
      });
      expect(nonBreaking.renamed).toBe(false);
      expect(nonBreaking.unsupported).toBe(true);

      await expect(
        fm.renameDownload({
          downloadId: 'dl_target',
          newFilename: 'renamed.csv',
          strategy: 'reject',
        })
      ).rejects.toThrowError(/do not provide an API/i);

      await expect(
        fm.removeDownloadedFile({ downloadId: 'dl_target', confirmed: false })
      ).rejects.toThrowError(/confirmation is required/i);
      expect(downloadsMock.removeFile).not.toHaveBeenCalled();

      await expect(
        fm.removeDownloadedFile({ downloadId: 'dl_running', confirmed: true })
      ).rejects.toThrowError(/Only completed downloads/i);

      const removed = await fm.removeDownloadedFile({
        downloadId: 'dl_target',
        confirmed: true,
        alsoDeleteHistoryEntry: false,
      });
      expect(removed.removed).toBe(true);
      expect(removed.historyDeleted).toBe(false);
      expect(downloadsMock.removeFile).toHaveBeenCalledWith(701);

      const histDel = await fm.deleteDownloadHistoryEntry({
        downloadId: 'dl_target',
        confirmed: true,
      });
      expect(histDel.deleted).toBe(true);
      expect(downloadsMock.removeFile).toHaveBeenCalledTimes(1);
    });
  });

  describe('6. WorkflowEngine End-to-End Execution & Retry Safety', () => {
    it('executes generate_filename -> resolve_filename_conflict -> search_downloads -> batch_manage_downloads -> get_download_statistics cleanly', async () => {
      const { adapter, storeMap } = createMemoryAdapter();
      storeMap.set(DOWNLOAD_HISTORY_STORAGE_KEY, [
        sampleRecord({ id: 'dl_1', browserDownloadId: 301, filename: 'catalog.csv', totalBytes: 2500 }),
        sampleRecord({ id: 'dl_2', browserDownloadId: 302, filename: 'other.csv', totalBytes: -1 }),
      ]);

      const wf = buildWorkflow(
        'wf_p17_e2e',
        [
          {
            id: 't1',
            type: 'quickflowNode',
            position: { x: 0, y: 0 },
            data: {
              label: 'Trigger',
              description: 'Start',
              nodeType: 'trigger',
              category: 'trigger',
              config: { triggerType: 'manual' },
            },
          },
          {
            id: 'g1',
            type: 'quickflowNode',
            position: { x: 200, y: 0 },
            data: {
              label: 'Generate Filename',
              description: 'Name',
              nodeType: 'generate_filename',
              category: 'advanced_file_management',
              config: {
                template: '{{filename}}-{{counter:2}}.{{extension}}',
                baseFilename: 'catalog',
                extension: 'csv',
                counter: 1,
                variableName: 'genName',
              },
            },
          },
          {
            id: 'c1',
            type: 'quickflowNode',
            position: { x: 400, y: 0 },
            data: {
              label: 'Resolve Conflict',
              description: 'Resolve',
              nodeType: 'resolve_filename_conflict',
              category: 'advanced_file_management',
              config: {
                filename: 'catalog.csv',
                strategy: 'numeric_suffix',
                variableName: 'safeName',
                resultVariableName: 'conflictInfo',
              },
            },
          },
          {
            id: 's1',
            type: 'quickflowNode',
            position: { x: 600, y: 0 },
            data: {
              label: 'Search',
              description: 'Find CSVs',
              nodeType: 'search_downloads',
              category: 'advanced_file_management',
              config: {
                extension: 'csv',
                variableName: 'csvList',
                countVariableName: 'csvCount',
              },
            },
          },
          {
            id: 'b1',
            type: 'quickflowNode',
            position: { x: 800, y: 0 },
            data: {
              label: 'Batch',
              description: 'Tag CSVs',
              nodeType: 'batch_manage_downloads',
              category: 'advanced_file_management',
              config: {
                sourceVariable: 'csvList',
                operation: 'add_tags',
                tags: ['reviewed'],
                maxConcurrency: 4,
                failurePolicy: 'continue',
                variableName: 'batchRes',
              },
            },
          },
          {
            id: 'st1',
            type: 'quickflowNode',
            position: { x: 1000, y: 0 },
            data: {
              label: 'Stats',
              description: 'Stats',
              nodeType: 'get_download_statistics',
              category: 'advanced_file_management',
              config: {
                variableName: 'statsRes',
              },
            },
          },
          {
            id: 'e1',
            type: 'quickflowNode',
            position: { x: 1200, y: 0 },
            data: {
              label: 'End',
              description: 'Done',
              nodeType: 'end',
              category: 'flow',
              config: { status: 'success' },
            },
          },
        ],
        [
          { id: 'ed1', source: 't1', target: 'g1', sourceHandle: 'output' },
          { id: 'ed2', source: 'g1', target: 'c1', sourceHandle: 'output' },
          { id: 'ed3', source: 'c1', target: 's1', sourceHandle: 'output' },
          { id: 'ed4', source: 's1', target: 'b1', sourceHandle: 'output' },
          { id: 'ed5', source: 'b1', target: 'st1', sourceHandle: 'output' },
          { id: 'ed6', source: 'st1', target: 'e1', sourceHandle: 'output' },
        ]
      );

      expect(validateWorkflow(wf).isValid).toBe(true);
      const engine = new WorkflowEngine(adapter);
      const snapshot = await engine.executeToCompletion(wf);

      expect(snapshot.status).toBe('completed');
      expect(snapshot.variables?.genName).toBe('catalog-01.csv');
      expect(snapshot.variables?.safeName).toBe('catalog (1).csv');
      expect(snapshot.variables?.csvCount).toBe(2);
      expect((snapshot.variables?.batchRes as any).succeededCount).toBe(2);
      expect((snapshot.variables?.statsRes as any).knownSizeBytes).toBe(2500);
      expect((snapshot.variables?.statsRes as any).unknownSizeCount).toBe(1);
    });

    it('classifies retry safety and validates all 4 Phase 17 built-in templates cleanly', () => {
      const dummyNode = (nodeType: Workflow['nodes'][number]['data']['nodeType']): Workflow['nodes'][number] => ({
        id: `n_${nodeType}`,
        type: 'quickflowNode',
        position: { x: 0, y: 0 },
        data: {
          label: nodeType,
          description: nodeType,
          nodeType,
          category: 'advanced_file_management',
          config: {},
        },
      });
      expect(assessNodeRetrySafety(dummyNode('generate_filename')).tier).toBe('safe');
      expect(assessNodeRetrySafety(dummyNode('search_downloads')).tier).toBe('safe');
      expect(assessNodeRetrySafety(dummyNode('get_download_statistics')).tier).toBe('safe');
      expect(assessNodeRetrySafety(dummyNode('remove_downloaded_file')).tier).toBe('unsafe');

      const phase17Ids = [
        'tmpl_phase17_organized_csv_downloads',
        'tmpl_phase17_product_download_manager',
        'tmpl_phase17_clean_old_history',
        'tmpl_phase17_batch_filename_prep',
      ];
      for (const id of phase17Ids) {
        const tplWf = TEMPLATE_WORKFLOWS.find((w) => w.id === id);
        expect(tplWf).toBeDefined();
        expect(validateWorkflow(tplWf!).isValid).toBe(true);
        expect(validateWorkflowForExecution(tplWf!).valid).toBe(true);

        const builtIn = BUILT_IN_TEMPLATES.find((t) => t.id === id);
        expect(builtIn).toBeDefined();
      }
    });
  });
});
