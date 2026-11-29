import { describe, it, expect, beforeEach } from 'vitest';
import { BUILT_IN_TEMPLATES } from '../core/templates/builtInTemplates';
import {
  TemplateManager,
  buildTemplateFromWorkflow,
  exportTemplateToJson,
  instantiateWorkflowFromTemplate,
  parseImportedTemplateJson,
} from '../core/templates/templateManager';
import { validateWorkflow } from '../core/workflow/validation';
import { SCHEMA_VERSION, Workflow } from '../core/workflow/schema';

describe('QuickFlow Phase 8 - Workflow Templates & Instantiation', () => {
  let manager: TemplateManager;

  beforeEach(async () => {
    manager = new TemplateManager();
    const existing = await manager.listCustomTemplates();
    for (const t of existing) {
      await manager.deleteCustomTemplate(t.id);
    }
  });

  it('ships with built-in templates across categories that all pass workflow validation', () => {
    expect(BUILT_IN_TEMPLATES.length).toBeGreaterThanOrEqual(8);

    const categories = new Set(BUILT_IN_TEMPLATES.map((t) => t.category));
    expect(categories.size).toBeGreaterThanOrEqual(4);

    for (const template of BUILT_IN_TEMPLATES) {
      const { workflow, validation } = instantiateWorkflowFromTemplate(template);
      expect(validation.isValid).toBe(true);
      expect(workflow.nodes.length).toBeGreaterThanOrEqual(2);
      expect(workflow.metadata?.isTemplate).toBe(false);
    }
  });

  it('instantiates templates with fresh independent IDs and applies customizable fields', () => {
    const extractTemplate =
      BUILT_IN_TEMPLATES.find((t) => t.id === 'builtin_extract_page_title') ||
      BUILT_IN_TEMPLATES[0];

    const customUrl = 'https://custom-target.example.org/app';
    const customSelector = 'h2.main-heading';
    const { workflow: wfA } = instantiateWorkflowFromTemplate(
      extractTemplate,
      { targetUrl: customUrl, titleSelector: customSelector },
      { nameOverride: 'My Custom Run' }
    );
    const { workflow: wfB } = instantiateWorkflowFromTemplate(extractTemplate);

    expect(wfA.id).not.toBe(wfB.id);
    expect(wfA.name).toBe('My Custom Run');
    const aNodeIds = new Set(wfA.nodes.map((n) => n.id));
    for (const bNode of wfB.nodes) {
      expect(aNodeIds.has(bNode.id)).toBe(false);
    }

    const urlVar = wfA.variables?.find((v) => v.name === 'targetUrl');
    expect(urlVar?.value).toBe(customUrl);

    const getTextNode = wfA.nodes.find((n) => n.data.nodeType === 'get_text');
    expect(getTextNode?.data.config.selector).toBe(customSelector);
  });

  it('saves a workflow as a custom template while stripping sensitive variable values and runtime metadata', async () => {
    const wf: Workflow = {
      id: 'wf_secret_source',
      name: 'Auth Routine',
      description: 'Logs into portal',
      schemaVersion: SCHEMA_VERSION,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      executionCount: 12,
      lastExecutedAt: Date.now(),
      lastExecutionStatus: 'completed',
      variables: [
        { name: 'apiSecret', type: 'string', value: 'super_secret_token', sensitive: true },
        { name: 'portalUrl', type: 'string', value: 'https://portal.example.com' },
      ],
      metadata: {
        schemaVersion: SCHEMA_VERSION,
        targetBrowser: 'universal',
        tags: ['auth'],
      },
      nodes: [
        {
          id: 't1',
          type: 'quickflowNode',
          position: { x: 100, y: 100 },
          selected: true,
          data: {
            label: 'Trigger',
            description: 'Start',
            nodeType: 'trigger',
            category: 'trigger',
            config: { triggerType: 'manual' },
            validationErrors: ['stale warning'],
          },
        },
        {
          id: 's1',
          type: 'quickflowNode',
          position: { x: 300, y: 100 },
          data: {
            label: 'Set Secret',
            description: 'Store secret',
            nodeType: 'set_variable',
            category: 'data',
            config: { variableName: 'token', value: 'raw-secret', sensitive: true },
          },
        },
        {
          id: 'e1',
          type: 'quickflowNode',
          position: { x: 500, y: 100 },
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
        { id: 'edge1', source: 't1', target: 's1', selected: true },
        { id: 'edge2', source: 's1', target: 'e1' },
      ],
    };

    const built = buildTemplateFromWorkflow(wf, {
      name: 'Sanitized Portal Template',
      description: 'Reusable portal automation',
      category: 'Productivity',
      tags: ['auth', 'portal'],
    });

    expect(built.builtIn).toBe(false);
    expect(built.workflowData.variables?.[0].value).toBe('');
    expect(built.workflowData.variables?.[1].value).toBe('https://portal.example.com');
    expect(built.workflowData.nodes[0].selected).toBe(false);
    expect(built.workflowData.nodes[0].data.validationErrors).toBeUndefined();
    expect(built.workflowData.nodes[1].data.config.value).toBe('');

    const saved = await manager.saveCustomTemplate(built);
    const customList = await manager.listCustomTemplates();
    expect(customList.some((t) => t.id === saved.id)).toBe(true);

    const { validation } = instantiateWorkflowFromTemplate(saved);
    expect(validation.isValid).toBe(true);
    expect(validateWorkflow(wf).isValid).toBe(true);
  });

  it('supports duplicating, favoriting, deleting custom templates, and JSON export/import roundtrip', async () => {
    const builtIn = BUILT_IN_TEMPLATES[0];
    expect(await manager.deleteCustomTemplate(builtIn.id)).toBe(false);

    const copy = await manager.duplicateTemplateAsCustom(builtIn);
    expect(copy.builtIn).toBe(false);
    expect(copy.name).toContain('(Copy)');

    const prefsAfterFav = await manager.toggleFavoriteTemplate(builtIn.id);
    expect(prefsAfterFav.favoriteTemplateIds).toContain(builtIn.id);

    const exportedJson = exportTemplateToJson(copy);
    const parsed = parseImportedTemplateJson(exportedJson);
    expect(parsed.valid).toBe(true);
    expect(parsed.template?.name).toBe(copy.name);
    expect(parsed.template?.builtIn).toBe(false);

    const deleted = await manager.deleteCustomTemplate(copy.id);
    expect(deleted).toBe(true);
    const customAfterDelete = await manager.listCustomTemplates();
    expect(customAfterDelete.some((t) => t.id === copy.id)).toBe(false);
  });
});
