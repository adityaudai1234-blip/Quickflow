import {
  IBrowserDownloads,
  NormalizedDownloadDelta,
  NormalizedDownloadItem,
} from '../../core/browser/types';
import { DownloadEventRecord, DownloadEventType } from './DownloadTypes';
import { DownloadTracker } from './DownloadTracker';

export interface DownloadEventFilter {
  filenameContains?: string;
  urlContains?: string;
  workflowId?: string;
  onlyQuickFlowDownloads?: boolean;
}

export type DownloadEventHandler = (event: DownloadEventRecord) => void | Promise<void>;

interface SubscriptionEntry {
  id: string;
  eventType: DownloadEventType;
  filter?: DownloadEventFilter;
  handler: DownloadEventHandler;
}

const MAX_SEEN_EVENT_KEYS = 500;

export function matchesDownloadEventFilter(
  event: DownloadEventRecord,
  filter?: DownloadEventFilter
): boolean {
  if (!filter) return true;
  if (filter.onlyQuickFlowDownloads && !event.quickFlowId) {
    return false;
  }
  if (filter.workflowId && event.workflowId && event.workflowId !== filter.workflowId) {
    return false;
  }
  if (filter.workflowId && !event.workflowId) {
    return false;
  }
  if (filter.filenameContains && filter.filenameContains.trim()) {
    const needle = filter.filenameContains.trim().toLowerCase();
    if (!event.filename.toLowerCase().includes(needle)) {
      return false;
    }
  }
  if (filter.urlContains && filter.urlContains.trim()) {
    const needle = filter.urlContains.trim().toLowerCase();
    if (!event.url.toLowerCase().includes(needle)) {
      return false;
    }
  }
  return true;
}

export class DownloadEventManager {
  private readonly subscriptions = new Map<string, SubscriptionEntry>();
  private readonly seenKeys = new Set<string>();
  private readonly knownStateByBrowserId = new Map<number, string>();
  private readonly activeTriggerGuard = new Set<string>();
  private unsubCreated: (() => void) | null = null;
  private unsubChanged: (() => void) | null = null;
  private attached = false;

  constructor(
    private readonly downloadsApi: IBrowserDownloads | undefined,
    private readonly tracker: DownloadTracker
  ) {}

  attachListeners(): boolean {
    if (this.attached || !this.downloadsApi) return this.attached;
    try {
      this.unsubCreated = this.downloadsApi.onCreated((item) => {
        void this.handleCreated(item);
      });
      this.unsubChanged = this.downloadsApi.onChanged((delta) => {
        void this.handleChanged(delta);
      });
      this.attached = true;
    } catch {
      this.attached = false;
    }
    return this.attached;
  }

  dispose(): void {
    try {
      this.unsubCreated?.();
    } catch {
      // Ignore cleanup error
    }
    try {
      this.unsubChanged?.();
    } catch {
      // Ignore cleanup error
    }
    this.unsubCreated = null;
    this.unsubChanged = null;
    this.subscriptions.clear();
    this.attached = false;
  }

  subscribe(
    eventType: DownloadEventType,
    handler: DownloadEventHandler,
    filter?: DownloadEventFilter
  ): () => void {
    this.attachListeners();
    const id = `dlev_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.subscriptions.set(id, { id, eventType, handler, filter });
    return () => {
      this.subscriptions.delete(id);
    };
  }

  /**
   * Prevents recursive re-entry when a workflow triggered by a download event runs.
   */
  markTriggerGuard(workflowId: string, browserDownloadId: number): () => void {
    const key = `${workflowId}:${browserDownloadId}`;
    this.activeTriggerGuard.add(key);
    return () => {
      this.activeTriggerGuard.delete(key);
    };
  }

  isTriggerGuarded(workflowId: string, browserDownloadId: number): boolean {
    return this.activeTriggerGuard.has(`${workflowId}:${browserDownloadId}`);
  }

  private rememberEventKey(key: string): boolean {
    if (this.seenKeys.has(key)) return false;
    if (this.seenKeys.size >= MAX_SEEN_EVENT_KEYS) {
      const oldest = this.seenKeys.values().next().value;
      if (oldest) this.seenKeys.delete(oldest);
    }
    this.seenKeys.add(key);
    return true;
  }

  private buildEventRecord(
    eventType: DownloadEventType,
    item: NormalizedDownloadItem
  ): DownloadEventRecord {
    const qf = this.tracker.getByBrowserId(item.id);
    return {
      eventType,
      browserDownloadId: item.id,
      quickFlowId: qf?.id,
      workflowId: qf?.workflowId,
      executionId: qf?.executionId,
      url: item.finalUrl || item.url || qf?.url || '',
      filename: item.filename || qf?.filename || '',
      state: qf?.status || item.state,
      bytesReceived: item.bytesReceived ?? qf?.bytesReceived ?? 0,
      totalBytes: item.totalBytes ?? qf?.totalBytes ?? -1,
      mimeType: item.mime || qf?.mimeType,
      error: item.error || qf?.error,
      timestamp: Date.now(),
      item,
      quickFlowDownload: qf,
    };
  }

  async handleCreated(item: NormalizedDownloadItem): Promise<void> {
    if (!item || typeof item.id !== 'number' || item.id < 0) return;
    this.knownStateByBrowserId.set(item.id, item.state);
    this.tracker.updateFromBrowserItem(item);

    const dedupeKey = `download_started:${item.id}`;
    if (!this.rememberEventKey(dedupeKey)) return;

    const event = this.buildEventRecord('download_started', item);
    await this.dispatch(event);

    // Some platforms/tests create items already in terminal state
    if (item.state === 'completed') {
      const doneKey = `download_completed:${item.id}`;
      if (this.rememberEventKey(doneKey)) {
        await this.dispatch(this.buildEventRecord('download_completed', item));
      }
    } else if (item.state === 'interrupted' || item.state === 'cancelled') {
      const failKey = `download_failed:${item.id}:${item.state}`;
      if (this.rememberEventKey(failKey)) {
        await this.dispatch(this.buildEventRecord('download_failed', item));
      }
    }
  }

  async handleChanged(delta: NormalizedDownloadDelta): Promise<void> {
    if (!delta || typeof delta.id !== 'number' || delta.id < 0) return;
    this.tracker.updateFromDelta(delta);

    let fullItem: NormalizedDownloadItem | null = null;
    if (this.downloadsApi) {
      try {
        fullItem = await this.downloadsApi.get(delta.id);
      } catch {
        fullItem = null;
      }
    }

    if (fullItem) {
      this.tracker.updateFromBrowserItem(fullItem);
    }

    const stateCurrent = delta.state?.current ?? fullItem?.rawState;
    if (!stateCurrent) return;

    const prevKnown = this.knownStateByBrowserId.get(delta.id);
    if (stateCurrent === 'complete' && prevKnown !== 'completed') {
      this.knownStateByBrowserId.set(delta.id, 'completed');
      const doneKey = `download_completed:${delta.id}`;
      if (!this.rememberEventKey(doneKey)) return;
      const item: NormalizedDownloadItem = fullItem ?? {
        id: delta.id,
        url: delta.url?.current || this.tracker.getByBrowserId(delta.id)?.url || '',
        filename: delta.filename?.current || this.tracker.getByBrowserId(delta.id)?.filename || '',
        state: 'completed',
        rawState: 'complete',
        paused: Boolean(delta.paused?.current),
        bytesReceived: Math.max(0, delta.totalBytes?.current ?? 0),
        totalBytes: delta.totalBytes?.current ?? -1,
        startTime: new Date().toISOString(),
        endTime: delta.endTime?.current,
      };
      await this.dispatch(this.buildEventRecord('download_completed', item));
    } else if (stateCurrent === 'interrupted' && prevKnown !== 'interrupted' && prevKnown !== 'cancelled') {
      const errUpper = String(delta.error?.current || fullItem?.error || '').toUpperCase();
      const mapped =
        errUpper === 'USER_CANCELED' || errUpper === 'USER_SHUTDOWN' ? 'cancelled' : 'interrupted';
      this.knownStateByBrowserId.set(delta.id, mapped);
      const failKey = `download_failed:${delta.id}:${mapped}`;
      if (!this.rememberEventKey(failKey)) return;
      const item: NormalizedDownloadItem = fullItem ?? {
        id: delta.id,
        url: delta.url?.current || this.tracker.getByBrowserId(delta.id)?.url || '',
        filename: delta.filename?.current || this.tracker.getByBrowserId(delta.id)?.filename || '',
        state: mapped,
        rawState: 'interrupted',
        paused: Boolean(delta.paused?.current),
        bytesReceived: this.tracker.getByBrowserId(delta.id)?.bytesReceived ?? 0,
        totalBytes: delta.totalBytes?.current ?? -1,
        startTime: new Date().toISOString(),
        error: delta.error?.current,
      };
      await this.dispatch(this.buildEventRecord('download_failed', item));
    }
  }

  private async dispatch(event: DownloadEventRecord): Promise<void> {
    for (const sub of this.subscriptions.values()) {
      if (sub.eventType !== event.eventType) continue;
      if (!matchesDownloadEventFilter(event, sub.filter)) continue;
      const guardWorkflowId = sub.filter?.workflowId || event.workflowId;
      if (
        guardWorkflowId &&
        this.isTriggerGuarded(guardWorkflowId, event.browserDownloadId)
      ) {
        continue;
      }
      try {
        await sub.handler(event);
      } catch {
        // Isolate subscriber failures
      }
    }
  }

  waitForEvent(
    eventType: DownloadEventType,
    filter?: DownloadEventFilter,
    timeoutMs = 30000,
    signal?: AbortSignal
  ): Promise<DownloadEventRecord> {
    if (signal?.aborted) {
      return Promise.reject(new Error('Wait for download event aborted.'));
    }
    return new Promise<DownloadEventRecord>((resolve, reject) => {
      let settled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let unsub = () => {};

      const cleanup = () => {
        if (timer) clearTimeout(timer);
        unsub();
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Execution cancelled while waiting for download event.'));
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      unsub = this.subscribe(
        eventType,
        (evt) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(evt);
        },
        filter
      );

      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(new Error(`Timed out after ${timeoutMs}ms waiting for ${eventType} event.`));
        }, timeoutMs);
      }
    });
  }
}
