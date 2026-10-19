import { IWorkflowStorage } from './types';
import { Workflow, SCHEMA_VERSION } from '../workflow/schema';
import { SAMPLE_WORKFLOW } from '../workflow/sampleWorkflow';
import { browserAdapter } from '../browser/adapter';
import { validateWorkflow } from '../workflow/validation';

const STORAGE_KEY_PREFIX = 'quickflow:workflows:';
const ACTIVE_WORKFLOW_KEY = 'quickflow:active_workflow_id';

export class WorkflowStorageAdapter implements IWorkflowStorage {
  private storage = browserAdapter.storage.local;

  async getWorkflow(id: string): Promise<Workflow | null> {
    const data = await this.storage.get<Workflow>(`${STORAGE_KEY_PREFIX}${id}`);
    return data[`${STORAGE_KEY_PREFIX}${id}`] || null;
  }

  async saveWorkflow(workflow: Workflow): Promise<void> {
    const updated: Workflow = {
      ...workflow,
      updatedAt: Date.now(),
      metadata: {
        ...workflow.metadata,
        schemaVersion: SCHEMA_VERSION,
      },
    };
    await this.storage.set({
      [`${STORAGE_KEY_PREFIX}${workflow.id}`]: updated,
      [ACTIVE_WORKFLOW_KEY]: workflow.id,
    });
  }

  async listWorkflows(): Promise<Workflow[]> {
    const all = await this.storage.get<Workflow>(null);
    const list: Workflow[] = [];

    for (const [key, val] of Object.entries(all)) {
      if (key.startsWith(STORAGE_KEY_PREFIX) && val && typeof val === 'object') {
        list.push(val as Workflow);
      }
    }

    if (list.length === 0) {
      // Seed initial sample workflow
      await this.saveWorkflow(SAMPLE_WORKFLOW);
      return [SAMPLE_WORKFLOW];
    }

    return list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  }

  async deleteWorkflow(id: string): Promise<void> {
    await this.storage.remove(`${STORAGE_KEY_PREFIX}${id}`);
  }

  async getActiveWorkflowId(): Promise<string> {
    const data = await this.storage.get<string>(ACTIVE_WORKFLOW_KEY);
    return data[ACTIVE_WORKFLOW_KEY] || SAMPLE_WORKFLOW.id;
  }

  async setActiveWorkflowId(id: string): Promise<void> {
    await this.storage.set({ [ACTIVE_WORKFLOW_KEY]: id });
  }

  exportWorkflowJson(workflow: Workflow): string {
    return JSON.stringify(workflow, null, 2);
  }

  importWorkflowJson(jsonString: string): Workflow {
    let parsed: any;
    try {
      parsed = JSON.parse(jsonString);
    } catch {
      throw new Error('Invalid JSON format. Please select a valid QuickFlow workflow JSON file.');
    }

    const validation = validateWorkflow(parsed);
    if (!validation.isValid) {
      const errorMsg = validation.errors.map((e) => e.message).join('; ');
      throw new Error(`Workflow schema validation failed: ${errorMsg}`);
    }

    // Ensure valid unique ID for imported workflow to prevent accidental overwrite
    const imported: Workflow = {
      ...parsed,
      id: `wf_imported_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: parsed.name ? `${parsed.name} (Imported)` : 'Imported Workflow',
      updatedAt: Date.now(),
    };

    return imported;
  }
}

export const workflowStorage = new WorkflowStorageAdapter();
