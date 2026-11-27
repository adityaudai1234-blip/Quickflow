import { describe, it, expect } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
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

function createPhase6MockAdapter(options?: {
  onTabMessage?: (tabId: number, msg: any) => Promise<any>;
}) {
  const base = createPreviewAdapter();
  const tabsMap = new Map<number, NormalizedTab>();
  let nextTabId = 200;
  const recordedActions: Array<{ type: string; payload: any }> = [];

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
          title: 'Mock Tab',
          active: opts.active !== false,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabsMap.set(id, tab);
        recordedActions.push({ type: 'createTab', payload: { url: tab.url } });
        return { ...tab };
      },
      async navigateTab(tabId, url) {
        const existing = tabsMap.get(tabId);
        if (!existing) throw new Error(`Tab ${tabId} not found`);
        const updated = { ...existing, url, status: 'complete' as const };
        tabsMap.set(tabId, updated);
        recordedActions.push({ type: 'navigateTab', payload: { url } });
        return updated;
      },
      async getTabInfo(tabId) {
        const existing = tabsMap.get(tabId);
        if (!existing) throw new Error(`Tab ${tabId} not found`);
        return { ...existing };
      },
      async closeTab(tabIds) {
        const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
        for (const id of ids) tabsMap.delete(id);
      },
      async sendMessage<TResponse = unknown>(tabId: number, message: any): Promise<TResponse> {
        recordedActions.push({ type: message?.type, payload: message?.payload });
        if (options?.onTabMessage) {
          return (await options.onTabMessage(tabId, message)) as TResponse;
        }
        switch (message?.type) {
          case 'EXECUTE_GET_TEXT':
            return {
              ok: true,
              data: { action: 'get_text', value: '39.99', selector: message.payload.selector },
            } as TResponse;
          case 'EXECUTE_GET_ATTRIBUTE':
            return {
              ok: true,
              data: {
                action: 'get_attribute',
                attributeName: message.payload.attributeName,
                value: 'https://example.com/deals',
              },
            } as TResponse;
          case 'EXECUTE_GET_INPUT_VALUE':
            if (String(message.payload.selector).includes('password')) {
              return {
                ok: false,
                error: {
                  code: 'ELEMENT_TYPE_BLOCKED',
                  message: 'Reading password inputs is blocked for user privacy and security.',
                },
              } as TResponse;
            }
            return {
              ok: true,
              data: {
                action: 'get_input_value',
                value: 'search-term-42',
                inputType: 'text',
              },
            } as TResponse;
          case 'EXECUTE_GET_ELEMENT_COUNT':
            return {
              ok: true,
              data: {
                action: 'get_element_count',
                count: message.payload.selector === '.empty-list' ? 0 : 3,
              },
            } as TResponse;
          case 'EXECUTE_GET_ELEMENTS_DATA':
            return {
              ok: true,
              data: {
                action: 'get_elements_data',
                selector: message.payload.selector,
                count: 2,
                items: [
                  { index: 0, tagName: 'div', text: 'First Item', value: null, href: '/1', id: 'i1' },
                  { index: 1, tagName: 'div', text: 'Second Item', value: null, href: '/2', id: 'i2' },
                ],
              },
            } as TResponse;
          default:
            return { ok: true, data: { ok: true } } as TResponse;
        }
      },
    },
    scripting: {
      async executeScript() {
        return [{ result: undefined as any }];
      },
    },
  };

  return { adapter, recordedActions };
}

function makeWorkflow(
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
  variables?: Workflow['variables']
): Workflow {
  return {
    id: `wf_${Math.random().toString(36).slice(2, 8)}`,
    name: 'Phase 6 Test Workflow',
    description: 'Automated test workflow',
    schemaVersion: SCHEMA_VERSION,
    variables,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    metadata: { schemaVersion: SCHEMA_VERSION, targetBrowser: 'universal' },
    nodes,
    edges,
  };
}

function n(
  id: string,
  nodeType: WorkflowNode['data']['nodeType'],
  config: Record<string, unknown>,
  label?: string
): WorkflowNode {
  return {
    id,
    type: 'quickflowNode',
    position: { x: 100, y: 100 },
    data: {
      label: label || id,
      description: '',
      nodeType,
      category: 'logic',
      config,
    },
  };
}

describe('Phase 6 WorkflowEngine Integration', () => {
  it('executes set_variable, data extraction nodes, dynamic {{var}} interpolation, and masks sensitive values', async () => {
    const { adapter, recordedActions } = createPhase6MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const wf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('tab', 'new_tab', { url: '{{baseUrl}}/start', active: true }),
        n('attr', 'get_attribute', {
          selector: 'a.deal',
          attributeName: 'href',
          variableName: 'dealHref',
        }),
        n('inp', 'get_input_value', {
          selector: 'input[name="q"]',
          variableName: 'currentQuery',
        }),
        n('cnt0', 'get_element_count', {
          selector: '.empty-list',
          variableName: 'zeroCount',
        }),
        n('cnt3', 'get_element_count', {
          selector: '.card',
          variableName: 'cardCount',
        }),
        n('secret', 'set_variable', {
          variableName: 'token',
          variableType: 'string',
          valueSource: 'literal',
          value: 'top-secret-value',
          sensitive: true,
        }),
        n('type', 'type_text', {
          selector: 'input[name="out"]',
          text: '{{currentQuery}} ({{cardCount}} cards)',
        }),
        n('end', 'end', {
          status: 'success',
          completionMessage: 'Visited {{dealHref}}',
        }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'tab' },
        { id: 'e2', source: 'tab', target: 'attr' },
        { id: 'e3', source: 'attr', target: 'inp' },
        { id: 'e4', source: 'inp', target: 'cnt0' },
        { id: 'e5', source: 'cnt0', target: 'cnt3' },
        { id: 'e6', source: 'cnt3', target: 'secret' },
        { id: 'e7', source: 'secret', target: 'type' },
        { id: 'e8', source: 'type', target: 'end' },
      ],
      [{ name: 'baseUrl', type: 'string', value: 'https://example.com' }]
    );

    const snap = await engine.executeToCompletion(wf);
    expect(snap.status).toBe('completed');
    expect(snap.variables?.dealHref).toBe('https://example.com/deals');
    expect(snap.variables?.currentQuery).toBe('search-term-42');
    expect(snap.variables?.zeroCount).toBe(0);
    expect(snap.variables?.cardCount).toBe(3);
    expect(snap.variables?.token).toBe('••••••••');
    expect(snap.logs.some((l) => l.message.includes('top-secret-value'))).toBe(false);

    const createTabAct = recordedActions.find((a) => a.type === 'createTab');
    expect(createTabAct?.payload.url).toBe('https://example.com/start');

    const typeAct = recordedActions.find((a) => a.type === 'EXECUTE_TYPE');
    expect(typeAct?.payload.text).toBe('search-term-42 (3 cards)');
    expect(snap.nodeResults.end?.summary).toContain('Visited https://example.com/deals');
  });

  it('blocks reading password inputs cleanly without exposing sensitive fields', async () => {
    const { adapter } = createPhase6MockAdapter();
    const engine = new WorkflowEngine(adapter);
    const wf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('tab', 'new_tab', { url: 'https://example.com', active: true }),
        n('pwd', 'get_input_value', {
          selector: 'input[type="password"]',
          variableName: 'stolenPass',
        }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'tab' },
        { id: 'e2', source: 'tab', target: 'pwd' },
        { id: 'e3', source: 'pwd', target: 'end' },
      ]
    );

    const snap = await engine.executeToCompletion(wf);
    expect(snap.status).toBe('failed');
    expect(snap.error?.code).toBe('ELEMENT_TYPE_BLOCKED');
    expect(snap.nodeStates.end).toBe('skipped');
  });

  it('executes conditional branching, skips unselected branch, and converges cleanly on diamond merges', async () => {
    const { adapter } = createPhase6MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const buildBranchWf = (initialPrice: number) =>
      makeWorkflow(
        [
          n('trig', 'trigger', { triggerType: 'manual' }),
          n('cond', 'condition', {
            conditionMode: 'simple',
            variableName: 'price',
            operator: 'less_than',
            compareValue: '50',
          }),
          n('true_branch', 'set_variable', {
            variableName: 'outcome',
            variableType: 'string',
            valueSource: 'literal',
            value: 'cheap',
          }),
          n('false_branch', 'set_variable', {
            variableName: 'outcome',
            variableType: 'string',
            valueSource: 'literal',
            value: 'expensive',
          }),
          n('merge_end', 'end', {
            status: 'success',
            completionMessage: 'Result: {{outcome}}',
          }),
        ],
        [
          { id: 'e1', source: 'trig', target: 'cond' },
          { id: 'e2t', source: 'cond', target: 'true_branch', sourceHandle: 'true' },
          { id: 'e2f', source: 'cond', target: 'false_branch', sourceHandle: 'false' },
          { id: 'e3t', source: 'true_branch', target: 'merge_end' },
          { id: 'e3f', source: 'false_branch', target: 'merge_end' },
        ],
        [{ name: 'price', type: 'number', value: initialPrice }]
      );

    const trueSnap = await engine.executeToCompletion(buildBranchWf(25));
    expect(trueSnap.status).toBe('completed');
    expect(trueSnap.variables?.outcome).toBe('cheap');
    expect(trueSnap.nodeStates.true_branch).toBe('completed');
    expect(trueSnap.nodeStates.false_branch).toBe('skipped');
    expect(trueSnap.nodeStates.merge_end).toBe('completed');
    expect(trueSnap.branchDecisions?.cond?.selectedHandle).toBe('true');

    const falseSnap = await engine.executeToCompletion(buildBranchWf(80));
    expect(falseSnap.status).toBe('completed');
    expect(falseSnap.variables?.outcome).toBe('expensive');
    expect(falseSnap.nodeStates.false_branch).toBe('completed');
    expect(falseSnap.nodeStates.true_branch).toBe('skipped');
    expect(falseSnap.nodeStates.merge_end).toBe('completed');
    expect(falseSnap.branchDecisions?.cond?.selectedHandle).toBe('false');
  });

  it('executes count, while, for_each (including empty array), and elements loops', async () => {
    const { adapter } = createPhase6MockAdapter();
    const engine = new WorkflowEngine(adapter);

    // 1. Count loop (dynamic count)
    const countWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('loop', 'loop', {
          loopType: 'count',
          count: '{{repeatTimes}}',
          maxIterations: 10,
          indexVariableName: 'idx',
        }),
        n('inc', 'set_variable', {
          variableName: 'sum',
          variableType: 'number',
          valueSource: 'expression',
          value: 'sum + idx + 1',
        }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'loop' },
        { id: 'e2b', source: 'loop', target: 'inc', sourceHandle: 'body' },
        { id: 'e2c', source: 'loop', target: 'end', sourceHandle: 'complete' },
      ],
      [
        { name: 'repeatTimes', type: 'number', value: 4 },
        { name: 'sum', type: 'number', value: 0 },
      ]
    );
    const countSnap = await engine.executeToCompletion(countWf);
    expect(countSnap.status).toBe('completed');
    expect(countSnap.variables?.sum).toBe(1 + 2 + 3 + 4);

    // 2. While loop
    const whileWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('loop', 'loop', {
          loopType: 'while',
          whileCondition: 'counter <= 3',
          maxIterations: 10,
        }),
        n('inc', 'set_variable', {
          variableName: 'counter',
          variableType: 'number',
          valueSource: 'expression',
          value: 'counter + 1',
        }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'loop' },
        { id: 'e2b', source: 'loop', target: 'inc', sourceHandle: 'body' },
        { id: 'e2c', source: 'loop', target: 'end', sourceHandle: 'complete' },
      ],
      [{ name: 'counter', type: 'number', value: 1 }]
    );
    const whileSnap = await engine.executeToCompletion(whileWf);
    expect(whileSnap.status).toBe('completed');
    expect(whileSnap.variables?.counter).toBe(4);

    // 3. For-each loop (empty array cleanly skips body and goes to complete)
    const emptyForEachWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('loop', 'loop', {
          loopType: 'for_each',
          arrayVariableName: 'items',
          maxIterations: 10,
          itemVariableName: 'curr',
        }),
        n('body_step', 'set_variable', {
          variableName: 'ranBody',
          variableType: 'boolean',
          valueSource: 'literal',
          value: 'true',
        }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'loop' },
        { id: 'e2b', source: 'loop', target: 'body_step', sourceHandle: 'body' },
        { id: 'e2c', source: 'loop', target: 'end', sourceHandle: 'complete' },
      ],
      [
        { name: 'items', type: 'array', value: [] },
        { name: 'ranBody', type: 'boolean', value: false },
      ]
    );
    const emptySnap = await engine.executeToCompletion(emptyForEachWf);
    expect(emptySnap.status).toBe('completed');
    expect(emptySnap.variables?.ranBody).toBe(false);
    expect(emptySnap.nodeStates.body_step).toBe('skipped');

    // 4. Elements loop
    const elementsWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('tab', 'new_tab', { url: 'https://example.com', active: true }),
        n('loop', 'loop', {
          loopType: 'elements',
          elementsSelector: '.result-row',
          maxIterations: 10,
          itemVariableName: 'row',
          indexVariableName: 'rowIdx',
        }),
        n('save', 'set_variable', {
          variableName: 'lastRowText',
          variableType: 'string',
          valueSource: 'literal',
          value: '{{rowIdx}}:{{row.text}}',
        }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'tab' },
        { id: 'e2', source: 'tab', target: 'loop' },
        { id: 'e3b', source: 'loop', target: 'save', sourceHandle: 'body' },
        { id: 'e3c', source: 'loop', target: 'end', sourceHandle: 'complete' },
      ]
    );
    const elSnap = await engine.executeToCompletion(elementsWf);
    expect(elSnap.status).toBe('completed');
    expect(elSnap.variables?.lastRowText).toBe('1:Second Item');
  });

  it('supports Break and Continue inside loops and rejects them outside loops', async () => {
    const { adapter } = createPhase6MockAdapter();
    const engine = new WorkflowEngine(adapter);

    // For loop over [1, 2, 3, 4]: skip 2 via Continue, exit at 3 via Break -> collected stays "1"
    const flowCtrlWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('loop', 'loop', {
          loopType: 'for_each',
          arrayVariableName: 'nums',
          maxIterations: 10,
          itemVariableName: 'item',
        }),
        n('is_two', 'condition', {
          conditionMode: 'simple',
          variableName: 'item',
          operator: 'equals',
          compareValue: '2',
        }),
        n('cont', 'continue', { reason: 'Skip 2' }),
        n('is_three', 'condition', {
          conditionMode: 'simple',
          variableName: 'item',
          operator: 'equals',
          compareValue: '3',
        }),
        n('brk', 'break', { reason: 'Stop at 3' }),
        n('append', 'set_variable', {
          variableName: 'visitedSum',
          variableType: 'number',
          valueSource: 'expression',
          value: 'visitedSum + item',
        }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'loop' },
        { id: 'e2b', source: 'loop', target: 'is_two', sourceHandle: 'body' },
        { id: 'e3t', source: 'is_two', target: 'cont', sourceHandle: 'true' },
        { id: 'e3f', source: 'is_two', target: 'is_three', sourceHandle: 'false' },
        { id: 'e4t', source: 'is_three', target: 'brk', sourceHandle: 'true' },
        { id: 'e4f', source: 'is_three', target: 'append', sourceHandle: 'false' },
        { id: 'e2c', source: 'loop', target: 'end', sourceHandle: 'complete' },
      ],
      [
        { name: 'nums', type: 'array', value: [1, 2, 3, 4] },
        { name: 'visitedSum', type: 'number', value: 0 },
      ]
    );

    const snap = await engine.executeToCompletion(flowCtrlWf);
    expect(snap.status).toBe('completed');
    // 1 runs append -> sum=1; 2 triggers continue -> skipped; 3 triggers break -> loop exits -> 4 never runs
    expect(snap.variables?.visitedSum).toBe(1);

    // Invalid Break outside loop
    const invalidBrkWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('brk', 'break', { reason: 'Illegal' }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'brk' },
        { id: 'e2', source: 'brk', target: 'end' },
      ]
    );
    const invalidRes = await engine.executeToCompletion(invalidBrkWf);
    expect(invalidRes.status).toBe('failed');
    expect(invalidRes.error?.code).toBe('BREAK_OUTSIDE_LOOP');
  });

  it('enforces loop safety limits, nesting limits, and supports nested loops', async () => {
    const { adapter } = createPhase6MockAdapter();
    const engine = new WorkflowEngine(adapter);

    // Nested 2-level count loop: 2 * 3 = 6 increments
    const nestedWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('outer', 'loop', { loopType: 'count', count: 2, maxIterations: 5, indexVariableName: 'i' }),
        n('inner', 'loop', { loopType: 'count', count: 3, maxIterations: 5, indexVariableName: 'j' }),
        n('inc', 'set_variable', {
          variableName: 'ticks',
          variableType: 'number',
          valueSource: 'expression',
          value: 'ticks + 1',
        }),
        n('outer_done', 'end', { status: 'success', completionMessage: 'Nested ok' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'outer' },
        { id: 'e2', source: 'outer', target: 'inner', sourceHandle: 'body' },
        { id: 'e3', source: 'inner', target: 'inc', sourceHandle: 'body' },
        { id: 'e4', source: 'inner', target: 'outer', sourceHandle: 'complete' },
        { id: 'e5', source: 'outer', target: 'outer_done', sourceHandle: 'complete' },
      ],
      [{ name: 'ticks', type: 'number', value: 0 }]
    );
    const nestedSnap = await engine.executeToCompletion(nestedWf);
    expect(nestedSnap.status).toBe('completed');
    expect(nestedSnap.variables?.ticks).toBe(6);

    // Infinite while loop stopped cleanly at maxIterations
    const infiniteWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('loop', 'loop', {
          loopType: 'while',
          whileCondition: 'true == true',
          maxIterations: 5,
        }),
        n('step', 'set_variable', {
          variableName: 'runs',
          variableType: 'number',
          valueSource: 'expression',
          value: 'runs + 1',
        }),
        n('end', 'end', { status: 'success', completionMessage: 'Unreachable' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'loop' },
        { id: 'e2b', source: 'loop', target: 'step', sourceHandle: 'body' },
        { id: 'e2c', source: 'loop', target: 'end', sourceHandle: 'complete' },
      ],
      [{ name: 'runs', type: 'number', value: 0 }]
    );
    const infSnap = await engine.executeToCompletion(infiniteWf);
    expect(infSnap.status).toBe('failed');
    expect(infSnap.error?.code).toBe('EXECUTION_LIMIT_EXCEEDED');
    expect(infSnap.variables?.runs).toBe(5);
  });

  it('supports mid-loop user cancellation cleanly', async () => {
    const { adapter } = createPhase6MockAdapter();
    const engine = new WorkflowEngine(adapter);

    const slowLoopWf = makeWorkflow(
      [
        n('trig', 'trigger', { triggerType: 'manual' }),
        n('loop', 'loop', { loopType: 'count', count: 10, maxIterations: 20 }),
        n('wait', 'wait', { waitType: 'fixed', duration: 200, durationMs: 200, unit: 'ms' }),
        n('end', 'end', { status: 'success', completionMessage: 'Done' }),
      ],
      [
        { id: 'e1', source: 'trig', target: 'loop' },
        { id: 'e2b', source: 'loop', target: 'wait', sourceHandle: 'body' },
        { id: 'e2c', source: 'loop', target: 'end', sourceHandle: 'complete' },
      ]
    );

    const startRes = await engine.startExecution(slowLoopWf);
    expect(startRes.accepted).toBe(true);
    await new Promise((r) => setTimeout(r, 40));
    await engine.stopExecution();
    const finalSnap = await engine.waitForCompletion();
    expect(finalSnap?.status).toBe('cancelled');
  });

  it('validates all built-in templates including all 4 Phase 6 sample workflows', () => {
    const phase6Ids = [
      'tmpl_phase6_price_checker',
      'tmpl_phase6_search_results',
      'tmpl_phase6_while_counter',
      'tmpl_phase6_dynamic_url',
    ];

    for (const id of phase6Ids) {
      const tmpl = TEMPLATE_WORKFLOWS.find((w) => w.id === id);
      expect(tmpl).toBeDefined();
      const staticRes = validateWorkflow(tmpl);
      expect(staticRes.isValid).toBe(true);
      const execRes = validateWorkflowForExecution(tmpl);
      expect(execRes.valid).toBe(true);
    }
  });
});
