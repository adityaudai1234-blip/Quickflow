import { describe, it, expect, beforeEach } from 'vitest';
import { workflowStorage, migrateWorkflow } from '../core/storage/adapter';
import { Workflow, SCHEMA_VERSION } from '../core/workflow/schema';
import { SAMPLE_WORKFLOW } from '../core/workflow/sampleWorkflow';

describe('QuickFlow - Workflow Storage & Persistent Management (Phase 3)', () => {
  beforeEach(async () => {
    // Reset/clean workflows if needed
  });

  it('lists workflows and seeds sample workflow on fresh store', async () => {
    const list = await workflowStorage.listWorkflows();
    expect(list.length).toBeGreaterThanOrEqual(1);
    expect(list[0].id).toBeDefined();
    expect(list[0].nodes.length).toBeGreaterThanOrEqual(1);
  });

  it('saves and retrieves a custom workflow', async () => {
    const testWf: Workflow = {
      id: `test_wf_${Date.now()}`,
      name: 'Automated Scraping Routine',
      description: 'Test routine for storage verification',
      schemaVersion: SCHEMA_VERSION,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: {
        schemaVersion: SCHEMA_VERSION,
        targetBrowser: 'chrome',
        tags: ['test', 'storage'],
      },
      nodes: [
        {
          id: 'node-1',
          type: 'quickflowNode',
          position: { x: 100, y: 100 },
          data: {
            label: 'Trigger',
            description: 'Manual workflow trigger',
            nodeType: 'trigger',
            category: 'trigger',
            config: { triggerType: 'manual' },
          },
        },
      ],
      edges: [],
    };

    await workflowStorage.saveWorkflow(testWf);
    const retrieved = await workflowStorage.getWorkflow(testWf.id);

    expect(retrieved).not.toBeNull();
    expect(retrieved?.id).toBe(testWf.id);
    expect(retrieved?.name).toBe('Automated Scraping Routine');
    expect(retrieved?.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('duplicates a workflow with clean ID and updated timestamps', async () => {
    const original = await workflowStorage.listWorkflows();
    const sourceWf = original[0];

    const duplicated = await workflowStorage.duplicateWorkflow(sourceWf.id, 'My Cloned Workflow');

    expect(duplicated.id).not.toBe(sourceWf.id);
    expect(duplicated.name).toBe('My Cloned Workflow');
    expect(duplicated.nodes.length).toBe(sourceWf.nodes.length);
    expect(duplicated.updatedAt).toBeGreaterThanOrEqual(sourceWf.updatedAt);

    // Verify duplicate exists in list
    const found = await workflowStorage.getWorkflow(duplicated.id);
    expect(found).not.toBeNull();
  });

  it('deletes a workflow from storage', async () => {
    const testWf: Workflow = {
      id: `delete_wf_${Date.now()}`,
      name: 'Workflow to Delete',
      description: 'Will be deleted',
      schemaVersion: SCHEMA_VERSION,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: {
        schemaVersion: SCHEMA_VERSION,
        targetBrowser: 'universal',
      },
      nodes: [
        {
          id: 'node-del-1',
          type: 'quickflowNode',
          position: { x: 100, y: 100 },
          data: {
            label: 'Trigger',
            description: 'Manual workflow trigger',
            nodeType: 'trigger',
            category: 'trigger',
            config: { triggerType: 'manual' },
          },
        },
      ],
      edges: [],
    };

    await workflowStorage.saveWorkflow(testWf);
    const before = await workflowStorage.getWorkflow(testWf.id);
    expect(before).not.toBeNull();

    await workflowStorage.deleteWorkflow(testWf.id);
    const after = await workflowStorage.getWorkflow(testWf.id);
    expect(after).toBeNull();
  });

  it('exports and imports a single workflow JSON correctly', async () => {
    const list = await workflowStorage.listWorkflows();
    const source = list[0];

    const jsonExport = workflowStorage.exportWorkflowJson(source);
    expect(jsonExport).toContain(source.name);
    expect(jsonExport).toContain('quickflow_version');

    const importResult = await workflowStorage.importWorkflowJson(jsonExport, 'copy');
    expect(importResult.success).toBe(true);
    expect(importResult.imported.length).toBe(1);
    expect(importResult.imported[0].name).toContain('(Imported)');
  });

  it('exports and imports a batch backup bundle', async () => {
    const batchJson = await workflowStorage.exportBatchJson([]);
    const parsed = JSON.parse(batchJson);

    expect(parsed.quickflow_backup).toBe(true);
    expect(Array.isArray(parsed.workflows)).toBe(true);
    expect(parsed.workflows.length).toBeGreaterThanOrEqual(1);

    const importResult = await workflowStorage.importWorkflowJson(batchJson, 'copy');
    expect(importResult.success).toBe(true);
    expect(importResult.imported.length).toBeGreaterThanOrEqual(1);
  });

  it('rejects invalid JSON during import', async () => {
    const malformedJson = '{ name: "invalid json syntax without quotes ';
    const result = await workflowStorage.importWorkflowJson(malformedJson);
    expect(result.success).toBe(false);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it('manages folder organization lifecycle', async () => {
    const initialFolders = await workflowStorage.listFolders();
    expect(initialFolders.length).toBeGreaterThanOrEqual(1);

    // Create folder
    const createdFolder = await workflowStorage.createFolder('Custom Automation', '#ec4899');
    expect(createdFolder.name).toBe('Custom Automation');
    expect(createdFolder.color).toBe('#ec4899');

    // Rename folder
    await workflowStorage.renameFolder(createdFolder.id, 'Renamed Folder');
    const updatedFolders = await workflowStorage.listFolders();
    const found = updatedFolders.find((f) => f.id === createdFolder.id);
    expect(found?.name).toBe('Renamed Folder');

    // Delete folder
    await workflowStorage.deleteFolder(createdFolder.id);
    const postDeleteFolders = await workflowStorage.listFolders();
    expect(postDeleteFolders.some((f) => f.id === createdFolder.id)).toBe(false);
  });

  it('migrates older workflow data schemas cleanly', () => {
    const legacyWorkflow = {
      name: 'Legacy V1 Flow',
      nodes: [{ id: 'old-1', position: { x: 0, y: 0 }, data: { label: 'Old' } }],
    };

    const migrated = migrateWorkflow(legacyWorkflow);
    expect(migrated.id).toBeDefined();
    expect(migrated.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.metadata.schemaVersion).toBe(SCHEMA_VERSION);
    expect(migrated.nodes.length).toBe(1);
    expect(Array.isArray(migrated.edges)).toBe(true);
  });
});
