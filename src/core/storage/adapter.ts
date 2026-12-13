import {
  IWorkflowStorage,
  StorageStats,
  ImportCollisionStrategy,
  ImportPreviewResult,
  ImportResult,
} from './types';
import {
  Workflow,
  WorkflowFolder,
  WorkflowTag,
  SCHEMA_VERSION,
} from '../workflow/schema';
import { SAMPLE_WORKFLOW } from '../workflow/sampleWorkflow';
import { browserAdapter } from '../browser/adapter';
import { validateWorkflow } from '../workflow/validation';
import {
  hasPrototypePollutionKeys,
  inspectImportJson,
  MAX_IMPORT_EDGES_PER_WORKFLOW,
  MAX_IMPORT_JSON_BYTES,
  MAX_IMPORT_NODES_PER_WORKFLOW,
  MAX_IMPORT_WORKFLOWS,
  sanitizeWorkflowForExport,
} from './exportImport';

const STORAGE_KEY_PREFIX = 'quickflow:workflows:';
const ACTIVE_WORKFLOW_KEY = 'quickflow:active_workflow_id';
const FOLDERS_KEY = 'quickflow:folders';
const TAGS_KEY = 'quickflow:tags';

/**
 * Default starter folders
 */
const DEFAULT_FOLDERS: WorkflowFolder[] = [
  {
    id: 'folder_general',
    name: 'General',
    color: '#6366f1',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: 'folder_scraping',
    name: 'Web Scraping',
    color: '#06b6d4',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
  {
    id: 'folder_testing',
    name: 'QA & Testing',
    color: '#10b981',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

/**
 * Migration helper to ensure workflow definitions match current schema (e.g. v1.0.0 -> v1.1.0)
 * and remain resilient to malformed or partially corrupted stored records.
 */
export function migrateWorkflow(wf: any): Workflow {
  if (!wf || typeof wf !== 'object' || Array.isArray(wf) || hasPrototypePollutionKeys(wf)) {
    throw new Error('Invalid workflow object');
  }

  const migratedTags = Array.isArray(wf.tags)
    ? wf.tags
        .filter((t: unknown) => typeof t === 'string' && t.trim().length > 0)
        .slice(0, 50)
        .map((t: string) => t.trim().slice(0, 64))
    : Array.isArray(wf.metadata?.tags)
    ? wf.metadata.tags
        .filter((t: unknown) => typeof t === 'string' && t.trim().length > 0)
        .slice(0, 50)
        .map((t: string) => t.trim().slice(0, 64))
    : [];

  const rawName = typeof wf.name === 'string' ? wf.name.trim() : '';
  const safeName = rawName ? rawName.slice(0, 200) : 'Untitled Workflow';
  const safeDesc = typeof wf.description === 'string' ? wf.description.slice(0, 2000) : '';
  const safeAuthor =
    typeof wf.metadata?.author === 'string' && wf.metadata.author.trim()
      ? wf.metadata.author.trim().slice(0, 120)
      : 'QuickFlow User';

  const safeNodes = Array.isArray(wf.nodes)
    ? wf.nodes
        .filter(
          (n: any) =>
            n &&
            typeof n === 'object' &&
            !hasPrototypePollutionKeys(n) &&
            typeof n.id === 'string' &&
            n.id.trim().length > 0 &&
            n.data &&
            typeof n.data === 'object'
        )
        .map((n: any, idx: number) => {
          const safeNodeType =
            typeof n.data.nodeType === 'string' && n.data.nodeType.trim()
              ? n.data.nodeType
              : 'trigger';
          return {
            ...n,
            type: typeof n.type === 'string' && n.type ? n.type : 'quickflowNode',
            position: {
              x: typeof n.position?.x === 'number' && Number.isFinite(n.position.x) ? n.position.x : idx * 40,
              y: typeof n.position?.y === 'number' && Number.isFinite(n.position.y) ? n.position.y : idx * 40,
            },
            data: {
              ...n.data,
              ...(typeof n.data.nodeType === 'string' ? {} : { nodeType: safeNodeType }),
              label: typeof n.data.label === 'string' && n.data.label.trim() ? n.data.label : safeNodeType,
              config:
                n.data.config && typeof n.data.config === 'object' && !Array.isArray(n.data.config)
                  ? { ...n.data.config }
                  : {},
            },
          };
        })
    : [];

  const nodeIdSet = new Set(safeNodes.map((n: any) => n.id));
  const safeEdges = Array.isArray(wf.edges)
    ? wf.edges
        .filter(
          (e: any) =>
            e &&
            typeof e === 'object' &&
            typeof e.source === 'string' &&
            typeof e.target === 'string' &&
            nodeIdSet.has(e.source) &&
            nodeIdSet.has(e.target)
        )
        .map((e: any, idx: number) => ({
          ...e,
          id: typeof e.id === 'string' && e.id ? e.id : `edge_mig_${idx + 1}`,
        }))
    : [];

  const rawViewport = wf.viewport;
  const safeViewport =
    rawViewport &&
    typeof rawViewport === 'object' &&
    typeof rawViewport.x === 'number' &&
    Number.isFinite(rawViewport.x) &&
    typeof rawViewport.y === 'number' &&
    Number.isFinite(rawViewport.y) &&
    typeof rawViewport.zoom === 'number' &&
    Number.isFinite(rawViewport.zoom)
      ? rawViewport
      : { x: 0, y: 0, zoom: 1 };

  const migrated: Workflow = {
    id:
      typeof wf.id === 'string' && wf.id.trim()
        ? wf.id.trim()
        : `wf_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: safeName,
    description: safeDesc,
    schemaVersion: SCHEMA_VERSION,
    folderId: typeof wf.folderId === 'string' && wf.folderId ? wf.folderId : null,
    tags: migratedTags,
    isFavorite: Boolean(wf.isFavorite),
    executionCount: typeof wf.executionCount === 'number' && wf.executionCount >= 0 ? wf.executionCount : 0,
    lastExecutedAt: typeof wf.lastExecutedAt === 'number' ? wf.lastExecutedAt : undefined,
    lastExecutionStatus:
      wf.lastExecutionStatus === 'completed' ||
      wf.lastExecutionStatus === 'failed' ||
      wf.lastExecutionStatus === 'cancelled'
        ? wf.lastExecutionStatus
        : undefined,
    variables: Array.isArray(wf.variables) ? wf.variables : undefined,
    createdAt: typeof wf.createdAt === 'number' ? wf.createdAt : Date.now(),
    updatedAt: typeof wf.updatedAt === 'number' ? wf.updatedAt : Date.now(),
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: wf.metadata?.targetBrowser || 'universal',
      author: safeAuthor,
      tags: Array.isArray(wf.metadata?.tags)
        ? wf.metadata.tags
            .filter((t: unknown) => typeof t === 'string' && t.trim().length > 0)
            .slice(0, 50)
            .map((t: string) => t.trim().slice(0, 64))
        : migratedTags,
      isTemplate: Boolean(wf.metadata?.isTemplate),
    },
    nodes: safeNodes,
    edges: safeEdges,
    viewport: safeViewport,
  };

  return migrated;
}

/**
 * Concrete storage implementation supporting local development,
 * Chrome Manifest V3 storage, and Firefox WebExtension storage.
 */
export class WorkflowStorageAdapter implements IWorkflowStorage {
  private storage = browserAdapter.storage.local;

  /**
   * Fetch a single workflow by ID
   */
  async getWorkflow(id: string): Promise<Workflow | null> {
    try {
      const data = await this.storage.get<Workflow>(`${STORAGE_KEY_PREFIX}${id}`);
      const raw = data[`${STORAGE_KEY_PREFIX}${id}`];
      if (!raw) return null;
      return migrateWorkflow(raw);
    } catch (err) {
      console.error(`Error retrieving workflow ${id}:`, err);
      return null;
    }
  }

  /**
   * Save or update a workflow
   */
  async saveWorkflow(workflow: Workflow): Promise<void> {
    const updated: Workflow = {
      ...workflow,
      updatedAt: Date.now(),
      schemaVersion: SCHEMA_VERSION,
      metadata: {
        ...workflow.metadata,
        schemaVersion: SCHEMA_VERSION,
      },
    };

    try {
      await this.storage.set({
        [`${STORAGE_KEY_PREFIX}${workflow.id}`]: updated,
        [ACTIVE_WORKFLOW_KEY]: workflow.id,
      });
    } catch (err: any) {
      if (
        err?.code === 'QUOTA_EXCEEDED' ||
        err?.name === 'QuotaExceededError' ||
        String(err?.message || '').toLowerCase().includes('quota')
      ) {
        throw new Error('Storage limit reached! Please export and delete older workflows.');
      }
      if (err?.code === 'API_UNAVAILABLE') {
        throw new Error('Extension storage API is unavailable. Check the "storage" permission.');
      }
      throw err;
    }
  }

  /**
   * List all stored workflows sorted by updatedAt descending
   */
  async listWorkflows(): Promise<Workflow[]> {
    try {
      const all = await this.storage.get<Workflow>(null);
      const list: Workflow[] = [];

      for (const [key, val] of Object.entries(all)) {
        if (key.startsWith(STORAGE_KEY_PREFIX) && val && typeof val === 'object') {
          try {
            list.push(migrateWorkflow(val));
          } catch {
            // Ignore malformed item
          }
        }
      }

      if (list.length === 0) {
        // Seed initial sample workflow
        await this.saveWorkflow(SAMPLE_WORKFLOW);
        return [SAMPLE_WORKFLOW];
      }

      return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    } catch (err) {
      console.error('Error listing workflows:', err);
      return [SAMPLE_WORKFLOW];
    }
  }

  /**
   * Permanently delete a workflow
   */
  async deleteWorkflow(id: string): Promise<void> {
    await this.storage.remove(`${STORAGE_KEY_PREFIX}${id}`);
    
    // If the deleted workflow was active, reset active workflow key
    const activeId = await this.getActiveWorkflowId();
    if (activeId === id) {
      const remaining = await this.listWorkflows();
      if (remaining.length > 0) {
        await this.setActiveWorkflowId(remaining[0].id);
      }
    }
  }

  /**
   * Duplicate a workflow with fresh ID and updated timestamps
   */
  async duplicateWorkflow(id: string, customName?: string): Promise<Workflow> {
    const original = await this.getWorkflow(id);
    if (!original) {
      throw new Error(`Workflow with ID ${id} not found.`);
    }

    const timestamp = Date.now();
    const newId = `wf_${timestamp}_${Math.random().toString(36).substring(2, 6)}`;
    const newName = customName || `${original.name} (Copy)`;

    // Map old node IDs to new IDs to maintain connections
    const nodeIdMap = new Map<string, string>();
    const newNodes = original.nodes.map((node, index) => {
      const freshNodeId = `node_${timestamp}_${index + 1}`;
      nodeIdMap.set(node.id, freshNodeId);
      return {
        ...node,
        id: freshNodeId,
        selected: false,
        position: {
          x: node.position.x + 30,
          y: node.position.y + 30,
        },
      };
    });

    const newEdges = original.edges.map((edge, index) => ({
      ...edge,
      id: `edge_${timestamp}_${index + 1}`,
      source: nodeIdMap.get(edge.source) || edge.source,
      target: nodeIdMap.get(edge.target) || edge.target,
      selected: false,
    }));

    const duplicated: Workflow = {
      ...original,
      id: newId,
      name: newName,
      executionCount: 0,
      lastExecutedAt: undefined,
      lastExecutionStatus: undefined,
      createdAt: timestamp,
      updatedAt: timestamp,
      nodes: newNodes,
      edges: newEdges,
    };

    await this.saveWorkflow(duplicated);
    return duplicated;
  }

  /**
   * Get active workflow ID
   */
  async getActiveWorkflowId(): Promise<string> {
    try {
      const data = await this.storage.get<string>(ACTIVE_WORKFLOW_KEY);
      return data[ACTIVE_WORKFLOW_KEY] || SAMPLE_WORKFLOW.id;
    } catch {
      return SAMPLE_WORKFLOW.id;
    }
  }

  /**
   * Set active workflow ID
   */
  async setActiveWorkflowId(id: string): Promise<void> {
    await this.storage.set({ [ACTIVE_WORKFLOW_KEY]: id });
  }

  /**
   * Export single workflow as formatted JSON (stripping sensitive variable values & UI selection state)
   */
  exportWorkflowJson(workflow: Workflow): string {
    const clean = sanitizeWorkflowForExport(workflow);
    const exportPayload = {
      quickflow_version: SCHEMA_VERSION,
      type: 'single_workflow',
      exportedAt: new Date().toISOString(),
      workflow: clean,
    };
    return JSON.stringify(exportPayload, null, 2);
  }

  /**
   * Export multiple or all workflows as a backup JSON bundle
   */
  async exportBatchJson(workflowIds: string[]): Promise<string> {
    const all = await this.listWorkflows();
    const selected =
      workflowIds.length === 0
        ? all
        : all.filter((wf) => workflowIds.includes(wf.id));

    const folders = await this.listFolders();

    const bundle = {
      quickflow_backup: true,
      schema_version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      count: selected.length,
      folders,
      workflows: selected.map((wf) => sanitizeWorkflowForExport(wf)),
    };

    return JSON.stringify(bundle, null, 2);
  }

  /**
   * Export all workflows inside a specific folder as a package bundle
   */
  async exportFolderJson(folderId: string): Promise<string> {
    const all = await this.listWorkflows();
    const folders = await this.listFolders();
    const folder = folders.find((f) => f.id === folderId);
    const matching =
      folderId === 'unfiled'
        ? all.filter((w) => !w.folderId)
        : all.filter((w) => w.folderId === folderId);

    const bundle = {
      quickflow_backup: true,
      schema_version: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      folderName: folder?.name || 'Unfiled',
      count: matching.length,
      folders: folder ? [folder] : [],
      workflows: matching.map((wf) => sanitizeWorkflowForExport(wf)),
    };

    return JSON.stringify(bundle, null, 2);
  }

  /**
   * Pre-import inspection without modifying storage
   */
  async analyzeImportJson(jsonString: string): Promise<ImportPreviewResult> {
    const existing = await this.listWorkflows();
    return inspectImportJson(jsonString, existing, migrateWorkflow);
  }

  /**
   * Import workflow, template, or batch bundle from JSON string with validation
   */
  async importWorkflowJson(
    jsonString: string,
    strategy: ImportCollisionStrategy = 'copy'
  ): Promise<ImportResult> {
    if (!jsonString || jsonString.length > MAX_IMPORT_JSON_BYTES) {
      const msg = !jsonString
        ? 'Input JSON is empty.'
        : `Import file exceeds maximum allowed size (${Math.round(MAX_IMPORT_JSON_BYTES / (1024 * 1024))} MB).`;
      return {
        success: false,
        imported: [],
        errors: [msg],
        message: msg,
      };
    }

    let parsed: any;
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      return {
        success: false,
        imported: [],
        errors: ['Invalid JSON format: Could not parse input.'],
        message: 'Invalid JSON file.',
      };
    }

    if (!parsed || typeof parsed !== 'object' || hasPrototypePollutionKeys(parsed)) {
      return {
        success: false,
        imported: [],
        errors: ['Security check failed: JSON structure is invalid or contains disallowed keys.'],
        message: 'Import rejected for safety reasons.',
      };
    }

    const importedWorkflows: Workflow[] = [];
    const errors: string[] = [];

    // Determine if batch backup bundle, template, or single workflow
    let candidateList: any[] = [];
    if (parsed.quickflow_backup && Array.isArray(parsed.workflows)) {
      candidateList = parsed.workflows;
      if (candidateList.length <= MAX_IMPORT_WORKFLOWS && Array.isArray(parsed.folders)) {
        const existingFolders = await this.listFolders();
        for (const f of parsed.folders) {
          if (f && typeof f.id === 'string' && f.id.trim() && !existingFolders.some((ef) => ef.id === f.id)) {
            existingFolders.push({
              ...f,
              name: typeof f.name === 'string' ? f.name.trim().slice(0, 100) || 'Folder' : 'Folder',
            });
          }
        }
        await this.storage.set({ [FOLDERS_KEY]: existingFolders });
      }
    } else if (parsed.type === 'workflow_template' && parsed.template?.workflowData) {
      candidateList = [
        {
          name: parsed.template.name || 'Imported Template Workflow',
          description: parsed.template.description || '',
          tags: Array.isArray(parsed.template.tags) ? parsed.template.tags : [],
          schemaVersion: parsed.template.schemaVersion || SCHEMA_VERSION,
          ...parsed.template.workflowData,
          metadata: {
            ...(parsed.template.workflowData.metadata || {}),
            isTemplate: false,
          },
        },
      ];
    } else if (parsed.type === 'single_workflow' && parsed.workflow) {
      candidateList = [parsed.workflow];
    } else if (parsed.nodes && parsed.name) {
      candidateList = [parsed];
    } else if (Array.isArray(parsed)) {
      candidateList = parsed;
    } else {
      return {
        success: false,
        imported: [],
        errors: ['Unrecognized QuickFlow JSON format.'],
        message: 'File does not match QuickFlow workflow schema.',
      };
    }

    if (candidateList.length > MAX_IMPORT_WORKFLOWS) {
      const msg = `Import bundle contains ${candidateList.length} workflows, exceeding the maximum limit of ${MAX_IMPORT_WORKFLOWS}.`;
      return {
        success: false,
        imported: [],
        errors: [msg],
        message: msg,
      };
    }

    const existingWorkflows = await this.listWorkflows();
    const existingIds = new Set(existingWorkflows.map((w) => w.id));
    const existingNames = new Set(existingWorkflows.map((w) => w.name.toLowerCase()));

    for (const [idx, item] of candidateList.entries()) {
      try {
        if (Array.isArray(item?.nodes) && item.nodes.length > MAX_IMPORT_NODES_PER_WORKFLOW) {
          errors.push(`Item #${idx + 1}: Exceeds max ${MAX_IMPORT_NODES_PER_WORKFLOW} nodes per workflow.`);
          continue;
        }
        if (Array.isArray(item?.edges) && item.edges.length > MAX_IMPORT_EDGES_PER_WORKFLOW) {
          errors.push(`Item #${idx + 1}: Exceeds max ${MAX_IMPORT_EDGES_PER_WORKFLOW} edges per workflow.`);
          continue;
        }

        const migrated = migrateWorkflow(item);
        const validation = validateWorkflow(migrated);

        if (!validation.isValid) {
          const reasons = validation.errors.map((e) => e.message).join(', ');
          errors.push(`Item #${idx + 1} (${migrated.name}): ${reasons}`);
          continue;
        }

        let finalWf: Workflow = migrated;

        if (strategy === 'copy' || existingIds.has(migrated.id)) {
          const hasNameCollision = existingNames.has(migrated.name.toLowerCase());
          finalWf = {
            ...migrated,
            id: `wf_imp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            name: hasNameCollision ? `${migrated.name} (Imported)` : migrated.name,
            updatedAt: Date.now(),
          };
        } else {
          // Overwrite mode: keep ID, update timestamp
          finalWf = {
            ...migrated,
            updatedAt: Date.now(),
          };
        }

        await this.saveWorkflow(finalWf);
        importedWorkflows.push(finalWf);
      } catch (e: any) {
        errors.push(`Item #${idx + 1}: ${e.message || 'Malformed structure'}`);
      }
    }

    const success = importedWorkflows.length > 0;
    const message = success
      ? `Successfully imported ${importedWorkflows.length} workflow${
          importedWorkflows.length === 1 ? '' : 's'
        }${errors.length > 0 ? ` (${errors.length} skipped due to errors)` : ''}.`
      : `Import failed: ${errors.join('; ')}`;

    return {
      success,
      imported: importedWorkflows,
      errors,
      message,
    };
  }

  /**
   * Calculate storage statistics
   */
  async getStorageStats(): Promise<StorageStats> {
    let usedBytes = 0;
    let workflowCount = 0;
    let available = true;
    let storageError: string | undefined;

    try {
      const all = await this.storage.get<any>(null);
      for (const [key, val] of Object.entries(all)) {
        const str = JSON.stringify(val);
        usedBytes += key.length + (str ? str.length * 2 : 0); // utf-16 estimate
        if (key.startsWith(STORAGE_KEY_PREFIX)) {
          workflowCount++;
        }
      }
    } catch (err: any) {
      available = false;
      storageError = err instanceof Error ? err.message : 'Unable to query workflow storage area.';
    }

    const platform = browserAdapter.platform;
    const isExtension = platform === 'chrome-mv3' || platform === 'firefox-webext';
    const quotaEstimate = isExtension
      ? '10 MB (Extension Storage)'
      : '5 MB (Web Storage)';

    return {
      usedBytes,
      workflowCount,
      quotaEstimate,
      backendName: isExtension
        ? platform === 'chrome-mv3'
          ? 'Chrome MV3 Storage Area'
          : 'Firefox WebExt Storage Area'
        : 'Local Development Storage',
      available,
      error: storageError,
    };
  }

  /**
   * Folders API
   */
  async listFolders(): Promise<WorkflowFolder[]> {
    try {
      const data = await this.storage.get<WorkflowFolder[]>(FOLDERS_KEY);
      const stored = data[FOLDERS_KEY];
      if (Array.isArray(stored) && stored.length > 0) {
        return stored;
      }
      // Seed default folders
      await this.storage.set({ [FOLDERS_KEY]: DEFAULT_FOLDERS });
      return DEFAULT_FOLDERS;
    } catch {
      return DEFAULT_FOLDERS;
    }
  }

  async createFolder(name: string, color = '#6366f1'): Promise<WorkflowFolder> {
    const folders = await this.listFolders();
    const newFolder: WorkflowFolder = {
      id: `folder_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: name.trim() || 'Untitled Folder',
      color,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };

    folders.push(newFolder);
    await this.storage.set({ [FOLDERS_KEY]: folders });
    return newFolder;
  }

  async deleteFolder(folderId: string): Promise<void> {
    let folders = await this.listFolders();
    folders = folders.filter((f) => f.id !== folderId);
    await this.storage.set({ [FOLDERS_KEY]: folders });

    // Clear folderId on workflows belonging to this folder
    const workflows = await this.listWorkflows();
    for (const wf of workflows) {
      if (wf.folderId === folderId) {
        await this.saveWorkflow({ ...wf, folderId: null });
      }
    }
  }

  async renameFolder(folderId: string, name: string): Promise<void> {
    const folders = await this.listFolders();
    const target = folders.find((f) => f.id === folderId);
    if (target) {
      target.name = name.trim();
      target.updatedAt = Date.now();
      await this.storage.set({ [FOLDERS_KEY]: folders });
    }
  }

  async assignWorkflowToFolder(workflowId: string, folderId: string | null): Promise<void> {
    const wf = await this.getWorkflow(workflowId);
    if (wf) {
      await this.saveWorkflow({
        ...wf,
        folderId: folderId || null,
      });
    }
  }

  /**
   * Phase 8: Tag Management
   */
  async listTags(): Promise<WorkflowTag[]> {
    try {
      const data = await this.storage.get<WorkflowTag[]>(TAGS_KEY);
      const stored = Array.isArray(data[TAGS_KEY]) ? data[TAGS_KEY] : [];
      // Also merge any ad-hoc tags present on workflows
      const workflows = await this.listWorkflows();
      const map = new Map<string, WorkflowTag>();
      for (const tag of stored) {
        map.set(tag.name.toLowerCase(), tag);
      }
      for (const wf of workflows) {
        for (const t of wf.tags || []) {
          const clean = t.trim();
          if (clean && !map.has(clean.toLowerCase())) {
            map.set(clean.toLowerCase(), {
              id: `tag_${clean.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
              name: clean,
              color: '#6366f1',
              createdAt: wf.createdAt || Date.now(),
            });
          }
        }
      }
      return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
    } catch {
      return [];
    }
  }

  async createTag(name: string, color = '#6366f1'): Promise<WorkflowTag> {
    const clean = name.trim();
    if (!clean) {
      throw new Error('Tag name cannot be empty.');
    }
    const data = await this.storage.get<WorkflowTag[]>(TAGS_KEY);
    const stored = Array.isArray(data[TAGS_KEY]) ? data[TAGS_KEY] : [];
    const existing = stored.find((t) => t.name.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;

    const created: WorkflowTag = {
      id: `tag_${Date.now()}_${Math.random().toString(36).substring(2, 5)}`,
      name: clean,
      color,
      createdAt: Date.now(),
    };
    stored.push(created);
    await this.storage.set({ [TAGS_KEY]: stored });
    return created;
  }

  async renameTag(oldName: string, newName: string): Promise<void> {
    const cleanOld = oldName.trim();
    const cleanNew = newName.trim();
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return;

    const data = await this.storage.get<WorkflowTag[]>(TAGS_KEY);
    const stored = Array.isArray(data[TAGS_KEY]) ? data[TAGS_KEY] : [];
    const updatedTags = stored.map((t) =>
      t.name.toLowerCase() === cleanOld.toLowerCase() ? { ...t, name: cleanNew } : t
    );
    await this.storage.set({ [TAGS_KEY]: updatedTags });

    const workflows = await this.listWorkflows();
    for (const wf of workflows) {
      if ((wf.tags || []).some((t) => t.toLowerCase() === cleanOld.toLowerCase())) {
        const nextTags = Array.from(
          new Set(
            (wf.tags || []).map((t) =>
              t.toLowerCase() === cleanOld.toLowerCase() ? cleanNew : t
            )
          )
        );
        await this.saveWorkflow({
          ...wf,
          tags: nextTags,
          metadata: { ...wf.metadata, tags: nextTags },
        });
      }
    }
  }

  async deleteTag(name: string): Promise<void> {
    const clean = name.trim().toLowerCase();
    const data = await this.storage.get<WorkflowTag[]>(TAGS_KEY);
    const stored = Array.isArray(data[TAGS_KEY]) ? data[TAGS_KEY] : [];
    const filtered = stored.filter((t) => t.name.toLowerCase() !== clean);
    await this.storage.set({ [TAGS_KEY]: filtered });

    const workflows = await this.listWorkflows();
    for (const wf of workflows) {
      if ((wf.tags || []).some((t) => t.toLowerCase() === clean)) {
        const nextTags = (wf.tags || []).filter((t) => t.toLowerCase() !== clean);
        await this.saveWorkflow({
          ...wf,
          tags: nextTags,
          metadata: { ...wf.metadata, tags: nextTags },
        });
      }
    }
  }

  async assignTagsToWorkflow(workflowId: string, tags: string[]): Promise<void> {
    const wf = await this.getWorkflow(workflowId);
    if (!wf) return;
    const cleaned = Array.from(
      new Set(tags.map((t) => t.trim()).filter(Boolean))
    );
    for (const t of cleaned) {
      await this.createTag(t);
    }
    await this.saveWorkflow({
      ...wf,
      tags: cleaned,
      metadata: { ...wf.metadata, tags: cleaned },
    });
  }

  async toggleFavorite(workflowId: string): Promise<boolean> {
    const wf = await this.getWorkflow(workflowId);
    if (!wf) return false;
    const next = !Boolean(wf.isFavorite);
    await this.saveWorkflow({
      ...wf,
      isFavorite: next,
    });
    return next;
  }

  async bulkMoveToFolder(workflowIds: string[], folderId: string | null): Promise<void> {
    for (const id of workflowIds) {
      await this.assignWorkflowToFolder(id, folderId);
    }
  }

  async bulkUpdateTags(
    workflowIds: string[],
    addTags: string[],
    removeTags: string[] = []
  ): Promise<void> {
    const addClean = addTags.map((t) => t.trim()).filter(Boolean);
    const removeSet = new Set(removeTags.map((t) => t.trim().toLowerCase()).filter(Boolean));
    for (const t of addClean) {
      await this.createTag(t);
    }

    for (const id of workflowIds) {
      const wf = await this.getWorkflow(id);
      if (!wf) continue;
      const current = new Set(
        (wf.tags || []).filter((t) => !removeSet.has(t.toLowerCase()))
      );
      for (const t of addClean) current.add(t);
      const nextTags = Array.from(current);
      await this.saveWorkflow({
        ...wf,
        tags: nextTags,
        metadata: { ...wf.metadata, tags: nextTags },
      });
    }
  }

  async bulkDeleteWorkflows(workflowIds: string[]): Promise<number> {
    let deleted = 0;
    for (const id of workflowIds) {
      const existing = await this.getWorkflow(id);
      if (existing) {
        await this.deleteWorkflow(id);
        deleted++;
      }
    }
    return deleted;
  }

  async recordWorkflowExecution(
    workflowId: string,
    status: 'completed' | 'failed' | 'cancelled',
    executedAt = Date.now()
  ): Promise<void> {
    const wf = await this.getWorkflow(workflowId);
    if (!wf) return;
    const updated: Workflow = {
      ...wf,
      executionCount: (wf.executionCount || 0) + 1,
      lastExecutedAt: executedAt,
      lastExecutionStatus: status,
    };
    await this.storage.set({
      [`${STORAGE_KEY_PREFIX}${wf.id}`]: updated,
    });
  }
}

export const workflowStorage = new WorkflowStorageAdapter();
