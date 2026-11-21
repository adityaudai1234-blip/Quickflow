import { describe, it, expect } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import {
  BrowserAdapterError,
  IBrowserCompatibilityAdapter,
  NormalizedTab,
} from '../core/browser/types';
import { WorkflowEngine, EXECUTION_CHECKPOINT_STORAGE_KEY, EXECUTION_SNAPSHOT_STORAGE_KEY } from '../core/execution/WorkflowEngine';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { SCHEMA_VERSION, Workflow } from '../core/workflow/schema';

function createMemoryStorage() {
  const store = new Map<string, unknown>();
  return {
    store,
    area: {
      async get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>> {
        const result: Record<string, T> = {};
        if (keys === null) {
          for (const [k, v] of store.entries()) {
            result[k] = v as T;
          }
          return result;
        }
        const keyList = Array.isArray(keys) ? keys : [keys];
        for (const k of keyList) {
          if (store.has(k)) {
            result[k] = store.get(k) as T;
          }
        }
        return result;
      },
      async set(items: Record<string, unknown>): Promise<void> {
        for (const [k, v] of Object.entries(items)) {
          store.set(k, v);
        }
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

function createMockExtensionAdapter(options?: {
  initialTabs?: NormalizedTab[];
  onTabMessage?: (tabId: number, msg: any, injectedTabs: Set<number>) => Promise<any>;
  onExecuteScript?: (tabId: number, files?: string[]) => Promise<void>;
}) {
  const base = createPreviewAdapter();
  const localMem = createMemoryStorage();
  const sessionMem = createMemoryStorage();
  const tabsMap = new Map<number, NormalizedTab>();
  let nextTabId = 100;
  const injectedTabs = new Set<number>();

  for (const tab of options?.initialTabs ?? []) {
    if (tab.id !== null) tabsMap.set(tab.id, { ...tab });
  }

  const executionOrderLog: string[] = [];

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    platform: 'chrome-mv3',
    target: 'chrome',
    isExtensionContext: true,
    storage: {
      local: localMem.area,
      session: sessionMem.area,
    },
    tabs: {
      ...base.tabs,
      async getActiveTab() {
        const all = Array.from(tabsMap.values());
        return all.find((t) => t.active) ?? all[0] ?? null;
      },
      async listTabs() {
        return Array.from(tabsMap.values());
      },
      async createTab(opts) {
        const id = nextTabId++;
        const tab: NormalizedTab = {
          id,
          windowId: 1,
          index: tabsMap.size,
          url: opts.url || 'about:blank',
          title: 'New Tab',
          active: opts.active !== false,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabsMap.set(id, tab);
        executionOrderLog.push(`createTab:${id}:${tab.url}`);
        return { ...tab };
      },
      async navigateTab(tabId, url) {
        const existing = tabsMap.get(tabId);
        if (!existing) {
          throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab ${tabId} not found`, 'chrome-mv3');
        }
        const updated: NormalizedTab = {
          ...existing,
          url,
          status: 'complete',
        };
        tabsMap.set(tabId, updated);
        executionOrderLog.push(`navigateTab:${tabId}:${url}`);
        return { ...updated };
      },
      async getTabInfo(tabId) {
        const existing = tabsMap.get(tabId);
        if (!existing) {
          throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab ${tabId} not found`, 'chrome-mv3');
        }
        return { ...existing };
      },
      async closeTab(tabIds) {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        for (const id of ids) tabsMap.delete(id);
      },
      async sendMessage<TResponse = unknown>(tabId: number, message: any): Promise<TResponse> {
        executionOrderLog.push(`tabMsg:${tabId}:${message?.type}`);
        if (options?.onTabMessage) {
          return (await options.onTabMessage(tabId, message, injectedTabs)) as TResponse;
        }
        if (message?.type === 'EXECUTE_GET_TEXT') {
          return {
            ok: true,
            data: {
              action: 'get_text',
              selector: message.payload.selector,
              tagName: 'h1',
              value: 'Example Domain',
              length: 14,
            },
          } as TResponse;
        }
        if (message?.type === 'EXECUTE_TYPE') {
          return {
            ok: true,
            data: {
              action: 'type',
              selector: message.payload.selector,
              tagName: 'input',
              length: message.payload.text.length,
            },
          } as TResponse;
        }
        if (message?.type === 'EXECUTE_CLICK') {
          return {
            ok: true,
            data: {
              action: 'click',
              selector: message.payload.selector,
              tagName: 'button',
              textPreview: 'Submit',
            },
          } as TResponse;
        }
        return { ok: true, data: { found: true } } as TResponse;
      },
    },
    scripting: {
      async executeScript(injection) {
        injectedTabs.add(injection.target.tabId);
        if (options?.onExecuteScript) {
          await options.onExecuteScript(injection.target.tabId, injection.files);
        }
        return [{ result: undefined as any }];
      },
    },
  };

  return { adapter, executionOrderLog, sessionMem, tabsMap };
}

function buildLinearWorkflow(overrides?: Partial<Workflow>): Workflow {
  return {
    id: 'wf_test_linear',
    name: 'Linear Browser Flow',
    description: 'Test workflow',
    schemaVersion: SCHEMA_VERSION,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    metadata: { schemaVersion: SCHEMA_VERSION, targetBrowser: 'universal' },
    nodes: [
      {
        id: 'n_trigger',
        type: 'quickflowNode',
        position: { x: 900, y: 100 }, // Deliberately right of subsequent nodes to verify edge-based ordering
        data: {
          label: 'Trigger',
          description: '',
          nodeType: 'trigger',
          category: 'trigger',
          config: { triggerType: 'manual' },
        },
      },
      {
        id: 'n_newtab',
        type: 'quickflowNode',
        position: { x: 100, y: 100 },
        data: {
          label: 'New Tab',
          description: '',
          nodeType: 'new_tab',
          category: 'browser',
          config: { url: '', active: true },
        },
      },
      {
        id: 'n_nav',
        type: 'quickflowNode',
        position: { x: 500, y: 100 },
        data: {
          label: 'Navigate',
          description: '',
          nodeType: 'navigate',
          category: 'browser',
          config: { url: 'https://example.com', waitForLoad: true, timeoutMs: 5000 },
        },
      },
      {
        id: 'n_gettext',
        type: 'quickflowNode',
        position: { x: 300, y: 100 },
        data: {
          label: 'Get Heading',
          description: '',
          nodeType: 'get_text',
          category: 'data',
          config: { selector: 'h1', variableName: 'heading', extractAttribute: 'innerText' },
        },
      },
      {
        id: 'n_end',
        type: 'quickflowNode',
        position: { x: 50, y: 100 },
        data: {
          label: 'End',
          description: '',
          nodeType: 'end',
          category: 'terminal',
          config: { status: 'success', completionMessage: 'All done.' },
        },
      },
    ],
    edges: [
      { id: 'e1', source: 'n_trigger', target: 'n_newtab' },
      { id: 'e2', source: 'n_newtab', target: 'n_nav' },
      { id: 'e3', source: 'n_nav', target: 'n_gettext' },
      { id: 'e4', source: 'n_gettext', target: 'n_end' },
    ],
    ...overrides,
  };
}

describe('Phase 5 Workflow Execution Engine', () => {
  it('executes connected nodes strictly following edges regardless of visual coordinates', async () => {
    const { adapter, executionOrderLog } = createMockExtensionAdapter();
    const engine = new WorkflowEngine(adapter);
    const wf = buildLinearWorkflow();

    const snapshot = await engine.executeToCompletion(wf);

    expect(snapshot.status).toBe('completed');
    expect(snapshot.error).toBeNull();
    expect(snapshot.currentStepIndex).toBe(5);
    expect(snapshot.totalExecutableNodes).toBe(5);
    expect(Object.values(snapshot.nodeStates).every((s) => s === 'completed')).toBe(true);
    expect(snapshot.nodeResults['n_gettext']?.data?.value).toBe('Example Domain');
    expect(executionOrderLog).toEqual([
      'createTab:100:about:blank',
      'navigateTab:100:https://example.com',
      'tabMsg:100:EXECUTE_GET_TEXT',
    ]);
  });

  it('rejects workflows missing Trigger or End, cycles, and Phase 6 unsupported nodes', async () => {
    const { adapter } = createMockExtensionAdapter();
    const engine = new WorkflowEngine(adapter);

    const noTrigger = buildLinearWorkflow({
      nodes: buildLinearWorkflow().nodes.filter((n) => n.id !== 'n_trigger'),
      edges: [],
    });
    const r1 = await engine.executeToCompletion(noTrigger);
    expect(r1.status).toBe('failed');
    expect(r1.error?.code).toBe('MISSING_TRIGGER');

    const noEnd = buildLinearWorkflow({
      nodes: buildLinearWorkflow().nodes.filter((n) => n.id !== 'n_end'),
      edges: [
        { id: 'e1', source: 'n_trigger', target: 'n_newtab' },
        { id: 'e2', source: 'n_newtab', target: 'n_nav' },
        { id: 'e3', source: 'n_nav', target: 'n_gettext' },
      ],
    });
    const r2 = await engine.executeToCompletion(noEnd);
    expect(r2.status).toBe('failed');
    expect(r2.error?.code).toBe('MISSING_END');

    const cyclic = buildLinearWorkflow({
      edges: [
        { id: 'e1', source: 'n_trigger', target: 'n_newtab' },
        { id: 'e2', source: 'n_newtab', target: 'n_nav' },
        { id: 'e3', source: 'n_nav', target: 'n_newtab' },
      ],
    });
    const r3 = await engine.executeToCompletion(cyclic);
    expect(r3.status).toBe('failed');
    expect(r3.error?.code).toBe('CYCLE_DETECTED');

    const withCondition: Workflow = {
      ...buildLinearWorkflow(),
      nodes: [
        buildLinearWorkflow().nodes[0],
        {
          id: 'n_cond',
          type: 'quickflowNode',
          position: { x: 250, y: 100 },
          data: {
            label: 'Condition',
            description: '',
            nodeType: 'condition',
            category: 'control',
            config: { variableName: 'x', operator: 'exists' },
          },
        },
        buildLinearWorkflow().nodes[4],
      ],
      edges: [
        { id: 'ec1', source: 'n_trigger', target: 'n_cond' },
        { id: 'ec2', source: 'n_cond', target: 'n_end', sourceHandle: 'true' },
      ],
    };
    const r4 = await engine.executeToCompletion(withCondition);
    expect(r4.status).toBe('failed');
    expect(r4.error?.code).toBe('UNSUPPORTED_NODE');
  });

  it('stops execution on first node failure without retrying and marks downstream nodes skipped', async () => {
    const { adapter } = createMockExtensionAdapter({
      onTabMessage: async (_tabId, msg) => {
        if (msg.type === 'EXECUTE_CLICK') {
          return {
            ok: false,
            error: {
              code: 'ELEMENT_NOT_FOUND',
              message: 'Element "#missing-btn" was not found.',
            },
          };
        }
        return { ok: true, data: {} };
      },
    });

    const engine = new WorkflowEngine(adapter);
    const baseNodes = buildLinearWorkflow().nodes;
    const newTabWithPage = {
      ...baseNodes[1],
      data: {
        ...baseNodes[1].data,
        config: { url: 'https://example.com', active: true },
      },
    };
    const wf: Workflow = {
      ...buildLinearWorkflow(),
      nodes: [
        baseNodes[0],
        newTabWithPage,
        {
          id: 'n_click',
          type: 'quickflowNode',
          position: { x: 400, y: 100 },
          data: {
            label: 'Click Missing',
            description: '',
            nodeType: 'click_element',
            category: 'actions',
            config: { selector: '#missing-btn', waitForElement: false },
          },
        },
        baseNodes[4],
      ],
      edges: [
        { id: 'e1', source: 'n_trigger', target: 'n_newtab' },
        { id: 'e2', source: 'n_newtab', target: 'n_click' },
        { id: 'e3', source: 'n_click', target: 'n_end' },
      ],
    };

    const snapshot = await engine.executeToCompletion(wf);

    expect(snapshot.status).toBe('failed');
    expect(snapshot.error?.code).toBe('ELEMENT_NOT_FOUND');
    expect(snapshot.error?.nodeId).toBe('n_click');
    expect(snapshot.nodeStates['n_trigger']).toBe('completed');
    expect(snapshot.nodeStates['n_newtab']).toBe('completed');
    expect(snapshot.nodeStates['n_click']).toBe('failed');
    expect(snapshot.nodeStates['n_end']).toBe('skipped');
  });

  it('supports Wait cancellation and prevents duplicate concurrent workflow runs', async () => {
    const { adapter } = createMockExtensionAdapter();
    const engine = new WorkflowEngine(adapter);

    const waitWf: Workflow = {
      ...buildLinearWorkflow(),
      nodes: [
        buildLinearWorkflow().nodes[0],
        {
          id: 'n_wait',
          type: 'quickflowNode',
          position: { x: 250, y: 100 },
          data: {
            label: 'Long Wait',
            description: '',
            nodeType: 'wait',
            category: 'actions',
            config: { durationMs: 4000, waitType: 'fixed' },
          },
        },
        buildLinearWorkflow().nodes[4],
      ],
      edges: [
        { id: 'e1', source: 'n_trigger', target: 'n_wait' },
        { id: 'e2', source: 'n_wait', target: 'n_end' },
      ],
    };

    const startRes = await engine.startExecution(waitWf);
    expect(startRes.accepted).toBe(true);
    expect(engine.isRunning()).toBe(true);

    // Duplicate concurrent run must be rejected cleanly
    const dupRes = await engine.startExecution(waitWf);
    expect(dupRes.accepted).toBe(false);
    expect(dupRes.error?.code).toBe('EXECUTION_ALREADY_RUNNING');

    // Wait briefly so runner enters Wait executor, then cancel
    await new Promise((r) => setTimeout(r, 30));
    const stopRes = await engine.stopExecution();
    expect(stopRes.stopped).toBe(true);

    const finalSnap = await engine.waitForCompletion();
    expect(finalSnap?.status).toBe('cancelled');
    expect(finalSnap?.nodeStates['n_end']).toBe('skipped');
    expect(engine.isRunning()).toBe(false);
  });

  it('recovers interrupted MV3 service worker checkpoints safely without replaying actions', async () => {
    const { adapter, sessionMem } = createMemoryAdapterWithStaleRun();
    const engine = new WorkflowEngine(adapter);

    const recovered = await engine.recoverInterruptedExecution();
    expect(recovered).not.toBeNull();
    expect(recovered?.status).toBe('failed');
    expect(recovered?.nodeStates['step_1']).toBe('completed');
    expect(recovered?.nodeStates['step_2']).toBe('failed');
    expect(recovered?.nodeStates['step_3']).toBe('skipped');
    expect(recovered?.error?.message).toContain('interrupted');

    const storedSnap = (await sessionMem.area.get(EXECUTION_SNAPSHOT_STORAGE_KEY))[
      EXECUTION_SNAPSHOT_STORAGE_KEY
    ] as any;
    expect(storedSnap.status).toBe('failed');
  });

  it('injects content script dynamically when tab receiver is missing and blocks restricted pages', async () => {
    let injectCount = 0;
    const { adapter } = createMockExtensionAdapter({
      onExecuteScript: async () => {
        injectCount++;
      },
      onTabMessage: async (tabId, msg, injectedTabs) => {
        if (!injectedTabs.has(tabId)) {
          throw new BrowserAdapterError('RECEIVER_UNAVAILABLE', 'No listener', 'chrome-mv3');
        }
        return {
          ok: true,
          data: {
            action: 'get_text',
            selector: msg.payload.selector,
            tagName: 'h1',
            value: 'Injected OK',
            length: 11,
          },
        };
      },
    });

    const engine = new WorkflowEngine(adapter);
    const okSnap = await engine.executeToCompletion(buildLinearWorkflow());
    expect(okSnap.status).toBe('completed');
    expect(injectCount).toBe(1);
    expect(okSnap.nodeResults['n_gettext']?.data?.value).toBe('Injected OK');

    // Restricted page test (chrome://settings)
    const restrictedMock = createMockExtensionAdapter({
      initialTabs: [
        {
          id: 77,
          windowId: 1,
          index: 0,
          url: 'chrome://settings',
          title: 'Settings',
          active: true,
          pinned: false,
          status: 'complete',
          accessible: false,
        },
      ],
    });
    const engine2 = new WorkflowEngine(restrictedMock.adapter);
    const restrictedWf: Workflow = {
      ...buildLinearWorkflow(),
      nodes: [
        buildLinearWorkflow().nodes[0],
        buildLinearWorkflow().nodes[3],
        buildLinearWorkflow().nodes[4],
      ],
      edges: [
        { id: 'er1', source: 'n_trigger', target: 'n_gettext' },
        { id: 'er2', source: 'n_gettext', target: 'n_end' },
      ],
    };
    const restrictedSnap = await engine2.executeToCompletion(restrictedWf);
    expect(restrictedSnap.status).toBe('failed');
    expect(restrictedSnap.error?.code).toBe('RESTRICTED_PAGE');
  });

  it('validates the two Phase 5 executable sample templates cleanly', () => {
    const exampleTemplate = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_open_extract_heading');
    const formTemplate = TEMPLATE_WORKFLOWS.find((w) => w.id === 'tmpl_form_autofill');

    expect(exampleTemplate).toBeDefined();
    expect(formTemplate).toBeDefined();

    expect(validateWorkflowForExecution(exampleTemplate!).valid).toBe(true);
    expect(validateWorkflowForExecution(formTemplate!).valid).toBe(true);
  });
});

function createMemoryAdapterWithStaleRun() {
  const mock = createMockExtensionAdapter();
  const staleSnapshot = {
    workflowId: 'wf_stale',
    workflowName: 'Stale Run',
    executionId: 'exec_stale_1',
    status: 'running',
    currentNodeId: 'step_2',
    currentNodeName: 'Navigate',
    currentTabId: 42,
    createdTabIds: [42],
    startedAt: Date.now() - 5000,
    completedAt: null,
    error: null,
    logs: [],
    nodeStates: {
      step_1: 'completed',
      step_2: 'running',
      step_3: 'pending',
    },
    nodeResults: {},
    currentStepIndex: 2,
    totalExecutableNodes: 3,
    lastUpdatedAt: Date.now() - 2000,
  };
  const staleCheckpoint = {
    executionId: 'exec_stale_1',
    workflowId: 'wf_stale',
    workflowName: 'Stale Run',
    status: 'running',
    currentNodeId: 'step_2',
    lastCompletedNodeId: 'step_1',
    completedNodeIds: ['step_1'],
    currentTabId: 42,
    createdTabIds: [42],
    startedAt: Date.now() - 5000,
    updatedAt: Date.now() - 2000,
  };
  void mock.sessionMem.area.set({
    [EXECUTION_SNAPSHOT_STORAGE_KEY]: staleSnapshot,
    [EXECUTION_CHECKPOINT_STORAGE_KEY]: staleCheckpoint,
  });
  return mock;
}
