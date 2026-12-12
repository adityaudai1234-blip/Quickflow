import {
  SCHEMA_VERSION,
  SUPPORTED_SCHEMA_VERSIONS,
  Workflow,
  WorkflowNode,
} from '../workflow/schema';
import { validateWorkflow } from '../workflow/validation';
import { ImportDetectedFormat, ImportPreviewItem, ImportPreviewResult } from './types';

export const MAX_IMPORT_JSON_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_WORKFLOWS = 200;
export const MAX_IMPORT_NODES_PER_WORKFLOW = 500;
export const MAX_IMPORT_EDGES_PER_WORKFLOW = 1000;
const MAX_JSON_DEPTH = 60;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Recursively detects prototype-pollution keys or excessively deep nesting
 * in parsed JSON objects before trusting them in storage.
 */
export function hasPrototypePollutionKeys(value: unknown, depth = 0): boolean {
  if (depth > MAX_JSON_DEPTH) return true;
  if (value === null || typeof value !== 'object') return false;

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      if (hasPrototypePollutionKeys(value[i], depth + 1)) return true;
    }
    return false;
  }

  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (DANGEROUS_KEYS.has(key)) {
      return true;
    }
    if (hasPrototypePollutionKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Computes required browser API/host permissions by inspecting workflow nodes and URLs.
 * Used both for templates and pre-import safety previews.
 */
export function inferRequiredPermissionsFromNodes(nodes: WorkflowNode[]): string[] {
  const perms = new Set<string>(['storage']);
  const domTypes = new Set([
    'click_element',
    'type_text',
    'get_text',
    'get_attribute',
    'get_input_value',
    'get_element_count',
    'extract_text',
    'extract_multiple',
    'extract_link',
    'extract_image_url',
    'extract_attribute',
    'extract_element_info',
    'extract_html_table',
    'extract_table_rows',
    'extract_table_columns',
    'extract_json_ld',
    'extract_microdata',
    'extract_open_graph',
    'extract_meta_tags',
    'extract_repeating_records',
    'click_next_page',
    'wait_for_page_change',
    'detect_pagination',
    'extract_across_pages',
    'pagination_loop',
  ]);

  for (const node of nodes) {
    const nodeType = node.data?.nodeType;
    const cfg = (node.data?.config || {}) as Record<string, unknown>;

    if (nodeType === 'new_tab' || nodeType === 'navigate' || nodeType === 'navigate_next_page') {
      perms.add('tabs');
      if (nodeType === 'navigate_next_page') {
        perms.add('activeTab');
        perms.add('scripting');
      }
      const rawUrl = String(cfg.url || cfg.urlPattern || '').trim().toLowerCase();
      if (rawUrl.startsWith('https://')) {
        perms.add('https://*/*');
      } else if (rawUrl.startsWith('http://')) {
        perms.add('http://*/*');
      } else if (rawUrl.includes('{{')) {
        perms.add('https://*/*');
      }
    }

    if (
      (nodeType === 'pagination_loop' || nodeType === 'extract_across_pages') &&
      (cfg.paginationMethod === 'next_url' || cfg.paginationMethod === 'url_pattern')
    ) {
      perms.add('tabs');
      const pattern = String(cfg.urlPattern || '').trim().toLowerCase();
      if (pattern.startsWith('http://')) {
        perms.add('http://*/*');
      } else {
        perms.add('https://*/*');
      }
    }

    if (nodeType === 'loop' && cfg.loopType === 'elements') {
      perms.add('activeTab');
      perms.add('scripting');
    }

    if (nodeType && domTypes.has(nodeType)) {
      perms.add('activeTab');
      perms.add('scripting');
    }

    if (
      nodeType === 'download_file' ||
      nodeType === 'download_generated_file' ||
      nodeType === 'download_multiple_files' ||
      nodeType === 'wait_for_download' ||
      nodeType === 'cancel_download' ||
      nodeType === 'get_download_info' ||
      nodeType === 'list_recent_downloads' ||
      nodeType === 'delete_download_history' ||
      nodeType === 'on_download_started' ||
      nodeType === 'on_download_completed' ||
      nodeType === 'on_download_failed'
    ) {
      perms.add('downloads');
      if (nodeType === 'download_file' || nodeType === 'download_multiple_files') {
        const rawUrl = String(cfg.url || '').trim().toLowerCase();
        if (rawUrl.startsWith('http://')) perms.add('http://*/*');
        else if (rawUrl.startsWith('https://') || rawUrl.includes('{{')) perms.add('https://*/*');
      }
    }
  }

  return Array.from(perms);
}

/**
 * Strips runtime state, debug breakpoints, and sensitive variable values before exporting or templating.
 */
export function sanitizeWorkflowForExport(wf: Workflow): Workflow {
  const cloned: Workflow = JSON.parse(JSON.stringify(wf));
  cloned.nodes = (cloned.nodes || []).map((node) => ({
    ...node,
    selected: false,
    data: {
      ...node.data,
      validationErrors: undefined,
    },
  }));
  cloned.edges = (cloned.edges || []).map((edge) => ({
    ...edge,
    selected: false,
  }));
  if (Array.isArray(cloned.variables)) {
    cloned.variables = cloned.variables.map((v) =>
      v.sensitive
        ? { ...v, value: '' }
        : v
    );
  }
  return cloned;
}

/**
 * Inspects candidate QuickFlow JSON (single workflow, batch backup package, or template)
 * without mutating storage, producing a structured preview for confirmation.
 */
export function inspectImportJson(
  jsonString: string,
  existingWorkflows: Workflow[],
  migrateFn: (raw: any) => Workflow
): ImportPreviewResult {
  if (!jsonString) {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: '',
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount: 0,
      errors: ['Input JSON is empty.'],
    };
  }

  if (jsonString.length > MAX_IMPORT_JSON_BYTES) {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: '',
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount: 0,
      errors: [`Import file exceeds maximum allowed size (${Math.round(MAX_IMPORT_JSON_BYTES / (1024 * 1024))} MB).`],
    };
  }

  if (!jsonString.trim()) {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: '',
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount: 0,
      errors: ['Input JSON is empty.'],
    };
  }

  let parsed: any;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: '',
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount: 0,
      errors: ['Invalid JSON syntax: Could not parse file content.'],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: '',
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount: 0,
      errors: ['Root JSON value must be an object or workflow array.'],
    };
  }

  if (hasPrototypePollutionKeys(parsed)) {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: '',
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount: 0,
      errors: ['Security check failed: JSON contains disallowed property keys or excessive nesting.'],
    };
  }

  let format: ImportDetectedFormat = 'invalid';
  let candidateList: any[] = [];
  let folderCount = 0;
  let declaredVersion = SCHEMA_VERSION;

  if (parsed.quickflow_backup && Array.isArray(parsed.workflows)) {
    format = 'workflow_package';
    candidateList = parsed.workflows;
    folderCount = Array.isArray(parsed.folders) ? parsed.folders.length : 0;
    declaredVersion = String(parsed.schema_version || SCHEMA_VERSION);
  } else if (parsed.type === 'workflow_template' && parsed.template?.workflowData) {
    format = 'workflow_template';
    declaredVersion = String(parsed.template.schemaVersion || SCHEMA_VERSION);
    candidateList = [
      {
        name: parsed.template.name,
        description: parsed.template.description,
        tags: parsed.template.tags || [],
        schemaVersion: parsed.template.schemaVersion || SCHEMA_VERSION,
        ...parsed.template.workflowData,
      },
    ];
  } else if (parsed.type === 'single_workflow' && parsed.workflow) {
    format = 'single_workflow';
    declaredVersion = String(parsed.quickflow_version || parsed.workflow?.schemaVersion || SCHEMA_VERSION);
    candidateList = [parsed.workflow];
  } else if (Array.isArray(parsed.nodes) && typeof parsed.name === 'string') {
    format = 'single_workflow';
    declaredVersion = String(parsed.schemaVersion || SCHEMA_VERSION);
    candidateList = [parsed];
  } else if (Array.isArray(parsed) && parsed.length > 0) {
    format = 'workflow_package';
    candidateList = parsed;
  } else {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: '',
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount: 0,
      errors: ['Unrecognized QuickFlow JSON format. Missing workflow or package fields.'],
    };
  }

  if (candidateList.length > MAX_IMPORT_WORKFLOWS) {
    return {
      valid: false,
      format: 'invalid',
      schemaVersion: declaredVersion,
      compatible: false,
      items: [],
      hasCollisions: false,
      folderCount,
      errors: [`Import bundle contains ${candidateList.length} workflows, exceeding the limit of ${MAX_IMPORT_WORKFLOWS}.`],
    };
  }

  const existingById = new Map(existingWorkflows.map((w) => [w.id, w]));
  const existingByName = new Map(existingWorkflows.map((w) => [w.name.toLowerCase(), w]));
  const items: ImportPreviewItem[] = [];
  const errors: string[] = [];
  let hasCollisions = false;

  for (const [idx, rawItem] of candidateList.entries()) {
    try {
      if (Array.isArray(rawItem?.nodes) && rawItem.nodes.length > MAX_IMPORT_NODES_PER_WORKFLOW) {
        errors.push(`Item #${idx + 1}: Exceeds max ${MAX_IMPORT_NODES_PER_WORKFLOW} nodes.`);
        continue;
      }
      if (Array.isArray(rawItem?.edges) && rawItem.edges.length > MAX_IMPORT_EDGES_PER_WORKFLOW) {
        errors.push(`Item #${idx + 1}: Exceeds max ${MAX_IMPORT_EDGES_PER_WORKFLOW} edges.`);
        continue;
      }
      const itemSchema = String(rawItem?.schemaVersion || declaredVersion || SCHEMA_VERSION);
      const compatible = (SUPPORTED_SCHEMA_VERSIONS as readonly string[]).includes(itemSchema);
      const migrated = migrateFn(rawItem);
      const validation = validateWorkflow(migrated);

      const idMatch = rawItem?.id ? existingById.get(String(rawItem.id)) : undefined;
      const nameMatch = existingByName.get(migrated.name.toLowerCase());
      const collision = idMatch || nameMatch || null;
      if (collision) hasCollisions = true;

      const nodeTypes = Array.from(
        new Set(
          (migrated.nodes || [])
            .map((n) => n.data?.nodeType)
            .filter(Boolean) as string[]
        )
      );

      items.push({
        index: idx,
        id: migrated.id,
        name: migrated.name,
        description: migrated.description || '',
        nodeCount: migrated.nodes.length,
        edgeCount: migrated.edges.length,
        schemaVersion: itemSchema,
        compatible,
        compatibilityNote: compatible
          ? itemSchema === SCHEMA_VERSION
            ? 'Current schema version'
            : `Legacy v${itemSchema} will migrate cleanly to v${SCHEMA_VERSION}`
          : `Unknown schema v${itemSchema}; best-effort migration will apply`,
        requiredPermissions: inferRequiredPermissionsFromNodes(migrated.nodes),
        nodeTypes,
        isValid: validation.isValid,
        validationErrors: validation.errors.map((e) => e.message),
        validationWarnings: validation.warnings.map((w) => w.message),
        collisionWith: collision ? { id: collision.id, name: collision.name } : null,
      });

      if (!validation.isValid) {
        errors.push(
          `Item #${idx + 1} (${migrated.name}): ${validation.errors.map((e) => e.message).join('; ')}`
        );
      }
    } catch (err: any) {
      errors.push(`Item #${idx + 1}: ${err?.message || 'Malformed workflow definition'}`);
    }
  }

  return {
    valid: items.some((i) => i.isValid) && items.length > 0,
    format,
    schemaVersion: declaredVersion,
    compatible: (SUPPORTED_SCHEMA_VERSIONS as readonly string[]).includes(declaredVersion),
    items,
    hasCollisions,
    folderCount,
    errors,
  };
}
