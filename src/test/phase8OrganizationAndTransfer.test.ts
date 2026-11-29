import { describe, it, expect, beforeEach } from 'vitest';
import { WorkflowStorageAdapter } from '../core/storage/adapter';
import { SCHEMA_VERSION, Workflow } from '../core/workflow/schema';
import { exportTemplateToJson } from '../core/templates/templateManager';
import { BUILT_IN_TEMPLATES } from '../core/templates/builtInTemplates';

function makeWorkflow(id: string, name: string, tags: string[] = []): Workflow {
  const now = Date.now();
  return {
    id,
    name,
    description: `Description for ${name}`,
    schemaVersion: SCHEMA_VERSION,
    tags,
    isFavorite: false,
    executionCount: 0,
    createdAt: now,
    updatedAt: now,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: 'universal',
      tags,
    },
    nodes: [
      {
        id: `${id}_t`,
        type: 'quickflowNode',
        position: { x: 100, y: 100 },
        data: {
          label: 'Trigger',
          description: 'Start',
          nodeType: 'trigger',
          category: 'trigger',
          config: { triggerType: 'manual' },
        },
      },
      {
        id: `${id}_nav`,
        type: 'quickflowNode',
        position: { x: 320, y: 100 },
        data: {
          label: 'Navigate',
          description: 'Visit URL',
          nodeType: 'navigate',
          category: 'browser',
          config: { url: 'https://example.com' },
        },
      },
      {
        id: `${id}_end`,
        type: 'quickflowNode',
        position: { x: 540, y: 100 },
        data: {
          label: 'End',
          description: 'Finish',
          nodeType: 'end',
          category: 'flow',
          config: { outputMessage: 'Done' },
        },
      },
    ],
    edges: [
      { id: `${id}_e1`, source: `${id}_t`, target: `${id}_nav` },
      { id: `${id}_e2`, source: `${id}_nav`, target: `${id}_end` },
    ],
  };
}

describe('QuickFlow Phase 8 - Tags, Favorites, Bulk Operations & Pre-Import Analysis', () => {
  let storage: WorkflowStorageAdapter;

  beforeEach(async () => {
    storage = new WorkflowStorageAdapter();
  });

  it('creates, renames, assigns, and deletes tags across workflows', async () => {
    const wf = makeWorkflow(`wf_tag_${Date.now()}`, 'Tagged Workflow');
    await storage.saveWorkflow(wf);

    await storage.createTag('nightly-qa', '#10b981');
    await storage.assignTagsToWorkflow(wf.id, ['nightly-qa', 'smoke']);

    let updated = await storage.getWorkflow(wf.id);
    expect(updated?.tags).toContain('nightly-qa');
    expect(updated?.tags).toContain('smoke');

    await storage.renameTag('nightly-qa', 'regression-qa');
    updated = await storage.getWorkflow(wf.id);
    expect(updated?.tags).toContain('regression-qa');
    expect(updated?.tags).not.toContain('nightly-qa');

    await storage.deleteTag('regression-qa');
    updated = await storage.getWorkflow(wf.id);
    expect(updated?.tags).not.toContain('regression-qa');
    expect(updated?.tags).toContain('smoke');

    await storage.deleteWorkflow(wf.id);
  });

  it('toggles favorites, records execution metadata, and performs bulk folder/tag/delete actions', async () => {
    const suffix = Date.now();
    const wf1 = makeWorkflow(`wf_bulk_1_${suffix}`, 'Bulk One');
    const wf2 = makeWorkflow(`wf_bulk_2_${suffix}`, 'Bulk Two');
    await storage.saveWorkflow(wf1);
    await storage.saveWorkflow(wf2);

    const favState = await storage.toggleFavorite(wf1.id);
    expect(favState).toBe(true);
    expect((await storage.getWorkflow(wf1.id))?.isFavorite).toBe(true);

    await storage.recordWorkflowExecution(wf1.id, 'completed');
    const executed = await storage.getWorkflow(wf1.id);
    expect(executed?.executionCount).toBe(1);
    expect(executed?.lastExecutionStatus).toBe('completed');
    expect(executed?.lastExecutedAt).toBeDefined();

    const folder = await storage.createFolder(`BatchFolder_${suffix}`);
    await storage.bulkMoveToFolder([wf1.id, wf2.id], folder.id);
    await storage.bulkUpdateTags([wf1.id, wf2.id], ['bulk-added']);

    const check1 = await storage.getWorkflow(wf1.id);
    const check2 = await storage.getWorkflow(wf2.id);
    expect(check1?.folderId).toBe(folder.id);
    expect(check2?.folderId).toBe(folder.id);
    expect(check1?.tags).toContain('bulk-added');
    expect(check2?.tags).toContain('bulk-added');

    const folderJson = await storage.exportFolderJson(folder.id);
    const preview = await storage.analyzeImportJson(folderJson);
    expect(preview.valid).toBe(true);
    expect(preview.format).toBe('workflow_package');
    expect(preview.items.length).toBe(2);
    expect(preview.hasCollisions).toBe(true);
    expect(preview.items[0].requiredPermissions).toContain('tabs');

    const deletedCount = await storage.bulkDeleteWorkflows([wf1.id, wf2.id]);
    expect(deletedCount).toBe(2);
    await storage.deleteFolder(folder.id);
  });

  it('inspects and imports workflow_template JSON safely with permission and collision detection', async () => {
    const templateJson = exportTemplateToJson(BUILT_IN_TEMPLATES[0]);
    const analysis = await storage.analyzeImportJson(templateJson);

    expect(analysis.valid).toBe(true);
    expect(analysis.format).toBe('workflow_template');
    expect(analysis.items.length).toBe(1);
    expect(analysis.items[0].isValid).toBe(true);
    expect(analysis.items[0].requiredPermissions).toContain('storage');

    const importResult = await storage.importWorkflowJson(templateJson, 'copy');
    expect(importResult.success).toBe(true);
    expect(importResult.imported.length).toBe(1);

    if (importResult.imported[0]) {
      await storage.deleteWorkflow(importResult.imported[0].id);
    }

    const badAnalysis = await storage.analyzeImportJson('{ invalid json');
    expect(badAnalysis.valid).toBe(false);
    expect(badAnalysis.format).toBe('invalid');
  });
});
