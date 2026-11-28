import { IBrowserStorageArea } from '../browser/types';
import { NodeBreakpoint } from './types';

export const BREAKPOINTS_STORAGE_KEY = 'quickflow:debug:breakpoints';

export type WorkflowBreakpointMap = Record<string, Record<string, NodeBreakpoint>>;

/**
 * Manages node breakpoints separately from core workflow schema & business logic.
 */
export class BreakpointManager {
  private breakpointsByWorkflow: WorkflowBreakpointMap = {};
  private skipOnceByExecution = new Map<string, boolean>();

  constructor(private readonly storage?: IBrowserStorageArea) {}

  async loadFromStorage(): Promise<WorkflowBreakpointMap> {
    if (!this.storage) return this.getAllBreakpoints();
    try {
      const data = await this.storage.get<WorkflowBreakpointMap>(BREAKPOINTS_STORAGE_KEY);
      const stored = data[BREAKPOINTS_STORAGE_KEY];
      if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
        this.breakpointsByWorkflow = stored;
      }
    } catch {
      // Ignore transient storage errors
    }
    return this.getAllBreakpoints();
  }

  private async persist(): Promise<void> {
    if (!this.storage) return;
    try {
      await this.storage.set({ [BREAKPOINTS_STORAGE_KEY]: this.breakpointsByWorkflow });
    } catch {
      // Non-fatal
    }
  }

  getAllBreakpoints(): WorkflowBreakpointMap {
    const copy: WorkflowBreakpointMap = {};
    for (const [wfId, map] of Object.entries(this.breakpointsByWorkflow)) {
      copy[wfId] = { ...map };
    }
    return copy;
  }

  getBreakpointsForWorkflow(workflowId: string): NodeBreakpoint[] {
    const map = this.breakpointsByWorkflow[workflowId] || {};
    return Object.values(map);
  }

  getBreakpointMapForWorkflow(workflowId: string): Record<string, NodeBreakpoint> {
    return { ...(this.breakpointsByWorkflow[workflowId] || {}) };
  }

  getBreakpoint(workflowId: string, nodeId: string): NodeBreakpoint | null {
    return this.breakpointsByWorkflow[workflowId]?.[nodeId] ?? null;
  }

  isBreakpointActive(workflowId: string, nodeId: string): boolean {
    const bp = this.getBreakpoint(workflowId, nodeId);
    return Boolean(bp && bp.enabled);
  }

  async addBreakpoint(
    workflowId: string,
    nodeId: string,
    label?: string
  ): Promise<NodeBreakpoint> {
    if (!this.breakpointsByWorkflow[workflowId]) {
      this.breakpointsByWorkflow[workflowId] = {};
    }
    const existing = this.breakpointsByWorkflow[workflowId][nodeId];
    const bp: NodeBreakpoint = {
      nodeId,
      enabled: true,
      createdAt: existing?.createdAt ?? Date.now(),
      label: label ?? existing?.label,
    };
    this.breakpointsByWorkflow[workflowId][nodeId] = bp;
    await this.persist();
    return bp;
  }

  async removeBreakpoint(workflowId: string, nodeId: string): Promise<void> {
    if (!this.breakpointsByWorkflow[workflowId]) return;
    delete this.breakpointsByWorkflow[workflowId][nodeId];
    await this.persist();
  }

  async toggleBreakpoint(
    workflowId: string,
    nodeId: string,
    label?: string
  ): Promise<NodeBreakpoint | null> {
    const existing = this.getBreakpoint(workflowId, nodeId);
    if (existing) {
      await this.removeBreakpoint(workflowId, nodeId);
      return null;
    }
    return await this.addBreakpoint(workflowId, nodeId, label);
  }

  async setBreakpointEnabled(
    workflowId: string,
    nodeId: string,
    enabled: boolean
  ): Promise<NodeBreakpoint | null> {
    const existing = this.getBreakpoint(workflowId, nodeId);
    if (!existing) return null;
    const updated: NodeBreakpoint = { ...existing, enabled };
    this.breakpointsByWorkflow[workflowId][nodeId] = updated;
    await this.persist();
    return updated;
  }

  async clearWorkflowBreakpoints(workflowId: string): Promise<void> {
    delete this.breakpointsByWorkflow[workflowId];
    await this.persist();
  }

  setSkipBreakpointsForExecution(executionId: string, skip: boolean): void {
    if (skip) {
      this.skipOnceByExecution.set(executionId, true);
    } else {
      this.skipOnceByExecution.delete(executionId);
    }
  }

  shouldSkipBreakpointsForExecution(executionId: string): boolean {
    return Boolean(this.skipOnceByExecution.get(executionId));
  }

  clearExecutionSkipFlag(executionId: string): void {
    this.skipOnceByExecution.delete(executionId);
  }
}
