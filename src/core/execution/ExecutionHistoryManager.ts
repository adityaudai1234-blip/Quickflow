import { IBrowserStorageArea } from '../browser/types';
import { sanitizeVariablesForPersistence } from './ExecutionSnapshotManager';
import {
  DEFAULT_RETENTION_SETTINGS,
  ExecutionHistoryRecord,
  ExecutionSnapshot,
} from './types';

export const EXECUTION_HISTORY_STORAGE_KEY = 'quickflow:history:records';

export interface HistoryQueryFilter {
  workflowId?: string;
  status?: 'all' | 'completed' | 'failed' | 'cancelled';
  search?: string;
  sortOrder?: 'newest' | 'oldest' | 'duration_desc';
}

export function snapshotToHistoryRecord(
  snapshot: ExecutionSnapshot,
  options?: { workflowVersion?: string; retryOfExecutionId?: string }
): ExecutionHistoryRecord {
  const completedAt = snapshot.completedAt ?? Date.now();
  const durationMs = Math.max(0, completedAt - snapshot.startedAt);
  const states = Object.values(snapshot.nodeStates || {});
  const completedSteps = states.filter((s) => s === 'completed').length;
  const failedSteps = states.filter((s) => s === 'failed').length;
  const skippedSteps = states.filter((s) => s === 'skipped').length;

  const status: 'completed' | 'failed' | 'cancelled' =
    snapshot.status === 'completed'
      ? 'completed'
      : snapshot.status === 'cancelled' || snapshot.status === 'cancelling'
      ? 'cancelled'
      : 'failed';

  const sanitizedVars = sanitizeVariablesForPersistence(
    snapshot.variables || {},
    snapshot.variableEntries || {}
  );

  return {
    executionId: snapshot.executionId,
    workflowId: snapshot.workflowId,
    workflowName: snapshot.workflowName,
    workflowVersion: options?.workflowVersion || '1.0.0',
    startedAt: snapshot.startedAt,
    completedAt,
    durationMs,
    status,
    totalSteps: snapshot.totalExecutableNodes,
    completedSteps,
    failedSteps,
    skippedSteps,
    errorSummary: snapshot.error?.message,
    error: snapshot.error ? { ...snapshot.error } : null,
    retryOfExecutionId: options?.retryOfExecutionId,
    nodeRecords: { ...(snapshot.nodeRecords || {}) },
    timelineEvents: [...(snapshot.timelineEvents || [])],
    branchDecisions: { ...(snapshot.branchDecisions || {}) },
    variableSummary: sanitizedVars.variableEntries,
    variableHistory: (snapshot.variableHistory || []).map((entry) =>
      entry.sensitive
        ? { ...entry, previousValue: '[REDACTED]', newValue: '[REDACTED]' }
        : entry
    ),
    logs: [...(snapshot.logs || [])],
  };
}

/**
 * Persists unique execution history records locally with configurable retention
 * limits, filtering, sorting, deletion, and safe variable masking.
 */
export class ExecutionHistoryManager {
  private maxRecords: number;

  constructor(
    private readonly storage?: IBrowserStorageArea,
    maxRecords = DEFAULT_RETENTION_SETTINGS.maxHistoryRecords
  ) {
    this.maxRecords = Math.max(5, maxRecords);
  }

  setMaxRecords(limit: number): void {
    this.maxRecords = Math.max(5, limit);
  }

  async listRecords(filter?: HistoryQueryFilter): Promise<ExecutionHistoryRecord[]> {
    if (!this.storage) return [];
    let records: ExecutionHistoryRecord[] = [];
    try {
      const data = await this.storage.get<unknown[]>(EXECUTION_HISTORY_STORAGE_KEY);
      const raw = data[EXECUTION_HISTORY_STORAGE_KEY];
      if (Array.isArray(raw)) {
        records = raw.filter(
          (item): item is ExecutionHistoryRecord =>
            Boolean(item && typeof item === 'object' && typeof (item as any).executionId === 'string')
        );
      }
    } catch {
      return [];
    }

    if (filter?.workflowId && filter.workflowId !== 'all') {
      records = records.filter((r) => r.workflowId === filter.workflowId);
    }

    if (filter?.status && filter.status !== 'all') {
      records = records.filter((r) => r.status === filter.status);
    }

    if (filter?.search && filter.search.trim()) {
      const q = filter.search.trim().toLowerCase();
      records = records.filter(
        (r) =>
          r.workflowName.toLowerCase().includes(q) ||
          r.executionId.toLowerCase().includes(q) ||
          (r.errorSummary || '').toLowerCase().includes(q)
      );
    }

    const sortOrder = filter?.sortOrder || 'newest';
    records.sort((a, b) => {
      if (sortOrder === 'oldest') return a.startedAt - b.startedAt;
      if (sortOrder === 'duration_desc') return b.durationMs - a.durationMs;
      return b.startedAt - a.startedAt;
    });

    return records;
  }

  async getRecord(executionId: string): Promise<ExecutionHistoryRecord | null> {
    const all = await this.listRecords();
    return all.find((r) => r.executionId === executionId) ?? null;
  }

  async recordExecution(record: ExecutionHistoryRecord): Promise<void> {
    if (!this.storage) return;
    try {
      const existing = await this.listRecords();
      // Never overwrite distinct runs; replace only if exact same executionId
      const withoutSameId = existing.filter((r) => r.executionId !== record.executionId);
      const updated = [record, ...withoutSameId]
        .sort((a, b) => b.startedAt - a.startedAt)
        .slice(0, this.maxRecords);
      await this.storage.set({ [EXECUTION_HISTORY_STORAGE_KEY]: updated });
    } catch {
      // Non-fatal
    }
  }

  async deleteRecord(executionId: string): Promise<boolean> {
    if (!this.storage) return false;
    try {
      const existing = await this.listRecords();
      const filtered = existing.filter((r) => r.executionId !== executionId);
      if (filtered.length === existing.length) return false;
      await this.storage.set({ [EXECUTION_HISTORY_STORAGE_KEY]: filtered });
      return true;
    } catch {
      return false;
    }
  }

  async clearOldRecords(keepCount = 10): Promise<number> {
    if (!this.storage) return 0;
    try {
      const existing = await this.listRecords({ sortOrder: 'newest' });
      const kept = existing.slice(0, Math.max(0, keepCount));
      const removed = existing.length - kept.length;
      await this.storage.set({ [EXECUTION_HISTORY_STORAGE_KEY]: kept });
      return removed;
    } catch {
      return 0;
    }
  }

  async clearAll(): Promise<void> {
    if (!this.storage) return;
    try {
      await this.storage.set({ [EXECUTION_HISTORY_STORAGE_KEY]: [] });
    } catch {
      // Non-fatal
    }
  }
}
