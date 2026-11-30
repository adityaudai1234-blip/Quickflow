import { describe, it, expect } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { WorkflowStorageAdapter } from '../core/storage/adapter';
import { validateWorkflow } from '../core/workflow/validation';
import { NodeCategory, NodeType, SCHEMA_VERSION, Workflow, WorkflowNode } from '../core/workflow/schema';

interface MockTabHarnessOptions {
  failSelector?: string;
  denyPermission?: boolean;
  delayOnClickMs?: number;
}

function makeNode(
  id: string,
  nodeType: NodeType,
  label: string,
  config: Record<string, any>,
  category: NodeCategory = 'actions',
  x = 0,
  y = 0
): WorkflowNode {
  return {
    id,
    type: 'quickflowNode',
    position: { x, y },
    data: {
      nodeType,
      label,
      description: '',
      category,
      config,
    },
  };
}

function createMockAutomationAdapter(opts: MockTabHarnessOptions = {}): {
  adapter: IBrowserCompatibilityAdapter;
  actionsLog: Array<{ type: string; payload: any }>;
} {
  const base = createPreviewAdapter();
  const actionsLog: Array<{ type: string; payload: any }> = [];
  const tabs = new Map<number, NormalizedTab>();
  let nextTabId = 100;

  tabs.set(1, {
    id: 1,
    windowId: 1,
    index: 0,
    url: 'https://starter.example.com',
    title: 'Starter Page',
    active: true,
    pinned: false,
    status: 'complete',
    accessible: true,
  });

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    platform: 'chrome-mv3',
    target: 'chrome',
    isExtensionContext: true,
    tabs: {
      ...base.tabs,
      getActiveTab: async () => tabs.get(1) || null,
      listTabs: async () => Array.from(tabs.values()),
      createTab: async (createOpts) => {
        const id = nextTabId++;
        const tab: NormalizedTab = {
          id,
          windowId: 1,
          index: tabs.size,
          url: createOpts.url || 'about:blank',
          title: 'Mock Tab',
          active: createOpts.active ?? true,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabs.set(id, tab);
        return tab;
      },
      navigateTab: async (tabId, url) => {
        const existing = tabs.get(tabId);
        if (!existing) throw new Error(`Missing tab ${tabId}`);
        const updated: NormalizedTab = { ...existing, url, status: 'complete' };
        tabs.set(tabId, updated);
        return updated;
      },
      getTabInfo: async (tabId) => {
        const existing = tabs.get(tabId);
        if (!existing) throw new Error(`Tab ${tabId} not found`);
        return existing;
      },
      sendMessage: async <TResponse = unknown>(_tabId: number, rawMsg: any): Promise<TResponse> => {
        const type = rawMsg?.type;
        const payload = rawMsg?.payload;
        actionsLog.push({ type, payload });

        if (opts.denyPermission) {
          return {
            ok: false,
            error: {
              code: 'PERMISSION_DENIED',
              message: 'Optional host permission denied by user.',
            },
          } as TResponse;
        }

        if (opts.failSelector && payload?.selector === opts.failSelector) {
          return {
            ok: false,
            error: {
              code: 'ELEMENT_NOT_FOUND',
              message: `Element "${payload.selector}" was not found on page.`,
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_CLICK' && opts.delayOnClickMs) {
          await new Promise((r) => setTimeout(r, opts.delayOnClickMs));
        }

        if (type === 'EXECUTE_GET_TEXT') {
          return { ok: true, data: { value: 'QuickFlow Pro Plan', tagName: 'H1' } } as TResponse;
        }
        if (type === 'EXECUTE_GET_ELEMENT_COUNT') {
          return { ok: true, data: { count: 3 } } as TResponse;
        }
        return { ok: true, data: { tagName: 'BUTTON', textPreview: 'Submit' } } as TResponse;
      },
    },
  };

  return { adapter, actionsLog };
}

function buildFullWorkflow(): Workflow {
  return {
    id: 'wf_e2e_full',
    name: 'E2E Product Check',
    description: 'End-to-end mocked browser workflow with branch, loop, and extraction',
    schemaVersion: SCHEMA_VERSION,
    folderId: null,
    tags: ['e2e', 'qa'],
    createdAt: 1000,
    updatedAt: 1000,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: 'universal',
      author: 'QA',
      tags: ['e2e', 'qa'],
      isTemplate: false,
    },
    variables: [{ name: 'searchTerm', type: 'string', value: 'automation', sensitive: false }],
    nodes: [
      makeNode('trigger', 'trigger', 'Start', { triggerType: 'manual' }, 'trigger', 0, 0),
      makeNode('tab', 'new_tab', 'Open Target', { url: 'https://shop.example.com', active: true }, 'actions', 150, 0),
      makeNode('type', 'type_text', 'Search Input', { selector: '#search', text: '{{searchTerm}}' }, 'actions', 300, 0),
      makeNode('extract', 'get_text', 'Read Heading', { selector: 'h1.title', variableName: 'heading' }, 'data', 450, 0),
      makeNode(
        'cond',
        'condition',
        'Check Heading',
        {
          conditionMode: 'simple',
          variableName: 'heading',
          operator: 'contains',
          compareValue: 'Pro Plan',
        },
        'flow',
        600,
        0
      ),
      makeNode('loop', 'loop', 'Repeat Click', { loopType: 'count', count: 2, indexVariableName: 'idx' }, 'flow', 750, -60),
      makeNode('click_item', 'click_element', 'Click Item', { selector: '.item-btn' }, 'actions', 900, -120),
      makeNode('end_ok', 'end', 'Done', { status: 'success', completionMessage: 'Done: {{heading}}' }, 'flow', 1050, 0),
      makeNode('end_alt', 'end', 'Fallback End', { status: 'warning' }, 'flow', 750, 120),
    ],
    edges: [
      { id: 'e1', source: 'trigger', target: 'tab' },
      { id: 'e2', source: 'tab', target: 'type' },
      { id: 'e3', source: 'type', target: 'extract' },
      { id: 'e4', source: 'extract', target: 'cond' },
      { id: 'e5', source: 'cond', sourceHandle: 'true', target: 'loop', data: { edgeType: 'condition_true' } },
      { id: 'e6', source: 'cond', sourceHandle: 'false', target: 'end_alt', data: { edgeType: 'condition_false' } },
      { id: 'e7', source: 'loop', sourceHandle: 'body', target: 'click_item', data: { edgeType: 'loop_body' } },
      { id: 'e8', source: 'loop', sourceHandle: 'complete', target: 'end_ok', data: { edgeType: 'loop_complete' } },
    ],
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

describe('QuickFlow Phase 9 — End-to-End Integration Flows', () => {
  it('completes create -> validate -> persist -> reload -> execute -> history -> export -> inspect -> re-import lifecycle', async () => {
    const storage = new WorkflowStorageAdapter();
    const wf = buildFullWorkflow();

    // 1. Validate & Save
    const val = validateWorkflow(wf);
    expect(val.isValid).toBe(true);
    await storage.saveWorkflow(wf);

    // 2. Reload from storage
    const reloaded = await storage.getWorkflow(wf.id);
    expect(reloaded).not.toBeNull();
    expect(reloaded?.nodes.length).toBe(wf.nodes.length);

    // 3. Execute with mocked browser adapter
    const { adapter, actionsLog } = createMockAutomationAdapter();
    const engine = new WorkflowEngine(adapter);
    const snapshot = await engine.executeToCompletion(reloaded!);

    expect(snapshot.status).toBe('completed');
    expect(snapshot.variables?.heading).toBe('QuickFlow Pro Plan');
    expect(snapshot.nodeStates.end_ok).toBe('completed');
    expect(snapshot.nodeStates.end_alt).toBe('skipped');
    // 1 type + 1 extract + 2 loop clicks = 4 DOM commands
    expect(actionsLog.filter((a) => a.type === 'EXECUTE_CLICK').length).toBe(2);
    expect(actionsLog[0].payload.text).toBe('automation');

    // 4. Verify history persistence
    const history = await engine.getHistory();
    expect(history[0]?.workflowId).toBe(wf.id);
    expect(history[0]?.status).toBe('completed');

    // 5. Export -> Inspect -> Re-import
    const exportedJson = storage.exportWorkflowJson(reloaded!);
    const preview = await storage.analyzeImportJson(exportedJson);
    expect(preview.valid).toBe(true);
    expect(preview.hasCollisions).toBe(true);

    const imported = await storage.importWorkflowJson(exportedJson, 'copy');
    expect(imported.success).toBe(true);
    expect(imported.imported[0]?.name).toContain('(Imported)');
    expect(imported.imported[0]?.id).not.toBe(wf.id);
  });

  it('handles missing DOM element errors cleanly with node failure and history record', async () => {
    const { adapter } = createMockAutomationAdapter({ failSelector: '.item-btn' });
    const engine = new WorkflowEngine(adapter);
    const snapshot = await engine.executeToCompletion(buildFullWorkflow());

    expect(snapshot.status).toBe('failed');
    expect(snapshot.error?.code).toBe('ELEMENT_NOT_FOUND');
    expect(snapshot.nodeStates.click_item).toBe('failed');
    const history = await engine.getHistory();
    expect(history[0]?.status).toBe('failed');
  });

  it('handles permission denied browser failure cleanly', async () => {
    const { adapter } = createMockAutomationAdapter({ denyPermission: true });
    const engine = new WorkflowEngine(adapter);
    const snapshot = await engine.executeToCompletion(buildFullWorkflow());

    expect(snapshot.status).toBe('failed');
    expect(snapshot.error?.code).toBe('PERMISSION_DENIED');
  });

  it('cancels active workflow execution cleanly when user requests stop', async () => {
    const { adapter } = createMockAutomationAdapter({ delayOnClickMs: 80 });
    const engine = new WorkflowEngine(adapter);
    const started = await engine.startExecution(buildFullWorkflow());
    expect(started.accepted).toBe(true);

    // Wait briefly until execution enters the click loop, then cancel
    await new Promise((r) => setTimeout(r, 30));
    const stopRes = await engine.stopExecution(started.executionId);
    expect(stopRes.stopped).toBe(true);

    const finalSnap = await engine.waitForCompletion();
    expect(finalSnap?.status).toBe('cancelled');
  });
});
