import { describe, it, expect } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { ExecutionHistoryManager, snapshotToHistoryRecord } from '../core/execution/ExecutionHistoryManager';
import { ExecutionLogger } from '../core/execution/ExecutionLogger';
import { ExecutionSnapshotManager } from '../core/execution/ExecutionSnapshotManager';
import { getVariablesReferencedByNode } from '../core/execution/NodeInputResolver';
import { RecoveryManager } from '../core/execution/RecoveryManager';
import { assessNodeRetrySafety, getErrorTroubleshootingSteps } from '../core/execution/RetrySafetyManager';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { SNAPSHOT_SCHEMA_VERSION, VersionedExecutionSnapshot } from '../core/execution/types';
import { SCHEMA_VERSION, Workflow, WorkflowEdge, WorkflowNode } from '../core/workflow/schema';

function createMemoryStorage() {
  const store = new Map<string, unknown>();
  return {
    async get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>> {
      const result: Record<string, T> = {};
      if (keys === null) {
        for (const [k, v] of store.entries()) result[k] = v as T;
        return result;
      }
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const k of keyList) {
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
  };
}

function createPhase7MockAdapter(options?: {
  onTabMessage?: (tabId: number, msg: any) => Promise<any>;
}) {
  const base = createPreviewAdapter();
  const tabsMap = new Map<number, NormalizedTab>();
  let nextTabId = 700;

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    platform: 'firefox-webext',
    target: 'firefox',
    isExtensionContext: true,
    storage: {
      local: createMemoryStorage(),
      session: createMemoryStorage(),
    },
    tabs: {
      ...base.tabs,
      async getActiveTab() {
        return Array.from(tabsMap.values())[0] ?? null;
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
          title: 'Test Tab',
          active: opts.active !== false,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabsMap.set(id, tab);
        return { ...tab };
      },
      async navigateTab(tabId, url) {
        const existing = tabsMap.get(tabId);
        if (!existing) throw new Error(`Tab ${tabId} missing`);
        const updated = { ...existing, url, status: 'complete' as const };
        tabsMap.set(tabId, updated);
        return updated;
      },
      async getTabInfo(tabId) {
        const existing = tabsMap.get(tabId);
        if (!existing) throw new Error(`Tab ${tabId} missing`);
        return { ...existing };
      },
      async closeTab(tabIds) {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        for (const id of ids) tabsMap.delete(id);
      },
      async sendMessage<TResponse = unknown>(tabId: number, message: any): Promise<TResponse> {
        if (options?.onTabMessage) {
          return (await options.onTabMessage(tabId, message)) as TResponse;
        }
        return { ok: true, data: { action: 'get_text', value: 'ok' } } as TResponse;
      },
    },
  };

  return { adapter, tabsMap };
}

function makeWorkflow(id: string, nodes: WorkflowNode[], edges: WorkflowEdge[]): Workflow {
  return {
    id,
    name: `Workflow ${id}`,
    description: 'Phase 7 inspector/recovery/retry test workflow',
    schemaVersion: SCHEMA_VERSION,
    createdAt: 1000,
    updatedAt: 2000,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: 'universal',
    },
    nodes,
    edges,
  };
}

async function waitForCondition(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 2000
): Promise<void> {
  const start = Date.now();
  while (!(await predicate())) {
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timed out after ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('QuickFlow Phase 7 - Inspectors, Structured Logs, History, Recovery & Safe Retry', () => {
  it('captures NodeExecutionRecord timing/inputs/outputs, masks secrets, and tracks VariableHistory + debug variable edit', async () => {
    const { adapter } = createPhase7MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const wf = makeWorkflow(
      'wf_inspect_vars',
      [
        {
          id: 't1',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: {
            description: 'Test node',
            label: 'Trigger',
            nodeType: 'trigger',
            category: 'trigger',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'v_secret',
          type: 'quickflowNode',
          position: { x: 200, y: 0 },
          data: {
            description: 'Test node',
            label: 'Set API Key',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'apiToken',
              variableType: 'string',
              valueSource: 'literal',
              value: 'super-secret-xyz',
              sensitive: true,
            },
          },
        },
        {
          id: 'v_item',
          type: 'quickflowNode',
          position: { x: 400, y: 0 },
          data: {
            description: 'Test node',
            label: 'Set Query',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'query',
              variableType: 'string',
              valueSource: 'literal',
              value: 'laptop',
            },
          },
        },
        {
          id: 'v_out',
          type: 'quickflowNode',
          position: { x: 600, y: 0 },
          data: {
            description: 'Test node',
            label: 'Compose Summary',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'summary',
              variableType: 'string',
              valueSource: 'literal',
              value: 'Searched {{query}}',
            },
          },
        },
        {
          id: 'e1',
          type: 'quickflowNode',
          position: { x: 800, y: 0 },
          data: {
            description: 'Test node',
            label: 'End',
            nodeType: 'end',
            category: 'flow',
            config: { status: 'success' },
          },
        },
      ],
      [
        { id: 'ed1', source: 't1', target: 'v_secret' },
        { id: 'ed2', source: 'v_secret', target: 'v_item' },
        { id: 'ed3', source: 'v_item', target: 'v_out' },
        { id: 'ed4', source: 'v_out', target: 'e1' },
      ]
    );

    // Referenced variables check
    expect(getVariablesReferencedByNode(wf.nodes[3])).toContain('query');
    expect(getVariablesReferencedByNode(wf.nodes[3])).toContain('summary');

    // Debug edit fails when not paused
    expect(() => engine.updateDebugVariable('query', 'tablet')).toThrow();

    await engine.startExecution(wf, { mode: 'debug', pauseOnEntry: true });
    await waitForCondition(() => engine.isPaused());

    // Step to v_out
    engine.stepOver(); // trigger -> v_secret
    await waitForCondition(async () => (await engine.getSnapshot())?.currentNodeId === 'v_secret');
    engine.stepOver(); // v_secret -> v_item
    await waitForCondition(async () => (await engine.getSnapshot())?.currentNodeId === 'v_item');
    engine.stepOver(); // v_item -> v_out
    await waitForCondition(async () => (await engine.getSnapshot())?.currentNodeId === 'v_out');

    // Update variable in live debugger while paused
    const updatedEntry = engine.updateDebugVariable('query', 'keyboard');
    expect(updatedEntry.value).toBe('keyboard');

    engine.resumeExecution('debug');
    const done = await engine.waitForCompletion();
    expect(done?.status).toBe('completed');
    expect(done?.variables?.summary).toBe('Searched keyboard');

    // Node execution records check
    const secretRec = done?.nodeRecords?.['v_secret'];
    expect(secretRec).toBeDefined();
    expect(secretRec?.status).toBe('completed');
    expect(typeof secretRec?.durationMs).toBe('number');
    expect(secretRec?.inputs?.resolvedValue).toBe('[REDACTED]');
    expect(secretRec?.outputs?.value).toBe('••••••••');
    expect(JSON.stringify(secretRec)).not.toContain('super-secret-xyz');

    // Variable history tracks creation, debug update, and redacts sensitive history
    const history = done?.variableHistory || [];
    const secretHist = history.find((h) => h.variableName === 'apiToken');
    expect(secretHist?.newValue).toBe('[REDACTED]');
    expect(
      history.some(
        (h) => h.variableName === 'query' && h.action === 'updated' && h.newValue === 'keyboard'
      )
    ).toBe(true);
  });

  it('supports debug logs, scrubs sensitive metadata, enforces retention cap, and stores distinct execution history runs', async () => {
    const logger = new ExecutionLogger('exec_1', 'wf_1', [], 50);
    for (let i = 1; i <= 55; i++) {
      logger.info(`Step ${i}`, { category: 'node' });
    }

    const entries = logger.getEntries();
    // Min cap 50 drops oldest 5 when 55 entries are appended
    expect(entries.length).toBe(50);
    expect(entries[0].message).toBe('Step 6');

    const logger2 = new ExecutionLogger('exec_2', 'wf_1', [], 50);
    logger2.debug('Inspecting auth step', {
      category: 'debugger',
      metadata: { token: 'secret-token', selector: '#login' },
    });
    const scrubbed = logger2.getEntries()[0];
    expect(scrubbed.level).toBe('debug');
    expect(scrubbed.category).toBe('debugger');
    expect(scrubbed.metadata?.token).toBe('[REDACTED]');
    expect(scrubbed.metadata?.selector).toBe('#login');

    // Execution history uniqueness + retention cap
    const { adapter } = createPhase7MockAdapter();
    const historyMgr = new ExecutionHistoryManager(adapter.storage.local, 5);

    for (let i = 1; i <= 7; i++) {
      await historyMgr.recordExecution(
        snapshotToHistoryRecord({
          workflowId: 'wf_hist',
          workflowName: `Run ${i}`,
          executionId: `exec_hist_${i}`,
          status: i % 2 === 0 ? 'failed' : 'completed',
          currentNodeId: null,
          currentNodeName: null,
          currentTabId: 100,
          createdTabIds: [100],
          startedAt: 1000 + i * 100,
          completedAt: 1050 + i * 100,
          error:
            i % 2 === 0
              ? {
                  code: 'ELEMENT_NOT_FOUND',
                  message: `Missing #el-${i}`,
                  executionId: `exec_hist_${i}`,
                  recoverable: true,
                }
              : null,
          logs: [],
          nodeStates: { t1: 'completed' },
          nodeResults: {},
          currentStepIndex: 1,
          totalExecutableNodes: 1,
          lastUpdatedAt: 1050 + i * 100,
        })
      );
    }

    const all = await historyMgr.listRecords();
    expect(all.length).toBe(5); // Retention limit preserved newest 5
    expect(new Set(all.map((r) => r.executionId)).size).toBe(5);

    const failedOnly = await historyMgr.listRecords({ status: 'failed' });
    expect(failedOnly.every((r) => r.status === 'failed')).toBe(true);

    expect(await historyMgr.deleteRecord('exec_hist_7')).toBe(true);
    expect((await historyMgr.listRecords()).length).toBe(4);
  });

  it('validates VersionedExecutionSnapshot integrity and enforces strict safety rules in RecoveryManager', async () => {
    const { adapter, tabsMap } = createPhase7MockAdapter();
    const snapMgr = new ExecutionSnapshotManager(adapter.storage.local, 5);
    const engine = new WorkflowEngine(adapter);

    const wf = makeWorkflow(
      'wf_rec',
      [
        {
          id: 't1',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: {
            description: 'Test node',
            label: 'Trigger',
            nodeType: 'trigger',
            category: 'trigger',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'v1',
          type: 'quickflowNode',
          position: { x: 200, y: 0 },
          data: {
            description: 'Test node',
            label: 'Set A',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'a',
              variableType: 'string',
              valueSource: 'literal',
              value: 'alpha',
            },
          },
        },
        {
          id: 'v2',
          type: 'quickflowNode',
          position: { x: 400, y: 0 },
          data: {
            description: 'Test node',
            label: 'Set B',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'b',
              variableType: 'string',
              valueSource: 'literal',
              value: '{{a}}-beta',
            },
          },
        },
        {
          id: 'e1',
          type: 'quickflowNode',
          position: { x: 600, y: 0 },
          data: {
            description: 'Test node',
            label: 'End',
            nodeType: 'end',
            category: 'flow',
            config: { status: 'success' },
          },
        },
      ],
      [
        { id: 'ed1', source: 't1', target: 'v1' },
        { id: 'ed2', source: 'v1', target: 'v2' },
        { id: 'ed3', source: 'v2', target: 'e1' },
      ]
    );

    const openTab = await adapter.tabs.createTab({ url: 'https://example.com' });
    expect(openTab.id).not.toBeNull();
    const tabId = openTab.id!;

    // 1. Corrupt / wrong-version / oversized snapshots are rejected safely
    await adapter.storage.local.set({
      'quickflow:recovery:snapshots': [
        { schemaVersion: '9.9.9', snapshotId: 'bad', executionId: 'e_bad', workflowId: wf.id },
        { corrupt: true },
      ],
    });
    expect(await snapMgr.listSnapshots()).toEqual([]);

    // 2. Clean safe checkpoint -> RecoveryManager allows resume -> WorkflowEngine resumes cleanly
    const cleanSnap: VersionedExecutionSnapshot = {
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      snapshotId: 'snap_clean',
      executionId: 'exec_clean_1',
      workflowId: wf.id,
      workflowName: wf.name,
      workflowUpdatedAt: wf.updatedAt,
      nodeCount: wf.nodes.length,
      savedAt: Date.now(),
      status: 'paused',
      currentNodeId: 'v2',
      nextNodeId: 'v2',
      lastCompletedNodeId: 'v1',
      completedNodeIds: ['t1', 'v1'],
      currentTabId: tabId,
      createdTabIds: [tabId],
      startedAt: Date.now() - 500,
      currentStepIndex: 2,
      totalExecutableNodes: 4,
      variables: { a: 'alpha', apiSecret: 'top-secret' },
      variableEntries: {
        a: { name: 'a', type: 'string', value: 'alpha', updatedAt: Date.now() },
        apiSecret: {
          name: 'apiSecret',
          type: 'string',
          value: 'top-secret',
          sensitive: true,
          updatedAt: Date.now(),
        },
      },
      loopStack: [],
      branchDecisions: {},
      executedEdgeIds: ['ed1', 'ed2'],
      skippedEdgeIds: [],
      nodeStates: { t1: 'completed', v1: 'completed', v2: 'pending', e1: 'pending' },
      nodeRecords: {},
      pendingAmbiguousAction: false,
    };

    expect(await snapMgr.saveSnapshot(cleanSnap)).toBe(true);
    const persisted = await snapMgr.getLatestSnapshot('exec_clean_1');
    // Sensitive variable redacted in persisted snapshot!
    expect(persisted?.variables?.apiSecret).toBe('[REDACTED]');

    const recoveryMgr = new RecoveryManager({
      adapter,
      snapshotManager: snapMgr,
      getWorkflowById: async (id) => (id === wf.id ? wf : null),
    });

    const detectedClean = await recoveryMgr.detectInterruptedExecution();
    expect(detectedClean.hasInterruptedRun).toBe(true);
    expect(detectedClean.canResumeSafely).toBe(true);
    expect(detectedClean.recommendedAction).toBe('resume');

    const resumeResult = await engine.resumeFromSnapshot(wf, persisted!);
    expect(resumeResult.accepted).toBe(true);
    const resumedDone = await engine.waitForCompletion();
    expect(resumedDone?.status).toBe('completed');
    expect(resumedDone?.variables?.b).toBe('alpha-beta');

    // 3. Pending ambiguous action MUST NEVER blindly replay or allow resume
    await snapMgr.saveSnapshot({
      ...cleanSnap,
      executionId: 'exec_ambiguous',
      snapshotId: 'snap_amb',
      pendingAmbiguousAction: true,
      pendingActionReason: 'Click action interrupted before confirmation.',
    });
    const ambSnap = await snapMgr.getLatestSnapshot('exec_ambiguous');
    const ambCheck = await recoveryMgr.evaluateSnapshotSafety(ambSnap!);
    expect(ambCheck.canResumeSafely).toBe(false);
    expect(ambCheck.hasAmbiguousAction).toBe(true);
    expect(ambCheck.recommendedAction).toBe('restart');

    const blockedResume = await engine.resumeFromSnapshot(wf, ambSnap!);
    expect(blockedResume.accepted).toBe(false);
    expect(blockedResume.error?.code).toBe('RECOVERY_UNSAFE');

    // 4. Closed tab / modified workflow block resume
    tabsMap.delete(tabId);
    const closedTabCheck = await recoveryMgr.evaluateSnapshotSafety(persisted!);
    expect(closedTabCheck.canResumeSafely).toBe(false);
    expect(closedTabCheck.tabExists).toBe(false);

    const modifiedWf = { ...wf, updatedAt: wf.updatedAt + 999 };
    const recoveryMod = new RecoveryManager({
      adapter,
      snapshotManager: snapMgr,
      getWorkflowById: async () => modifiedWf,
    });
    const modCheck = await recoveryMod.evaluateSnapshotSafety(persisted!);
    expect(modCheck.canResumeSafely).toBe(false);
    expect(modCheck.workflowModified).toBe(true);
  });

  it('enforces safe/conditional/unsafe RetrySafety tiers and preserves retry lineage', async () => {
    let failGetTextOnce = true;
    const { adapter } = createPhase7MockAdapter({
      onTabMessage: async (_tabId, msg) => {
        if (msg?.type === 'EXECUTE_GET_TEXT') {
          if (failGetTextOnce) {
            failGetTextOnce = false;
            return {
              ok: false,
              error: {
                code: 'ELEMENT_NOT_FOUND',
                message: 'Selector .price not found yet',
                recoverable: true,
              },
            };
          }
          return {
            ok: true,
            data: { action: 'get_text', value: '29.50', selector: '.price' },
          };
        }
        return { ok: true, data: { action: 'click_element' } };
      },
    });

    const engine = new WorkflowEngine(adapter);

    // Tier classification checks
    const safeNode: WorkflowNode = {
      id: 'n_safe',
      type: 'quickflowNode',
      position: { x: 0, y: 0 },
      data: { description: 'Test node', label: 'Read Price', nodeType: 'get_text', category: 'data', config: { selector: '.price' } },
    };
    const conditionalNode: WorkflowNode = {
      id: 'n_cond',
      type: 'quickflowNode',
      position: { x: 0, y: 0 },
      data: { description: 'Test node', label: 'Click Next Page', nodeType: 'click_element', category: 'actions', config: { selector: '.next-btn' } },
    };
    const unsafeClickNode: WorkflowNode = {
      id: 'n_unsafe',
      type: 'quickflowNode',
      position: { x: 0, y: 0 },
      data: { description: 'Test node', label: 'Submit Payment', nodeType: 'click_element', category: 'actions', config: { selector: '#pay-submit' } },
    };
    const unsafePasswordNode: WorkflowNode = {
      id: 'n_pwd',
      type: 'quickflowNode',
      position: { x: 0, y: 0 },
      data: { description: 'Test node', label: 'Type Password', nodeType: 'type_text', category: 'actions', config: { selector: 'input[type="password"]' } },
    };

    expect(assessNodeRetrySafety(safeNode, 'ELEMENT_NOT_FOUND').tier).toBe('safe');
    expect(assessNodeRetrySafety(conditionalNode, 'ELEMENT_NOT_FOUND').tier).toBe('conditional');
    expect(assessNodeRetrySafety(conditionalNode, 'ELEMENT_NOT_FOUND').requiresConfirmation).toBe(true);
    expect(assessNodeRetrySafety(unsafeClickNode, 'ELEMENT_NOT_FOUND').tier).toBe('unsafe');
    expect(assessNodeRetrySafety(unsafeClickNode, 'ELEMENT_NOT_FOUND').canRetry).toBe(false);
    expect(assessNodeRetrySafety(unsafePasswordNode, 'ELEMENT_NOT_FOUND').canRetry).toBe(false);
    expect(assessNodeRetrySafety(safeNode, 'INVALID_WORKFLOW').canRetry).toBe(false);
    expect(getErrorTroubleshootingSteps('ELEMENT_NOT_FOUND').length).toBeGreaterThan(0);

    // Live workflow failure & safe retry preserving original failure history + linking retryOfExecutionId
    const wf = makeWorkflow(
      'wf_retry',
      [
        {
          id: 't1',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: {
            description: 'Test node',
            label: 'Trigger',
            nodeType: 'trigger',
            category: 'trigger',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'nt1',
          type: 'quickflowNode',
          position: { x: 180, y: 0 },
          data: {
            description: 'Test node',
            label: 'Open Tab',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: 'https://example.com', active: true },
          },
        },
        {
          id: 'gt1',
          type: 'quickflowNode',
          position: { x: 360, y: 0 },
          data: {
            description: 'Test node',
            label: 'Get Price',
            nodeType: 'get_text',
            category: 'data',
            config: { selector: '.price', selectorType: 'css', variableName: 'price' },
          },
        },
        {
          id: 'e1',
          type: 'quickflowNode',
          position: { x: 540, y: 0 },
          data: {
            description: 'Test node',
            label: 'End',
            nodeType: 'end',
            category: 'flow',
            config: { status: 'success' },
          },
        },
      ],
      [
        { id: 'ed1', source: 't1', target: 'nt1' },
        { id: 'ed2', source: 'nt1', target: 'gt1' },
        { id: 'ed3', source: 'gt1', target: 'e1' },
      ]
    );

    const firstSnap = await engine.executeToCompletion(wf);
    expect(firstSnap.status).toBe('failed');
    expect(firstSnap.error?.nodeId).toBe('gt1');

    // Retry unsafe node explicitly -> blocked
    const unsafeWf = makeWorkflow(
      'wf_unsafe_retry',
      [wf.nodes[0], unsafeClickNode, wf.nodes[3]],
      [
        { id: 'u1', source: 't1', target: 'n_unsafe' },
        { id: 'u2', source: 'n_unsafe', target: 'e1' },
      ]
    );
    const blockedRetry = await engine.retryFailedNode(unsafeWf, firstSnap, 'n_unsafe', true);
    expect(blockedRetry.accepted).toBe(false);
    expect(blockedRetry.error?.code).toBe('RETRY_BLOCKED');

    // Retry safe gt1 node -> completes workflow and preserves both history runs
    const retryRes = await engine.retryFailedNode(wf, firstSnap, 'gt1', false);
    expect(retryRes.accepted).toBe(true);
    const retryFinal = await engine.waitForCompletion();
    expect(retryFinal?.status).toBe('completed');
    expect(retryFinal?.variables?.price).toBe('29.50');

    const historyList = await engine.getHistory();
    expect(historyList.length).toBe(2);
    const failedHistory = historyList.find((h) => h.executionId === firstSnap.executionId);
    const retriedHistory = historyList.find((h) => h.executionId === retryFinal?.executionId);
    expect(failedHistory?.status).toBe('failed');
    expect(retriedHistory?.status).toBe('completed');
    expect(retriedHistory?.retryOfExecutionId).toBe(firstSnap.executionId);
  });
});
