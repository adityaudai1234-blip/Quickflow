import { describe, it, expect } from 'vitest';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { BrowserAdapterError, IBrowserCompatibilityAdapter, NormalizedTab } from '../core/browser/types';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { WorkflowStorageAdapter } from '../core/storage/adapter';
import { validateWorkflow } from '../core/workflow/validation';
import { Workflow } from '../core/workflow/schema';

function createAutomationMockAdapter(options: {
  missingSelector?: string;
  denyPermission?: boolean;
  delayMs?: number;
} = {}): {
  adapter: IBrowserCompatibilityAdapter;
  tabHistory: string[];
  domActions: Array<{ type: string; selector?: string; text?: string }>;
} {
  const base = createPreviewAdapter();
  const tabHistory: string[] = [];
  const domActions: Array<{ type: string; selector?: string; text?: string }> = [];
  const tabsMap = new Map<number, NormalizedTab>();
  let nextTabId = 10;

  const adapter: IBrowserCompatibilityAdapter = {
    ...base,
    platform: 'chrome-mv3',
    target: 'chrome',
    isExtensionContext: true,
    tabs: {
      ...base.tabs,
      async getActiveTab() {
        return {
          id: 1,
          windowId: 1,
          index: 0,
          url: 'https://example.com',
          title: 'Active',
          active: true,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
      },
      async createTab(opts) {
        const id = nextTabId++;
        const tab: NormalizedTab = {
          id,
          windowId: 1,
          index: 0,
          url: opts.url || 'about:blank',
          title: 'Created Tab',
          active: opts.active ?? true,
          pinned: false,
          status: 'complete',
          accessible: true,
        };
        tabsMap.set(id, tab);
        tabHistory.push(`create:${tab.url}`);
        return tab;
      },
      async getTabInfo(tabId) {
        const found = tabsMap.get(tabId);
        if (!found) {
          throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab ${tabId} missing`, 'chrome-mv3');
        }
        return found;
      },
      async navigateTab(tabId, url) {
        const existing = tabsMap.get(tabId);
        if (!existing) {
          throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab ${tabId} missing`, 'chrome-mv3');
        }
        const updated: NormalizedTab = { ...existing, url, status: 'complete' };
        tabsMap.set(tabId, updated);
        tabHistory.push(`navigate:${url}`);
        return updated;
      },
      async sendMessage<TResponse = unknown>(_tabId: number, envelope: any): Promise<TResponse> {
        if (options.delayMs) {
          await new Promise((r) => setTimeout(r, options.delayMs));
        }
        if (options.denyPermission) {
          throw new BrowserAdapterError('RECEIVER_UNAVAILABLE', 'No content script yet', 'chrome-mv3');
        }
        const { type, payload, requestId } = envelope;
        domActions.push({ type, selector: payload?.selector, text: payload?.text });

        if (options.missingSelector && payload?.selector === options.missingSelector) {
          return {
            ok: false,
            requestId,
            error: {
              code: 'ELEMENT_NOT_FOUND',
              message: `Element matching "${payload.selector}" was not found on the page.`,
            },
          } as TResponse;
        }

        if (type === 'EXECUTE_GET_TEXT') {
          return {
            ok: true,
            requestId,
            data: { value: 'Extracted Heading Value', tagName: 'h1' },
          } as TResponse;
        }

        return {
          ok: true,
          requestId,
          data: { performed: true, tagName: 'button', textPreview: 'Go' },
        } as TResponse;
      },
    },
    scripting: {
      async executeScript() {
        if (options.denyPermission) {
          throw new BrowserAdapterError(
            'PERMISSION_DENIED',
            'Missing permission to access host',
            'chrome-mv3'
          );
        }
        return [{ result: true as any }];
      },
    },
  };

  return { adapter, tabHistory, domActions };
}

describe('Phase 9 - End-to-End Integration Scenarios', () => {
  it('completes full lifecycle: create -> validate -> persist -> execute -> branch -> loop -> history -> export -> re-import', async () => {
    const { adapter, tabHistory, domActions } = createAutomationMockAdapter();
    const storage = new WorkflowStorageAdapter();

    const workflow: Workflow = {
      id: 'wf_e2e_full',
      name: 'E2E Integration Flow',
      description: 'Tests tabs, DOM extraction, conditional branch, and count loop end-to-end.',
      schemaVersion: '1.0.0',
      folderId: null,
      tags: ['e2e', 'automation'],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: {
        schemaVersion: '1.0.0',
        targetBrowser: 'universal',
        author: 'QuickFlow QA',
        tags: ['e2e'],
      },
      variables: [
        { id: 'var_q', name: 'searchTerm', type: 'string', value: 'QuickFlow Docs' },
      ],
      nodes: [
        {
          id: 'n_trigger',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: { label: 'Trigger', nodeType: 'trigger', config: { triggerType: 'manual' } },
        },
        {
          id: 'n_tab',
          type: 'quickflowNode',
          position: { x: 180, y: 0 },
          data: { label: 'Open Site', nodeType: 'new_tab', config: { url: 'https://example.com', active: true } },
        },
        {
          id: 'n_type',
          type: 'quickflowNode',
          position: { x: 360, y: 0 },
          data: {
            label: 'Search Input',
            nodeType: 'type_text',
            config: { selector: '#search', text: '{{searchTerm}}' },
          },
        },
        {
          id: 'n_get',
          type: 'quickflowNode',
          position: { x: 540, y: 0 },
          data: {
            label: 'Read Result',
            nodeType: 'get_text',
            config: { selector: 'h1', variableName: 'pageHeading' },
          },
        },
        {
          id: 'n_cond',
          type: 'quickflowNode',
          position: { x: 720, y: 0 },
          data: {
            label: 'Check Heading',
            nodeType: 'condition',
            config: {
              variableName: 'pageHeading',
              operator: 'contains',
              compareValue: 'Extracted',
            },
          },
        },
        {
          id: 'n_loop',
          type: 'quickflowNode',
          position: { x: 900, y: -80 },
          data: {
            label: 'Repeat Clicks',
            nodeType: 'loop',
            config: { loopType: 'count', count: 2, indexVariableName: 'idx' },
          },
        },
        {
          id: 'n_click',
          type: 'quickflowNode',
          position: { x: 1080, y: -140 },
          data: {
            label: 'Click Next',
            nodeType: 'click_element',
            config: { selector: '.next-btn' },
          },
        },
        {
          id: 'n_end_ok',
          type: 'quickflowNode',
          position: { x: 1080, y: 40 },
          data: { label: 'Done True', nodeType: 'end', config: { outcome: 'success' } },
        },
        {
          id: 'n_end_false',
          type: 'quickflowNode',
          position: { x: 900, y: 120 },
          data: { label: 'Done False', nodeType: 'end', config: { outcome: 'success' } },
        },
      ],
      edges: [
        { id: 'e1', source: 'n_trigger', target: 'n_tab' },
        { id: 'e2', source: 'n_tab', target: 'n_type' },
        { id: 'e3', source: 'n_type', target: 'n_get' },
        { id: 'e4', source: 'n_get', target: 'n_cond' },
        { id: 'e5', source: 'n_cond', sourceHandle: 'true', target: 'n_loop' },
        { id: 'e6', source: 'n_cond', sourceHandle: 'false', target: 'n_end_false' },
        { id: 'e7', source: 'n_loop', sourceHandle: 'body', target: 'n_click' },
        { id: 'e8', source: 'n_loop', sourceHandle: 'complete', target: 'n_end_ok' },
      ],
    };

    // 1. Validate & Persist
    expect(validateWorkflow(workflow).isValid).toBe(true);
    await storage.saveWorkflow(workflow);
    const loaded = await storage.getWorkflow(workflow.id);
    expect(loaded?.name).toBe('E2E Integration Flow');

    // 2. Execute to completion
    const engine = new WorkflowEngine(adapter);
    const result = await engine.executeToCompletion(loaded!);

    expect(result.status).toBe('completed');
    expect(tabHistory).toEqual(['create:https://example.com']);
    expect(domActions.filter((a) => a.type === 'EXECUTE_CLICK')).toHaveLength(2);
    expect(result.variables?.pageHeading).toBe('Extracted Heading Value');
    expect(result.nodeStates.n_end_ok).toBe('completed');
    expect(result.nodeStates.n_end_false).toBe('skipped');

    // 3. History persisted
    const history = await engine.getHistory();
    expect(history.some((h) => h.workflowId === workflow.id && h.status === 'completed')).toBe(true);

    // 4. Export & re-import
    const exportedJson = storage.exportWorkflowJson(loaded!);
    const preview = await storage.analyzeImportJson(exportedJson);
    expect(preview.valid).toBe(true);
    expect(preview.hasCollisions).toBe(true);

    const imported = await storage.importWorkflowJson(exportedJson, 'copy');
    expect(imported.success).toBe(true);
    expect(imported.imported[0].id).not.toBe(workflow.id);
    expect(imported.imported[0].name).toContain('(Imported)');
  });

  it('handles missing element, permission denial, and user stop cancellation gracefully', async () => {
    const baseWf: Workflow = {
      id: 'wf_e2e_err',
      name: 'Failure Scenarios',
      description: '',
      schemaVersion: '1.0.0',
      folderId: null,
      tags: [],
      createdAt: 1000,
      updatedAt: 1000,
      metadata: { schemaVersion: '1.0.0', targetBrowser: 'universal', author: 'QA', tags: [] },
      nodes: [
        { id: 'n1', type: 'quickflowNode', position: { x: 0, y: 0 }, data: { label: 'Start', nodeType: 'trigger', config: { triggerType: 'manual' } } },
        { id: 'n2', type: 'quickflowNode', position: { x: 150, y: 0 }, data: { label: 'Tab', nodeType: 'new_tab', config: { url: 'https://example.com' } } },
        { id: 'n3', type: 'quickflowNode', position: { x: 300, y: 0 }, data: { label: 'Click Missing', nodeType: 'click_element', config: { selector: '#missing' } } },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n2' },
        { id: 'e2', source: 'n2', target: 'n3' },
      ],
    };

    // A. Missing DOM element -> ELEMENT_NOT_FOUND
    const missingMock = createAutomationMockAdapter({ missingSelector: '#missing' });
    const engineA = new WorkflowEngine(missingMock.adapter);
    const snapA = await engineA.executeToCompletion(baseWf);
    expect(snapA.status).toBe('failed');
    expect(snapA.error?.code).toBe('ELEMENT_NOT_FOUND');

    // B. Permission denied during script injection -> PERMISSION_DENIED
    const deniedMock = createAutomationMockAdapter({ denyPermission: true });
    const engineB = new WorkflowEngine(deniedMock.adapter);
    const snapB = await engineB.executeToCompletion(baseWf);
    expect(snapB.status).toBe('failed');
    expect(snapB.error?.code).toBe('PERMISSION_DENIED');

    // C. User stop cancellation mid-run -> cancelled
    const slowMock = createAutomationMockAdapter({ delayMs: 80 });
    const engineC = new WorkflowEngine(slowMock.adapter);
    const started = await engineC.startExecution(baseWf);
    expect(started.accepted).toBe(true);
    await engineC.stopExecution(started.executionId);
    const finalC = await engineC.waitForCompletion();
    expect(finalC?.status).toBe('cancelled');
  });
});
