import { browserAdapter } from '../browser/adapter';
import { inferRequiredPermissionsFromNodes, sanitizeWorkflowForExport } from '../storage/exportImport';
import {
  NodeType,
  SCHEMA_VERSION,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
  WorkflowValidationResult,
} from '../workflow/schema';
import { validateWorkflow } from '../workflow/validation';
import { BUILT_IN_TEMPLATES } from './builtInTemplates';
import { TemplateCategory, TemplateUserPrefs, WorkflowTemplate } from './types';

const CUSTOM_TEMPLATES_KEY = 'quickflow:custom_templates';
const TEMPLATE_PREFS_KEY = 'quickflow:template_prefs';

function uniqueId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
}

/**
 * Pure instantiation helper: creates a fresh, independent Workflow from a WorkflowTemplate
 * with newly generated workflow, node, and edge IDs, optional customized field values,
 * stripped template flags, and post-remap validation.
 */
export function instantiateWorkflowFromTemplate(
  template: WorkflowTemplate,
  customValues: Record<string, string> = {},
  options: { nameOverride?: string; folderId?: string | null } = {}
): { workflow: Workflow; validation: WorkflowValidationResult } {
  const now = Date.now();
  const wfId = uniqueId('wf');

  const sourceNodes: WorkflowNode[] = JSON.parse(
    JSON.stringify(template.workflowData.nodes || [])
  );
  const sourceEdges: WorkflowEdge[] = JSON.parse(
    JSON.stringify(template.workflowData.edges || [])
  );
  const sourceVariables = template.workflowData.variables
    ? JSON.parse(JSON.stringify(template.workflowData.variables))
    : undefined;

  // Apply customizable fields to variables or indexed node configs before remapping IDs
  if (Array.isArray(template.customizableFields)) {
    for (const field of template.customizableFields) {
      const value = customValues[field.key];
      if (value === undefined || value === '') continue;

      if (field.target.kind === 'variable' && Array.isArray(sourceVariables)) {
        const targetVar = sourceVariables.find(
          (v: { name: string }) => v.name === (field.target as { kind: 'variable'; variableName: string }).variableName
        );
        if (targetVar) {
          targetVar.value = value;
        }
      } else if (field.target.kind === 'nodeConfig') {
        const targetNode = sourceNodes[field.target.nodeIndex];
        if (targetNode) {
          targetNode.data = {
            ...targetNode.data,
            config: {
              ...targetNode.data.config,
              [field.target.configKey]: value,
            },
          };
        }
      }
    }
  }

  // Remap node IDs deterministically while preserving layout & configuration
  const idMap = new Map<string, string>();
  const newNodes: WorkflowNode[] = sourceNodes.map((node, index) => {
    const freshId = `node_${now.toString(36)}_${index + 1}_${Math.random().toString(36).substring(2, 5)}`;
    idMap.set(node.id, freshId);
    return {
      ...node,
      id: freshId,
      selected: false,
      data: {
        ...node.data,
        validationErrors: undefined,
      },
    };
  });

  const newEdges: WorkflowEdge[] = sourceEdges.map((edge, index) => ({
    ...edge,
    id: `edge_${now.toString(36)}_${index + 1}_${Math.random().toString(36).substring(2, 5)}`,
    source: idMap.get(edge.source) || edge.source,
    target: idMap.get(edge.target) || edge.target,
    selected: false,
  }));

  const workflow: Workflow = {
    id: wfId,
    name: (options.nameOverride || template.name).trim() || 'Untitled Workflow',
    description: template.description || '',
    schemaVersion: SCHEMA_VERSION,
    folderId: options.folderId ?? null,
    tags: Array.isArray(template.tags) ? [...template.tags] : [],
    isFavorite: false,
    executionCount: 0,
    variables: sourceVariables,
    createdAt: now,
    updatedAt: now,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: template.targetBrowser || 'universal',
      author: 'QuickFlow User',
      tags: Array.isArray(template.tags) ? [...template.tags] : [],
      isTemplate: false,
    },
    nodes: newNodes,
    edges: newEdges,
    viewport: { x: 0, y: 0, zoom: 1 },
  };

  const validation = validateWorkflow(workflow);
  return { workflow, validation };
}

/**
 * Converts an existing Workflow into a sanitized reusable WorkflowTemplate:
 * - Deep clones nodes/edges/variables
 * - Strips UI selection state, execution stats, and validation error overlays
 * - Clears/masks values of variables marked `sensitive: true`
 */
export function buildTemplateFromWorkflow(
  workflow: Workflow,
  details: {
    name: string;
    description: string;
    category: TemplateCategory;
    tags?: string[];
    icon?: string;
    expectedBehavior?: string;
  }
): WorkflowTemplate {
  const cleanWorkflow = sanitizeWorkflowForExport(workflow);
  const now = Date.now();
  const cleanTags = Array.from(
    new Set((details.tags || workflow.tags || []).map((t) => t.trim()).filter(Boolean))
  );

  // Also strip sensitive literal values inside set_variable nodes marked sensitive
  const sanitizedNodes = cleanWorkflow.nodes.map((node) => {
    if (
      node.data?.nodeType === 'set_variable' &&
      node.data.config?.sensitive === true
    ) {
      return {
        ...node,
        data: {
          ...node.data,
          config: {
            ...node.data.config,
            value: '',
          },
        },
      };
    }
    return node;
  });

  const requiredNodeTypes = Array.from(
    new Set(sanitizedNodes.map((n) => n.data?.nodeType).filter(Boolean) as NodeType[])
  );

  return {
    id: uniqueId('tmpl_custom'),
    name: details.name.trim() || workflow.name || 'Custom Template',
    description: details.description.trim() || workflow.description || '',
    category: details.category,
    icon: details.icon || 'Sparkles',
    tags: cleanTags,
    builtIn: false,
    featured: false,
    popularityScore: 50,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: workflow.metadata?.targetBrowser || 'universal',
    requiredPermissions: inferRequiredPermissionsFromNodes(sanitizedNodes),
    requiredNodeTypes,
    expectedBehavior: details.expectedBehavior,
    workflowData: {
      nodes: sanitizedNodes,
      edges: cleanWorkflow.edges,
      variables: cleanWorkflow.variables,
      metadata: {
        schemaVersion: SCHEMA_VERSION,
        targetBrowser: workflow.metadata?.targetBrowser || 'universal',
        tags: cleanTags,
        isTemplate: true,
      },
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function exportTemplateToJson(template: WorkflowTemplate): string {
  return JSON.stringify(
    {
      quickflow_version: SCHEMA_VERSION,
      type: 'workflow_template',
      exportedAt: new Date().toISOString(),
      template: {
        ...template,
        builtIn: false,
      },
    },
    null,
    2
  );
}

export function parseImportedTemplateJson(jsonString: string): {
  valid: boolean;
  template?: WorkflowTemplate;
  error?: string;
} {
  let parsed: any;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { valid: false, error: 'Invalid JSON syntax in template file.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { valid: false, error: 'Template JSON must be an object.' };
  }

  const rawTemplate =
    parsed.type === 'workflow_template' && parsed.template
      ? parsed.template
      : parsed.workflowData
      ? parsed
      : null;

  if (!rawTemplate || typeof rawTemplate !== 'object') {
    return { valid: false, error: 'Unrecognized template format: missing workflowData.' };
  }

  if (!rawTemplate.name || typeof rawTemplate.name !== 'string') {
    return { valid: false, error: 'Template is missing a valid name.' };
  }

  const nodes = rawTemplate.workflowData?.nodes;
  const edges = rawTemplate.workflowData?.edges;
  if (!Array.isArray(nodes) || !Array.isArray(edges)) {
    return { valid: false, error: 'Template workflowData must include nodes and edges arrays.' };
  }

  const candidateWf: Workflow = {
    id: 'validate_only',
    name: rawTemplate.name,
    description: rawTemplate.description || '',
    schemaVersion: SCHEMA_VERSION,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: rawTemplate.targetBrowser || 'universal',
    },
    nodes,
    edges,
    variables: Array.isArray(rawTemplate.workflowData?.variables)
      ? rawTemplate.workflowData.variables
      : undefined,
  };

  const validation = validateWorkflow(candidateWf);
  if (!validation.isValid) {
    return {
      valid: false,
      error: `Template validation failed: ${validation.errors.map((e) => e.message).join('; ')}`,
    };
  }

  const now = Date.now();
  const normalized: WorkflowTemplate = {
    id: uniqueId('tmpl_imp'),
    name: rawTemplate.name.trim(),
    description: String(rawTemplate.description || ''),
    category: (rawTemplate.category as TemplateCategory) || 'Productivity',
    icon: typeof rawTemplate.icon === 'string' ? rawTemplate.icon : 'LayoutTemplate',
    tags: Array.isArray(rawTemplate.tags) ? rawTemplate.tags.map(String) : [],
    builtIn: false,
    featured: false,
    popularityScore: 50,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: rawTemplate.targetBrowser || 'universal',
    requiredPermissions: inferRequiredPermissionsFromNodes(nodes),
    requiredNodeTypes: Array.from(
      new Set(nodes.map((n: any) => n?.data?.nodeType).filter(Boolean) as NodeType[])
    ),
    expectedBehavior: rawTemplate.expectedBehavior,
    customizableFields: Array.isArray(rawTemplate.customizableFields)
      ? rawTemplate.customizableFields
      : undefined,
    workflowData: {
      nodes,
      edges,
      variables: candidateWf.variables,
      metadata: {
        schemaVersion: SCHEMA_VERSION,
        targetBrowser: rawTemplate.targetBrowser || 'universal',
        isTemplate: true,
      },
    },
    createdAt: now,
    updatedAt: now,
  };

  return { valid: true, template: normalized };
}

export class TemplateManager {
  private storage = browserAdapter.storage.local;

  getBuiltInTemplates(): WorkflowTemplate[] {
    return BUILT_IN_TEMPLATES;
  }

  async listCustomTemplates(): Promise<WorkflowTemplate[]> {
    try {
      const data = await this.storage.get<WorkflowTemplate[]>(CUSTOM_TEMPLATES_KEY);
      const raw = data[CUSTOM_TEMPLATES_KEY];
      return Array.isArray(raw) ? raw.map((t) => ({ ...t, builtIn: false })) : [];
    } catch {
      return [];
    }
  }

  async listAllTemplates(): Promise<WorkflowTemplate[]> {
    const custom = await this.listCustomTemplates();
    return [...custom, ...BUILT_IN_TEMPLATES];
  }

  async saveCustomTemplate(template: WorkflowTemplate): Promise<WorkflowTemplate> {
    const existing = await this.listCustomTemplates();
    const record: WorkflowTemplate = {
      ...template,
      builtIn: false,
      updatedAt: Date.now(),
    };
    const idx = existing.findIndex((t) => t.id === record.id);
    if (idx >= 0) {
      existing[idx] = record;
    } else {
      existing.unshift(record);
    }
    await this.storage.set({ [CUSTOM_TEMPLATES_KEY]: existing });
    return record;
  }

  async deleteCustomTemplate(templateId: string): Promise<boolean> {
    const existing = await this.listCustomTemplates();
    const filtered = existing.filter((t) => t.id !== templateId);
    if (filtered.length === existing.length) return false;
    await this.storage.set({ [CUSTOM_TEMPLATES_KEY]: filtered });
    return true;
  }

  async duplicateTemplateAsCustom(template: WorkflowTemplate): Promise<WorkflowTemplate> {
    const now = Date.now();
    const copy: WorkflowTemplate = {
      ...JSON.parse(JSON.stringify(template)),
      id: uniqueId('tmpl_custom'),
      name: `${template.name} (Copy)`,
      builtIn: false,
      featured: false,
      createdAt: now,
      updatedAt: now,
    };
    return await this.saveCustomTemplate(copy);
  }

  async getTemplatePrefs(): Promise<TemplateUserPrefs> {
    try {
      const data = await this.storage.get<TemplateUserPrefs>(TEMPLATE_PREFS_KEY);
      const prefs = data[TEMPLATE_PREFS_KEY];
      return {
        favoriteTemplateIds: Array.isArray(prefs?.favoriteTemplateIds)
          ? prefs.favoriteTemplateIds
          : [],
        recentTemplateIds: Array.isArray(prefs?.recentTemplateIds)
          ? prefs.recentTemplateIds
          : [],
      };
    } catch {
      return { favoriteTemplateIds: [], recentTemplateIds: [] };
    }
  }

  async toggleFavoriteTemplate(templateId: string): Promise<TemplateUserPrefs> {
    const prefs = await this.getTemplatePrefs();
    const exists = prefs.favoriteTemplateIds.includes(templateId);
    const nextFavorites = exists
      ? prefs.favoriteTemplateIds.filter((id) => id !== templateId)
      : [templateId, ...prefs.favoriteTemplateIds];
    const next = { ...prefs, favoriteTemplateIds: nextFavorites };
    await this.storage.set({ [TEMPLATE_PREFS_KEY]: next });
    return next;
  }

  async recordTemplateUsed(templateId: string): Promise<TemplateUserPrefs> {
    const prefs = await this.getTemplatePrefs();
    const nextRecent = [
      templateId,
      ...prefs.recentTemplateIds.filter((id) => id !== templateId),
    ].slice(0, 8);
    const next = { ...prefs, recentTemplateIds: nextRecent };
    await this.storage.set({ [TEMPLATE_PREFS_KEY]: next });
    return next;
  }
}

export const templateManager = new TemplateManager();
