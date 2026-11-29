import { Workflow, WorkflowFolder, WorkflowTag } from '../workflow/schema';

export interface StorageStats {
  usedBytes: number;
  workflowCount: number;
  quotaEstimate: string;
  backendName: string;
  available: boolean;
  error?: string;
}

export type ImportCollisionStrategy = 'copy' | 'overwrite';

export type WorkflowSortOption =
  | 'updated_desc'
  | 'updated_asc'
  | 'created_desc'
  | 'name_asc'
  | 'name_desc'
  | 'most_executed'
  | 'last_executed'
  | 'nodes_desc'
  | 'nodes_asc';

export interface ImportResult {
  success: boolean;
  imported: Workflow[];
  errors: string[];
  message: string;
}

export type ImportDetectedFormat =
  | 'single_workflow'
  | 'workflow_package'
  | 'workflow_template'
  | 'invalid';

export interface ImportPreviewItem {
  index: number;
  id: string;
  name: string;
  description: string;
  nodeCount: number;
  edgeCount: number;
  schemaVersion: string;
  compatible: boolean;
  compatibilityNote?: string;
  requiredPermissions: string[];
  nodeTypes: string[];
  isValid: boolean;
  validationErrors: string[];
  validationWarnings: string[];
  collisionWith?: {
    id: string;
    name: string;
  } | null;
}

export interface ImportPreviewResult {
  valid: boolean;
  format: ImportDetectedFormat;
  schemaVersion: string;
  compatible: boolean;
  items: ImportPreviewItem[];
  hasCollisions: boolean;
  folderCount: number;
  errors: string[];
}

export interface IWorkflowStorage {
  // Workflow CRUD
  getWorkflow(id: string): Promise<Workflow | null>;
  saveWorkflow(workflow: Workflow): Promise<void>;
  listWorkflows(): Promise<Workflow[]>;
  deleteWorkflow(id: string): Promise<void>;
  duplicateWorkflow(id: string, customName?: string): Promise<Workflow>;

  // Active workflow state
  getActiveWorkflowId(): Promise<string>;
  setActiveWorkflowId(id: string): Promise<void>;

  // Export / Import
  exportWorkflowJson(workflow: Workflow): string;
  exportBatchJson(workflowIds: string[]): Promise<string>;
  exportFolderJson(folderId: string): Promise<string>;
  importWorkflowJson(
    jsonString: string,
    strategy?: ImportCollisionStrategy
  ): Promise<ImportResult>;
  analyzeImportJson(jsonString: string): Promise<ImportPreviewResult>;

  // Storage Stats & Quota
  getStorageStats(): Promise<StorageStats>;

  // Folder Organization
  listFolders(): Promise<WorkflowFolder[]>;
  createFolder(name: string, color?: string): Promise<WorkflowFolder>;
  deleteFolder(folderId: string): Promise<void>;
  renameFolder(folderId: string, name: string): Promise<void>;
  assignWorkflowToFolder(workflowId: string, folderId: string | null): Promise<void>;

  // Phase 8: Tags, Favorites, Bulk Actions & Execution Stats
  listTags(): Promise<WorkflowTag[]>;
  createTag(name: string, color?: string): Promise<WorkflowTag>;
  renameTag(oldName: string, newName: string): Promise<void>;
  deleteTag(name: string): Promise<void>;
  assignTagsToWorkflow(workflowId: string, tags: string[]): Promise<void>;
  toggleFavorite(workflowId: string): Promise<boolean>;
  bulkMoveToFolder(workflowIds: string[], folderId: string | null): Promise<void>;
  bulkUpdateTags(workflowIds: string[], addTags: string[], removeTags?: string[]): Promise<void>;
  bulkDeleteWorkflows(workflowIds: string[]): Promise<number>;
  recordWorkflowExecution(
    workflowId: string,
    status: 'completed' | 'failed' | 'cancelled',
    executedAt?: number
  ): Promise<void>;
}
