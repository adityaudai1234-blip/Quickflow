import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bookmark,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  History,
  Pause,
  Pin,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { browserAdapter } from '../../core/browser/adapter';
import { FilePreviewPanel } from '../../components/panels/FilePreviewPanel';
import {
  DownloadMatchReport,
  FilePreviewData,
  sharedFileReaderService,
} from '../../file-operations/reading';
import {
  DownloadCleanupCriteria,
  DownloadSearchService,
  DownloadSortOrder,
  EnrichedDownloadRecord,
} from '../../file-operations/management';
import { DownloadsFilterStatus, useDownloadsStore } from '../../state/downloadsStore';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';

const searchEngine = new DownloadSearchService();

function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes <= 0 || !Number.isFinite(bytes)) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDurationMs(ms: number | undefined): string {
  if (ms === undefined || ms < 0 || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}m ${sec}s`;
}

function formatSpeed(bytesPerSec: number | undefined): string {
  if (!bytesPerSec || bytesPerSec <= 0 || !Number.isFinite(bytesPerSec)) return '—';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

function formatTimestamp(ts: number | undefined): string {
  if (!ts) return '—';
  return new Date(ts).toLocaleString();
}

function statusMeta(status: QuickFlowDownload['status']) {
  switch (status) {
    case 'completed':
      return {
        label: 'Completed',
        colorClass: 'text-emerald-600 dark:text-emerald-400',
        barClass: 'bg-emerald-500',
        Icon: CheckCircle2,
      };
    case 'in_progress':
      return {
        label: 'In Progress',
        colorClass: 'text-blue-600 dark:text-blue-400',
        barClass: 'bg-blue-500',
        Icon: Download,
      };
    case 'queued':
      return {
        label: 'Queued',
        colorClass: 'text-amber-600 dark:text-amber-400',
        barClass: 'bg-amber-500',
        Icon: Clock,
      };
    case 'failed':
      return {
        label: 'Failed',
        colorClass: 'text-rose-600 dark:text-rose-400',
        barClass: 'bg-rose-500',
        Icon: AlertCircle,
      };
    case 'cancelled':
    default:
      return {
        label: 'Cancelled',
        colorClass: 'text-slate-500 dark:text-slate-400',
        barClass: 'bg-slate-400 dark:bg-slate-600',
        Icon: XCircle,
      };
  }
}

const FILTER_TABS: Array<{ id: DownloadsFilterStatus; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'failed', label: 'Failed' },
  { id: 'cancelled', label: 'Cancelled' },
];

export const DownloadsDashboardView: React.FC = () => {
  const {
    snapshot,
    enrichedDownloads,
    categories,
    tagsCatalog,
    statistics,
    capabilities,
    loading,
    error,
    selectedDownloadId,
    filter,
    searchQuery,
    advancedFilters,
    hasPermission,
    includeBrowserHistory,
    setFilter,
    setSearchQuery,
    setAdvancedFilters,
    resetFilters,
    setSelectedDownloadId,
    setIncludeBrowserHistory,
    refreshState,
    requestDownloadsPermission,
    cancelDownload,
    retryDownload,
    pauseQueue,
    resumeQueue,
    clearHistory,
    createCategory,
    assignOrganization,
    showInFolder,
    openDownloadedFile,
    removeDownloadedFile,
    previewCleanup,
    executeCleanup,
  } = useDownloadsStore();

  const [verifiedPreview, setVerifiedPreview] = useState<{
    downloadId: string;
    match: DownloadMatchReport;
    preview: FilePreviewData;
  } | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);

  // Organization & Category UI state
  const [showNewCategoryInput, setShowNewCategoryInput] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [notesEditingForId, setNotesEditingForId] = useState<string | null>(null);

  // Explicit confirmation dialog for single disk file removal
  const [removeConfirmTarget, setRemoveConfirmTarget] = useState<{
    item: EnrichedDownloadRecord;
    alsoDeleteHistoryEntry: boolean;
  } | null>(null);

  // Honest MV3 rename disclosure state
  const [renameNoticeOpenForId, setRenameNoticeOpenForId] = useState<string | null>(null);

  // Cleanup Modal state
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [cleanupCriteria, setCleanupCriteria] = useState<DownloadCleanupCriteria>({
    olderThanDays: 30,
    keepMostRecent: 5,
    statusFilter: ['completed', 'failed', 'cancelled'],
    includeMissingFilesOnly: false,
    includePinned: false,
    category: '',
  });
  const [cleanupRemoveDisk, setCleanupRemoveDisk] = useState(false);
  const [cleanupEraseBrowser, setCleanupEraseBrowser] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const { filteredDownloads, searchError } = useMemo(() => {
    try {
      const matched = searchEngine.search(enrichedDownloads, {
        query: searchQuery,
        filenamePattern: advancedFilters.useRegex && searchQuery ? searchQuery : undefined,
        useRegex: advancedFilters.useRegex,
        status: filter === 'in_progress' ? 'all' : filter,
        sourceType: advancedFilters.sourceType,
        category: advancedFilters.category || undefined,
        tags: advancedFilters.tag ? [advancedFilters.tag] : undefined,
        extension: advancedFilters.extension || undefined,
        pinnedOnly: advancedFilters.pinnedOnly,
        sortBy: advancedFilters.sortBy,
        limit: 500,
      });

      const finalMatched =
        filter === 'in_progress'
          ? matched.filter((d) => d.status === 'in_progress' || d.status === 'queued')
          : matched;

      return { filteredDownloads: finalMatched, searchError: null as string | null };
    } catch (err) {
      return {
        filteredDownloads: enrichedDownloads,
        searchError: err instanceof Error ? err.message : 'Invalid search pattern.',
      };
    }
  }, [enrichedDownloads, filter, searchQuery, advancedFilters]);

  const selectedDownload: EnrichedDownloadRecord | null = useMemo(() => {
    return (
      filteredDownloads.find((d) => d.id === selectedDownloadId) ||
      enrichedDownloads.find((d) => d.id === selectedDownloadId) ||
      filteredDownloads[0] ||
      null
    );
  }, [filteredDownloads, enrichedDownloads, selectedDownloadId]);

  useEffect(() => {
    if (selectedDownload && notesEditingForId !== selectedDownload.id) {
      setNotesDraft(selectedDownload.metadata?.notes || '');
      setNotesEditingForId(selectedDownload.id);
    }
  }, [selectedDownload, notesEditingForId]);

  const cleanupPreviewData = useMemo(() => {
    if (!cleanupModalOpen) return null;
    return previewCleanup(cleanupCriteria);
  }, [cleanupModalOpen, cleanupCriteria, previewCleanup, enrichedDownloads]);

  const handleVerifyLocalDownload = async (dl: QuickFlowDownload) => {
    setVerifying(true);
    setVerifyError(null);
    try {
      const picked = await sharedFileReaderService.picker.openFilePicker({ multiple: false });
      if (picked.cancelled || picked.files.length === 0) return;
      const file = picked.files[0];
      const match = sharedFileReaderService.verifyDownloadedFileMatch(file, dl);
      const preview = await sharedFileReaderService.buildFilePreview(file);
      setVerifiedPreview({ downloadId: dl.id, match, preview });
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : 'Unable to preview local file.');
    } finally {
      setVerifying(false);
    }
  };

  const handleCreateCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const created = await createCategory(newCategoryName);
    if (created) {
      setNewCategoryName('');
      setShowNewCategoryInput(false);
    }
  };

  const handleAddTagToSelected = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDownload || !tagDraft.trim()) return;
    await assignOrganization(selectedDownload.id, { addTags: [tagDraft.trim()] });
    setTagDraft('');
  };

  const handleRunCleanupConfirm = async () => {
    setCleanupBusy(true);
    try {
      await executeCleanup(cleanupCriteria, {
        eraseBrowserHistory: cleanupEraseBrowser,
        removeFilesFromDisk: cleanupRemoveDisk,
        confirmed: true,
      });
      setCleanupModalOpen(false);
      setCleanupRemoveDisk(false);
    } finally {
      setCleanupBusy(false);
    }
  };

  const activeTotal = snapshot.counts.inProgress + snapshot.counts.queued;
  const failedCancelledTotal = snapshot.counts.failed + snapshot.counts.cancelled;
  const hasActiveFilters =
    filter !== 'all' ||
    Boolean(searchQuery) ||
    Boolean(advancedFilters.category) ||
    Boolean(advancedFilters.tag) ||
    advancedFilters.sourceType !== 'all' ||
    Boolean(advancedFilters.extension) ||
    advancedFilters.pinnedOnly;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Page Header */}
      <div className="px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Downloads &amp; File Management</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Organize workflow downloads, inspect transfer records, filter by categories or tags, and clean history safely.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {snapshot.isPaused ? (
            <button
              type="button"
              onClick={() => void resumeQueue()}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume Queue</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void pauseQueue()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause Queue</span>
            </button>
          )}

          {capabilities.showDefaultFolder && (
            <button
              type="button"
              onClick={() => void showInFolder()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Open Folder</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setCleanupModalOpen(true)}
            disabled={snapshot.counts.total === 0}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium disabled:opacity-40 flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Clean Up</span>
          </button>

          <button
            type="button"
            onClick={() => void clearHistory({ status: 'completed' })}
            disabled={snapshot.counts.completed === 0}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium disabled:opacity-40 transition whitespace-nowrap shrink-0"
          >
            Clear Completed
          </button>

          <button
            type="button"
            onClick={() => void clearHistory()}
            disabled={snapshot.counts.total === 0}
            className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-medium disabled:opacity-40 flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </button>

          <button
            type="button"
            onClick={() => void refreshState()}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Permission / Error Callouts */}
      {browserAdapter.isExtensionContext && !hasPermission && (
        <div className="mx-6 mt-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs">
              <div className="font-semibold text-amber-900 dark:text-amber-200">
                Optional &ldquo;downloads&rdquo; Permission Not Granted
              </div>
              <p className="text-amber-800 dark:text-amber-300/90 mt-0.5">
                QuickFlow requests the browser Downloads API permission only when needed to manage and download files into your Downloads folder.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void requestDownloadsPermission()}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition whitespace-nowrap shrink-0"
          >
            Grant Downloads Permission
          </button>
        </div>
      )}

      {(error || searchError) && (
        <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error || searchError}</span>
        </div>
      )}

      {/* 4-Metric Honest Summary Strip */}
      <div className="px-6 pt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Tracked
          </div>
          <div className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums flex items-baseline gap-2">
            <span>{statistics.totalCount}</span>
            <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
              {statistics.generatedFileCount} generated · {statistics.urlDownloadCount} URL
            </span>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Completed / Active
          </div>
          <div className="text-xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums flex items-baseline gap-2">
            <span>{statistics.completedCount}</span>
            {activeTotal > 0 && (
              <span className="text-[11px] font-normal text-blue-600 dark:text-blue-400">
                {activeTotal} active{snapshot.isPaused ? ' (paused)' : ''}
              </span>
            )}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Failed / Cancelled
          </div>
          <div className="text-xl font-semibold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
            {failedCancelledTotal}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Known Size Tracked
          </div>
          <div className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {statistics.knownSizeCount > 0 ? formatBytes(statistics.knownSizeBytes) : 'Unknown'}
          </div>
          {statistics.unknownSizeCount > 0 && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {statistics.unknownSizeCount} item{statistics.unknownSizeCount === 1 ? '' : 's'} with unknown size
            </div>
          )}
        </div>
      </div>

      {/* Filter & Organization Toolbar */}
      <div className="px-6 py-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            {FILTER_TABS.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select
              value={advancedFilters.category}
              onChange={(e) => setAdvancedFilters({ category: e.target.value })}
              aria-label="Filter by category"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.name}>
                  {cat.name}
                </option>
              ))}
            </select>

            {showNewCategoryInput ? (
              <form onSubmit={(e) => void handleCreateCategorySubmit(e)} className="flex items-center gap-1">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="New category"
                  className="w-32 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-2 py-1 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewCategoryInput(false);
                    setNewCategoryName('');
                  }}
                  className="p-1 text-slate-400 hover:text-slate-600"
                  aria-label="Cancel new category"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewCategoryInput(true)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs text-slate-700 dark:text-slate-300 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3 h-3" />
                <span>Category</span>
              </button>
            )}

            <select
              value={advancedFilters.tag}
              onChange={(e) => setAdvancedFilters({ tag: e.target.value })}
              aria-label="Filter by tag"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="">All Tags</option>
              {tagsCatalog.map((t) => (
                <option key={t} value={t}>
                  #{t}
                </option>
              ))}
            </select>

            <select
              value={advancedFilters.sourceType}
              onChange={(e) =>
                setAdvancedFilters({
                  sourceType: e.target.value as 'all' | 'url' | 'generated_file',
                })
              }
              aria-label="Filter by source type"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="all">All Sources</option>
              <option value="url">URL Downloads</option>
              <option value="generated_file">Generated Exports</option>
            </select>

            <select
              value={advancedFilters.sortBy}
              onChange={(e) =>
                setAdvancedFilters({ sortBy: e.target.value as DownloadSortOrder })
              }
              aria-label="Sort downloads"
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-700 dark:text-slate-200"
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="largest">Largest First</option>
              <option value="smallest">Smallest First</option>
              <option value="filename_az">Filename A–Z</option>
            </select>

            <div className="relative w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={advancedFilters.useRegex ? 'Regex filename pattern...' : 'Search filename, tag, workflow...'}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-4 flex-wrap">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={advancedFilters.pinnedOnly}
                onChange={(e) => setAdvancedFilters({ pinnedOnly: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <Pin className="w-3 h-3" />
              <span>Pinned only</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={advancedFilters.useRegex}
                onChange={(e) => setAdvancedFilters({ useRegex: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span>Regex search</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBrowserHistory}
                onChange={(e) => setIncludeBrowserHistory(e.target.checked)}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <History className="w-3.5 h-3.5" />
              <span>Include browser history</span>
            </label>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-blue-600 dark:text-blue-400 hover:underline text-[11px] font-medium whitespace-nowrap shrink-0"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Main Split Area: Download List + Selected Detail Inspector */}
      <div className="flex-1 min-h-0 px-6 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
        {/* Downloads List */}
        <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-0 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span className="font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              {filteredDownloads.length} download{filteredDownloads.length === 1 ? '' : 's'} shown
            </span>
            <span className="flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              Clearing history removes metadata only; disk removal requires explicit action
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredDownloads.length === 0 ? (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-8 text-center">
                <FolderOpen className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  No downloads match the current filters
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                  Run a workflow with Download File or Generate Dynamic Filename, or adjust the status, category, tag, and search filters above.
                </p>
              </div>
            ) : (
              filteredDownloads.map((item) => {
                const meta = statusMeta(item.status);
                const StatusIcon = meta.Icon;
                const selected = selectedDownload?.id === item.id;
                const isActive = item.status === 'in_progress' || item.status === 'queued';
                const hasKnownTotal = item.totalBytes > 0;
                const pct =
                  item.status === 'completed'
                    ? 100
                    : hasKnownTotal && typeof item.percentage === 'number'
                    ? Math.max(0, Math.min(100, item.percentage))
                    : null;
                const isPinned = Boolean(item.metadata?.pinned);
                const itemCategory = item.metadata?.categoryName;
                const itemTags = item.metadata?.tags || [];

                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedDownloadId(item.id)}
                    className={`p-3.5 cursor-pointer transition flex flex-col gap-2 ${
                      selected
                        ? 'bg-slate-50 dark:bg-slate-800/60'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <StatusIcon className={`w-4 h-4 shrink-0 ${meta.colorClass}`} />
                          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {item.metadata?.displayLabel || item.filename}
                          </span>
                          <span className={`text-[11px] font-medium shrink-0 ${meta.colorClass}`}>
                            {meta.label}
                          </span>
                        </div>

                        {/* Unboxed inline metadata row (zero static pills) */}
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          <span className="font-mono">{item.relativePath}</span>
                          {itemCategory && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-slate-700 dark:text-slate-300 font-medium">
                                {itemCategory}
                              </span>
                            </>
                          )}
                          {itemTags.length > 0 && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">
                                ·
                              </span>
                              <span>{itemTags.map((t) => `#${t}`).join(' ')}</span>
                            </>
                          )}
                          {isPinned && (
                            <>
                              <span className="mx-1.5" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-amber-600 dark:text-amber-400">Pinned</span>
                            </>
                          )}
                          <span className="mx-1.5" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono">
                            {item.sourceType === 'generated_file'
                              ? `Generated ${(item.format || 'file').toUpperCase()}`
                              : item.url}
                          </span>
                        </div>
                      </div>

                      {/* Row Actions */}
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          title={isPinned ? 'Unpin download' : 'Pin download to protect from cleanup'}
                          onClick={() =>
                            void assignOrganization(item.id, { pinned: !isPinned })
                          }
                          className={`p-1 rounded-md transition ${
                            isPinned
                              ? 'text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                          }`}
                        >
                          <Pin className="w-3.5 h-3.5" />
                        </button>

                        {isActive && (
                          <button
                            type="button"
                            onClick={() => void cancelDownload(item.id)}
                            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[11px] font-medium text-rose-600 dark:text-rose-400 transition whitespace-nowrap shrink-0"
                          >
                            Cancel
                          </button>
                        )}
                        {(item.status === 'failed' || item.status === 'cancelled') &&
                          item.canRetry &&
                          item.sourceType === 'url' && (
                            <button
                              type="button"
                              onClick={() => void retryDownload(item.id)}
                              className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-[11px] font-medium text-blue-600 dark:text-blue-400 flex items-center gap-1 transition whitespace-nowrap shrink-0"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}
                        {!isActive && (
                          <button
                            type="button"
                            title="Delete history entry (metadata only)"
                            onClick={() => void clearHistory({ downloadId: item.id })}
                            className="p-1 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 transition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Progress & Metrics */}
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-sm bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-200 ${meta.barClass}`}
                          style={{
                            width:
                              pct !== null
                                ? `${pct}%`
                                : item.status === 'in_progress'
                                ? '35%'
                                : '0%',
                          }}
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        <span>
                          {item.bytesReceived > 0 ? formatBytes(item.bytesReceived) : '0 B'}
                          {hasKnownTotal
                            ? ` / ${formatBytes(item.totalBytes)}`
                            : ' · Unknown total size'}
                          {pct !== null ? ` · ${pct.toFixed(0)}%` : ''}
                        </span>
                        <span>
                          {item.status === 'in_progress'
                            ? `${formatSpeed(item.speedBytesPerSec)} · ETA ${formatDurationMs(
                                item.estimatedRemainingMs
                              )}`
                            : item.workflowName
                            ? `${item.workflowName} · ${formatDurationMs(item.durationMs)}`
                            : formatDurationMs(item.durationMs)}
                        </span>
                      </div>

                      {item.error && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400">
                          {item.error}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Detail Inspector */}
        <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-0 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Download Details &amp; Organization</span>
            </div>
            {selectedDownload?.metadata?.pinned && (
              <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 flex items-center gap-1">
                <Bookmark className="w-3 h-3" />
                <span>Pinned</span>
              </span>
            )}
          </div>

          {!selectedDownload ? (
            <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400 text-center">
              Select a download item to inspect metadata, assign categories/tags, or manage the record.
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Filename</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100 break-all mt-0.5">
                  {selectedDownload.filename}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  Downloads Subpath
                </div>
                <div className="font-mono text-[11px] text-slate-800 dark:text-slate-200 break-all mt-0.5">
                  {selectedDownload.relativePath}
                </div>
              </div>

              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Source</div>
                <div className="mt-0.5 text-slate-800 dark:text-slate-200 flex items-start gap-1.5 break-all">
                  {selectedDownload.sourceType === 'generated_file' ? (
                    <span>
                      Generated {(selectedDownload.format || 'file').toUpperCase()}
                      {selectedDownload.sourceDataSummary
                        ? ` (${selectedDownload.sourceDataSummary})`
                        : ''}
                    </span>
                  ) : (
                    <>
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span className="font-mono text-[11px]">{selectedDownload.url}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Status</div>
                  <div className={`font-medium mt-0.5 ${statusMeta(selectedDownload.status).colorClass}`}>
                    {statusMeta(selectedDownload.status).label}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Browser ID</div>
                  <div className="font-mono mt-0.5 tabular-nums">
                    {selectedDownload.browserDownloadId ?? '—'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Received</div>
                  <div className="font-mono mt-0.5 tabular-nums">
                    {selectedDownload.bytesReceived > 0
                      ? formatBytes(selectedDownload.bytesReceived)
                      : '0 B'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Total Size</div>
                  <div className="font-mono mt-0.5 tabular-nums">
                    {formatBytes(selectedDownload.totalBytes)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Conflict Policy</div>
                  <div className="font-mono mt-0.5">{selectedDownload.conflictAction}</div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">MIME Type</div>
                  <div className="font-mono text-[11px] mt-0.5 truncate">
                    {selectedDownload.mimeType || '—'}
                  </div>
                </div>
              </div>

              {/* Organization Controls */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-slate-400" />
                  <span>Organization &amp; Metadata</span>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">
                    Category
                  </label>
                  <select
                    value={selectedDownload.metadata?.categoryName || ''}
                    onChange={(e) =>
                      void assignOrganization(selectedDownload.id, {
                        category: e.target.value || null,
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-800 dark:text-slate-200"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">
                    Tags
                  </label>
                  {(selectedDownload.metadata?.tags || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-1.5">
                      {(selectedDownload.metadata?.tags || []).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() =>
                            void assignOrganization(selectedDownload.id, { removeTags: [t] })
                          }
                          title="Click to remove tag"
                          className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-200 flex items-center gap-1 hover:border-rose-400 whitespace-nowrap shrink-0"
                        >
                          <span>#{t}</span>
                          <X className="w-3 h-3 text-slate-400" />
                        </button>
                      ))}
                    </div>
                  )}
                  <form onSubmit={(e) => void handleAddTagToSelected(e)} className="flex gap-1.5">
                    <input
                      type="text"
                      value={tagDraft}
                      onChange={(e) => setTagDraft(e.target.value)}
                      placeholder="Add tag..."
                      className="flex-1 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={!tagDraft.trim()}
                      className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      Add
                    </button>
                  </form>
                </div>

                <div>
                  <label className="text-[11px] text-slate-500 dark:text-slate-400 block mb-1">
                    Notes
                  </label>
                  <textarea
                    rows={2}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    onBlur={() => {
                      if ((selectedDownload.metadata?.notes || '') !== notesDraft) {
                        void assignOrganization(selectedDownload.id, { notes: notesDraft });
                      }
                    }}
                    placeholder="Record notes or audit context..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs resize-none"
                  />
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(selectedDownload.metadata?.pinned)}
                    onChange={(e) =>
                      void assignOrganization(selectedDownload.id, { pinned: e.target.checked })
                    }
                    className="rounded text-indigo-600"
                  />
                  <span>Pin download (protect from automated cleanup)</span>
                </label>
              </div>

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2 text-[11px] tabular-nums">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Workflow</div>
                  <div className="text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedDownload.workflowName || selectedDownload.workflowId || 'Manual / External'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Started</div>
                    <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                      {formatTimestamp(selectedDownload.startedAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 dark:text-slate-400">Completed</div>
                    <div className="text-slate-700 dark:text-slate-300 mt-0.5">
                      {formatTimestamp(selectedDownload.completedAt)}
                    </div>
                  </div>
                </div>
              </div>

              {selectedDownload.error && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-[11px] text-rose-700 dark:text-rose-300">
                  <div className="font-semibold">
                    Error{selectedDownload.errorCode ? ` (${selectedDownload.errorCode})` : ''}
                  </div>
                  <div className="mt-0.5">{selectedDownload.error}</div>
                </div>
              )}

              {/* File & History Actions */}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!capabilities.show || typeof selectedDownload.browserDownloadId !== 'number'}
                    onClick={() => void showInFolder(selectedDownload.id)}
                    title={
                      capabilities.show
                        ? 'Reveal file in system downloads folder'
                        : 'Folder reveal requires the extension runtime with a browser download ID'
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Show in Folder</span>
                  </button>

                  <button
                    type="button"
                    disabled={
                      selectedDownload.status !== 'completed' ||
                      !capabilities.open ||
                      typeof selectedDownload.browserDownloadId !== 'number'
                    }
                    onClick={() => void openDownloadedFile(selectedDownload.id)}
                    title="Open completed file in default application"
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition whitespace-nowrap shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open File</span>
                  </button>
                </div>

                {/* Honest Rename Notice */}
                <button
                  type="button"
                  onClick={() =>
                    setRenameNoticeOpenForId(
                      renameNoticeOpenForId === selectedDownload.id ? null : selectedDownload.id
                    )
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition text-left flex items-center justify-between"
                >
                  <span>Rename File / Browser Support Info</span>
                  <span className="text-[10px] text-slate-400">MV3 Limitation</span>
                </button>

                {renameNoticeOpenForId === selectedDownload.id && (
                  <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-300 space-y-1.5">
                    <div className="font-medium flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Completed Files Cannot Be Renamed In Place</span>
                    </div>
                    <p className="leading-relaxed">
                      Chrome and Firefox WebExtensions MV3 do not allow renaming completed downloads on disk. Use the &ldquo;Generate Dynamic Filename&rdquo; block before downloading to assign structured names automatically.
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={
                      selectedDownload.status === 'in_progress' ||
                      selectedDownload.status === 'queued'
                    }
                    onClick={() => void clearHistory({ downloadId: selectedDownload.id })}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition whitespace-nowrap shrink-0"
                  >
                    Delete History Only
                  </button>

                  <button
                    type="button"
                    disabled={
                      selectedDownload.status !== 'completed' ||
                      !capabilities.removeFile ||
                      typeof selectedDownload.browserDownloadId !== 'number'
                    }
                    onClick={() =>
                      setRemoveConfirmTarget({
                        item: selectedDownload,
                        alsoDeleteHistoryEntry: false,
                      })
                    }
                    title={
                      capabilities.removeFile
                        ? 'Permanently delete completed file from disk'
                        : 'Disk file deletion requires completed download & browser extension capability'
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 text-[11px] font-medium text-rose-600 dark:text-rose-400 transition whitespace-nowrap shrink-0"
                  >
                    Remove File (Disk)
                  </button>
                </div>
              </div>

              {selectedDownload.status === 'completed' && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                  <button
                    type="button"
                    disabled={verifying}
                    onClick={() => void handleVerifyLocalDownload(selectedDownload)}
                    className="w-full py-1.5 px-3 rounded-lg border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 hover:bg-violet-100 dark:hover:bg-violet-950/50 text-violet-800 dark:text-violet-200 text-xs font-medium flex items-center justify-center gap-1.5 transition"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>{verifying ? 'Inspecting file...' : 'Verify & Preview Local File'}</span>
                  </button>
                  <p className="text-[10px] text-slate-400 leading-relaxed">
                    Extensions cannot silently read files on disk. Select the saved file to verify name/size and preview contents locally.
                  </p>

                  {verifyError && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">{verifyError}</div>
                  )}

                  {verifiedPreview && verifiedPreview.downloadId === selectedDownload.id && (
                    <div className="space-y-2">
                      <div className="text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center justify-between">
                        <span>Verification:</span>
                        <span className="font-mono uppercase">{verifiedPreview.match.matchConfidence}</span>
                      </div>
                      <FilePreviewPanel
                        preview={verifiedPreview.preview}
                        onClear={() => setVerifiedPreview(null)}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Confirmation Dialog for Removing File from Disk */}
      {removeConfirmTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Remove Downloaded File from Disk"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Remove Downloaded File from Disk?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRemoveConfirmTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3 text-xs">
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                This permanently deletes <strong className="font-mono">{removeConfirmTarget.item.filename}</strong> from your browser downloads folder using <code className="font-mono">downloads.removeFile()</code>. This action cannot be undone.
              </p>
              <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={removeConfirmTarget.alsoDeleteHistoryEntry}
                  onChange={(e) =>
                    setRemoveConfirmTarget({
                      ...removeConfirmTarget,
                      alsoDeleteHistoryEntry: e.target.checked,
                    })
                  }
                  className="rounded text-rose-600"
                />
                <span>Also remove this record from QuickFlow download history</span>
              </label>
            </div>
            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemoveConfirmTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = removeConfirmTarget;
                  setRemoveConfirmTarget(null);
                  void removeDownloadedFile(target.item.id, {
                    confirmed: true,
                    alsoDeleteHistoryEntry: target.alsoDeleteHistoryEntry,
                  });
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium"
              >
                Delete File from Disk
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cleanup Preview & Safe Execution Modal */}
      {cleanupModalOpen && cleanupPreviewData && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Clean Up Download History"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Clean Up Download History
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCleanupModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block mb-1">
                    Older Than (Days)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={cleanupCriteria.olderThanDays ?? ''}
                    onChange={(e) =>
                      setCleanupCriteria({
                        ...cleanupCriteria,
                        olderThanDays:
                          e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block mb-1">
                    Keep Most Recent
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={cleanupCriteria.keepMostRecent ?? ''}
                    onChange={(e) =>
                      setCleanupCriteria({
                        ...cleanupCriteria,
                        keepMostRecent:
                          e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block mb-1">
                    Category
                  </label>
                  <select
                    value={cleanupCriteria.category || ''}
                    onChange={(e) =>
                      setCleanupCriteria({ ...cleanupCriteria, category: e.target.value || undefined })
                    }
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  >
                    <option value="">All</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanupCriteria.includeMissingFilesOnly)}
                    onChange={(e) =>
                      setCleanupCriteria({
                        ...cleanupCriteria,
                        includeMissingFilesOnly: e.target.checked,
                      })
                    }
                    className="rounded text-indigo-600"
                  />
                  <span>Only entries whose file is reported missing</span>
                </label>
                <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(cleanupCriteria.includePinned)}
                    onChange={(e) =>
                      setCleanupCriteria({
                        ...cleanupCriteria,
                        includePinned: e.target.checked,
                      })
                    }
                    className="rounded text-indigo-600"
                  />
                  <span>Include pinned records (preserved by default)</span>
                </label>
                <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cleanupEraseBrowser}
                    onChange={(e) => setCleanupEraseBrowser(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  <span>Also erase matched IDs from browser download history</span>
                </label>
                <label className="flex items-center gap-2 text-[11px] text-rose-700 dark:text-rose-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cleanupRemoveDisk}
                    disabled={!capabilities.removeFile}
                    onChange={(e) => setCleanupRemoveDisk(e.target.checked)}
                    className="rounded text-rose-600"
                  />
                  <span>
                    Also delete matched completed files from disk (irreversible)
                    {!capabilities.removeFile ? ' — unavailable in current runtime' : ''}
                  </span>
                </label>
              </div>

              {/* Dry-Run Preview Summary */}
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                  <span>Dry-Run Preview</span>
                  <span className="tabular-nums">
                    {cleanupPreviewData.matchedCount} record{cleanupPreviewData.matchedCount === 1 ? '' : 's'} matched
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                  Known size: {cleanupPreviewData.knownBytesFreedEstimate > 0 ? formatBytes(cleanupPreviewData.knownBytesFreedEstimate) : '0 B'}
                  {cleanupPreviewData.unknownSizeCount > 0 &&
                    ` · ${cleanupPreviewData.unknownSizeCount} unknown size`}
                  {cleanupPreviewData.skippedPinnedCount > 0 &&
                    ` · ${cleanupPreviewData.skippedPinnedCount} pinned skipped`}
                </div>
                {cleanupPreviewData.matchedItems.length > 0 && (
                  <div className="max-h-28 overflow-y-auto border-t border-slate-200 dark:border-slate-800 pt-1.5 space-y-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                    {cleanupPreviewData.matchedItems.slice(0, 12).map((m) => (
                      <div key={m.id} className="truncate">
                        {m.filename}
                      </div>
                    ))}
                    {cleanupPreviewData.matchedItems.length > 12 && (
                      <div>+{cleanupPreviewData.matchedItems.length - 12} more...</div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCleanupModalOpen(false)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={cleanupBusy || cleanupPreviewData.matchedCount === 0}
                onClick={() => void handleRunCleanupConfirm()}
                className={`px-3 py-1.5 rounded-lg text-white text-xs font-medium disabled:opacity-40 transition whitespace-nowrap shrink-0 ${
                  cleanupRemoveDisk
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
                }`}
              >
                {cleanupBusy
                  ? 'Cleaning...'
                  : cleanupRemoveDisk
                  ? `Clean ${cleanupPreviewData.matchedCount} Entries & Delete Disk Files`
                  : `Clean ${cleanupPreviewData.matchedCount} History Entries`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
