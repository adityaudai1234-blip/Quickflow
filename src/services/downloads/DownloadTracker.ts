import {
  IBrowserStorageArea,
  NormalizedDownloadDelta,
  NormalizedDownloadItem,
} from '../../core/browser/types';
import {
  DEFAULT_DOWNLOAD_PROGRESS_THROTTLE_MS,
  DOWNLOAD_HISTORY_STORAGE_KEY,
  MAX_DOWNLOAD_HISTORY_ITEMS,
  QuickFlowDownload,
  QuickFlowDownloadStatus,
} from './DownloadTypes';

export function computeDownloadPercentage(
  bytesReceived: number,
  totalBytes: number
): number | undefined {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    return undefined;
  }
  const safeReceived = Math.max(0, bytesReceived);
  return Math.min(100, Math.round((safeReceived / totalBytes) * 1000) / 10);
}

export function mapBrowserStateToQuickFlowStatus(
  itemState: NormalizedDownloadItem['state']
): QuickFlowDownloadStatus {
  if (itemState === 'completed') return 'completed';
  if (itemState === 'cancelled') return 'cancelled';
  if (itemState === 'interrupted') return 'failed';
  return 'in_progress';
}

export class DownloadTracker {
  private readonly records = new Map<string, QuickFlowDownload>();
  private readonly browserIdIndex = new Map<number, string>();
  private readonly lastEmitById = new Map<string, number>();
  private readonly listeners = new Set<(download: QuickFlowDownload) => void>();
  private loaded = false;

  constructor(
    private readonly storage?: IBrowserStorageArea,
    private readonly progressThrottleMs = DEFAULT_DOWNLOAD_PROGRESS_THROTTLE_MS
  ) {}

  async loadFromStorage(): Promise<QuickFlowDownload[]> {
    if (this.loaded || !this.storage) {
      this.loaded = true;
      return this.listAll();
    }
    try {
      const res = await this.storage.get<QuickFlowDownload[]>(DOWNLOAD_HISTORY_STORAGE_KEY);
      const saved = res[DOWNLOAD_HISTORY_STORAGE_KEY];
      if (Array.isArray(saved)) {
        for (const item of saved.slice(0, MAX_DOWNLOAD_HISTORY_ITEMS)) {
          if (item && typeof item.id === 'string') {
            this.records.set(item.id, item);
            if (typeof item.browserDownloadId === 'number') {
              this.browserIdIndex.set(item.browserDownloadId, item.id);
            }
          }
        }
      }
    } catch {
      // Fallback to in-memory records
    }
    this.loaded = true;
    return this.listAll();
  }

  async persist(): Promise<void> {
    if (!this.storage) return;
    try {
      const list = this.listAll().slice(0, MAX_DOWNLOAD_HISTORY_ITEMS);
      await this.storage.set({ [DOWNLOAD_HISTORY_STORAGE_KEY]: list });
    } catch {
      // Ignore storage quota errors silently in background
    }
  }

  subscribe(listener: (download: QuickFlowDownload) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitUpdate(record: QuickFlowDownload, forceImmediate = false): void {
    const now = Date.now();
    const last = this.lastEmitById.get(record.id) ?? 0;
    if (!forceImmediate && now - last < this.progressThrottleMs) {
      return;
    }
    this.lastEmitById.set(record.id, now);
    const snapshot = { ...record };
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  register(record: QuickFlowDownload): QuickFlowDownload {
    this.records.set(record.id, { ...record });
    if (typeof record.browserDownloadId === 'number') {
      this.browserIdIndex.set(record.browserDownloadId, record.id);
    }
    this.pruneOverflow();
    this.emitUpdate(record, true);
    void this.persist();
    return { ...record };
  }

  private pruneOverflow(): void {
    if (this.records.size <= MAX_DOWNLOAD_HISTORY_ITEMS) return;
    const sorted = this.listAll();
    const toRemove = sorted.slice(MAX_DOWNLOAD_HISTORY_ITEMS);
    for (const item of toRemove) {
      if (item.status === 'in_progress' || item.status === 'queued') continue;
      this.records.delete(item.id);
      if (typeof item.browserDownloadId === 'number') {
        this.browserIdIndex.delete(item.browserDownloadId);
      }
    }
  }

  bindBrowserId(quickFlowId: string, browserDownloadId: number): QuickFlowDownload | undefined {
    const existing = this.records.get(quickFlowId);
    if (!existing) return undefined;
    existing.browserDownloadId = browserDownloadId;
    existing.updatedAt = Date.now();
    this.browserIdIndex.set(browserDownloadId, quickFlowId);
    this.emitUpdate(existing, true);
    void this.persist();
    return { ...existing };
  }

  getById(id: string): QuickFlowDownload | undefined {
    const found = this.records.get(id);
    return found ? { ...found } : undefined;
  }

  getByBrowserId(browserDownloadId: number): QuickFlowDownload | undefined {
    const id = this.browserIdIndex.get(browserDownloadId);
    return id ? this.getById(id) : undefined;
  }

  findByAnyId(idOrBrowserId: string | number): QuickFlowDownload | undefined {
    if (typeof idOrBrowserId === 'number') {
      return this.getByBrowserId(idOrBrowserId);
    }
    const direct = this.getById(idOrBrowserId);
    if (direct) return direct;
    const parsed = Number(idOrBrowserId);
    if (Number.isInteger(parsed) && parsed >= 0) {
      return this.getByBrowserId(parsed);
    }
    return undefined;
  }

  updateFromBrowserItem(item: NormalizedDownloadItem): QuickFlowDownload | undefined {
    const id = this.browserIdIndex.get(item.id);
    if (!id) return undefined;
    const existing = this.records.get(id);
    if (!existing) return undefined;

    const now = Date.now();
    const elapsedSec = Math.max(0.05, (now - existing.updatedAt) / 1000);
    const bytesDelta = Math.max(0, item.bytesReceived - existing.bytesReceived);
    const speedBytesPerSec =
      item.state === 'in_progress' && bytesDelta > 0
        ? Math.round(bytesDelta / elapsedSec)
        : existing.speedBytesPerSec;

    const totalBytes = item.totalBytes > 0 ? item.totalBytes : existing.totalBytes;
    const percentage = computeDownloadPercentage(item.bytesReceived, totalBytes);
    const remainingBytes =
      totalBytes > 0 && item.bytesReceived < totalBytes ? totalBytes - item.bytesReceived : 0;
    const estimatedRemainingMs =
      item.state === 'in_progress' && speedBytesPerSec && speedBytesPerSec > 0 && remainingBytes > 0
        ? Math.round((remainingBytes / speedBytesPerSec) * 1000)
        : undefined;

    const nextStatus = mapBrowserStateToQuickFlowStatus(item.state);
    const prevStatus = existing.status;
    const isTerminal =
      nextStatus === 'completed' || nextStatus === 'failed' || nextStatus === 'cancelled';

    const updated: QuickFlowDownload = {
      ...existing,
      finalUrl: item.finalUrl ?? existing.finalUrl,
      filename: item.filename ? item.filename : existing.filename,
      mimeType: item.mime ?? existing.mimeType,
      status: nextStatus,
      rawState: item.rawState,
      paused: item.paused,
      bytesReceived: Math.max(existing.bytesReceived, item.bytesReceived),
      totalBytes,
      percentage: nextStatus === 'completed' && totalBytes > 0 ? 100 : percentage,
      speedBytesPerSec: isTerminal ? undefined : speedBytesPerSec,
      estimatedRemainingMs: isTerminal ? undefined : estimatedRemainingMs,
      updatedAt: now,
      completedAt: isTerminal ? existing.completedAt ?? now : undefined,
      durationMs: isTerminal ? now - existing.startedAt : undefined,
      error: item.error ?? (nextStatus === 'failed' ? existing.error || 'Download interrupted' : undefined),
      danger: item.danger ?? existing.danger,
      exists: item.exists ?? existing.exists,
      canRetry:
        nextStatus === 'failed' || nextStatus === 'cancelled'
          ? existing.sourceType === 'url'
          : false,
    };

    this.records.set(id, updated);
    this.emitUpdate(updated, prevStatus !== nextStatus || isTerminal);
    if (isTerminal || prevStatus !== nextStatus) {
      void this.persist();
    }
    return { ...updated };
  }

  updateFromDelta(delta: NormalizedDownloadDelta): QuickFlowDownload | undefined {
    const id = this.browserIdIndex.get(delta.id);
    if (!id) return undefined;
    const existing = this.records.get(id);
    if (!existing) return undefined;

    const now = Date.now();
    const nextRawState = delta.state?.current ?? existing.rawState ?? 'in_progress';
    const nextError = delta.error?.current ?? existing.error;
    let nextStatus = existing.status;
    if (delta.state?.current === 'complete') {
      nextStatus = 'completed';
    } else if (delta.state?.current === 'interrupted') {
      const upper = String(nextError || '').toUpperCase();
      nextStatus = upper === 'USER_CANCELED' || upper === 'USER_SHUTDOWN' ? 'cancelled' : 'failed';
    } else if (delta.state?.current === 'in_progress') {
      nextStatus = 'in_progress';
    }

    const totalBytes =
      typeof delta.totalBytes?.current === 'number'
        ? delta.totalBytes.current
        : existing.totalBytes;

    const isTerminal =
      nextStatus === 'completed' || nextStatus === 'failed' || nextStatus === 'cancelled';

    const updated: QuickFlowDownload = {
      ...existing,
      filename: delta.filename?.current || existing.filename,
      url: delta.url?.current || existing.url,
      finalUrl: delta.finalUrl?.current || existing.finalUrl,
      mimeType: delta.mime?.current || existing.mimeType,
      paused: typeof delta.paused?.current === 'boolean' ? delta.paused.current : existing.paused,
      totalBytes,
      percentage:
        nextStatus === 'completed' && totalBytes > 0
          ? 100
          : computeDownloadPercentage(existing.bytesReceived, totalBytes),
      status: nextStatus,
      rawState: nextRawState,
      error: nextError,
      danger: delta.danger?.current || existing.danger,
      exists: typeof delta.exists?.current === 'boolean' ? delta.exists.current : existing.exists,
      updatedAt: now,
      completedAt: isTerminal ? existing.completedAt ?? now : undefined,
      durationMs: isTerminal ? now - existing.startedAt : undefined,
      speedBytesPerSec: isTerminal ? undefined : existing.speedBytesPerSec,
      estimatedRemainingMs: isTerminal ? undefined : existing.estimatedRemainingMs,
      canRetry:
        nextStatus === 'failed' || nextStatus === 'cancelled'
          ? existing.sourceType === 'url'
          : false,
    };

    this.records.set(id, updated);
    this.emitUpdate(updated, existing.status !== nextStatus || isTerminal);
    if (isTerminal || existing.status !== nextStatus) {
      void this.persist();
    }
    return { ...updated };
  }

  updateFields(
    quickFlowId: string,
    patch: Partial<QuickFlowDownload>,
    forceEmit = true
  ): QuickFlowDownload | undefined {
    const existing = this.records.get(quickFlowId);
    if (!existing) return undefined;
    const updated: QuickFlowDownload = {
      ...existing,
      ...patch,
      updatedAt: Date.now(),
    };
    this.records.set(quickFlowId, updated);
    this.emitUpdate(updated, forceEmit);
    void this.persist();
    return { ...updated };
  }

  listAll(filter?: {
    status?: QuickFlowDownloadStatus | 'all';
    workflowId?: string;
    executionId?: string;
    limit?: number;
  }): QuickFlowDownload[] {
    let items = Array.from(this.records.values());
    if (filter?.status && filter.status !== 'all') {
      items = items.filter((d) => d.status === filter.status);
    }
    if (filter?.workflowId) {
      items = items.filter((d) => d.workflowId === filter.workflowId);
    }
    if (filter?.executionId) {
      items = items.filter((d) => d.executionId === filter.executionId);
    }
    items.sort((a, b) => b.startedAt - a.startedAt);
    if (typeof filter?.limit === 'number' && filter.limit > 0) {
      items = items.slice(0, filter.limit);
    }
    return items.map((d) => ({ ...d }));
  }

  deleteRecords(filter?: {
    id?: string;
    browserDownloadId?: number;
    status?: QuickFlowDownloadStatus;
    olderThanMs?: number;
  }): number {
    let removed = 0;
    const now = Date.now();
    for (const [id, rec] of this.records.entries()) {
      const matchId = filter?.id ? rec.id === filter.id : true;
      const matchBrowserId =
        typeof filter?.browserDownloadId === 'number'
          ? rec.browserDownloadId === filter.browserDownloadId
          : true;
      const matchStatus = filter?.status ? rec.status === filter.status : true;
      const matchAge =
        typeof filter?.olderThanMs === 'number'
          ? now - rec.startedAt >= filter.olderThanMs
          : true;

      if (matchId && matchBrowserId && matchStatus && matchAge) {
        if (rec.status === 'in_progress' || rec.status === 'queued') {
          continue; // Never silently orphan active downloads unless explicit ID targeted? Still safe.
        }
        this.records.delete(id);
        if (typeof rec.browserDownloadId === 'number') {
          this.browserIdIndex.delete(rec.browserDownloadId);
        }
        removed += 1;
      }
    }
    if (removed > 0) {
      void this.persist();
    }
    return removed;
  }

  clearCompletedOrAllHistory(includeFailedAndCancelled = true): number {
    let removed = 0;
    for (const [id, rec] of this.records.entries()) {
      const canClear =
        rec.status === 'completed' ||
        (includeFailedAndCancelled && (rec.status === 'failed' || rec.status === 'cancelled'));
      if (canClear) {
        this.records.delete(id);
        if (typeof rec.browserDownloadId === 'number') {
          this.browserIdIndex.delete(rec.browserDownloadId);
        }
        removed += 1;
      }
    }
    if (removed > 0) {
      void this.persist();
    }
    return removed;
  }
}
