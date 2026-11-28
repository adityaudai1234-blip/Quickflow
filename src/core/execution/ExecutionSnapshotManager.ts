import { IBrowserStorageArea } from '../browser/types';
import {
  DEFAULT_RETENTION_SETTINGS,
  SNAPSHOT_SCHEMA_VERSION,
  VariableEntry,
  VersionedExecutionSnapshot,
} from './types';

export const VERSIONED_SNAPSHOTS_STORAGE_KEY = 'quickflow:recovery:snapshots';
const MAX_SNAPSHOT_BYTES = 512 * 1024; // 512 KB integrity cap per snapshot

export function sanitizeVariablesForPersistence(
  variables: Record<string, unknown>,
  variableEntries: Record<string, VariableEntry>
): {
  variables: Record<string, unknown>;
  variableEntries: Record<string, VariableEntry>;
} {
  const safeVars: Record<string, unknown> = {};
  const safeEntries: Record<string, VariableEntry> = {};

  for (const [key, entry] of Object.entries(variableEntries)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (entry.sensitive) {
      safeVars[key] = '[REDACTED]';
      safeEntries[key] = { ...entry, value: '[REDACTED]' };
    } else {
      safeVars[key] = entry.value;
      safeEntries[key] = { ...entry };
    }
  }

  for (const [key, val] of Object.entries(variables)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!(key in safeVars)) {
      safeVars[key] = val;
    }
  }

  return { variables: safeVars, variableEntries: safeEntries };
}

export function validateVersionedSnapshot(raw: unknown): raw is VersionedExecutionSnapshot {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const candidate = raw as Record<string, unknown>;

  if (
    Object.prototype.hasOwnProperty.call(candidate, '__proto__') ||
    Object.prototype.hasOwnProperty.call(candidate, 'constructor')
  ) {
    return false;
  }

  if (candidate.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) return false;
  if (typeof candidate.snapshotId !== 'string' || !candidate.snapshotId) return false;
  if (typeof candidate.executionId !== 'string' || !candidate.executionId) return false;
  if (typeof candidate.workflowId !== 'string' || !candidate.workflowId) return false;
  if (typeof candidate.workflowName !== 'string') return false;
  if (typeof candidate.savedAt !== 'number' || !Number.isFinite(candidate.savedAt)) return false;
  if (typeof candidate.status !== 'string') return false;
  if (!Array.isArray(candidate.completedNodeIds)) return false;
  if (!Array.isArray(candidate.loopStack)) return false;
  if (!candidate.nodeStates || typeof candidate.nodeStates !== 'object') return false;

  try {
    const serialized = JSON.stringify(candidate);
    if (serialized.length > MAX_SNAPSHOT_BYTES) return false;
  } catch {
    return false;
  }

  return true;
}

/**
 * Persists bounded, validated, versioned execution snapshots at safe checkpoints
 * without storing sensitive variables.
 */
export class ExecutionSnapshotManager {
  private maxSnapshots: number;

  constructor(
    private readonly storage?: IBrowserStorageArea,
    maxSnapshots = DEFAULT_RETENTION_SETTINGS.maxSnapshots
  ) {
    this.maxSnapshots = Math.max(1, maxSnapshots);
  }

  setMaxSnapshots(limit: number): void {
    this.maxSnapshots = Math.max(1, limit);
  }

  async saveSnapshot(snapshot: VersionedExecutionSnapshot): Promise<boolean> {
    if (!this.storage) return false;

    const sanitized = sanitizeVariablesForPersistence(
      snapshot.variables || {},
      snapshot.variableEntries || {}
    );

    const payload: VersionedExecutionSnapshot = {
      ...snapshot,
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      variables: sanitized.variables,
      variableEntries: sanitized.variableEntries,
      savedAt: Date.now(),
    };

    if (!validateVersionedSnapshot(payload)) {
      return false;
    }

    try {
      const existing = await this.listSnapshots();
      const filtered = existing.filter((s) => s.executionId !== payload.executionId);
      const updated = [payload, ...filtered].slice(0, this.maxSnapshots);
      await this.storage.set({ [VERSIONED_SNAPSHOTS_STORAGE_KEY]: updated });
      return true;
    } catch {
      return false;
    }
  }

  async listSnapshots(): Promise<VersionedExecutionSnapshot[]> {
    if (!this.storage) return [];
    try {
      const data = await this.storage.get<unknown[]>(VERSIONED_SNAPSHOTS_STORAGE_KEY);
      const rawList = data[VERSIONED_SNAPSHOTS_STORAGE_KEY];
      if (!Array.isArray(rawList)) return [];
      return rawList
        .filter((item): item is VersionedExecutionSnapshot => validateVersionedSnapshot(item))
        .sort((a, b) => b.savedAt - a.savedAt);
    } catch {
      return [];
    }
  }

  async getLatestSnapshot(executionId?: string): Promise<VersionedExecutionSnapshot | null> {
    const list = await this.listSnapshots();
    if (executionId) {
      return list.find((s) => s.executionId === executionId) ?? null;
    }
    return list[0] ?? null;
  }

  async removeSnapshot(executionId: string): Promise<void> {
    if (!this.storage) return;
    try {
      const list = await this.listSnapshots();
      const remaining = list.filter((s) => s.executionId !== executionId);
      await this.storage.set({ [VERSIONED_SNAPSHOTS_STORAGE_KEY]: remaining });
    } catch {
      // Non-fatal
    }
  }

  async clearAllSnapshots(): Promise<void> {
    if (!this.storage) return;
    try {
      await this.storage.set({ [VERSIONED_SNAPSHOTS_STORAGE_KEY]: [] });
    } catch {
      // Non-fatal
    }
  }
}
