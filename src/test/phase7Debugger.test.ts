import { describe, it, expect } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { BreakpointManager } from '../core/execution/BreakpointManager';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { TEMPLATE_WORKFLOWS } from '../core/workflow/sampleWorkflow';
import { SCHEMA_VERSION, Workflow, WorkflowEdge, WorkflowNode } from '../core/workflow/schema';
import { validateWorkflow } from '../core/workflow/validation';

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
  let nextTabId = 500;
  const executedCommands: string[] = [];

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    platform: 'chrome-mv3',
    target: 'chrome',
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
          title: 'Debug Tab',
          active: opts.active !== false,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabsMap.set(id, tab);
        executedCommands.push('createTab');
        return { ...tab };
      },
      async navigateTab(tabId, url) {
        const existing = tabsMap.get(tabId);
        if (!existing) throw new Error(`Tab ${tabId} missing`);
        const updated = { ...existing, url, status: 'complete' as const };
        tabsMap.set(tabId, updated);
        executedCommands.push(`navigate:${url}`);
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
        executedCommands.push(message?.type || 'msg');
        if (options?.onTabMessage) {
          return (await options.onTabMessage(tabId, message)) as TResponse;
        }
        if (message?.type === 'EXECUTE_GET_TEXT') {
          return {
            ok: true,
            data: { action: 'get_text', value: '49.95', selector: message.payload.selector },
          } as TResponse;
        }
        return { ok: true, data: { action: 'ok' } } as TResponse;
      },
    },
  };

  return { adapter, tabsMap, executedCommands };
}

function makeWorkflow(id: string, nodes: WorkflowNode[], edges: WorkflowEdge[]): Workflow {
  return {
    id,
    name: `Workflow ${id}`,
    description: 'Phase 7 test workflow',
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
      throw new Error(`Timed out waiting for condition after ${timeoutMs}ms`);
    }
    await new Promise((r) => setTimeout(r, 10));
  }
}

describe('QuickFlow Phase 7 - Step-by-Step Debugger, Breakpoints & Execution Controls', () => {
  it('pauses on entry in debug mode, steps over cleanly, and resumes preserving variables', async () => {
    const { adapter } = createPhase7MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const wf = makeWorkflow(
      'wf_debug_basic',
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
            label: 'Init Count',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'count',
              variableType: 'number',
              valueSource: 'literal',
              value: '10',
            },
          },
        },
        {
          id: 'v2',
          type: 'quickflowNode',
          position: { x: 400, y: 0 },
          data: {
            description: 'Test node',
            label: 'Set Greeting',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'greeting',
              variableType: 'string',
              valueSource: 'literal',
              value: 'Count is {{count}}',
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
            config: { status: 'success', completionMessage: '{{greeting}}' },
          },
        },
      ],
      [
        { id: 'edge1', source: 't1', target: 'v1' },
        { id: 'edge2', source: 'v1', target: 'v2' },
        { id: 'edge3', source: 'v2', target: 'e1' },
      ]
    );

    const started = await engine.startExecution(wf, {
      mode: 'debug',
      pauseOnEntry: true,
    });
    expect(started.accepted).toBe(true);

    await waitForCondition(() => engine.isPaused());
    let snap = await engine.getSnapshot();
    expect(snap?.status).toBe('paused');
    expect(snap?.currentNodeId).toBe('t1');

    // Step Over -> finishes Trigger and pauses before v1
    expect(engine.stepOver().stepped).toBe(true);
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.status === 'paused' && s.currentNodeId === 'v1';
    });

    // Step Over -> finishes v1 (sets count=10) and pauses before v2
    expect(engine.stepOver().stepped).toBe(true);
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.status === 'paused' && s.currentNodeId === 'v2';
    });
    snap = await engine.getSnapshot();
    expect(snap?.variables?.count).toBe(10);

    // Resume runs remainder to completion
    expect(engine.resumeExecution('debug').resumed).toBe(true);
    const finalSnap = await engine.waitForCompletion();
    expect(finalSnap?.status).toBe('completed');
    expect(finalSnap?.variables?.greeting).toBe('Count is 10');
  });

  it('supports Step Into and Step Out across loops, and Step Over skips loop body pauses', async () => {
    const { adapter } = createPhase7MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const loopWf = makeWorkflow(
      'wf_debug_loop',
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
          id: 'l1',
          type: 'quickflowNode',
          position: { x: 200, y: 0 },
          data: {
            description: 'Test node',
            label: 'Repeat 3x',
            nodeType: 'loop',
            category: 'logic',
            config: {
              loopType: 'count',
              count: 3,
              indexVariableName: 'idx',
              maxIterations: 10,
            },
          },
        },
        {
          id: 'body1',
          type: 'quickflowNode',
          position: { x: 400, y: 120 },
          data: {
            description: 'Test node',
            label: 'Inside Body',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'lastIdx',
              variableType: 'string',
              valueSource: 'literal',
              value: 'iter-{{idx}}',
            },
          },
        },
        {
          id: 'after1',
          type: 'quickflowNode',
          position: { x: 400, y: 0 },
          data: {
            description: 'Test node',
            label: 'After Loop',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'doneFlag',
              variableType: 'boolean',
              valueSource: 'literal',
              value: 'true',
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
        { id: 'ed1', source: 't1', target: 'l1' },
        { id: 'ed2', source: 'l1', target: 'body1', sourceHandle: 'body' },
        { id: 'ed3', source: 'l1', target: 'after1', sourceHandle: 'complete' },
        { id: 'ed4', source: 'after1', target: 'e1' },
      ]
    );

    // 1. Test Step Into -> enters loop body iteration 1 -> Step Out completes loop and pauses at after1
    await engine.startExecution(loopWf, { mode: 'debug', pauseOnEntry: true });
    await waitForCondition(() => engine.isPaused());

    // Step Over from trigger to loop header l1
    engine.stepOver();
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.status === 'paused' && s.currentNodeId === 'l1';
    });

    // Step Into -> enters loop body1 (iteration 1)
    engine.stepInto();
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.status === 'paused' && s.currentNodeId === 'body1';
    });
    let snap = await engine.getSnapshot();
    expect(snap?.loopStack?.[0]?.currentIteration).toBe(1);

    // Step Out -> finishes remaining iterations and pauses outside loop at after1
    engine.stepOut();
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.status === 'paused' && s.currentNodeId === 'after1';
    });
    snap = await engine.getSnapshot();
    expect(snap?.variables?.lastIdx).toBe('iter-2');

    engine.resumeExecution('debug');
    const final1 = await engine.waitForCompletion();
    expect(final1?.status).toBe('completed');
    expect(final1?.variables?.doneFlag).toBe(true);

    // 2. Test Step Over at loop header skips pausing inside child loop body iterations
    await engine.startExecution(loopWf, { mode: 'debug', pauseOnEntry: true });
    await waitForCondition(() => engine.isPaused());
    engine.stepOver(); // trigger -> l1
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.status === 'paused' && s.currentNodeId === 'l1';
    });

    // Step Over at l1 (depth 0) skips pausing inside depth 1 body1, pausing at after1 (depth 0)
    engine.stepOver();
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.status === 'paused' && s.currentNodeId === 'after1';
    });
    const snapAfterStepOver = await engine.getSnapshot();
    expect(snapAfterStepOver?.variables?.lastIdx).toBe('iter-2');

    engine.resumeExecution('debug');
    const final2 = await engine.waitForCompletion();
    expect(final2?.status).toBe('completed');
  });

  it('pauses cleanly at safe boundary before next node when pauseExecution() is called mid-run', async () => {
    const { adapter } = createPhase7MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const wf = makeWorkflow(
      'wf_mid_pause',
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
          id: 'w1',
          type: 'quickflowNode',
          position: { x: 180, y: 0 },
          data: {
            description: 'Test node',
            label: 'Short Wait',
            nodeType: 'wait',
            category: 'actions',
            config: { waitType: 'fixed', durationMs: 120 },
          },
        },
        {
          id: 'v1',
          type: 'quickflowNode',
          position: { x: 360, y: 0 },
          data: {
            description: 'Test node',
            label: 'After Wait Var',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'afterWait',
              variableType: 'string',
              valueSource: 'literal',
              value: 'ready',
            },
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
        { id: 'ed1', source: 't1', target: 'w1' },
        { id: 'ed2', source: 'w1', target: 'v1' },
        { id: 'ed3', source: 'v1', target: 'e1' },
      ]
    );

    await engine.startExecution(wf);
    await waitForCondition(async () => {
      const s = await engine.getSnapshot();
      return s?.currentNodeId === 'w1' && s?.nodeStates?.w1 === 'running';
    });

    // Request pause while wait node w1 is executing
    expect(engine.pauseExecution().paused).toBe(true);

    // Must let w1 complete and pause safely BEFORE v1 executes
    await waitForCondition(() => engine.isPaused());
    const pausedSnap = await engine.getSnapshot();
    expect(pausedSnap?.nodeStates.w1).toBe('completed');
    expect(pausedSnap?.currentNodeId).toBe('v1');
    expect(pausedSnap?.variables?.afterWait).toBeUndefined();

    engine.resumeExecution('debug');
    const done = await engine.waitForCompletion();
    expect(done?.status).toBe('completed');
    expect(done?.variables?.afterWait).toBe('ready');
  });

  it('manages breakpoints separately from workflow definition and supports skipBreakpointsOnce and clean stop', async () => {
    const { adapter } = createPhase7MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const wf = makeWorkflow(
      'wf_bp_test',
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
            label: 'Step 1',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'step',
              variableType: 'number',
              valueSource: 'literal',
              value: '1',
            },
          },
        },
        {
          id: 'v2',
          type: 'quickflowNode',
          position: { x: 400, y: 0 },
          data: {
            description: 'Test node',
            label: 'Step 2',
            nodeType: 'set_variable',
            category: 'logic',
            config: {
              variableName: 'step',
              variableType: 'number',
              valueSource: 'literal',
              value: '2',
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

    const originalSnapshotJson = JSON.stringify(wf);

    // Add & manage breakpoints
    await engine.breakpoints.addBreakpoint(wf.id, 'v1', 'Step 1');
    await engine.breakpoints.addBreakpoint(wf.id, 'v2', 'Step 2');
    await engine.breakpoints.setBreakpointEnabled(wf.id, 'v1', false);

    // Workflow graph must remain completely untouched
    expect(JSON.stringify(wf)).toBe(originalSnapshotJson);

    // Verify separate BreakpointManager persistence round-trip
    const bpManager2 = new BreakpointManager(adapter.storage.local);
    await bpManager2.loadFromStorage();
    expect(bpManager2.isBreakpointActive(wf.id, 'v1')).toBe(false);
    expect(bpManager2.isBreakpointActive(wf.id, 'v2')).toBe(true);

    // Execute: skips disabled v1 breakpoint, pauses at enabled v2 breakpoint
    await engine.startExecution(wf);
    await waitForCondition(() => engine.isPaused());
    const pausedSnap = await engine.getSnapshot();
    expect(pausedSnap?.currentNodeId).toBe('v2');
    expect(pausedSnap?.nodeStates.v1).toBe('completed');
    expect(pausedSnap?.debugState?.breakpointsHitCount).toBe(1);

    // Stopping while paused unblocks wait gate cleanly and sets status cancelled
    await engine.stopExecution();
    const stoppedSnap = await engine.waitForCompletion();
    expect(stoppedSnap?.status).toBe('cancelled');

    // Run with skipBreakpointsOnce: true bypasses v2 breakpoint cleanly
    const completed = await engine.executeToCompletion(wf, {
      skipBreakpointsOnce: true,
    });
    expect(completed.status).toBe('completed');
    expect(completed.variables?.step).toBe(2);
  });

  it('executes single node independently and validates + runs Phase 7 debugging sample template', async () => {
    const { adapter } = createPhase7MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const debugTemplate = TEMPLATE_WORKFLOWS.find(
      (t) => t.id === 'tmpl_phase7_debug_product_verify'
    );
    expect(debugTemplate).toBeDefined();
    expect(validateWorkflow(debugTemplate!).isValid).toBe(true);

    // Run entire template cleanly (mock price 49.95 < 100 -> affordable branch)
    const fullSnap = await engine.executeToCompletion(debugTemplate!);
    expect(fullSnap.status).toBe('completed');
    expect(fullSnap.variables?.productPrice).toBe(49.95);
    expect(String(fullSnap.variables?.priceVerdict)).toContain('Affordable');

    // Execute a single isolated node ("dbg-setvar") with seeded rawProductPrice
    const singleRes = await engine.executeSingleNode(debugTemplate!, 'dbg-setvar', {
      initialVariables: { rawProductPrice: '129.99', budgetLimit: 100 },
    });
    expect(singleRes.accepted).toBe(true);
    const singleDone = await engine.waitForCompletion();
    expect(singleDone?.status).toBe('completed');
    expect(singleDone?.nodeRecords?.['dbg-setvar']?.outputs?.value).toBe(129.99);
    expect(singleDone?.variables?.productPrice).toBe(129.99);
  });
});
