import { create } from 'zustand';
import { browserAdapter } from '../core/browser/adapter';
import { DownloadAdapterCapabilities } from '../core/browser/types';
import { sendRuntimeMessage } from '../core/browser/messaging/messageClient';
import { isValidMessageEnvelope } from '../core/browser/messaging/messageValidation';
import {
  DownloadCategoryDefinition,
  DownloadCleanupCriteria,
  DownloadCleanupPreview,
  DownloadCleanupResult,
  DownloadCleanupService,
  DownloadOrganizationService,
  DownloadSearchService,
  DownloadSortOrder,
  DownloadStatisticsResult,
  EnrichedDownloadRecord,
  QuickFlowFileMetadata,
} from '../file-operations/management';
import { DownloadManager } from '../services/downloads/DownloadManager';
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

export interface DownloadsAdvancedFilters {
  category: string;
  tag: string;
  sourceType: 'all' | 'url' | 'generated_file';
  extension: string;
  sortBy: DownloadSortOrder;
  useRegex: boolean;
  pinnedOnly: boolean;
}

const DEFAULT_CAPABILITIES: DownloadAdapterCapabilities = {
  show: false,
  showDefaultFolder: false,
  open: false,
  removeFile: false,
  erase: false,
  renameCompletedFile: false,
};

const EMPTY_STATISTICS: DownloadStatisticsResult = {
  totalCount: 0,
  completedCount: 0,
  failedCount: 0,
  cancelledCount: 0,
  inProgressCount: 0,
  queuedCount: 0,
  generatedFileCount: 0,
  urlDownloadCount: 0,
  knownSizeBytes: 0,
  knownSizeCount: 0,
  unknownSizeCount: 0,
  averageKnownSizeBytes: null,
  categoriesCount: {},
  tagsCount: {},
  extensionsCount: {},
  workflowsCount: {},
};

const sharedOrgService = new DownloadOrganizationService(browserAdapter.storage.local);
const sharedSearchService = new DownloadSearchService();
const sharedCleanupHelper = new DownloadCleanupService(
  new DownloadManager(browserAdapter),
  sharedOrgService
);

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

async function computeEnrichedAndStats(downloads: QuickFlowDownload[]): Promise<{
  categories: DownloadCategoryDefinition[];
  tagsCatalog: string[];
  metadataByDownloadId: Record<string, QuickFlowFileMetadata>;
  enrichedDownloads: EnrichedDownloadRecord[];
  statistics: DownloadStatisticsResult;
}> {
  await sharedOrgService.init();
  const [categories, tagsCatalog, metaMap, enrichedDownloads] = await Promise.all([
    sharedOrgService.listCategories(),
    sharedOrgService.listTags(),
    sharedOrgService.getAllMetadataMap(),
    sharedOrgService.enrichDownloads(downloads),
  ]);
  const metadataByDownloadId: Record<string, QuickFlowFileMetadata> = {};
  for (const [k, v] of metaMap.entries()) {
    metadataByDownloadId[k] = v;
  }
  const statistics = sharedSearchService.computeStatistics(enrichedDownloads);
  return {
    categories,
    tagsCatalog,
    metadataByDownloadId,
    enrichedDownloads,
    statistics,
  };
}

export interface DownloadsUIState {
  snapshot: DownloadQueueSnapshot;
  enrichedDownloads: EnrichedDownloadRecord[];
  categories: DownloadCategoryDefinition[];
  tagsCatalog: string[];
  metadataByDownloadId: Record<string, QuickFlowFileMetadata>;
  statistics: DownloadStatisticsResult;
  capabilities: DownloadAdapterCapabilities;
  loading: boolean;
  error: string | null;
  selectedDownloadId: string | null;
  filter: DownloadsFilterStatus;
  searchQuery: string;
  advancedFilters: DownloadsAdvancedFilters;
  hasPermission: boolean;
  includeBrowserHistory: boolean;

  setFilter: (filter: DownloadsFilterStatus) => void;
  setSearchQuery: (query: string) => void;
  setAdvancedFilters: (patch: Partial<DownloadsAdvancedFilters>) => void;
  resetFilters: () => void;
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

  createCategory: (name: string, description?: string) => Promise<DownloadCategoryDefinition | null>;
  deleteCategory: (categoryIdOrName: string) => Promise<boolean>;
  assignOrganization: (
    downloadId: string,
    patch: {
      category?: string | null;
      addTags?: string[];
      removeTags?: string[];
      notes?: string;
      pinned?: boolean;
      displayLabel?: string;
    }
  ) => Promise<void>;
  showInFolder: (downloadId?: string | number) => Promise<boolean>;
  openDownloadedFile: (downloadId: string | number) => Promise<boolean>;
  removeDownloadedFile: (
    downloadId: string | number,
    options?: { alsoDeleteHistoryEntry?: boolean; confirmed?: boolean }
  ) => Promise<boolean>;
  previewCleanup: (criteria: DownloadCleanupCriteria) => DownloadCleanupPreview;
  executeCleanup: (
    criteria: DownloadCleanupCriteria,
    options?: {
      eraseBrowserHistory?: boolean;
      removeFilesFromDisk?: boolean;
      confirmed?: boolean;
    }
  ) => Promise<DownloadCleanupResult>;
}

const DEFAULT_ADVANCED_FILTERS: DownloadsAdvancedFilters = {
  category: '',
  tag: '',
  sourceType: 'all',
  extension: '',
  sortBy: 'newest',
  useRegex: false,
  pinnedOnly: false,
};

export const useDownloadsStore = create<DownloadsUIState>((set, get) => ({
  snapshot: createEmptyQueueSnapshot(),
  enrichedDownloads: [],
  categories: [],
  tagsCatalog: [],
  metadataByDownloadId: {},
  statistics: EMPTY_STATISTICS,
  capabilities: browserAdapter.downloads?.getCapabilities?.() ?? DEFAULT_CAPABILITIES,
  loading: false,
  error: null,
  selectedDownloadId: null,
  filter: 'all',
  searchQuery: '',
  advancedFilters: { ...DEFAULT_ADVANCED_FILTERS },
  hasPermission: true,
  includeBrowserHistory: false,

  setFilter: (filter) => set({ filter }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setAdvancedFilters: (patch) =>
    set((state) => ({
      advancedFilters: { ...state.advancedFilters, ...patch },
    })),
  resetFilters: () =>
    set({
      filter: 'all',
      searchQuery: '',
      advancedFilters: { ...DEFAULT_ADVANCED_FILTERS },
    }),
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
    void computeEnrichedAndStats(queue.downloads).then((org) => {
      set(org);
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
        const org = await computeEnrichedAndStats(nextDownloads);
        set({
          snapshot: res.data.queue,
          hasPermission: res.data.permissionGranted,
          capabilities:
            res.data.capabilities ??
            browserAdapter.downloads?.getCapabilities?.() ??
            DEFAULT_CAPABILITIES,
          ...org,
          selectedDownloadId: stillExists ? selectedId : nextDownloads[0]?.id ?? null,
          loading: false,
          error: null,
        });
        return;
      }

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
      const org = await computeEnrichedAndStats(snapshot.downloads);
      const selectedId = get().selectedDownloadId;
      const stillExists = selectedId ? snapshot.downloads.some((d) => d.id === selectedId) : false;
      set({
        snapshot,
        hasPermission: permGranted,
        capabilities: browserAdapter.downloads?.getCapabilities?.() ?? DEFAULT_CAPABILITIES,
        ...org,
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
    const removedIds: string[] = [];
    const filtered = list.filter((item) => {
      const keep =
        options?.downloadId !== undefined
          ? item.id !== options.downloadId && item.browserDownloadId !== options.downloadId
          : options?.status
          ? item.status !== options.status
          : item.status === 'queued' || item.status === 'in_progress';
      if (!keep) removedIds.push(item.id);
      return keep;
    });
    await browserAdapter.storage.local.set({ [DOWNLOAD_HISTORY_STORAGE_KEY]: filtered });
    if (removedIds.length > 0) {
      await sharedOrgService.deleteMetadataForDownloads(removedIds);
    }
    await get().refreshState();
  },

  createCategory: async (name, description) => {
    try {
      const created = await sharedOrgService.createCategory(name, description);
      const org = await computeEnrichedAndStats(get().snapshot.downloads);
      set(org);
      notify.success('Category Created', `Added category "${created.name}".`);
      return created;
    } catch (err) {
      notify.error(
        'Invalid Category',
        err instanceof Error ? err.message : 'Unable to create category.'
      );
      return null;
    }
  },

  deleteCategory: async (categoryIdOrName) => {
    const deleted = await sharedOrgService.deleteCategory(categoryIdOrName);
    if (deleted) {
      const org = await computeEnrichedAndStats(get().snapshot.downloads);
      set((state) => ({
        ...org,
        advancedFilters:
          state.advancedFilters.category === categoryIdOrName
            ? { ...state.advancedFilters, category: '' }
            : state.advancedFilters,
      }));
    }
    return deleted;
  },

  assignOrganization: async (downloadId, patch) => {
    await sharedOrgService.updateDownloadOrganization(downloadId, patch);
    const org = await computeEnrichedAndStats(get().snapshot.downloads);
    set(org);
  },

  showInFolder: async (downloadId) => {
    if (!browserAdapter.isExtensionContext) {
      notify.info(
        'Extension Runtime Required',
        'Opening the OS downloads folder requires the Chrome or Firefox extension runtime.'
      );
      return false;
    }
    const res = await sendRuntimeMessage(
      'SHOW_DOWNLOAD_LOCATION',
      downloadId !== undefined ? { downloadId } : undefined,
      4000
    );
    if (!res.ok || !res.data.shown) {
      notify.error(
        'Unable to Open Folder',
        !res.ok ? res.error.message : 'Browser downloads folder action was unavailable.'
      );
      return false;
    }
    return true;
  },

  openDownloadedFile: async (downloadId) => {
    if (!browserAdapter.isExtensionContext) {
      notify.info(
        'Extension Runtime Required',
        'Opening downloaded files via browser API requires the extension runtime.'
      );
      return false;
    }
    const res = await sendRuntimeMessage('OPEN_DOWNLOAD_ITEM', { downloadId }, 4000);
    if (!res.ok || !res.data.opened) {
      notify.error(
        'Unable to Open File',
        !res.ok ? res.error.message : 'Browser open download action failed.'
      );
      return false;
    }
    return true;
  },

  removeDownloadedFile: async (downloadId, options = {}) => {
    if (!options.confirmed) {
      notify.error(
        'Confirmation Required',
        'Explicit user confirmation is required before deleting a file from disk.'
      );
      return false;
    }
    if (!browserAdapter.isExtensionContext) {
      notify.error(
        'Extension Runtime Required',
        'Deleting completed files on disk requires the Chrome or Firefox extension downloads API.'
      );
      return false;
    }

    const res = await sendRuntimeMessage(
      'REMOVE_DOWNLOAD_FILE',
      { downloadId, confirmed: true },
      6000
    );
    if (!res.ok) {
      notify.error('Remove File Failed', res.error.message);
      return false;
    }

    if (options.alsoDeleteHistoryEntry) {
      await get().clearHistory({ downloadId });
    } else {
      await get().refreshState();
    }
    notify.success(
      'File Removed from Disk',
      res.data.filename
        ? `Removed "${res.data.filename}" from your downloads folder.`
        : 'Downloaded file removed from disk.'
    );
    return true;
  },

  previewCleanup: (criteria) => {
    return sharedCleanupHelper.buildPreview(get().enrichedDownloads, criteria);
  },

  executeCleanup: async (criteria, options = {}) => {
    const preview = sharedCleanupHelper.buildPreview(get().enrichedDownloads, criteria);
    let removedFilesCount = 0;
    let skippedFilesCount = 0;
    const warnings: string[] = [];

    for (const item of preview.matchedItems) {
      if (options.removeFilesFromDisk && options.confirmed) {
        if (
          browserAdapter.isExtensionContext &&
          item.status === 'completed' &&
          item.exists !== false &&
          typeof item.browserDownloadId === 'number'
        ) {
          const rmRes = await sendRuntimeMessage(
            'REMOVE_DOWNLOAD_FILE',
            { downloadId: item.id, confirmed: true },
            5000
          );
          if (rmRes.ok && rmRes.data.removed) {
            removedFilesCount += 1;
          } else {
            skippedFilesCount += 1;
            warnings.push(
              `Skipped "${item.filename}": ${!rmRes.ok ? rmRes.error.message : 'Unsupported'}`
            );
          }
        } else {
          skippedFilesCount += 1;
        }
      }

      if (browserAdapter.isExtensionContext) {
        await sendRuntimeMessage(
          'CLEAR_DOWNLOAD_HISTORY',
          { downloadId: item.id, eraseBrowserHistory: Boolean(options.eraseBrowserHistory) },
          5000
        );
      }
    }

    if (!browserAdapter.isExtensionContext && preview.matchedIds.length > 0) {
      const idSet = new Set(preview.matchedIds);
      const raw = await browserAdapter.storage.local.get(DOWNLOAD_HISTORY_STORAGE_KEY);
      const list = Array.isArray(raw[DOWNLOAD_HISTORY_STORAGE_KEY])
        ? (raw[DOWNLOAD_HISTORY_STORAGE_KEY] as QuickFlowDownload[])
        : [];
      await browserAdapter.storage.local.set({
        [DOWNLOAD_HISTORY_STORAGE_KEY]: list.filter((d) => !idSet.has(d.id)),
      });
    }

    if (preview.matchedIds.length > 0) {
      await sharedOrgService.deleteMetadataForDownloads(preview.matchedIds);
    }

    await get().refreshState();

    const result: DownloadCleanupResult = {
      dryRun: false,
      preview,
      removedHistoryCount: preview.matchedCount,
      erasedBrowserIds: [],
      removedFilesCount,
      skippedFilesCount,
      warnings,
    };

    notify.info(
      'Cleanup Completed',
      options.removeFilesFromDisk
        ? `Removed ${preview.matchedCount} history entry(s) and ${removedFilesCount} disk file(s).`
        : `Removed ${preview.matchedCount} download history entry(s). Files on disk remain untouched.`
    );
    return result;
  },
}));
