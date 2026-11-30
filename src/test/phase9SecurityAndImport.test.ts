import { describe, it, expect } from 'vitest';
import {
  hasPrototypePollutionKeys,
  inspectImportJson,
  MAX_IMPORT_JSON_BYTES,
  MAX_IMPORT_WORKFLOWS,
  sanitizeWorkflowForExport,
} from '../core/storage/exportImport';
import { migrateWorkflow, WorkflowStorageAdapter } from '../core/storage/adapter';
import { validateWorkflow } from '../core/workflow/validation';
import { NodeCategory, NodeType, SCHEMA_VERSION, Workflow, WorkflowNode } from '../core/workflow/schema';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { BrowserActionService } from '../core/execution/BrowserActionService';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { IBrowserCompatibilityAdapter } from '../core/browser/types';

function makeNode(
  id: string,
  nodeType: NodeType,
  label: string,
  config: Record<string, any>,
  category: NodeCategory = 'actions'
): WorkflowNode {
  return {
    id,
    type: 'quickflowNode',
    position: { x: 0, y: 0 },
    data: {
      nodeType,
      label,
      description: '',
      category,
      config,
    },
  };
}

function makeMinimalWorkflow(overrides: Partial<Workflow> = {}): Workflow {
  return {
    id: 'wf_sec_test',
    name: 'Security Test Flow',
    description: 'Security regression test',
    schemaVersion: SCHEMA_VERSION,
    folderId: null,
    tags: [],
    createdAt: 1000,
    updatedAt: 1000,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: 'universal',
      author: 'Tester',
      tags: [],
      isTemplate: false,
    },
    nodes: [
      makeNode('n1', 'trigger', 'Start', { triggerType: 'manual' }, 'trigger'),
      makeNode('n2', 'navigate', 'Go', { url: 'https://example.com', waitForLoad: true, timeoutMs: 5000 }),
    ],
    edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
    viewport: { x: 0, y: 0, zoom: 1 },
    ...overrides,
  };
}

describe('QuickFlow Phase 9 — Security, Import Hardening & Privacy', () => {
  it('detects prototype pollution keys and excessive nesting depth in parsed JSON', () => {
    const pollutedProto = JSON.parse('{"name":"Test","__proto__":{"polluted":true}}');
    expect(hasPrototypePollutionKeys(pollutedProto)).toBe(true);

    const pollutedCtor = JSON.parse('{"nested":{"constructor":{"prototype":{"x":1}}}}');
    expect(hasPrototypePollutionKeys(pollutedCtor)).toBe(true);

    const clean = { name: 'Valid', nodes: [{ id: 'a' }] };
    expect(hasPrototypePollutionKeys(clean)).toBe(false);

    // Build deeply nested object > 60 levels
    let deep: any = { leaf: true };
    for (let i = 0; i < 65; i++) {
      deep = { child: deep };
    }
    expect(hasPrototypePollutionKeys(deep)).toBe(true);
  });

  it('rejects oversized, prototype-polluted, and overly large workflow batch imports', async () => {
    const storage = new WorkflowStorageAdapter();

    // 1. Oversized JSON payload
    const oversized = ' '.repeat(MAX_IMPORT_JSON_BYTES + 10);
    const previewOversized = inspectImportJson(oversized, [], migrateWorkflow);
    expect(previewOversized.valid).toBe(false);
    expect(previewOversized.errors[0]).toMatch(/maximum allowed size/i);

    const importOversized = await storage.importWorkflowJson(oversized);
    expect(importOversized.success).toBe(false);
    expect(importOversized.errors[0]).toMatch(/maximum allowed size/i);

    // 2. Prototype pollution payload
    const evilJson = JSON.stringify({
      type: 'single_workflow',
      workflow: JSON.parse('{"id":"x","name":"Evil","nodes":[],"edges":[],"__proto__":{"isAdmin":true}}'),
    });
    const previewEvil = inspectImportJson(evilJson, [], migrateWorkflow);
    expect(previewEvil.valid).toBe(false);
    expect(previewEvil.errors[0]).toMatch(/Security check failed/i);

    const importEvil = await storage.importWorkflowJson(evilJson);
    expect(importEvil.success).toBe(false);
    expect(importEvil.errors[0]).toMatch(/Security check failed/i);

    // 3. Batch exceeding MAX_IMPORT_WORKFLOWS
    const tooMany = Array.from({ length: MAX_IMPORT_WORKFLOWS + 1 }, (_, i) =>
      makeMinimalWorkflow({ id: `wf_${i}`, name: `Flow ${i}` })
    );
    const bundleJson = JSON.stringify({
      quickflow_backup: true,
      schema_version: SCHEMA_VERSION,
      workflows: tooMany,
    });
    const previewTooMany = inspectImportJson(bundleJson, [], migrateWorkflow);
    expect(previewTooMany.valid).toBe(false);
    expect(previewTooMany.errors[0]).toMatch(/exceeding/i);

    const importTooMany = await storage.importWorkflowJson(bundleJson);
    expect(importTooMany.success).toBe(false);
  });

  it('sanitizes oversized metadata strings in migrateWorkflow and strips sensitive values on export', () => {
    const migrated = migrateWorkflow({
      id: 'wf_trim',
      name: '  ' + 'A'.repeat(300),
      description: 'B'.repeat(2500),
      tags: ['tag1', ' ', 'T'.repeat(100)],
      nodes: [],
      edges: [],
    });
    expect(migrated.name.length).toBe(200);
    expect(migrated.description.length).toBe(2000);
    expect(migrated.tags?.[0]).toBe('tag1');
    expect(migrated.tags?.[1]?.length).toBe(64);

    const wfWithSecret = makeMinimalWorkflow({
      variables: [
        { name: 'apiToken', type: 'string', value: 'super-secret-key', sensitive: true },
        { name: 'publicLabel', type: 'string', value: 'hello', sensitive: false },
      ],
    });
    const exported = sanitizeWorkflowForExport(wfWithSecret);
    expect(exported.variables?.find((v) => v.name === 'apiToken')?.value).toBe('');
    expect(exported.variables?.find((v) => v.name === 'publicLabel')?.value).toBe('hello');
  });

  it('rejects javascript:, data:, vbscript:, and file: URLs in workflow validation and BrowserActionService', async () => {
    for (const badUrl of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
    ]) {
      const wf = makeMinimalWorkflow({
        nodes: [
          makeNode('n1', 'trigger', 'Start', { triggerType: 'manual' }, 'trigger'),
          makeNode('n2', 'navigate', 'Nav', { url: badUrl, timeoutMs: 5000 }),
        ],
      });
      const res = validateWorkflow(wf);
      expect(res.isValid).toBe(false);
      expect(res.errors.some((e) => e.code === 'INVALID_URL_FORMAT')).toBe(true);
    }

    const actions = new BrowserActionService(createPreviewAdapter());
    await expect(actions.createNewTab({ url: 'javascript:alert(1)' })).rejects.toMatchObject({
      code: 'INVALID_URL',
    });
    await expect(actions.navigateTab(1, 'data:text/html,hi', false, 1000)).rejects.toMatchObject({
      code: 'INVALID_URL',
    });
  });

  it('redacts sensitive variables from type_text execution logs', async () => {
    const base = createPreviewAdapter();
    const typedCalls: string[] = [];
    const mockAdapter: IBrowserCompatibilityAdapter = {
      ...base,
      isExtensionContext: true,
      tabs: {
        ...base.tabs,
        getActiveTab: async () => ({
          id: 1,
          windowId: 1,
          index: 0,
          url: 'https://app.example.com/login',
          title: 'Login',
          active: true,
          pinned: false,
          status: 'complete',
          accessible: true,
        }),
        getTabInfo: async (tabId: number) => ({
          id: tabId,
          windowId: 1,
          index: 0,
          url: 'https://app.example.com/login',
          title: 'Login',
          active: true,
          pinned: false,
          status: 'complete',
          accessible: true,
        }),
        sendMessage: async <TResponse = unknown>(_tabId: number, msg: any): Promise<TResponse> => {
          if (msg?.type === 'EXECUTE_TYPE') {
            typedCalls.push(msg.payload?.text);
          }
          return { ok: true, data: { tagName: 'INPUT' } } as TResponse;
        },
      },
    };

    const engine = new WorkflowEngine(mockAdapter);
    const wf = makeMinimalWorkflow({
      variables: [{ name: 'apiSecret', type: 'string', value: 'TOP_SECRET_999', sensitive: true }],
      nodes: [
        makeNode('t1', 'trigger', 'Start', { triggerType: 'manual' }, 'trigger'),
        makeNode('type1', 'type_text', 'Enter Token', { selector: '#token-field', text: '{{apiSecret}}' }),
        makeNode('end1', 'end', 'Done', { status: 'success' }, 'flow'),
      ],
      edges: [
        { id: 'e1', source: 't1', target: 'type1' },
        { id: 'e2', source: 'type1', target: 'end1' },
      ],
    });

    const snapshot = await engine.executeToCompletion(wf);
    expect(snapshot.status).toBe('completed');
    expect(typedCalls).toEqual(['TOP_SECRET_999']);

    const logText = snapshot.logs.map((l) => l.message).join('\n');
    expect(logText).not.toContain('TOP_SECRET_999');
    expect(logText).toContain('[REDACTED');
  });
});
