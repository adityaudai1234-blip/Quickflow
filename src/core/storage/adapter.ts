import {
  IWorkflowStorage,
  StorageStats,
  ImportCollisionStrategy,
  ImportResult,
} from './types';
import {
  Workflow,
  WorkflowFolder,
  SCHEMA_VERSION,
} from '../workflow/schema';
import { SAMPLE_WORKFLOW } from '../workflow/sampleWorkflow';
import { browserAdapter } from '../browser/adapter';
import { validateWorkflow } from '../workflow/validation';

const STORAGE_KEY_PREFIX = 'quickflow:workflows:';
const ACTIVE_WORKFLOW_KEY = 'quickflow:active_workflow_id';
const FOLDERS_KEY = 'quickflow:folders';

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
 * Migration helper to ensure workflow definitions match current schema
 */
export function migrateWorkflow(wf: any): Workflow {
  if (!wf || typeof wf !== 'object') {
    throw new Error('Invalid workflow object');
  }

  const migrated: Workflow = {
    id: wf.id || `wf_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    name: wf.name || 'Untitled Workflow',
    description: wf.description || '',
    schemaVersion: SCHEMA_VERSION,
    folderId: wf.folderId || null,
    tags: Array.isArray(wf.tags) ? wf.tags : [],
    createdAt: typeof wf.createdAt === 'number' ? wf.createdAt : Date.now(),
    updatedAt: typeof wf.updatedAt === 'number' ? wf.updatedAt : Date.now(),
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: wf.metadata?.targetBrowser || 'universal',
      author: wf.metadata?.author || 'QuickFlow User',
      tags: Array.isArray(wf.metadata?.tags) ? wf.metadata.tags : [],
      isTemplate: Boolean(wf.metadata?.isTemplate),
    },
    nodes: Array.isArray(wf.nodes) ? wf.nodes : [],
    edges: Array.isArray(wf.edges) ? wf.edges : [],
    viewport: wf.viewport || { x: 0, y: 0, zoom: 1 },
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
   * Export single workflow as formatted JSON
   */
  exportWorkflowJson(workflow: Workflow): string {
    const exportPayload = {
      quickflow_version: SCHEMA_VERSION,
      type: 'single_workflow',
      exportedAt: new Date().toISOString(),
      workflow,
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
      workflows: selected,
    };

    return JSON.stringify(bundle, null, 2);
  }

  /**
   * Import workflow or batch bundle from JSON string with validation
   */
  async importWorkflowJson(
    jsonString: string,
    strategy: ImportCollisionStrategy = 'copy'
  ): Promise<ImportResult> {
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

    const importedWorkflows: Workflow[] = [];
    const errors: string[] = [];

    // Determine if batch backup bundle or single workflow
    let candidateList: any[] = [];
    if (parsed.quickflow_backup && Array.isArray(parsed.workflows)) {
      candidateList = parsed.workflows;
      // Also import folders if included
      if (Array.isArray(parsed.folders)) {
        const existingFolders = await this.listFolders();
        for (const f of parsed.folders) {
          if (!existingFolders.some((ef) => ef.id === f.id)) {
            existingFolders.push(f);
          }
        }
        await this.storage.set({ [FOLDERS_KEY]: existingFolders });
      }
    } else if (parsed.type === 'single_workflow' && parsed.workflow) {
      candidateList = [parsed.workflow];
    } else if (parsed.nodes && parsed.name) {
      // Direct workflow object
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

    const existingWorkflows = await this.listWorkflows();
    const existingIds = new Set(existingWorkflows.map((w) => w.id));
    const existingNames = new Set(existingWorkflows.map((w) => w.name.toLowerCase()));

    for (const [idx, item] of candidateList.entries()) {
      try {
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
}

export const workflowStorage = new WorkflowStorageAdapter();
