import { IBrowserDownloads, IBrowserStorageArea } from '../../core/browser/types';
import {
  DOWNLOAD_QUEUE_STORAGE_KEY,
  DownloadQueueSnapshot,
  QuickFlowDownload,
} from './DownloadTypes';
import { DownloadTracker } from './DownloadTracker';

interface QueueTask {
  id: string;
  run: () => Promise<void>;
  cancelQueued: () => void;
  resolveEnqueue: () => void;
  rejectEnqueue: (err: Error) => void;
}

interface PersistedQueueMeta {
  isPaused: boolean;
  maxConcurrency: number;
  activeIds: string[];
  queuedIds: string[];
}

export class DownloadQueue {
  private readonly pendingTasks: QueueTask[] = [];
  private readonly activeIds = new Set<string>();
  private readonly listeners = new Set<(snapshot: DownloadQueueSnapshot) => void>();
  private isPaused = false;
  private maxConcurrency = 1;

  constructor(
    private readonly tracker: DownloadTracker,
    private readonly storage?: IBrowserStorageArea
  ) {}

  setMaxConcurrency(limit: number): void {
    const normalized = Math.max(1, Math.min(5, Math.floor(limit || 1)));
    this.maxConcurrency = normalized;
    void this.persistQueueState();
    this.emitSnapshot();
    this.drain();
  }

  getMaxConcurrency(): number {
    return this.maxConcurrency;
  }

  isQueuePaused(): boolean {
    return this.isPaused;
  }

  pauseQueue(): void {
    this.isPaused = true;
    void this.persistQueueState();
    this.emitSnapshot();
  }

  resumeQueue(): void {
    this.isPaused = false;
    void this.persistQueueState();
    this.emitSnapshot();
    this.drain();
  }

  subscribe(listener: (snapshot: DownloadQueueSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  getSnapshot(): DownloadQueueSnapshot {
    const downloads = this.tracker.listAll();
    const counts = {
      total: downloads.length,
      queued: 0,
      inProgress: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    };
    for (const d of downloads) {
      if (d.status === 'queued') counts.queued += 1;
      else if (d.status === 'in_progress') counts.inProgress += 1;
      else if (d.status === 'completed') counts.completed += 1;
      else if (d.status === 'failed') counts.failed += 1;
      else if (d.status === 'cancelled') counts.cancelled += 1;
    }

    return {
      isPaused: this.isPaused,
      maxConcurrency: this.maxConcurrency,
      activeIds: Array.from(this.activeIds),
      queuedIds: this.pendingTasks.map((t) => t.id),
      counts,
      downloads,
    };
  }

  emitSnapshot(): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  private async persistQueueState(): Promise<void> {
    if (!this.storage) return;
    try {
      const meta: PersistedQueueMeta = {
        isPaused: this.isPaused,
        maxConcurrency: this.maxConcurrency,
        activeIds: Array.from(this.activeIds),
        queuedIds: this.pendingTasks.map((t) => t.id),
      };
      await this.storage.set({ [DOWNLOAD_QUEUE_STORAGE_KEY]: meta });
    } catch {
      // Non-fatal
    }
  }

  enqueue(
    id: string,
    runFn: () => Promise<void>,
    onCancelledWhileQueued?: () => void
  ): Promise<void> {
    return new Promise<void>((resolveEnqueue, rejectEnqueue) => {
      const task: QueueTask = {
        id,
        run: runFn,
        cancelQueued: () => {
          onCancelledWhileQueued?.();
        },
        resolveEnqueue,
        rejectEnqueue,
      };
      this.pendingTasks.push(task);
      void this.persistQueueState();
      this.emitSnapshot();
      this.drain();
    });
  }

  cancelQueued(id: string): boolean {
    const idx = this.pendingTasks.findIndex((t) => t.id === id);
    if (idx === -1) return false;
    const [removed] = this.pendingTasks.splice(idx, 1);
    removed.cancelQueued();
    removed.resolveEnqueue();
    void this.persistQueueState();
    this.emitSnapshot();
    return true;
  }

  cancelAllPending(): number {
    let count = 0;
    while (this.pendingTasks.length > 0) {
      const removed = this.pendingTasks.shift()!;
      removed.cancelQueued();
      removed.resolveEnqueue();
      count += 1;
    }
    void this.persistQueueState();
    this.emitSnapshot();
    return count;
  }

  private drain(): void {
    if (this.isPaused) return;
    while (!this.isPaused && this.activeIds.size < this.maxConcurrency && this.pendingTasks.length > 0) {
      const task = this.pendingTasks.shift()!;
      this.activeIds.add(task.id);
      void this.persistQueueState();
      this.emitSnapshot();

      Promise.resolve()
        .then(() => task.run())
        .then(() => task.resolveEnqueue())
        .catch((err) => task.rejectEnqueue(err instanceof Error ? err : new Error(String(err))))
        .finally(() => {
          this.activeIds.delete(task.id);
          void this.persistQueueState();
          this.emitSnapshot();
          this.drain();
        });
    }
  }

  /**
   * Reconciles persisted in-progress/queued items on MV3 worker/script restart
   * WITHOUT ever blindly re-issuing duplicate browser downloads.
   */
  async reconcileAfterRestart(downloadsApi?: IBrowserDownloads): Promise<QuickFlowDownload[]> {
    await this.tracker.loadFromStorage();
    if (this.storage) {
      try {
        const stored = await this.storage.get<PersistedQueueMeta>(DOWNLOAD_QUEUE_STORAGE_KEY);
        const meta = stored[DOWNLOAD_QUEUE_STORAGE_KEY];
        if (meta) {
          this.isPaused = Boolean(meta.isPaused);
          if (typeof meta.maxConcurrency === 'number') {
            this.maxConcurrency = Math.max(1, Math.min(5, Math.floor(meta.maxConcurrency)));
          }
        }
      } catch {
        // Non-fatal
      }
    }

    const updated: QuickFlowDownload[] = [];
    const all = this.tracker.listAll();
    for (const rec of all) {
      if (rec.status === 'queued') {
        const res = this.tracker.updateFields(rec.id, {
          status: 'failed',
          errorCode: 'DOWNLOAD_INTERRUPTED',
          error: 'Queued download was interrupted by extension restart before starting.',
          canRetry: rec.sourceType === 'url',
        });
        if (res) updated.push(res);
      } else if (rec.status === 'in_progress') {
        if (typeof rec.browserDownloadId === 'number' && downloadsApi) {
          try {
            const live = await downloadsApi.get(rec.browserDownloadId);
            if (live) {
              const synced = this.tracker.updateFromBrowserItem(live);
              if (synced) updated.push(synced);
              continue;
            }
          } catch {
            // Permission may not be granted or download missing
          }
        }
        const res = this.tracker.updateFields(rec.id, {
          status: 'failed',
          errorCode: 'DOWNLOAD_INTERRUPTED',
          error: 'Download interrupted by browser/extension restart.',
          canRetry: rec.sourceType === 'url',
        });
        if (res) updated.push(res);
      }
    }

    void this.persistQueueState();
    this.emitSnapshot();
    return updated;
  }
}
