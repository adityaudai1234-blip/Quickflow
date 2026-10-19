import { Workflow } from '../workflow/schema';

export interface IWorkflowStorage {
  getWorkflow(id: string): Promise<Workflow | null>;
  saveWorkflow(workflow: Workflow): Promise<void>;
  listWorkflows(): Promise<Workflow[]>;
  deleteWorkflow(id: string): Promise<void>;
  exportWorkflowJson(workflow: Workflow): string;
  importWorkflowJson(jsonString: string): Workflow;
}
