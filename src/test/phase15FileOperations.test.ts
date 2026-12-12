import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { ChromeDownloadsAdapter } from '../core/browser/chrome/chromeDownloads';
import { FirefoxDownloadsAdapter } from '../core/browser/firefox/firefoxDownloads';
import {
  BrowserDownloadOptions,
  DownloadQuery,
  IBrowserCompatibilityAdapter,
  NormalizedDownloadDelta,
  NormalizedDownloadItem,
  NormalizedTab,
} from '../core/browser/types';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { validateWorkflow } from '../core/workflow/validation';
import { DownloadEventManager } from '../services/downloads/DownloadEventManager';
import { DownloadManager } from '../services/downloads/DownloadManager';
import { DownloadQueue } from '../services/downloads/DownloadQueue';
import { DownloadResourceManager } from '../services/downloads/DownloadResourceManager';
import { DownloadTracker } from '../services/downloads/DownloadTracker';
import { MAX_DOWNLOAD_FILE_BYTES } from '../services/downloads/DownloadTypes';
import {
  buildSafeDownloadRelativePath,
  validateDownloadByteSize,
  validateDownloadUrl,
  validateSingleDownloadFilename,
  validateSubfolderPath,
} from '../services/downloads/DownloadValidator';

function createMemoryStorage() {
  const store = new Map<string, unknown>();
  return {
    store,
    area: {
      async get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>> {
        const result: Record<string, T> = {};
        if (keys === null) {
          for (const [k, v] of store.entries()) result[k] = v as T;
          return result;
        }
        const list = Array.isArray(keys) ? keys : [keys];
        for (const k of list) {
          if (store.has(k)) result[k] = store.get(k) as T;
        }
        return result;
      },
      async set(items: Record<string, unknown>): Promise<void> {
        for (const [k, v] of Object.entries(items)) store.set(k, v);
      },
      async remove(keys: string | string[]): Promise<void> {
        const list = Array.isArray(keys) ? keys : [keys];
        for (const k of list) store.delete(k);
      },
      async clear(): Promise<void> {
        store.clear();
      },
    },
  };
}

function createInteractiveDownloadEngineAdapter(options?: {
  platform?: 'chrome-mv3' | 'firefox-webext';
  hasDownloadsPermission?: boolean;
  failUrls?: Set<string>;
  autoCompleteDelayMs?: number;
  unknownTotalBytes?: boolean;
}) {
  const base = createPreviewAdapter();
  const localMem = createMemoryStorage();
  const sessionMem = createMemoryStorage();

  const browserItems = new Map<number, NormalizedDownloadItem>();
  const createdListeners = new Set<(item: NormalizedDownloadItem) => void>();
  const changedListeners = new Set<(delta: NormalizedDownloadDelta) => void>();
  const erasedListeners = new Set<(id: number) => void>();
  const downloadCalls: BrowserDownloadOptions[] = [];
  const cancelCalls: number[] = [];
  const eraseCalls: DownloadQuery[] = [];
  let nextBrowserDownloadId = 500;
  let grantedDownloads = options?.hasDownloadsPermission ?? true;

  const activeTab: NormalizedTab = {
    id: 101,
    windowId: 1,
    index: 0,
    url: 'https://example.com/catalog',
    title: 'Catalog Page',
    active: true,
    pinned: false,
    status: 'complete',
    accessible: true,
  };

  const emitCreated = (item: NormalizedDownloadItem) => {
    createdListeners.forEach((cb) => cb(item));
  };

  const emitChanged = (delta: NormalizedDownloadDelta) => {
    changedListeners.forEach((cb) => cb(delta));
  };

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    platform: options?.platform ?? 'chrome-mv3',
    target: options?.platform === 'firefox-webext' ? 'firefox' : 'chrome',
    isExtensionContext: true,
    storage: {
      local: localMem.area,
      session: sessionMem.area,
    },
    permissions: {
      ...base.permissions,
      async contains(req) {
        if (req.permissions?.includes('downloads')) return grantedDownloads;
        return true;
      },
      async request(req) {
        if (req.permissions?.includes('downloads')) {
          grantedDownloads = true;
        }
        return true;
      },
    },
    tabs: {
      ...base.tabs,
      async getActiveTab() {
        return activeTab;
      },
      async listTabs() {
        return [activeTab];
      },
      async createTab(opts) {
        return {
          ...activeTab,
          id: 102,
          url: opts?.url || activeTab.url,
          active: opts?.active !== false,
        };
      },
      async getTabInfo(tabId: number) {
        return { ...activeTab, id: tabId };
      },
      async sendMessage<TResponse = unknown>(_tabId: number, rawMsg: unknown): Promise<TResponse> {
        const msg = (rawMsg || {}) as { type?: string; requestId?: string };
        if (msg.type === 'EXECUTE_EXTRACT_REPEATING_RECORDS') {
          return {
            ok: true,
            requestId: msg.requestId,
            data: {
              action: 'extract_repeating_records',
              selector: '.product-card',
              found: true,
              matchCount: 2,
              extractedValue: [
                { title: '  Widget   Alpha  ', price: '$19.99', link: 'https://example.com/p/alpha' },
                { title: 'Gadget Beta', price: '$29.50', link: 'https://example.com/p/beta' },
              ],
            },
          } as unknown as TResponse;
        }
        if (msg.type === 'EXECUTE_EXTRACT_IMAGE_URL') {
          return {
            ok: true,
            requestId: msg.requestId,
            data: {
              action: 'extract_image_url',
              selector: 'img',
              found: true,
              matchCount: 3,
              extractedValue: [
                { src: 'https://example.com/images/a.png', alt: 'alpha.png' },
                { src: 'https://example.com/images/b.png', alt: 'beta.png' },
                { src: 'https://example.com/images/a.png', alt: 'alpha-dup.png' },
              ],
            },
          } as unknown as TResponse;
        }
        return {
          ok: true,
          requestId: msg.requestId,
          data: { alive: true, readyState: 'complete', url: activeTab.url, restricted: false, phase: 15 },
        } as unknown as TResponse;
      },
    },
    scripting: {
      ...base.scripting,
      async executeScript<T = unknown>() {
        return [] as Array<{ result: T }>;
      },
    },
    downloads: {
      async download(opts) {
        downloadCalls.push(opts);
        const id = nextBrowserDownloadId++;
        const nowIso = new Date().toISOString();
        const total = options?.unknownTotalBytes ? -1 : 2048;
        const item: NormalizedDownloadItem = {
          id,
          url: opts.url,
          filename: opts.filename || 'file.dat',
          state: 'in_progress',
          rawState: 'in_progress',
          paused: false,
          bytesReceived: 0,
          totalBytes: total,
          startTime: nowIso,
          mime: opts.url.startsWith('data:text/csv') ? 'text/csv' : 'application/octet-stream',
        };
        browserItems.set(id, item);

        setTimeout(() => {
          emitCreated({ ...item });
          const shouldFail = options?.failUrls?.has(opts.url);
          if (shouldFail) {
            const failedItem: NormalizedDownloadItem = {
              ...item,
              state: 'interrupted',
              rawState: 'interrupted',
              error: 'NETWORK_FAILED',
              endTime: new Date().toISOString(),
            };
            browserItems.set(id, failedItem);
            emitChanged({
              id,
              state: { previous: 'in_progress', current: 'interrupted' },
              error: { current: 'NETWORK_FAILED' },
              endTime: { current: failedItem.endTime },
            });
          } else {
            const completedItem: NormalizedDownloadItem = {
              ...item,
              state: 'completed',
              rawState: 'complete',
              bytesReceived: total > 0 ? total : 512,
              totalBytes: total,
              endTime: new Date().toISOString(),
            };
            browserItems.set(id, completedItem);
            emitChanged({
              id,
              state: { previous: 'in_progress', current: 'complete' },
              totalBytes: { current: total },
              endTime: { current: completedItem.endTime },
            });
          }
        }, options?.autoCompleteDelayMs ?? 15);

        return id;
      },
      async search(query) {
        const all = Array.from(browserItems.values());
        if (typeof query?.id === 'number') {
          return all.filter((i) => i.id === query.id);
        }
        return all;
      },
      async get(id) {
        return browserItems.get(id) ?? null;
      },
      async cancel(id) {
        cancelCalls.push(id);
        const existing = browserItems.get(id);
        if (existing) {
          const cancelled: NormalizedDownloadItem = {
            ...existing,
            state: 'cancelled',
            rawState: 'interrupted',
            error: 'USER_CANCELED',
            endTime: new Date().toISOString(),
          };
          browserItems.set(id, cancelled);
          emitChanged({
            id,
            state: { previous: 'in_progress', current: 'interrupted' },
            error: { current: 'USER_CANCELED' },
          });
        }
      },
      async pause(id) {
        const existing = browserItems.get(id);
        if (existing) existing.paused = true;
      },
      async resume(id) {
        const existing = browserItems.get(id);
        if (existing) existing.paused = false;
      },
      async erase(query) {
        eraseCalls.push(query);
        const erased: number[] = [];
        if (typeof query.id === 'number' && browserItems.has(query.id)) {
          browserItems.delete(query.id);
          erased.push(query.id);
          erasedListeners.forEach((cb) => cb(query.id!));
        }
        return erased;
      },
      onCreated(cb) {
        createdListeners.add(cb);
        return () => createdListeners.delete(cb);
      },
      onChanged(cb) {
        changedListeners.add(cb);
        return () => changedListeners.delete(cb);
      },
      onErased(cb) {
        erasedListeners.add(cb);
        return () => erasedListeners.delete(cb);
      },
    },
  };

  return {
    adapter,
    browserItems,
    downloadCalls,
    cancelCalls,
    eraseCalls,
    setDownloadsPermission: (val: boolean) => {
      grantedDownloads = val;
    },
  };
}

describe('Phase 15 — File Operations Foundation', () => {
  const originalUrlCreateObjectURL = URL.createObjectURL;
  const originalUrlRevokeObjectURL = URL.revokeObjectURL;

  afterEach(() => {
    URL.createObjectURL = originalUrlCreateObjectURL;
    URL.revokeObjectURL = originalUrlRevokeObjectURL;
    vi.restoreAllMocks();
  });

  describe('1. Security & Path / URL Validation', () => {
    it('allows http/https URLs, resolves relative paths safely, and rejects dangerous schemes', () => {
      expect(validateDownloadUrl('https://example.com/files/report.pdf').valid).toBe(true);
      expect(validateDownloadUrl('http://localhost:8080/export.csv').valid).toBe(true);

      const resolved = validateDownloadUrl('/assets/logo.png', 'https://example.com/docs/index.html');
      expect(resolved.valid).toBe(true);
      expect(resolved.url).toBe('https://example.com/assets/logo.png');

      for (const badUrl of [
        '',
        '   ',
        'file:///etc/passwd',
        'javascript:alert(1)',
        'vbscript:msgbox(1)',
        'data:text/html,<script>alert(1)</script>',
        'blob:https://example.com/123',
        'chrome://settings',
      ]) {
        const res = validateDownloadUrl(badUrl);
        expect(res.valid).toBe(false);
      }
    });

    it('rejects directory traversal, absolute paths, OS reserved names, and unsafe characters', () => {
      for (const badSub of [
        '/etc/cron.d',
        '../secret',
        'exports/../../secret',
        'C:\\Windows',
        'exports\\nested',
        'CON/sub',
        'a/b/c/d/e/f/g',
      ]) {
        expect(validateSubfolderPath(badSub).valid).toBe(false);
      }

      for (const badFile of [
        '',
        '../escape.txt',
        'dir/file.txt',
        '.hidden',
        'trailing.',
        'CON.txt',
        'bad<name>.csv',
        `${'a'.repeat(201)}.txt`,
      ]) {
        expect(validateSingleDownloadFilename(badFile).valid).toBe(false);
      }

      const safe = buildSafeDownloadRelativePath('products.csv', 'quickflow/exports');
      expect(safe.valid).toBe(true);
      expect(safe.relativePath).toBe('quickflow/exports/products.csv');
    });

    it('rejects oversized generated download payloads (> 10 MB)', () => {
      expect(validateDownloadByteSize(1024).valid).toBe(true);
      expect(validateDownloadByteSize(MAX_DOWNLOAD_FILE_BYTES + 1).valid).toBe(false);
    });
  });

  describe('2. Chrome & Firefox Download Adapters', () => {
    it('ChromeDownloadsAdapter handles callback APIs, runtime.lastError, and normalized events', async () => {
      const createdCbs: any[] = [];
      const changedCbs: any[] = [];
      const chromeMock: any = {
        runtime: { lastError: null },
        downloads: {
          download: vi.fn((_opts, cb) => cb(42)),
          search: vi.fn((_q, cb) =>
            cb([
              {
                id: 42,
                url: 'https://example.com/a.csv',
                filename: 'a.csv',
                state: 'interrupted',
                error: 'USER_CANCELED',
                bytesReceived: 120,
                totalBytes: -1,
                startTime: '2026-01-01T00:00:00.000Z',
              },
            ])
          ),
          cancel: vi.fn((_id, cb) => cb()),
          erase: vi.fn((_q, cb) => cb([42])),
          onCreated: {
            addListener: (cb: any) => createdCbs.push(cb),
            removeListener: (cb: any) => {
              const i = createdCbs.indexOf(cb);
              if (i >= 0) createdCbs.splice(i, 1);
            },
          },
          onChanged: {
            addListener: (cb: any) => changedCbs.push(cb),
            removeListener: (cb: any) => {
              const i = changedCbs.indexOf(cb);
              if (i >= 0) changedCbs.splice(i, 1);
            },
          },
        },
      };

      const adapter = new ChromeDownloadsAdapter(chromeMock);
      const id = await adapter.download({ url: 'https://example.com/a.csv' });
      expect(id).toBe(42);

      const item = await adapter.get(42);
      expect(item?.state).toBe('cancelled');
      expect(item?.totalBytes).toBe(-1);

      const seen: number[] = [];
      const unsub = adapter.onCreated((it) => seen.push(it.id));
      createdCbs[0]({ id: 99, url: 'https://example.com/x.txt', state: 'in_progress' });
      expect(seen).toEqual([99]);
      unsub();
      expect(createdCbs).toHaveLength(0);

      chromeMock.downloads.download.mockImplementationOnce((_opts: any, cb: any) => {
        chromeMock.runtime.lastError = { message: 'Missing downloads permission' };
        cb(-1);
      });
      await expect(adapter.download({ url: 'https://example.com/fail.csv' })).rejects.toMatchObject({
        code: 'PERMISSION_DENIED',
      });
    });

    it('FirefoxDownloadsAdapter uses Promise-based browser.downloads API cleanly', async () => {
      const browserMock: any = {
        downloads: {
          download: vi.fn(async () => 77),
          search: vi.fn(async () => [
            {
              id: 77,
              url: 'https://example.org/data.json',
              filename: 'data.json',
              state: 'complete',
              bytesReceived: 512,
              totalBytes: 512,
              startTime: '2026-01-01T00:00:00.000Z',
            },
          ]),
          cancel: vi.fn(async () => undefined),
          erase: vi.fn(async () => [77]),
          onCreated: { addListener: vi.fn(), removeListener: vi.fn() },
          onChanged: { addListener: vi.fn(), removeListener: vi.fn() },
        },
      };

      const adapter = new FirefoxDownloadsAdapter(browserMock);
      expect(await adapter.download({ url: 'https://example.org/data.json' })).toBe(77);
      const fetched = await adapter.get(77);
      expect(fetched?.state).toBe('completed');
      expect(await adapter.erase({ id: 77 })).toEqual([77]);
    });
  });

  describe('3. Resource Manager (Blob vs Chrome SW Data URL), Tracker, Queue & Events', () => {
    it('falls back to Base64 data URL cleanly when URL.createObjectURL is unavailable (Chrome SW)', () => {
      (URL as any).createObjectURL = undefined;
      const mgr = new DownloadResourceManager();
      const res = mgr.createGeneratedFileResource({
        content: 'Name,Price\nWidget,10',
        mimeType: 'text/csv;charset=utf-8',
        filename: 'products.csv',
      });

      expect(res.isBlobUrl).toBe(false);
      expect(res.url.startsWith('data:text/csv;charset=utf-8;base64,')).toBe(true);
      expect(mgr.revokeResource(res.id)).toBe(true);
    });

    it('uses Blob URL when URL.createObjectURL exists and revokes only on explicit revoke', () => {
      const created: string[] = [];
      const revoked: string[] = [];
      (URL as any).createObjectURL = vi.fn(() => {
        const u = `blob:quickflow/${created.length + 1}`;
        created.push(u);
        return u;
      });
      (URL as any).revokeObjectURL = vi.fn((u: string) => {
        revoked.push(u);
      });

      const mgr = new DownloadResourceManager();
      const res = mgr.createGeneratedFileResource({
        content: '{"ok":true}',
        mimeType: 'application/json;charset=utf-8',
        filename: 'report.json',
      });

      expect(res.isBlobUrl).toBe(true);
      expect(res.url).toBe('blob:quickflow/1');
      expect(revoked).toHaveLength(0);

      mgr.revokeResource(res.id);
      expect(revoked).toEqual(['blob:quickflow/1']);
    });

    it('handles unknown totalBytes (-1) without NaN/Infinity percentages', () => {
      const tracker = new DownloadTracker();
      tracker.register({
        id: 'dl_unknown',
        browserDownloadId: 12,
        sourceType: 'url',
        url: 'https://example.com/stream.bin',
        filename: 'stream.bin',
        relativePath: 'stream.bin',
        conflictAction: 'uniquify',
        saveAs: false,
        status: 'in_progress',
        paused: false,
        bytesReceived: 4096,
        totalBytes: -1,
        startedAt: Date.now() - 1000,
        updatedAt: Date.now(),
      });

      const updated = tracker.updateFromBrowserItem({
        id: 12,
        url: 'https://example.com/stream.bin',
        filename: 'stream.bin',
        state: 'in_progress',
        rawState: 'in_progress',
        paused: false,
        bytesReceived: 8192,
        totalBytes: -1,
        startTime: new Date().toISOString(),
      });

      expect(updated?.bytesReceived).toBe(8192);
      expect(updated?.totalBytes).toBe(-1);
      expect(updated?.percentage).toBeUndefined();
    });

    it('enforces queue concurrency, pause/resume, queued cancellation, and restart reconciliation', async () => {
      const mem = createMemoryStorage();
      const tracker = new DownloadTracker(mem.area);
      const queue = new DownloadQueue(tracker, mem.area);
      queue.setMaxConcurrency(2);

      let active = 0;
      let peakActive = 0;
      const order: string[] = [];

      const runTask = (id: string) =>
        queue.enqueue(id, async () => {
          active += 1;
          peakActive = Math.max(peakActive, active);
          order.push(id);
          await new Promise((r) => setTimeout(r, 20));
          active -= 1;
        });

      await Promise.all([runTask('t1'), runTask('t2'), runTask('t3')]);
      expect(peakActive).toBe(2);
      expect(order).toEqual(['t1', 't2', 't3']);

      queue.pauseQueue();
      expect(queue.isQueuePaused()).toBe(true);
      let cancelledFlag = false;
      const queuedPromise = queue.enqueue(
        't_queued',
        async () => {
          throw new Error('Should not execute cancelled task');
        },
        () => {
          cancelledFlag = true;
        }
      );
      expect(queue.cancelQueued('t_queued')).toBe(true);
      await queuedPromise;
      expect(cancelledFlag).toBe(true);
      queue.resumeQueue();

      // Restart reconciliation marks stale queued/in_progress items interrupted cleanly
      tracker.register({
        id: 'dl_stale',
        sourceType: 'url',
        url: 'https://example.com/stale.zip',
        filename: 'stale.zip',
        relativePath: 'stale.zip',
        conflictAction: 'uniquify',
        saveAs: false,
        status: 'queued',
        paused: false,
        bytesReceived: 0,
        totalBytes: -1,
        startedAt: Date.now() - 5000,
        updatedAt: Date.now() - 5000,
      });
      await tracker.persist();

      const freshTracker = new DownloadTracker(mem.area);
      const freshQueue = new DownloadQueue(freshTracker, mem.area);
      const reconciled = await freshQueue.reconcileAfterRestart();
      expect(reconciled[0].status).toBe('failed');
      expect(reconciled[0].errorCode).toBe('DOWNLOAD_INTERRUPTED');
      expect(reconciled[0].canRetry).toBe(true);
    });

    it('deduplicates download events, filters correctly, and enforces trigger recursion guards', async () => {
      const env = createInteractiveDownloadEngineAdapter();
      const tracker = new DownloadTracker();
      tracker.register({
        id: 'dl_1',
        browserDownloadId: 88,
        workflowId: 'wf_trigger_demo',
        sourceType: 'url',
        url: 'https://example.com/data/report.csv',
        filename: 'report.csv',
        relativePath: 'report.csv',
        conflictAction: 'uniquify',
        saveAs: false,
        status: 'in_progress',
        paused: false,
        bytesReceived: 0,
        totalBytes: 100,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      });

      const events = new DownloadEventManager(env.adapter.downloads, tracker);
      const received: string[] = [];
      const unsub = events.subscribe(
        'download_completed',
        (evt) => {
          received.push(evt.filename);
        },
        { filenameContains: '.csv', onlyQuickFlowDownloads: true }
      );

      await events.handleChanged({
        id: 88,
        state: { previous: 'in_progress', current: 'complete' },
      });
      // Duplicate change event should be deduplicated
      await events.handleChanged({
        id: 88,
        state: { previous: 'in_progress', current: 'complete' },
      });
      expect(received).toEqual(['report.csv']);

      // Trigger guard blocks re-entrant workflow dispatch
      const release = events.markTriggerGuard('wf_trigger_demo', 89);
      tracker.register({
        id: 'dl_2',
        browserDownloadId: 89,
        workflowId: 'wf_trigger_demo',
        sourceType: 'url',
        url: 'https://example.com/data/second.csv',
        filename: 'second.csv',
        relativePath: 'second.csv',
        conflictAction: 'uniquify',
        saveAs: false,
        status: 'in_progress',
        paused: false,
        bytesReceived: 0,
        totalBytes: 100,
        startedAt: Date.now(),
        updatedAt: Date.now(),
      });
      await events.handleChanged({
        id: 89,
        state: { previous: 'in_progress', current: 'complete' },
      });
      expect(received).toEqual(['report.csv']);
      release();
      unsub();
      events.dispose();
    });

    it('blocks downloads when extension downloads permission is denied and never deletes disk files', async () => {
      const env = createInteractiveDownloadEngineAdapter({ hasDownloadsPermission: false });
      const manager = new DownloadManager(env.adapter);

      await expect(
        manager.startUrlDownload({
          url: 'https://example.com/report.pdf',
          filename: 'report.pdf',
          waitForCompletion: true,
        })
      ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });

      expect(env.downloadCalls).toHaveLength(0);
    });
  });

  describe('4. End-to-End Workflows A-E & Lifecycle Executors', () => {
    it('validates all Phase 15 templates cleanly for structure and execution', () => {
      const p15Templates = TEMPLATE_WORKFLOWS.filter((t) =>
        t.id.startsWith('tmpl_phase15_')
      );
      expect(p15Templates).toHaveLength(5);

      for (const wf of p15Templates) {
        const res = validateWorkflow(wf);
        expect(res.isValid).toBe(true);
        const execCheck = validateWorkflowForExecution(wf);
        expect(execCheck.valid).toBe(true);
        expect(execCheck.errors).toHaveLength(0);
      }
    });

    it('Workflow A & B: executes Extract -> CSV / JSON -> Download Generated File cleanly on Chrome SW', async () => {
      const originalCreateObjectUrl = URL.createObjectURL;
      (URL as any).createObjectURL = undefined; // Simulate Chrome MV3 Service Worker
      try {
        const env = createInteractiveDownloadEngineAdapter({ platform: 'chrome-mv3' });
        const engine = new WorkflowEngine(env.adapter);

        const wfA = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_phase15_extract_products_download_csv')!;
        const runA = await engine.startExecution(wfA);
        expect(runA.accepted).toBe(true);
        const snapA = (await engine.waitForCompletion())!;
        expect(snapA.status).toBe('completed');
        expect(env.downloadCalls[0].filename).toBe('quickflow/exports/products.csv');
        expect(env.downloadCalls[0].url.startsWith('data:text/csv')).toBe(true);

        const wfB = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_phase15_extract_records_download_json')!;
        const snapB = await engine.executeToCompletion(wfB);
        expect(snapB.status).toBe('completed');
        expect(env.downloadCalls[1].filename).toBe('quickflow/reports/report.json');
        expect(env.downloadCalls[1].conflictAction).toBe('overwrite');
      } finally {
        (URL as any).createObjectURL = originalCreateObjectUrl;
      }
    });

    it('Workflow C: executes Extract Image URLs -> Batch Download Images with URL deduplication', async () => {
      const env = createInteractiveDownloadEngineAdapter({ platform: 'firefox-webext' });
      const engine = new WorkflowEngine(env.adapter);

      const wfC = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_phase15_extract_images_batch_download')!;
      const snapC = await engine.executeToCompletion(wfC);
      expect(snapC.status).toBe('completed');
      // 3 extracted images, 2 unique URLs after deduplication
      expect(env.downloadCalls).toHaveLength(2);
      expect(env.downloadCalls.map((c) => c.filename)).toEqual([
        'quickflow/images/alpha.png',
        'quickflow/images/beta.png',
      ]);
    });

    it('Workflow D: downloads URL async -> Wait For Download -> branches on completion status', async () => {
      const env = createInteractiveDownloadEngineAdapter({ unknownTotalBytes: true });
      const engine = new WorkflowEngine(env.adapter);

      const wfD = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_phase15_download_url_wait_check')!;
      const snapD = await engine.executeToCompletion(wfD);
      expect(snapD.status).toBe('completed');
      expect(snapD.branchDecisions?.['p15d-cond']?.selectedHandle).toBe('true');
      expect(String(snapD.variables?.downloadOutcome)).toContain('quickflow/files/sample.pdf');
    });

    it('Workflow E: runs Download Completion Trigger Handler cleanly with injected downloadEvent & history cleanup', async () => {
      const env = createInteractiveDownloadEngineAdapter();
      const engine = new WorkflowEngine(env.adapter);

      const wfE = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_phase15_download_completed_trigger')!;
      const snapE = await engine.executeToCompletion(wfE, {
        initialVariables: {
          downloadEvent: {
            eventType: 'download_completed',
            browserDownloadId: 501,
            url: 'https://example.com/export.csv',
            filename: 'export.csv',
            state: 'completed',
            bytesReceived: 1024,
            totalBytes: 1024,
            timestamp: Date.now(),
          },
        },
      });
      expect(snapE.status).toBe('completed');
      expect(snapE.variables?.lastCompletedFile).toBe('export.csv');
    });

    it('supports cancel_download, get_download_info, and delete_download_history without touching disk files', async () => {
      const env = createInteractiveDownloadEngineAdapter({ autoCompleteDelayMs: 400 });
      const engine = new WorkflowEngine(env.adapter);

      const dl = await engine.downloads.startUrlDownload({
        url: 'https://example.com/large.zip',
        filename: 'large.zip',
        waitForCompletion: false,
      });

      const info = await engine.downloads.getDownloadInfo(dl.id);
      expect(info?.filename).toBe('large.zip');
      expect(info && 'status' in info ? info.status : undefined).toBe('in_progress');

      const cancelled = await engine.downloads.cancelDownload(dl.id);
      expect(cancelled.cancelled).toBe(true);
      expect(env.cancelCalls.length).toBe(1);

      const cleared = await engine.downloads.deleteDownloadHistory({ downloadId: dl.id });
      expect(cleared.removedQuickFlowCount).toBe(1);
      expect(env.eraseCalls).toHaveLength(0);
    });
  });
});
