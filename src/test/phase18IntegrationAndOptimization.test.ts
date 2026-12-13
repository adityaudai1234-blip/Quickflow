import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import {
  BrowserAdapterError,
  BrowserDownloadOptions,
  DownloadQuery,
  IBrowserCompatibilityAdapter,
  NormalizedDownloadDelta,
  NormalizedDownloadItem,
  NormalizedTab,
} from '../core/browser/types';
import { ExecutionActionError } from '../core/execution/ContentScriptBridge';
import {
  NodeExecutorRegistry,
  SUPPORTED_EXECUTION_NODE_TYPES,
} from '../core/execution/NodeExecutorRegistry';
import { assessNodeRetrySafety } from '../core/execution/RetrySafetyManager';
import { BrowserActionService } from '../core/execution/BrowserActionService';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
import { migrateWorkflow } from '../core/storage/adapter';
import { BUILT_IN_TEMPLATES } from '../core/templates/builtInTemplates';
import { NODE_REGISTRY } from '../core/workflow/nodeRegistry';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import {
  NodeType,
  SCHEMA_VERSION,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
} from '../core/workflow/schema';
import { validateWorkflow } from '../core/workflow/validation';
import { resetFileProcessingLimits } from '../file-operations/reading';
import { DownloadResourceManager } from '../services/downloads/DownloadResourceManager';
import {
  DOWNLOAD_HISTORY_STORAGE_KEY,
  QuickFlowDownload,
} from '../services/downloads/DownloadTypes';

function createMessageResponse<T = any>(
  requestId: string,
  _type: string,
  ok: boolean,
  data?: unknown,
  error?: { code: string; message: string; recoverable?: boolean }
): T {
  return (ok ? { ok: true, data, requestId } : { ok: false, error, requestId }) as unknown as T;
}

function buildWorkflow(
  id: string,
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  variables?: Workflow['variables']
): Workflow {
  const now = Date.now();
  return {
    id,
    name: id,
    description: 'Phase 18 integration test workflow',
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    metadata: { schemaVersion: SCHEMA_VERSION, targetBrowser: 'universal' },
    variables,
    nodes,
    edges,
  };
}

function makeNode(
  id: string,
  nodeType: NodeType,
  config: Record<string, unknown> = {},
  x = 0,
  y = 0
): WorkflowNode {
  const def = NODE_REGISTRY[nodeType];
  return {
    id,
    type: 'quickflowNode',
    position: { x, y },
    data: {
      label: def?.label || nodeType,
      description: def?.description || nodeType,
      nodeType,
      category: def?.category || 'flow',
      config: { ...(def?.defaultConfig || {}), ...config },
    },
  };
}

function makeEdge(
  id: string,
  source: string,
  target: string,
  sourceHandle = 'output',
  targetHandle = 'input'
): WorkflowEdge {
  return { id, source, target, sourceHandle, targetHandle };
}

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

interface SimulatedPage {
  url: string;
  title: string;
  products: Array<{ name: string; price: string; rating?: string; url?: string }>;
  nextButtonDisabled?: boolean;
  nextHref?: string;
}

function createE2ETestHarness(options?: {
  platform?: 'chrome-mv3' | 'firefox-webext';
  pages?: SimulatedPage[];
  hasDownloadsPermission?: boolean;
  hasScriptingPermission?: boolean;
  failDownload?: boolean;
  delayTransitionMs?: number;
  navigationHang?: boolean;
  customMessageHandler?: (
    type: string,
    payload: Record<string, unknown>,
    tab: NormalizedTab
  ) => unknown;
}) {
  const base = createPreviewAdapter();
  const localMem = createMemoryStorage();
  const sessionMem = createMemoryStorage();
  const pages: SimulatedPage[] = options?.pages ?? [
    {
      url: 'https://shop.example.com/catalog?page=1',
      title: 'Catalog Page 1',
      nextHref: 'https://shop.example.com/catalog?page=2',
      products: [
        { name: '  Widget   Pro ', price: '$29.99', rating: '4.8', url: 'https://shop.example.com/p/1' },
        { name: 'Budget Cable', price: '$9.50', rating: '4.1', url: 'https://shop.example.com/p/2' },
        { name: 'Studio Desk', price: '$149.00', rating: '4.9', url: 'https://shop.example.com/p/3' },
      ],
    },
  ];

  let currentPageIndex = 0;
  let scrollSteps = 0;
  let tabClosed = false;
  let nextTabId = 200;
  let nextBrowserDownloadId = 900;
  let hasDownloadsPerm = options?.hasDownloadsPermission ?? true;
  const hasScriptingPerm = options?.hasScriptingPermission ?? true;

  const activeTab: NormalizedTab = {
    id: 101,
    windowId: 1,
    index: 0,
    url: pages[0].url,
    title: pages[0].title,
    active: true,
    pinned: false,
    status: 'complete',
    accessible: true,
  };

  const tabsMap = new Map<number, NormalizedTab>([[activeTab.id!, activeTab]]);
  const browserItems = new Map<number, NormalizedDownloadItem>();
  const createdListeners = new Set<(item: NormalizedDownloadItem) => void>();
  const changedListeners = new Set<(delta: NormalizedDownloadDelta) => void>();
  const tabUpdatedListeners = new Set<
    (tabId: number, changeInfo: { status?: 'loading' | 'complete'; url?: string }, tab: NormalizedTab) => void
  >();

  const downloadsMock = {
    download: vi.fn(async (dlOpts: BrowserDownloadOptions) => {
      if (options?.failDownload) {
        throw new Error('Simulated network download failure.');
      }
      const id = nextBrowserDownloadId++;
      const fname = dlOpts.filename || `download-${id}.dat`;
      const item: NormalizedDownloadItem = {
        id,
        url: dlOpts.url,
        filename: fname,
        state: 'in_progress',
        rawState: 'in_progress',
        paused: false,
        bytesReceived: 0,
        totalBytes: 512,
        startTime: new Date().toISOString(),
        exists: true,
      };
      browserItems.set(id, item);
      setTimeout(() => {
        createdListeners.forEach((cb) => cb(item));
        const completed: NormalizedDownloadItem = {
          ...item,
          state: 'completed',
          rawState: 'complete',
          bytesReceived: 512,
          totalBytes: 512,
        };
        browserItems.set(id, completed);
        changedListeners.forEach((cb) =>
          cb({
            id,
            state: { previous: 'in_progress', current: 'complete' },
          })
        );
      }, 15);
      return id;
    }),
    search: vi.fn(async (q: DownloadQuery) => {
      const items = Array.from(browserItems.values());
      if (typeof q.id === 'number') {
        return items.filter((i) => i.id === q.id);
      }
      return items;
    }),
    get: vi.fn(async (id: number) => browserItems.get(id) ?? null),
    cancel: vi.fn(async () => {}),
    erase: vi.fn(async (q: DownloadQuery) => {
      if (typeof q.id === 'number' && browserItems.has(q.id)) {
        browserItems.delete(q.id);
        return [q.id];
      }
      return [];
    }),
    show: vi.fn(async () => {}),
    showDefaultFolder: vi.fn(async () => {}),
    open: vi.fn(async () => {}),
    removeFile: vi.fn(async () => {}),
  };

  const getCurrentPage = (): SimulatedPage => pages[Math.min(currentPageIndex, pages.length - 1)];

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
        if (req.permissions?.includes('downloads')) return hasDownloadsPerm;
        if (req.permissions?.includes('scripting')) return hasScriptingPerm;
        return true;
      },
      async request(req) {
        if (req.permissions?.includes('downloads')) return hasDownloadsPerm;
        if (req.permissions?.includes('scripting')) return hasScriptingPerm;
        return true;
      },
    },
    scripting: {
      ...base.scripting,
      async executeScript() {
        if (!hasScriptingPerm) {
          throw new Error('Permission denied: scripting permission missing');
        }
        return [];
      },
    },
    tabs: {
      ...base.tabs,
      async getActiveTab() {
        if (tabClosed) return null;
        return tabsMap.get(101) ?? null;
      },
      async getTabInfo(tabId) {
        if (tabClosed || !tabsMap.has(tabId)) {
          throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab #${tabId} was closed.`);
        }
        return { ...tabsMap.get(tabId)! };
      },
      async createTab(opts) {
        const id = nextTabId++;
        const tab: NormalizedTab = {
          id,
          windowId: 1,
          index: 1,
          url: opts.url || 'https://shop.example.com/',
          title: 'New Tab',
          active: opts.active !== false,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabsMap.set(id, tab);
        return tab;
      },
      async navigateTab(tabId, url) {
        if (tabClosed || !tabsMap.has(tabId)) {
          throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab #${tabId} not found.`);
        }
        const matchedIdx = pages.findIndex((p) => p.url === url);
        if (matchedIdx >= 0) {
          currentPageIndex = matchedIdx;
        }
        const curPage = getCurrentPage();
        const tab: NormalizedTab = {
          ...tabsMap.get(tabId)!,
          url,
          title: curPage.title,
          status: options?.navigationHang ? 'loading' : 'complete',
        };
        tabsMap.set(tabId, tab);
        if (!options?.navigationHang) {
          tabUpdatedListeners.forEach((cb) => cb(tabId, { status: 'complete', url }, tab));
        }
        return tab;
      },
      onUpdated(cb) {
        tabUpdatedListeners.add(cb);
        return () => tabUpdatedListeners.delete(cb);
      },
      async sendMessage<TResponse = unknown>(tabId: number, rawMsg: unknown): Promise<TResponse> {
        if (tabClosed || !tabsMap.has(tabId)) {
          throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab #${tabId} closed.`);
        }
        if (!hasScriptingPerm) {
          throw new BrowserAdapterError('RECEIVER_UNAVAILABLE', 'No content script receiver.');
        }

        const tab = tabsMap.get(tabId)!;
        const msg = rawMsg as { requestId: string; type: string; payload?: Record<string, unknown> };
        const payload = msg.payload || {};

        if (options?.customMessageHandler) {
          const custom = options.customMessageHandler(msg.type, payload, tab);
          if (custom !== undefined) return custom as TResponse;
        }

        const page = getCurrentPage();

        if (msg.type === 'EXECUTE_EXTRACT_REPEATING_RECORDS') {
          const containerSelector = String(payload.containerSelector || '');
          if (containerSelector.includes('[[invalid')) {
            return createMessageResponse(
              msg.requestId,
              msg.type,
              false,
              undefined,
              { code: 'INVALID_SELECTOR', message: `Invalid selector "${containerSelector}".`, recoverable: false }
            );
          }
          if (containerSelector === '.does-not-exist') {
            if (payload.required) {
              return createMessageResponse(
                msg.requestId,
                msg.type,
                false,
                undefined,
                { code: 'ELEMENT_NOT_FOUND', message: `Required element "${containerSelector}" not found.`, recoverable: false }
              );
            }
            return createMessageResponse(msg.requestId, msg.type, true, {
              found: false,
              extractedValue: [],
              matchCount: 0,
              headers: [],
              warnings: [],
            });
          }
          const records = page.products.map((p) => {
            const out: Record<string, unknown> = {};
            const fields = Array.isArray(payload.fields)
              ? (payload.fields as Array<{ fieldName: string }>)
              : [];
            if (fields.length === 0) {
              return { ...p };
            }
            for (const f of fields) {
              out[f.fieldName] = (p as Record<string, unknown>)[f.fieldName] ?? null;
            }
            return out;
          });
          return createMessageResponse(msg.requestId, msg.type, true, {
            found: records.length > 0,
            extractedValue: records,
            matchCount: records.length,
            headers: Object.keys(records[0] || {}),
            warnings: [],
          });
        }

        if (msg.type === 'EXECUTE_GET_ELEMENTS_DATA') {
          const items = page.products.map((p, idx) => ({
            index: idx,
            text: `${p.name}|${p.price}`,
            html: '',
            attributes: {},
          }));
          return createMessageResponse(msg.requestId, msg.type, true, {
            found: items.length > 0,
            items,
          });
        }

        if (msg.type === 'EXECUTE_CLICK_NEXT_PAGE') {
          if (page.nextButtonDisabled || currentPageIndex >= pages.length - 1) {
            return createMessageResponse(msg.requestId, msg.type, true, {
              clicked: false,
              reason: page.nextButtonDisabled ? 'disabled' : 'missing',
              currentUrl: tab.url,
            });
          }
          if (options?.delayTransitionMs) {
            await new Promise((r) => setTimeout(r, options.delayTransitionMs));
          }
          currentPageIndex += 1;
          const nextPage = getCurrentPage();
          tab.url = nextPage.url;
          tab.title = nextPage.title;
          return createMessageResponse(msg.requestId, msg.type, true, {
            clicked: true,
            currentUrl: nextPage.url,
            pageChanged: true,
          });
        }

        if (msg.type === 'EXECUTE_RESOLVE_NEXT_PAGE_URL') {
          const mode = String(payload.sourceMode || 'selector_href');
          if (mode === 'url_pattern') {
            const pattern = String(payload.urlPattern || '');
            const pageNum = Number(payload.pageNumber || 1);
            const resolvedUrl = pattern.replace(/\{page\}/g, String(pageNum));
            const matchingPage = pages.find((p) => p.url === resolvedUrl);
            if (!matchingPage && pageNum > pages.length) {
              return createMessageResponse(msg.requestId, msg.type, true, {
                found: false,
                reason: 'missing',
                repeated: false,
              });
            }
            return createMessageResponse(msg.requestId, msg.type, true, {
              found: true,
              nextUrl: resolvedUrl,
              repeated: false,
            });
          }
          if (!page.nextHref || currentPageIndex >= pages.length - 1) {
            return createMessageResponse(msg.requestId, msg.type, true, {
              found: false,
              reason: 'missing',
              repeated: false,
            });
          }
          return createMessageResponse(msg.requestId, msg.type, true, {
            found: true,
            nextUrl: page.nextHref,
            repeated: Array.isArray(payload.visitedUrls) && payload.visitedUrls.includes(page.nextHref),
          });
        }

        if (msg.type === 'EXECUTE_INFINITE_SCROLL_STEP') {
          if (currentPageIndex >= pages.length - 1 || scrollSteps >= pages.length - 1) {
            return createMessageResponse(msg.requestId, msg.type, true, {
              scrolled: true,
              newContentDetected: false,
              stopSelectorMatched: false,
            });
          }
          scrollSteps += 1;
          currentPageIndex += 1;
          return createMessageResponse(msg.requestId, msg.type, true, {
            scrolled: true,
            newContentDetected: true,
            stopSelectorMatched: false,
          });
        }

        if (msg.type === 'EXECUTE_EXTRACT_TEXT' || msg.type === 'EXECUTE_GET_TEXT') {
          const sel = String(payload.selector || '');
          if (sel.includes('[[invalid')) {
            return createMessageResponse(
              msg.requestId,
              msg.type,
              false,
              undefined,
              { code: 'INVALID_SELECTOR', message: `Invalid CSS selector: ${sel}` }
            );
          }
          if (sel === '.missing-required') {
            return createMessageResponse(
              msg.requestId,
              msg.type,
              false,
              undefined,
              { code: 'ELEMENT_NOT_FOUND', message: `Element "${sel}" not found.` }
            );
          }
          return createMessageResponse(msg.requestId, msg.type, true, {
            found: true,
            extractedValue: 'Sample Text',
          });
        }

        return createMessageResponse(msg.requestId, msg.type, true, { found: true }) as TResponse;
      },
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
      onCreated: (cb) => {
        createdListeners.add(cb);
        return () => createdListeners.delete(cb);
      },
      onChanged: (cb) => {
        changedListeners.add(cb);
        return () => changedListeners.delete(cb);
      },
    },
  };

  return {
    adapter,
    downloadsMock,
    localMem,
    closeTab: () => {
      tabClosed = true;
      tabsMap.clear();
    },
    setDownloadsPermission: (allowed: boolean) => {
      hasDownloadsPerm = allowed;
    },
  };
}

describe('QuickFlow Phase 18 — End-to-End Integration, Stabilization & Release Readiness', () => {
  afterEach(() => {
    resetFileProcessingLimits();
  });

  it('Audits 100% node completeness across Schema, NodeRegistry, NodeExecutorRegistry, RetrySafetyManager, and Built-in Templates', () => {
    const adapter = createPreviewAdapter();
    const actions = new BrowserActionService(adapter);
    const executorRegistry = new NodeExecutorRegistry(actions);

    const allSchemaNodes = Object.keys(NODE_REGISTRY) as NodeType[];
    expect(allSchemaNodes.length).toBe(90);

    for (const nodeType of allSchemaNodes) {
      expect(NODE_REGISTRY[nodeType]).toBeDefined();
      expect(SUPPORTED_EXECUTION_NODE_TYPES.has(nodeType)).toBe(true);
      expect(executorRegistry.hasExecutor(nodeType)).toBe(true);

      const sampleNode = makeNode(`audit_${nodeType}`, nodeType);
      const safety = assessNodeRetrySafety(sampleNode);
      expect(['safe', 'conditional', 'unsafe']).toContain(safety.tier);
    }

    for (const wf of TEMPLATE_WORKFLOWS) {
      expect(validateWorkflow(wf).isValid).toBe(true);
      expect(validateWorkflowForExecution(wf).valid).toBe(true);
      const expectedTemplateId = wf.id === 'wf_sample_demo_1' ? 'builtin_starter_demo' : wf.id;
      expect(BUILT_IN_TEMPLATES.some((t) => t.id === expectedTemplateId)).toBe(true);
    }
  });

  it('Scenario 1: Product Research & CSV Export (Extract Repeating -> Clean/Normalize -> Filter -> Sort -> Generate CSV -> Download)', async () => {
    const { adapter, downloadsMock } = createE2ETestHarness();
    const wf = buildWorkflow(
      'phase18_scenario_1',
      [
        makeNode('t1', 'trigger', { triggerType: 'manual' }, 0, 0),
        makeNode(
          'ext1',
          'extract_repeating_records',
          {
            containerSelector: '.product-card',
            variableName: 'rawProducts',
            fields: [
              { id: 'f1', fieldName: 'name', selector: '.title', extractionType: 'text' },
              { id: 'f2', fieldName: 'price', selector: '.price', extractionType: 'text' },
              { id: 'f3', fieldName: 'rating', selector: '.rating', extractionType: 'text' },
            ],
            required: true,
          },
          200,
          0
        ),
        makeNode(
          'norm1',
          'normalize_data',
          {
            sourceVariable: 'rawProducts',
            variableName: 'cleanProducts',
            targetFields: ['name', 'price', 'rating'],
            normalizeStrings: true,
            normalizeNumbers: true,
          },
          400,
          0
        ),
        makeNode(
          'flt1',
          'filter_records',
          {
            sourceVariable: 'cleanProducts',
            variableName: 'midTierProducts',
            logicOperator: 'AND',
            rules: [{ id: 'r1', field: 'price', operator: 'greater_than', value: '20' }],
          },
          600,
          0
        ),
        makeNode(
          'srt1',
          'sort_records',
          {
            sourceVariable: 'midTierProducts',
            variableName: 'sortedProducts',
            sortRules: [{ id: 's1', field: 'price', direction: 'desc', dataType: 'number' }],
          },
          800,
          0
        ),
        makeNode(
          'csv1',
          'generate_csv',
          {
            sourceVariable: 'sortedProducts',
            variableName: 'csvSummary',
            fileVariableName: 'csvFile',
            filename: 'products-research.csv',
            includeHeaders: true,
            columns: [
              { id: 'c1', sourceField: 'name', headerName: 'Product Name', enabled: true },
              { id: 'c2', sourceField: 'price', headerName: 'Price USD', enabled: true },
            ],
          },
          1000,
          0
        ),
        makeNode(
          'dl1',
          'download_generated_file',
          {
            sourceMode: 'generated_file',
            fileVariableName: 'csvFile',
            subfolder: 'quickflow/exports',
            waitForCompletion: true,
            variableName: 'downloadResult',
          },
          1200,
          0
        ),
        makeNode('e1', 'end', { status: 'success', completionMessage: 'Done' }, 1400, 0),
      ],
      [
        makeEdge('ed1', 't1', 'ext1'),
        makeEdge('ed2', 'ext1', 'norm1'),
        makeEdge('ed3', 'norm1', 'flt1'),
        makeEdge('ed4', 'flt1', 'srt1'),
        makeEdge('ed5', 'srt1', 'csv1'),
        makeEdge('ed6', 'csv1', 'dl1'),
        makeEdge('ed7', 'dl1', 'e1'),
      ]
    );

    const engine = new WorkflowEngine(adapter);
    const snap = await engine.executeToCompletion(wf);

    expect(snap.status).toBe('completed');
    const sorted = snap.variables?.sortedProducts as Array<{ name: string; price: number }>;
    expect(sorted).toHaveLength(2);
    expect(sorted[0].name).toBe('Studio Desk');
    expect(sorted[0].price).toBe(149);
    expect(sorted[1].name).toBe('Widget Pro');
    expect(sorted[1].price).toBe(29.99);

    const csvFile = snap.variables?.csvFile as { content: string; filename: string };
    expect(csvFile.content).toContain('Product Name,Price USD');
    expect(csvFile.content).toContain('Studio Desk,149');
    expect(downloadsMock.download).toHaveBeenCalledTimes(1);
    expect((snap.variables?.downloadResult as QuickFlowDownload).status).toBe('completed');
    expect(engine.isRunning()).toBe(false);
  });

  describe('Scenario 2: Multi-Page Data Collection across all 4 Pagination Methods', () => {
    const pagedDataset: SimulatedPage[] = [
      {
        url: 'https://shop.example.com/list?page=1',
        title: 'Page 1',
        nextHref: 'https://shop.example.com/list?page=2',
        products: [
          { name: 'Item A', price: '$10', url: 'https://shop.example.com/item/a' },
          { name: 'Item Shared', price: '$15', url: 'https://shop.example.com/item/shared' },
        ],
      },
      {
        url: 'https://shop.example.com/list?page=2',
        title: 'Page 2',
        nextHref: 'https://shop.example.com/list?page=3',
        products: [
          { name: 'Item B', price: '$20', url: 'https://shop.example.com/item/b' },
          { name: 'Item Shared', price: '$15', url: 'https://shop.example.com/item/shared' }, // duplicate across pages
        ],
      },
      {
        url: 'https://shop.example.com/list?page=3',
        title: 'Page 3',
        nextButtonDisabled: true,
        products: [{ name: 'Item C', price: '$30', url: 'https://shop.example.com/item/c' }],
      },
    ];

    it.each(['next_button', 'next_url', 'url_pattern', 'infinite_scroll'] as const)(
      'paginates and deduplicates cleanly with method "%s" under maxPages limit and delayed transition',
      async (method) => {
        const { adapter } = createE2ETestHarness({
          pages: pagedDataset,
          delayTransitionMs: method === 'next_button' ? 20 : 0,
        });

        const wf = buildWorkflow(
          `phase18_pagination_${method}`,
          [
            makeNode('t1', 'trigger', {}, 0, 0),
            makeNode(
              'set1',
              'set_variable',
              { variableName: 'collectedPages', variableType: 'array', valueSource: 'literal', value: '[]' },
              150,
              0
            ),
            makeNode(
              'pag1',
              'pagination_loop',
              {
                paginationMethod: method,
                nextButtonSelector: 'button.next',
                nextUrlSelector: 'a.next-page',
                urlPattern: 'https://shop.example.com/list?page={page}',
                itemsSelector: '.product-card',
                startPage: 1,
                maxPages: 3,
                delayBetweenPagesMs: 0,
                stopOnNoNewContent: true,
                stopOnRepeatedUrl: true,
              },
              300,
              0
            ),
            makeNode(
              'ext1',
              'extract_repeating_records',
              {
                containerSelector: '.product-card',
                variableName: 'pageBatch',
                fields: [
                  { id: 'f1', fieldName: 'name', selector: '.title', extractionType: 'text' },
                  { id: 'f2', fieldName: 'url', selector: 'a', extractionType: 'link_url' },
                ],
              },
              450,
              -100
            ),
            makeNode(
              'comb1',
              'combine_extracted_results',
              {
                sourceVariables: ['collectedPages', 'pageBatch'],
                combineMode: 'append_arrays',
                deduplicate: false,
                variableName: 'collectedPages',
              },
              600,
              -100
            ),
            makeNode(
              'dedupe1',
              'remove_duplicate_records',
              {
                sourceVariable: 'collectedPages',
                strategy: 'url',
                urlField: 'url',
                normalizeUrls: true,
                variableName: 'uniqueProducts',
              },
              750,
              0
            ),
            makeNode('e1', 'end', { status: 'success' }, 900, 0),
          ],
          [
            makeEdge('e_t_set', 't1', 'set1'),
            makeEdge('e_set_pag', 'set1', 'pag1'),
            {
              id: 'e_pag_body',
              source: 'pag1',
              target: 'ext1',
              sourceHandle: 'body',
              targetHandle: 'input',
              data: { edgeType: 'loop_body' },
            },
            makeEdge('e_ext_comb', 'ext1', 'comb1'),
            {
              id: 'e_pag_done',
              source: 'pag1',
              target: 'dedupe1',
              sourceHandle: 'complete',
              targetHandle: 'input',
              data: { edgeType: 'loop_complete' },
            },
            makeEdge('e_ded_end', 'dedupe1', 'e1'),
          ]
        );

        const engine = new WorkflowEngine(adapter);
        const snap = await engine.executeToCompletion(wf);

        expect(snap.status).toBe('completed');
        expect(snap.variables?.totalPagesProcessed).toBe(3);
        const unique = snap.variables?.uniqueProducts as Array<{ name: string; url: string }>;
        expect(unique.map((u) => u.name)).toEqual(['Item A', 'Item Shared', 'Item B', 'Item C']);
        expect(engine.isRunning()).toBe(false);
      }
    );
  });

  it('Scenario 3: Import & Transform CSV (Select File -> Read CSV -> Filter -> Clean Text -> Generate JSON -> Download)', async () => {
    const { adapter, downloadsMock } = createE2ETestHarness();
    const engine = new WorkflowEngine(adapter);

    const csvFile = new File(
      ['name,status,price\n"  alpha  gadget ",active,49.5\n"beta old",archived,12.0\n"gamma   pro",active,99.0'],
      'inventory.csv',
      { type: 'text/csv' }
    );
    engine.fileReader.picker.queueNextSelection([csvFile]);

    const wf = buildWorkflow(
      'phase18_scenario_3_csv',
      [
        makeNode('t1', 'trigger', {}, 0, 0),
        makeNode('sel1', 'select_file', { acceptedTypes: '.csv', variableName: 'csvRef', required: true }, 150, 0),
        makeNode(
          'rcsv1',
          'read_csv_file',
          { sourceVariable: 'csvRef', firstRowHeaders: true, trimCellValues: true, variableName: 'csvRows' },
          300,
          0
        ),
        makeNode(
          'flt1',
          'filter_records',
          {
            sourceVariable: 'csvRows',
            variableName: 'activeRows',
            logicOperator: 'AND',
            rules: [{ id: 'r1', field: 'status', operator: 'equals', value: 'active' }],
          },
          450,
          0
        ),
        makeNode(
          'cln1',
          'clean_text',
          {
            sourceVariable: 'activeRows',
            variableName: 'cleanRows',
            targetFields: ['name'],
            trimWhitespace: true,
            collapseSpaces: true,
            caseTransform: 'titlecase',
          },
          600,
          0
        ),
        makeNode(
          'gen1',
          'generate_json',
          {
            sourceVariable: 'cleanRows',
            variableName: 'jsonMeta',
            fileVariableName: 'jsonFile',
            filename: 'active-inventory.json',
            prettyPrint: true,
          },
          750,
          0
        ),
        makeNode(
          'dl1',
          'download_generated_file',
          { sourceMode: 'generated_file', fileVariableName: 'jsonFile', waitForCompletion: true, variableName: 'dlRes' },
          900,
          0
        ),
        makeNode('e1', 'end', { status: 'success' }, 1050, 0),
      ],
      [
        makeEdge('e1', 't1', 'sel1'),
        makeEdge('e2', 'sel1', 'rcsv1'),
        makeEdge('e3', 'rcsv1', 'flt1'),
        makeEdge('e4', 'flt1', 'cln1'),
        makeEdge('e5', 'cln1', 'gen1'),
        makeEdge('e6', 'gen1', 'dl1'),
        makeEdge('e7', 'dl1', 'e1'),
      ]
    );

    const snap = await engine.executeToCompletion(wf);
    expect(snap.status).toBe('completed');

    const rows = snap.variables?.cleanRows as Array<{ name: string; status: string }>;
    expect(rows).toEqual([
      { name: 'Alpha Gadget', status: 'active', price: '49.5' },
      { name: 'Gamma Pro', status: 'active', price: '99.0' },
    ]);
    expect(downloadsMock.download).toHaveBeenCalledTimes(1);
    expect((snap.variables?.dlRes as QuickFlowDownload).status).toBe('completed');
  });

  it('Scenario 4: Import & Process JSON (Select File -> Read JSON with jsonPath -> Normalize -> Generate Text -> Download)', async () => {
    const { adapter, downloadsMock } = createE2ETestHarness();
    const engine = new WorkflowEngine(adapter);

    const payload = JSON.stringify({
      catalog: {
        items: [
          { sku: 'SKU-1', title: '  Solar Charger ', count: '5' },
          { sku: 'SKU-2', title: 'Travel Adapter', count: '12' },
        ],
      },
    });
    engine.fileReader.picker.queueNextSelection([
      new File([payload], 'catalog.json', { type: 'application/json' }),
    ]);

    const wf = buildWorkflow(
      'phase18_scenario_4_json',
      [
        makeNode('t1', 'trigger', {}, 0, 0),
        makeNode('sel1', 'select_file', { acceptedTypes: '.json', variableName: 'jsonRef', required: true }, 150, 0),
        makeNode(
          'rjson1',
          'read_json_file',
          {
            sourceVariable: 'jsonRef',
            jsonPath: 'catalog.items',
            expectedRootType: 'array',
            variableName: 'itemsList',
          },
          300,
          0
        ),
        makeNode(
          'norm1',
          'normalize_data',
          {
            sourceVariable: 'itemsList',
            variableName: 'normalizedItems',
            targetFields: ['title', 'count'],
            normalizeStrings: true,
            normalizeNumbers: true,
          },
          450,
          0
        ),
        makeNode(
          'txt1',
          'generate_text_file',
          {
            sourceVariable: 'normalizedItems',
            variableName: 'txtSummary',
            fileVariableName: 'txtFile',
            filename: 'inventory-report.txt',
            contentMode: 'records',
            recordTemplate: '{{sku}}: {{title}} (qty={{count}})',
            recordSeparator: '\n',
          },
          600,
          0
        ),
        makeNode(
          'dl1',
          'download_generated_file',
          { sourceMode: 'generated_file', fileVariableName: 'txtFile', waitForCompletion: true, variableName: 'dlRes' },
          750,
          0
        ),
        makeNode('e1', 'end', { status: 'success' }, 900, 0),
      ],
      [
        makeEdge('e1', 't1', 'sel1'),
        makeEdge('e2', 'sel1', 'rjson1'),
        makeEdge('e3', 'rjson1', 'norm1'),
        makeEdge('e4', 'norm1', 'txt1'),
        makeEdge('e5', 'txt1', 'dl1'),
        makeEdge('e6', 'dl1', 'e1'),
      ]
    );

    const snap = await engine.executeToCompletion(wf);
    expect(snap.status).toBe('completed');
    const txtFile = snap.variables?.txtFile as { content: string };
    expect(txtFile.content).toContain('SKU-1: Solar Charger (qty=5)');
    expect(txtFile.content).toContain('SKU-2: Travel Adapter (qty=12)');
    expect(downloadsMock.download).toHaveBeenCalledTimes(1);
  });

  it('Scenario 5: Automated File Management (Generate Filename -> Conflict Resolution -> Organize -> Search -> Safe Cleanup without disk deletion)', async () => {
    const { adapter, downloadsMock, localMem } = createE2ETestHarness();
    const oldMs = Date.now() - 45 * 86_400_000;
    const seededRecords: QuickFlowDownload[] = [
      {
        id: 'dl_old_report',
        browserDownloadId: 501,
        sourceType: 'generated_file',
        url: 'blob:quickflow/old',
        filename: 'weekly-sales.csv',
        relativePath: 'exports/weekly-sales.csv',
        subfolder: 'exports',
        conflictAction: 'uniquify',
        saveAs: false,
        status: 'completed',
        paused: false,
        bytesReceived: 1024,
        totalBytes: 1024,
        percentage: 100,
        startedAt: oldMs,
        updatedAt: oldMs,
        completedAt: oldMs,
        workflowId: 'wf_sales',
        canRetry: false,
        exists: true,
      },
      {
        id: 'dl_recent_report',
        browserDownloadId: 502,
        sourceType: 'generated_file',
        url: 'blob:quickflow/new',
        filename: 'daily-summary.csv',
        relativePath: 'exports/daily-summary.csv',
        subfolder: 'exports',
        conflictAction: 'uniquify',
        saveAs: false,
        status: 'completed',
        paused: false,
        bytesReceived: 2048,
        totalBytes: 2048,
        percentage: 100,
        startedAt: Date.now() - 3600_000,
        updatedAt: Date.now() - 3600_000,
        completedAt: Date.now() - 3600_000,
        workflowId: 'wf_sales',
        canRetry: false,
        exists: true,
      },
    ];
    localMem.store.set(DOWNLOAD_HISTORY_STORAGE_KEY, seededRecords);

    const wf = buildWorkflow(
      'phase18_scenario_5_file_mgmt',
      [
        makeNode('t1', 'trigger', {}, 0, 0),
        makeNode(
          'gn1',
          'generate_filename',
          {
            template: '{{filename}}.{{extension}}',
            baseFilename: 'weekly-sales',
            extension: 'csv',
            subfolder: 'exports',
            variableName: 'candidateName',
          },
          150,
          0
        ),
        makeNode(
          'cf1',
          'resolve_filename_conflict',
          {
            filename: '{{candidateName}}',
            subfolder: 'exports',
            strategy: 'numeric_suffix',
            variableName: 'resolvedName',
            resultVariableName: 'conflictReport',
          },
          300,
          0
        ),
        makeNode(
          'org1',
          'organize_download_records',
          {
            downloadId: 'dl_recent_report',
            category: 'Finance',
            addTags: ['verified', 'q1'],
            pinned: false,
            variableName: 'orgRes',
          },
          450,
          0
        ),
        makeNode(
          'src1',
          'search_downloads',
          {
            category: 'Finance',
            tags: ['verified'],
            variableName: 'matchedDownloads',
            countVariableName: 'matchedCount',
          },
          600,
          0
        ),
        makeNode(
          'cln_dry',
          'clean_download_history',
          {
            olderThanDays: 30,
            keepMostRecent: 0,
            dryRun: true,
            removeFilesFromDisk: false,
            variableName: 'dryRunPreview',
          },
          750,
          0
        ),
        makeNode(
          'cln_exec',
          'clean_download_history',
          {
            olderThanDays: 30,
            keepMostRecent: 0,
            dryRun: false,
            removeFilesFromDisk: false,
            confirmed: true,
            variableName: 'cleanupExecResult',
          },
          900,
          0
        ),
        makeNode('e1', 'end', { status: 'success' }, 1050, 0),
      ],
      [
        makeEdge('e1', 't1', 'gn1'),
        makeEdge('e2', 'gn1', 'cf1'),
        makeEdge('e3', 'cf1', 'org1'),
        makeEdge('e4', 'org1', 'src1'),
        makeEdge('e5', 'src1', 'cln_dry'),
        makeEdge('e6', 'cln_dry', 'cln_exec'),
        makeEdge('e7', 'cln_exec', 'e1'),
      ]
    );

    const engine = new WorkflowEngine(adapter);
    const snap = await engine.executeToCompletion(wf);

    expect(snap.status).toBe('completed');
    expect(snap.variables?.resolvedName).toBe('weekly-sales (1).csv');
    expect((snap.variables?.conflictReport as { hasConflict: boolean }).hasConflict).toBe(true);
    expect(snap.variables?.matchedCount).toBe(1);
    expect((snap.variables?.dryRunPreview as { preview: { matchedCount: number } }).preview.matchedCount).toBe(1);
    expect((snap.variables?.cleanupExecResult as { removedHistoryCount: number; removedFilesCount: number }).removedHistoryCount).toBe(1);
    expect((snap.variables?.cleanupExecResult as { removedFilesCount: number }).removedFilesCount).toBe(0);
    // Crucial safety assertion: disk files were NOT deleted during history cleanup
    expect(downloadsMock.removeFile).not.toHaveBeenCalled();
  });

  describe('Scenario 6: Failure & Error Recovery across all 12 failure conditions', () => {
    it('handles INVALID_SELECTOR cleanly', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_invalid_selector',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('x1', 'extract_repeating_records', { containerSelector: '[[invalid', variableName: 'out', required: true }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'x1'), makeEdge('e2', 'x1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('INVALID_SELECTOR');
      expect(snap.logs.some((l) => l.level === 'error')).toBe(true);
      expect(engine.isRunning()).toBe(false);
    });

    it('handles ELEMENT_NOT_FOUND cleanly', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_not_found',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('x1', 'extract_repeating_records', { containerSelector: '.does-not-exist', variableName: 'out', required: true }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'x1'), makeEdge('e2', 'x1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('ELEMENT_NOT_FOUND');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles INVALID_URL cleanly', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_invalid_url',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('n1', 'navigate', { url: 'javascript:alert(1)' }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'n1'), makeEdge('e2', 'n1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('INVALID_URL');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles NAVIGATION_TIMEOUT cleanly', async () => {
      const { adapter } = createE2ETestHarness({ navigationHang: true });
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_nav_timeout',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('n1', 'navigate', { url: 'https://shop.example.com/slow', waitForLoad: true, timeoutMs: 500 }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'n1'), makeEdge('e2', 'n1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('NAVIGATION_TIMEOUT');
      expect(engine.isRunning()).toBe(false);
    }, 5000);

    it('handles EXECUTION_LIMIT_EXCEEDED timeout cleanly', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_exec_timeout',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('w1', 'wait', { waitType: 'fixed', duration: 200, unit: 'ms', durationMs: 200 }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'w1'), makeEdge('e2', 'w1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf, {
        limits: { maxDurationMs: 25 },
      });
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('EXECUTION_LIMIT_EXCEEDED');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles CSV_PARSE_ERROR cleanly on malformed CSV quotes', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_csv_parse',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('p1', 'parse_csv_content', { sourceVariable: 'badCsv', variableName: 'rows' }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'p1'), makeEdge('e2', 'p1', 'e1')],
        [{ name: 'badCsv', type: 'string', value: 'col1,col2\n"unterminated quote,value' }]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('CSV_PARSE_ERROR');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles JSON_PARSE_ERROR cleanly on invalid JSON content', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_json_parse',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('p1', 'parse_json_content', { sourceVariable: 'badJson', variableName: 'parsed' }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'p1'), makeEdge('e2', 'p1', 'e1')],
        [{ name: 'badJson', type: 'string', value: '{ invalid: json' }]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('JSON_PARSE_ERROR');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles VALIDATION_FAILED cleanly when file fails format/extension rules', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      engine.fileReader.picker.queueNextSelection([
        new File(['not,a,json'], 'notes.txt', { type: 'text/plain' }),
      ]);
      const wf = buildWorkflow(
        'err_file_validation',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('s1', 'select_file', { acceptedTypes: '.txt', variableName: 'picked', required: true }, 150, 0),
          makeNode(
            'v1',
            'validate_file',
            {
              sourceVariable: 'picked',
              acceptedExtensions: '.json',
              expectedFormat: 'json',
              failOnInvalid: true,
              variableName: 'valReport',
            },
            300,
            0
          ),
          makeNode('e1', 'end', {}, 450, 0),
        ],
        [makeEdge('e1', 't1', 's1'), makeEdge('e2', 's1', 'v1'), makeEdge('e3', 'v1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('VALIDATION_FAILED');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles MISSING_VARIABLE cleanly', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_missing_var',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('g1', 'generate_csv', { sourceVariable: 'neverDefinedVar', variableName: 'out', filename: 'x.csv' }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'g1'), makeEdge('e2', 'g1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('MISSING_VARIABLE');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles DOWNLOAD_FAILED cleanly', async () => {
      const { adapter } = createE2ETestHarness({ failDownload: true });
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_download_failed',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('d1', 'download_file', { url: 'https://shop.example.com/archive.zip', variableName: 'dl' }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'd1'), makeEdge('e2', 'd1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('DOWNLOAD_FAILED');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles PERMISSION_DENIED cleanly when optional permission is missing', async () => {
      const { adapter } = createE2ETestHarness({ hasDownloadsPermission: false });
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_permission',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('d1', 'download_file', { url: 'https://shop.example.com/archive.zip', variableName: 'dl' }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'd1'), makeEdge('e2', 'd1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('PERMISSION_DENIED');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles TAB_CLOSED cleanly when target tab closes before action', async () => {
      const harness = createE2ETestHarness();
      harness.closeTab();
      const engine = new WorkflowEngine(harness.adapter);
      const wf = buildWorkflow(
        'err_tab_closed',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('x1', 'extract_repeating_records', { containerSelector: '.product-card', variableName: 'out' }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'x1'), makeEdge('e2', 'x1', 'e1')]
      );
      const snap = await engine.executeToCompletion(wf);
      expect(snap.status).toBe('failed');
      expect(snap.error?.code).toBe('TAB_CLOSED');
      expect(engine.isRunning()).toBe(false);
    });

    it('handles EXECUTION_CANCELLED cleanly and releases runner lock', async () => {
      const { adapter } = createE2ETestHarness();
      const engine = new WorkflowEngine(adapter);
      const wf = buildWorkflow(
        'err_cancelled',
        [
          makeNode('t1', 'trigger', {}, 0, 0),
          makeNode('w1', 'wait', { waitType: 'fixed', duration: 2000, unit: 'ms', durationMs: 2000 }, 200, 0),
          makeNode('e1', 'end', {}, 400, 0),
        ],
        [makeEdge('e1', 't1', 'w1'), makeEdge('e2', 'w1', 'e1')]
      );

      const startRes = await engine.startExecution(wf);
      expect(startRes.accepted).toBe(true);
      await new Promise((r) => setTimeout(r, 25));
      const stopRes = await engine.stopExecution(startRes.executionId);
      expect(stopRes.stopped).toBe(true);
      const cancelSnap = await engine.waitForCompletion();
      expect(cancelSnap?.status).toBe('cancelled');
      expect(engine.isRunning()).toBe(false);
    });
  });

  describe('Storage Migration, File Handle Non-Persistence, and Blob Resource Revocation', () => {
    it('migrates v1.0.0 workflows to v1.1.0, sanitizes malformed nodes/edges, and blocks prototype pollution', () => {
      const legacy = {
        id: 'wf_legacy',
        name: '  Legacy Collector  ',
        schemaVersion: '1.0.0',
        nodes: [
          {
            id: 'n1',
            position: { x: Number.NaN, y: 20 },
            data: { nodeType: 'trigger', config: null },
          },
          { id: '', data: { nodeType: 'wait' } }, // malformed: empty id -> stripped
          null,
        ],
        edges: [
          { source: 'n1', target: 'missing_node' }, // dangling -> stripped
          { source: 'n1', target: 'n1' }, // valid node id -> kept + auto-assigned id
        ],
        viewport: { x: 0, y: 0, zoom: Number.POSITIVE_INFINITY },
      };

      const migrated = migrateWorkflow(legacy);
      expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
      expect(migrated.name).toBe('Legacy Collector');
      expect(migrated.nodes).toHaveLength(1);
      expect(migrated.nodes[0].type).toBe('quickflowNode');
      expect(Number.isFinite(migrated.nodes[0].position.x)).toBe(true);
      expect(migrated.edges).toHaveLength(1);
      expect(migrated.edges[0].id).toMatch(/^edge_mig_/);
      expect(migrated.viewport).toEqual({ x: 0, y: 0, zoom: 1 });

      const poisoned = JSON.parse('{"id":"evil","__proto__":{"polluted":true}}');
      expect(() => migrateWorkflow(poisoned)).toThrow('Invalid workflow object');
    });

    it('never persists live File handles in variables and throws FILE_REFERENCE_EXPIRED after restart', () => {
      const { adapter } = createE2ETestHarness();
      const actions = new BrowserActionService(adapter);
      const file = new File(['hello'], 'secret.txt', { type: 'text/plain' });
      const ref = actions.fileReader.picker.registerFile(file);

      // Pure JSON serialization holds only safe metadata, never raw File handles
      const serialized = JSON.stringify(ref);
      expect(serialized).toContain('secret.txt');
      expect(serialized).not.toContain('[object File]');

      // Simulating service worker / extension restart wiping runtime handles
      actions.fileReader.picker.clearRuntimeFiles();

      expect(() => actions.fileReader.resolveFileHandle(ref)).toThrowError(ExecutionActionError);
      try {
        actions.fileReader.resolveFileHandle(ref);
      } catch (err) {
        expect((err as ExecutionActionError).code).toBe('FILE_REFERENCE_EXPIRED');
      }
    });

    it('revokes temporary Blob URLs deterministically on revokeResource and cleanupAll', () => {
      const revokeSpy = vi.spyOn(URL, 'revokeObjectURL');
      const mgr = new DownloadResourceManager();
      const r1 = mgr.createGeneratedFileResource({
        content: 'a,b\n1,2',
        mimeType: 'text/csv',
        filename: 'one.csv',
      });
      const r2 = mgr.createGeneratedFileResource({
        content: '{"ok":true}',
        mimeType: 'application/json',
        filename: 'two.json',
      });

      expect(mgr.revokeResource(r1.id)).toBe(true);
      expect(mgr.getResource(r1.id)?.revoked).toBe(true);

      const cleaned = mgr.cleanupAll();
      expect(cleaned).toBe(1);
      expect(mgr.getResource(r2.id)?.revoked).toBe(true);
      if (r1.isBlobUrl && r2.isBlobUrl) {
        expect(revokeSpy).toHaveBeenCalledTimes(2);
      }
      revokeSpy.mockRestore();
    });
  });
});
