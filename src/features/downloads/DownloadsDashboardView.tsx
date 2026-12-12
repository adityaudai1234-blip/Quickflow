import React, { useEffect, useMemo } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  FileCode2,
  FolderOpen,
  History,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  XCircle,
} from 'lucide-react';
import { browserAdapter } from '../../core/browser/adapter';
import { FilePreviewPanel } from '../../components/panels/FilePreviewPanel';
import {
  DownloadMatchReport,
  FilePreviewData,
  sharedFileReaderService,
} from '../../file-operations/reading';
import { DownloadsFilterStatus, useDownloadsStore } from '../../state/downloadsStore';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';

function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes < 0 || !Number.isFinite(bytes)) return 'Unknown size';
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
    loading,
    error,
    selectedDownloadId,
    filter,
    searchQuery,
    hasPermission,
    includeBrowserHistory,
    setFilter,
    setSearchQuery,
    setSelectedDownloadId,
    setIncludeBrowserHistory,
    refreshState,
    requestDownloadsPermission,
    cancelDownload,
    retryDownload,
    pauseQueue,
    resumeQueue,
    clearHistory,
  } = useDownloadsStore();

  const [verifiedPreview, setVerifiedPreview] = React.useState<{
    downloadId: string;
    match: DownloadMatchReport;
    preview: FilePreviewData;
  } | null>(null);
  const [verifyError, setVerifyError] = React.useState<string | null>(null);
  const [verifying, setVerifying] = React.useState(false);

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

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  const filteredDownloads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snapshot.downloads.filter((item) => {
      const matchesStatus =
        filter === 'all'
          ? true
          : filter === 'in_progress'
          ? item.status === 'in_progress' || item.status === 'queued'
          : item.status === filter;

      const matchesSearch =
        !q ||
        item.filename.toLowerCase().includes(q) ||
        item.relativePath.toLowerCase().includes(q) ||
        item.url.toLowerCase().includes(q) ||
        (item.workflowName || '').toLowerCase().includes(q);

      return matchesStatus && matchesSearch;
    });
  }, [snapshot.downloads, filter, searchQuery]);

  const selectedDownload = useMemo(() => {
    return (
      filteredDownloads.find((d) => d.id === selectedDownloadId) ||
      snapshot.downloads.find((d) => d.id === selectedDownloadId) ||
      filteredDownloads[0] ||
      null
    );
  }, [filteredDownloads, snapshot.downloads, selectedDownloadId]);

  const activeTotal = snapshot.counts.inProgress + snapshot.counts.queued;
  const failedCancelledTotal = snapshot.counts.failed + snapshot.counts.cancelled;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Page Header */}
      <div className="px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Download className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Downloads &amp; File Operations</span>
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Track workflow file downloads, monitor queue progress, and inspect transfer outcomes.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {snapshot.isPaused ? (
            <button
              type="button"
              onClick={() => void resumeQueue()}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium flex items-center gap-1.5 transition"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Resume Queue</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void pauseQueue()}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-1.5 transition"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>Pause Queue</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void clearHistory({ status: 'completed' })}
            disabled={snapshot.counts.completed === 0}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium disabled:opacity-40 transition"
          >
            Clear Completed
          </button>

          <button
            type="button"
            onClick={() => void clearHistory()}
            disabled={snapshot.counts.total === 0}
            className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-medium disabled:opacity-40 flex items-center gap-1.5 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear History</span>
          </button>

          <button
            type="button"
            onClick={() => void refreshState()}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium flex items-center gap-1.5 transition"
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
                QuickFlow requests the browser Downloads API permission only when needed to save files into your Downloads folder.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void requestDownloadsPermission()}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold transition"
          >
            Grant Downloads Permission
          </button>
        </div>
      )}

      {error && (
        <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 4-Metric Summary Strip */}
      <div className="px-6 pt-4 grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Total Tracked
          </div>
          <div className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {snapshot.counts.total}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Active / Queued
          </div>
          <div className="text-xl font-semibold text-blue-600 dark:text-blue-400 mt-1 tabular-nums">
            {activeTotal}
            {snapshot.isPaused && (
              <span className="ml-2 text-xs font-normal text-amber-600 dark:text-amber-400">
                Queue paused
              </span>
            )}
          </div>
        </div>
        <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Completed
          </div>
          <div className="text-xl font-semibold text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {snapshot.counts.completed}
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
      </div>

      {/* Filter & Search Toolbar */}
      <div className="px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition ${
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

        <div className="flex items-center gap-3 flex-wrap">
          <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={includeBrowserHistory}
              onChange={(e) => setIncludeBrowserHistory(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-0"
            />
            <History className="w-3.5 h-3.5" />
            <span>Include browser history</span>
          </label>

          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter filename, path, workflow..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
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
              Clearing history removes metadata only; files on disk remain untouched
            </span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/80">
            {filteredDownloads.length === 0 ? (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center p-8 text-center">
                <FolderOpen className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  No downloads match the current view
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                  Run a workflow containing a Download File, Download Generated File, or Download Multiple Files block to monitor transfers here.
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
                            {item.filename}
                          </span>
                          <span className={`text-[11px] font-medium shrink-0 ${meta.colorClass}`}>
                            {meta.label}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate font-mono">
                          {item.relativePath} · {item.sourceType === 'generated_file' ? `Generated ${(item.format || 'file').toUpperCase()}` : item.url}
                        </div>
                      </div>

                      {/* Row Actions */}
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {isActive && (
                          <button
                            type="button"
                            onClick={() => void cancelDownload(item.id)}
                            className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-[11px] font-medium text-rose-600 dark:text-rose-400 transition"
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
                              className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-blue-50 dark:hover:bg-blue-950/30 text-[11px] font-medium text-blue-600 dark:text-blue-400 flex items-center gap-1 transition"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Retry</span>
                            </button>
                          )}
                        {!isActive && (
                          <button
                            type="button"
                            title="Remove record from history"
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
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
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
                          {formatBytes(item.bytesReceived)}
                          {hasKnownTotal
                            ? ` / ${formatBytes(item.totalBytes)}`
                            : item.status === 'in_progress'
                            ? ' · Unknown total size'
                            : ''}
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
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <FileCode2 className="w-3.5 h-3.5 text-slate-500" />
            <span>Download Details</span>
          </div>

          {!selectedDownload ? (
            <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400 text-center">
              Select a download item to inspect transfer metadata, workflow source, and paths.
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

              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800">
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
                    {formatBytes(selectedDownload.bytesReceived)}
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

              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Workflow</div>
                  <div className="text-slate-800 dark:text-slate-200 mt-0.5">
                    {selectedDownload.workflowName || selectedDownload.workflowId || 'Manual / External'}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] tabular-nums">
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
                    Extensions cannot silently access your Downloads folder. Select the saved file to verify size/name and preview contents locally.
                  </p>

                  {verifyError && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">
                      {verifyError}
                    </div>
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
    </div>
  );
};
