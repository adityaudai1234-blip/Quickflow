import { create } from 'zustand';
import { browserAdapter } from '../core/browser/adapter';
import { sendRuntimeMessage } from '../core/browser/messaging/messageClient';
import { isValidMessageEnvelope } from '../core/browser/messaging/messageValidation';
import {
  DOWNLOAD_HISTORY_STORAGE_KEY,
  DOWNLOAD_QUEUE_STORAGE_KEY,
  DownloadQueueSnapshot,
  QuickFlowDownload,
} from '../services/downloads/DownloadTypes';
import { notify } from './toastStore';

export type DownloadsFilterStatus =
  | 'all'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'cancelled';

function createEmptyQueueSnapshot(): DownloadQueueSnapshot {
  return {
    isPaused: false,
    maxConcurrency: 1,
    activeIds: [],
    queuedIds: [],
    counts: {
      total: 0,
      queued: 0,
      inProgress: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    },
    downloads: [],
  };
}

function buildSnapshotFromDownloads(
  downloads: QuickFlowDownload[],
  isPaused = false,
  maxConcurrency = 1
): DownloadQueueSnapshot {
  const sorted = [...downloads].sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    isPaused,
    maxConcurrency,
    activeIds: sorted.filter((d) => d.status === 'in_progress').map((d) => d.id),
    queuedIds: sorted.filter((d) => d.status === 'queued').map((d) => d.id),
    counts: {
      total: sorted.length,
      queued: sorted.filter((d) => d.status === 'queued').length,
      inProgress: sorted.filter((d) => d.status === 'in_progress').length,
      completed: sorted.filter((d) => d.status === 'completed').length,
      failed: sorted.filter((d) => d.status === 'failed').length,
      cancelled: sorted.filter((d) => d.status === 'cancelled').length,
    },
    downloads: sorted,
  };
}

export interface DownloadsUIState {
  snapshot: DownloadQueueSnapshot;
  loading: boolean;
  error: string | null;
  selectedDownloadId: string | null;
  filter: DownloadsFilterStatus;
  searchQuery: string;
  hasPermission: boolean;
  includeBrowserHistory: boolean;

  setFilter: (filter: DownloadsFilterStatus) => void;
  setSearchQuery: (query: string) => void;
  setSelectedDownloadId: (id: string | null) => void;
  setIncludeBrowserHistory: (include: boolean) => void;
  applyQueueSnapshot: (queue: DownloadQueueSnapshot) => void;
  refreshState: () => Promise<void>;
  subscribeToRuntimeUpdates: () => () => void;
  requestDownloadsPermission: () => Promise<boolean>;
  cancelDownload: (downloadId: string | number) => Promise<boolean>;
  retryDownload: (downloadId: string) => Promise<boolean>;
  pauseQueue: () => Promise<void>;
  resumeQueue: () => Promise<void>;
  clearHistory: (options?: {
    downloadId?: string | number;
    status?: 'completed' | 'failed' | 'cancelled';
    eraseBrowserHistory?: boolean;
  }) => Promise<void>;
}

export const useDownloadsStore = create<DownloadsUIState>((set, get) => ({
  snapshot: createEmptyQueueSnapshot(),
  loading: false,
  error: null,
  selectedDownloadId: null,
  filter: 'all',
  searchQuery: '',
  hasPermission: true,
  includeBrowserHistory: false,

  setFilter: (filter) => set({ filter }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSelectedDownloadId: (selectedDownloadId) => set({ selectedDownloadId }),
  setIncludeBrowserHistory: (include) => {
    set({ includeBrowserHistory: include });
    void get().refreshState();
  },

  applyQueueSnapshot: (queue) => {
    const selectedId = get().selectedDownloadId;
    const stillExists = selectedId ? queue.downloads.some((d) => d.id === selectedId) : false;
    set({
      snapshot: queue,
      selectedDownloadId: stillExists ? selectedId : queue.downloads[0]?.id ?? null,
      error: null,
    });
  },

  refreshState: async () => {
    set({ loading: true, error: null });
    try {
      if (browserAdapter.isExtensionContext) {
        const res = await sendRuntimeMessage(
          'GET_DOWNLOADS_STATE',
          {
            state: 'all',
            limit: 200,
            includeBrowserHistory: get().includeBrowserHistory,
          },
          5000
        );
        if (!res.ok) {
          set({ loading: false, error: res.error.message });
          return;
        }
        const selectedId = get().selectedDownloadId;
        const nextDownloads = res.data.queue.downloads;
        const stillExists = selectedId
          ? nextDownloads.some((d: QuickFlowDownload) => d.id === selectedId)
          : false;
        set({
          snapshot: res.data.queue,
          hasPermission: res.data.permissionGranted,
          selectedDownloadId: stillExists ? selectedId : nextDownloads[0]?.id ?? null,
          loading: false,
          error: null,
        });
        return;
      }

      // Preview / non-extension fallback reads local adapter storage cleanly
      const permGranted = await browserAdapter.permissions.contains({ permissions: ['downloads'] });
      const raw = await browserAdapter.storage.local.get([
        DOWNLOAD_HISTORY_STORAGE_KEY,
        DOWNLOAD_QUEUE_STORAGE_KEY,
      ]);
      const history = Array.isArray(raw[DOWNLOAD_HISTORY_STORAGE_KEY])
        ? (raw[DOWNLOAD_HISTORY_STORAGE_KEY] as QuickFlowDownload[])
        : [];
      const queueMeta = raw[DOWNLOAD_QUEUE_STORAGE_KEY] as
        | { isPaused?: boolean; maxConcurrency?: number }
        | undefined;

      const snapshot = buildSnapshotFromDownloads(
        history,
        Boolean(queueMeta?.isPaused),
        typeof queueMeta?.maxConcurrency === 'number' ? queueMeta.maxConcurrency : 1
      );
      const selectedId = get().selectedDownloadId;
      const stillExists = selectedId ? snapshot.downloads.some((d) => d.id === selectedId) : false;
      set({
        snapshot,
        hasPermission: permGranted,
        selectedDownloadId: stillExists ? selectedId : snapshot.downloads[0]?.id ?? null,
        loading: false,
        error: null,
      });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to load downloads state.',
      });
    }
  },

  subscribeToRuntimeUpdates: () => {
    if (!browserAdapter.isExtensionContext) {
      return () => {};
    }
    const unsubscribe = browserAdapter.runtime.onMessage((rawMessage) => {
      if (!isValidMessageEnvelope(rawMessage)) return;
      if (rawMessage.type === 'DOWNLOAD_STATE_UPDATED') {
        const payload = rawMessage.payload as { queue?: DownloadQueueSnapshot } | undefined;
        if (payload?.queue) {
          get().applyQueueSnapshot(payload.queue);
        }
      }
    });
    return unsubscribe;
  },

  requestDownloadsPermission: async () => {
    try {
      const granted = await browserAdapter.permissions.request({ permissions: ['downloads'] });
      set({ hasPermission: granted });
      if (granted) {
        notify.success(
          'Downloads Permission Granted',
          'QuickFlow can now download files into your browser Downloads directory.'
        );
        await get().refreshState();
      } else {
        notify.error(
          'Permission Declined',
          'Downloads permission was declined. Grant access whenever you are ready to run file operations.'
        );
      }
      return granted;
    } catch (err) {
      notify.error(
        'Permission Error',
        err instanceof Error ? err.message : 'Unable to request downloads permission.'
      );
      return false;
    }
  },

  cancelDownload: async (downloadId) => {
    if (browserAdapter.isExtensionContext) {
      const res = await sendRuntimeMessage('CANCEL_DOWNLOAD', { downloadId }, 5000);
      if (!res.ok) {
        notify.error('Cancel Failed', res.error.message);
        return false;
      }
      notify.info('Download Cancelled', 'The download was cancelled.');
      await get().refreshState();
      return res.data.cancelled;
    }

    const raw = await browserAdapter.storage.local.get(DOWNLOAD_HISTORY_STORAGE_KEY);
    const list = Array.isArray(raw[DOWNLOAD_HISTORY_STORAGE_KEY])
      ? (raw[DOWNLOAD_HISTORY_STORAGE_KEY] as QuickFlowDownload[])
      : [];
    const now = Date.now();
    const updated = list.map((item) =>
      item.id === downloadId || item.browserDownloadId === downloadId
        ? { ...item, status: 'cancelled' as const, updatedAt: now, completedAt: now }
        : item
    );
    await browserAdapter.storage.local.set({ [DOWNLOAD_HISTORY_STORAGE_KEY]: updated });
    await get().refreshState();
    return true;
  },

  retryDownload: async (downloadId) => {
    if (!browserAdapter.isExtensionContext) {
      notify.info(
        'Extension Runtime Required',
        'Retrying browser downloads requires the Chrome or Firefox extension runtime.'
      );
      return false;
    }
    const res = await sendRuntimeMessage('RETRY_DOWNLOAD', { downloadId }, 6000);
    if (!res.ok) {
      notify.error('Retry Failed', res.error.message);
      return false;
    }
    notify.success('Download Retried', `Started "${res.data.download.filename}".`);
    await get().refreshState();
    return true;
  },

  pauseQueue: async () => {
    if (browserAdapter.isExtensionContext) {
      const res = await sendRuntimeMessage('PAUSE_DOWNLOAD_QUEUE', undefined, 4000);
      if (!res.ok) {
        notify.error('Queue Pause Failed', res.error.message);
        return;
      }
      await get().refreshState();
      return;
    }
    await browserAdapter.storage.local.set({ [DOWNLOAD_QUEUE_STORAGE_KEY]: { isPaused: true } });
    await get().refreshState();
  },

  resumeQueue: async () => {
    if (browserAdapter.isExtensionContext) {
      const res = await sendRuntimeMessage('RESUME_DOWNLOAD_QUEUE', undefined, 4000);
      if (!res.ok) {
        notify.error('Queue Resume Failed', res.error.message);
        return;
      }
      await get().refreshState();
      return;
    }
    await browserAdapter.storage.local.set({ [DOWNLOAD_QUEUE_STORAGE_KEY]: { isPaused: false } });
    await get().refreshState();
  },

  clearHistory: async (options) => {
    if (browserAdapter.isExtensionContext) {
      const res = await sendRuntimeMessage('CLEAR_DOWNLOAD_HISTORY', options, 5000);
      if (!res.ok) {
        notify.error('Clear History Failed', res.error.message);
        return;
      }
      notify.info(
        'Download History Cleared',
        `Removed ${res.data.removedQuickFlowCount} history record(s). Files on disk remain untouched.`
      );
      await get().refreshState();
      return;
    }

    const raw = await browserAdapter.storage.local.get(DOWNLOAD_HISTORY_STORAGE_KEY);
    const list = Array.isArray(raw[DOWNLOAD_HISTORY_STORAGE_KEY])
      ? (raw[DOWNLOAD_HISTORY_STORAGE_KEY] as QuickFlowDownload[])
      : [];
    const filtered = list.filter((item) => {
      if (options?.downloadId !== undefined) {
        return item.id !== options.downloadId && item.browserDownloadId !== options.downloadId;
      }
      if (options?.status) {
        return item.status !== options.status;
      }
      return item.status === 'queued' || item.status === 'in_progress';
    });
    await browserAdapter.storage.local.set({ [DOWNLOAD_HISTORY_STORAGE_KEY]: filtered });
    await get().refreshState();
  },
}));
