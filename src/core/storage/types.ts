import { Workflow, WorkflowFolder } from '../workflow/schema';

export interface StorageStats {
  usedBytes: number;
  workflowCount: number;
  quotaEstimate: string;
  backendName: string;
  available: boolean;
  error?: string;
}

export type ImportCollisionStrategy = 'copy' | 'overwrite';

export interface ImportResult {
  success: boolean;
  imported: Workflow[];
  errors: string[];
  message: string;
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
  importWorkflowJson(
    jsonString: string,
    strategy?: ImportCollisionStrategy
  ): Promise<ImportResult>;

  // Storage Stats & Quota
  getStorageStats(): Promise<StorageStats>;

  // Folder Organization
  listFolders(): Promise<WorkflowFolder[]>;
  createFolder(name: string, color?: string): Promise<WorkflowFolder>;
  deleteFolder(folderId: string): Promise<void>;
  renameFolder(folderId: string, name: string): Promise<void>;
  assignWorkflowToFolder(workflowId: string, folderId: string | null): Promise<void>;
}
