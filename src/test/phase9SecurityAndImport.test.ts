import { describe, it, expect } from 'vitest';
import {
  hasPrototypePollutionKeys,
  inspectImportJson,
  MAX_IMPORT_EDGES_PER_WORKFLOW,
  MAX_IMPORT_JSON_BYTES,
  MAX_IMPORT_NODES_PER_WORKFLOW,
  MAX_IMPORT_WORKFLOWS,
  sanitizeWorkflowForExport,
} from '../core/storage/exportImport';
import { migrateWorkflow, WorkflowStorageAdapter } from '../core/storage/adapter';
import { validateWorkflow } from '../core/workflow/validation';
import { Workflow } from '../core/workflow/schema';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { BrowserActionService } from '../core/execution/BrowserActionService';
import { WorkflowEngine } from '../core/execution/WorkflowEngine';
import { ExecutionSnapshotManager } from '../core/execution/ExecutionSnapshotManager';
import { assessNodeRetrySafety } from '../core/execution/RetrySafetyManager';

function createMinimalValidWorkflow(overrides: Partial<Workflow> = {}): Workflow {
  return {
    id: 'wf_sec_test',
    name: 'Security Test Workflow',
    description: 'Security baseline',
    schemaVersion: '1.0.0',
    folderId: null,
    tags: ['security'],
    createdAt: 1000,
    updatedAt: 1000,
    metadata: {
      schemaVersion: '1.0.0',
      targetBrowser: 'universal',
      author: 'QuickFlow QA',
      tags: ['security'],
    },
    nodes: [
      {
        id: 'n1',
        type: 'quickflowNode',
        position: { x: 0, y: 0 },
        data: { label: 'Start', nodeType: 'trigger', config: { triggerType: 'manual' } },
      },
      {
        id: 'n2',
        type: 'quickflowNode',
        position: { x: 200, y: 0 },
        data: { label: 'End', nodeType: 'end', config: {} },
      },
    ],
    edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
    ...overrides,
  };
}

describe('Phase 9 - Security, Import Hardening & Privacy Redaction', () => {
  it('rejects oversized import payloads (>5 MB) without parsing', () => {
    const oversized = '{"name":"x","nodes":[' + ' '.repeat(MAX_IMPORT_JSON_BYTES) + ']}';
    const preview = inspectImportJson(oversized, [], migrateWorkflow);
    expect(preview.valid).toBe(false);
    expect(preview.errors[0]).toMatch(/maximum allowed size/i);
  });

  it('detects prototype pollution keys (__proto__, constructor, prototype) in import JSON', () => {
    const pollutedJson =
      '{"name":"Evil","nodes":[{"id":"n1","data":{"nodeType":"trigger"}}],"edges":[],"__proto__":{"polluted":true}}';
    expect(hasPrototypePollutionKeys(JSON.parse(pollutedJson))).toBe(true);

    const preview = inspectImportJson(pollutedJson, [], migrateWorkflow);
    expect(preview.valid).toBe(false);
    expect(preview.errors[0]).toMatch(/Security check failed/i);

    const constructorPolluted =
      '{"quickflow_backup":true,"workflows":[{"name":"A","nodes":[],"edges":[],"constructor":{"prototype":{"admin":true}}}]}';
    expect(hasPrototypePollutionKeys(JSON.parse(constructorPolluted))).toBe(true);
    expect(inspectImportJson(constructorPolluted, [], migrateWorkflow).valid).toBe(false);
  });

  it('rejects import bundles exceeding max workflow, node, and edge bounds', async () => {
    const storage = new WorkflowStorageAdapter();

    const tooManyWorkflows = {
      quickflow_backup: true,
      schema_version: '1.0.0',
      workflows: Array.from({ length: MAX_IMPORT_WORKFLOWS + 1 }, (_, i) =>
        createMinimalValidWorkflow({ id: `wf_many_${i}`, name: `Wf ${i}` })
      ),
    };
    const resMany = await storage.importWorkflowJson(JSON.stringify(tooManyWorkflows));
    expect(resMany.success).toBe(false);
    expect(resMany.errors[0]).toMatch(/exceeding/i);

    const tooManyNodesWf = createMinimalValidWorkflow({
      nodes: Array.from({ length: MAX_IMPORT_NODES_PER_WORKFLOW + 1 }, (_, i) => ({
        id: `n_${i}`,
        type: 'quickflowNode',
        position: { x: 0, y: 0 },
        data: { label: `Wait ${i}`, nodeType: 'wait', config: { waitType: 'delay', durationMs: 100 } },
      })),
    });
    const resNodes = await storage.importWorkflowJson(JSON.stringify(tooManyNodesWf));
    expect(resNodes.success).toBe(false);
    expect(resNodes.errors[0]).toMatch(/Exceeds max/i);

    const tooManyEdgesWf = createMinimalValidWorkflow({
      edges: Array.from({ length: MAX_IMPORT_EDGES_PER_WORKFLOW + 1 }, (_, i) => ({
        id: `e_${i}`,
        source: 'n1',
        target: 'n2',
      })),
    });
    const resEdges = await storage.importWorkflowJson(JSON.stringify(tooManyEdgesWf));
    expect(resEdges.success).toBe(false);
    expect(resEdges.errors[0]).toMatch(/Exceeds max/i);
  });

  it('sanitizes excessive metadata lengths during workflow migration', () => {
    const migrated = migrateWorkflow({
      name: 'A'.repeat(500),
      description: 'B'.repeat(5000),
      tags: Array.from({ length: 80 }, (_, i) => `tag_${i}_${'z'.repeat(100)}`),
      metadata: { author: 'C'.repeat(300) },
      nodes: [],
      edges: [],
    });

    expect(migrated.name.length).toBe(200);
    expect(migrated.description.length).toBe(2000);
    expect(migrated.tags?.length).toBe(50);
    expect(migrated.tags?.[0].length).toBe(64);
    expect(migrated.metadata.author?.length).toBe(120);
  });

  it('rejects javascript:, data:, vbscript:, and file: URLs in validation and BrowserActionService', async () => {
    const dangerousUrls = [
      'javascript:alert(document.cookie)',
      'DATA:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
    ];

    for (const url of dangerousUrls) {
      const navWf = createMinimalValidWorkflow({
        nodes: [
          {
            id: 'n1',
            type: 'quickflowNode',
            position: { x: 0, y: 0 },
            data: { label: 'Trigger', nodeType: 'trigger', config: { triggerType: 'manual' } },
          },
          {
            id: 'n_nav',
            type: 'quickflowNode',
            position: { x: 150, y: 0 },
            data: { label: 'Navigate', nodeType: 'navigate', config: { url } },
          },
        ],
        edges: [{ id: 'e1', source: 'n1', target: 'n_nav' }],
      });

      const res = validateWorkflow(navWf);
      expect(res.isValid).toBe(false);
      expect(res.errors.some((e) => e.code === 'INVALID_URL_FORMAT')).toBe(true);

      const tabWf = createMinimalValidWorkflow({
        nodes: [
          {
            id: 'n1',
            type: 'quickflowNode',
            position: { x: 0, y: 0 },
            data: { label: 'Trigger', nodeType: 'trigger', config: { triggerType: 'manual' } },
          },
          {
            id: 'n_tab',
            type: 'quickflowNode',
            position: { x: 150, y: 0 },
            data: { label: 'New Tab', nodeType: 'new_tab', config: { url } },
          },
        ],
        edges: [{ id: 'e1', source: 'n1', target: 'n_tab' }],
      });
      expect(validateWorkflow(tabWf).isValid).toBe(false);
    }

    const service = new BrowserActionService(createPreviewAdapter());
    await expect(service.createNewTab({ url: 'javascript:alert(1)' })).rejects.toMatchObject({
      code: 'INVALID_URL',
    });
    await expect(service.navigateTab(1, 'data:text/html,hi', false, 5000)).rejects.toMatchObject({
      code: 'INVALID_URL',
    });
  });

  it('strips sensitive variable values on export and redacts sensitive variables in type_text & snapshots', async () => {
    const preview = createPreviewAdapter();
    let typedPayload = '';

    const mockAdapter = {
      ...preview,
      isExtensionContext: true,
      tabs: {
        ...preview.tabs,
        getActiveTab: async () => ({
          id: 1,
          windowId: 1,
          index: 0,
          url: 'https://example.com/form',
          title: 'Form',
          active: true,
          pinned: false,
          status: 'complete' as const,
          accessible: true,
        }),
        getTabInfo: async (id: number) => ({
          id,
          windowId: 1,
          index: 0,
          url: 'https://example.com/form',
          title: 'Form',
          active: true,
          pinned: false,
          status: 'complete' as const,
          accessible: true,
        }),
        sendMessage: async (_tabId: number, envelope: any) => {
          if (envelope?.type === 'EXECUTE_TYPE') {
            typedPayload = envelope.payload.text;
          }
          return {
            ok: true,
            requestId: envelope.requestId,
            data: { performed: true, tagName: 'input' },
          };
        },
      },
    };

    const wf = createMinimalValidWorkflow({
      variables: [
        {
          id: 'v1',
          name: 'apiSecret',
          type: 'string',
          value: 'sk_live_super_secret_999',
          sensitive: true,
        },
      ],
      nodes: [
        {
          id: 'n1',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: { label: 'Trigger', nodeType: 'trigger', config: { triggerType: 'manual' } },
        },
        {
          id: 'n_type',
          type: 'quickflowNode',
          position: { x: 150, y: 0 },
          data: {
            label: 'Type Token',
            nodeType: 'type_text',
            config: {
              selector: '#token-field',
              text: '{{apiSecret}}',
            },
          },
        },
        {
          id: 'n2',
          type: 'quickflowNode',
          position: { x: 300, y: 0 },
          data: { label: 'End', nodeType: 'end', config: {} },
        },
      ],
      edges: [
        { id: 'e1', source: 'n1', target: 'n_type' },
        { id: 'e2', source: 'n_type', target: 'n2' },
      ],
    });

    // Export strips secret
    const exported = sanitizeWorkflowForExport(wf);
    expect(exported.variables?.[0].value).toBe('');

    // Execution delivers real secret to DOM input but never exposes it in logs or snapshots
    const engine = new WorkflowEngine(mockAdapter);
    const finalSnapshot = await engine.executeToCompletion(wf);

    expect(finalSnapshot.status).toBe('completed');
    expect(typedPayload).toBe('sk_live_super_secret_999');
    const serializedLogs = JSON.stringify(finalSnapshot.logs);
    expect(serializedLogs).not.toContain('sk_live_super_secret_999');

    // Snapshot sanitization masks sensitive entries
    const snapMgr = new ExecutionSnapshotManager(preview.storage.local);
    await snapMgr.saveSnapshot({
      schemaVersion: '1.0.0',
      snapshotId: 'snap_sec',
      executionId: 'exec_sec',
      workflowId: wf.id,
      workflowName: wf.name,
      workflowUpdatedAt: wf.updatedAt,
      nodeCount: wf.nodes.length,
      savedAt: Date.now(),
      status: 'paused',
      currentNodeId: 'n_type',
      nextNodeId: 'n2',
      lastCompletedNodeId: 'n1',
      completedNodeIds: ['n1'],
      currentTabId: 1,
      createdTabIds: [],
      startedAt: Date.now(),
      currentStepIndex: 1,
      totalExecutableNodes: 3,
      variables: { apiSecret: 'sk_live_super_secret_999' },
      variableEntries: {
        apiSecret: {
          name: 'apiSecret',
          type: 'string',
          value: 'sk_live_super_secret_999',
          sensitive: true,
          source: 'workflow',
          updatedAt: Date.now(),
        },
      },
      loopStack: [],
      branchDecisions: {},
      executedEdgeIds: ['e1'],
      skippedEdgeIds: [],
      nodeStates: { n1: 'completed', n_type: 'running', n2: 'pending' },
      nodeRecords: {},
      pendingAmbiguousAction: false,
    });

    const loaded = await snapMgr.listSnapshots();
    const persisted = loaded.find((s) => s.snapshotId === 'snap_sec');
    expect(persisted?.variables.apiSecret).toBe('••••••••');
    expect(persisted?.variableEntries.apiSecret.value).toBe('••••••••');
  });

  it('blocks unsafe retries on high-risk actions and requires confirmation on sensitive inputs', () => {
    const deleteClickAssessment = assessNodeRetrySafety({
      id: 'n_del',
      type: 'quickflowNode',
      position: { x: 0, y: 0 },
      data: {
        label: 'Delete Account',
        nodeType: 'click_element',
        config: { selector: '#delete-btn' },
      },
    });
    expect(deleteClickAssessment.canRetry).toBe(false);
    expect(deleteClickAssessment.riskLevel).toBe('blocked');

    const formTypeAssessment = assessNodeRetrySafety({
      id: 'n_pass',
      type: 'quickflowNode',
      position: { x: 0, y: 0 },
      data: {
        label: 'Enter Password',
        nodeType: 'type_text',
        config: { selector: '#password', text: 'secret' },
      },
    });
    expect(formTypeAssessment.canRetry).toBe(true);
    expect(formTypeAssessment.requiresConfirmation).toBe(true);
  });
});
