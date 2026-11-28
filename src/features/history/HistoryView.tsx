import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileBarChart2,
  History,
  Search,
  Trash2,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { useDebugStore } from '../../state/debugStore';

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export const HistoryView: React.FC = () => {
  const {
    historyRecords,
    isLoadingHistory,
    loadHistory,
    deleteHistoryRecord,
    clearOldHistory,
    setSelectedReportRecord,
  } = useDebugStore();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'failed' | 'cancelled'>('all');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'duration_desc'>('newest');

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = historyRecords.filter((rec) => {
      if (statusFilter !== 'all' && rec.status !== statusFilter) return false;
      if (
        q &&
        !rec.workflowName.toLowerCase().includes(q) &&
        !rec.executionId.toLowerCase().includes(q) &&
        !(rec.errorSummary || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortOrder === 'oldest') return a.startedAt - b.startedAt;
      if (sortOrder === 'duration_desc') return b.durationMs - a.durationMs;
      return b.startedAt - a.startedAt;
    });
    return list;
  }, [historyRecords, search, statusFilter, sortOrder]);

  return (
    <div className="flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Header */}
      <div className="h-12 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between gap-4 shrink-0 select-none">
        <div className="flex items-center gap-3">
          <History className="w-4 h-4 text-indigo-500" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Execution History &amp; Reports
          </h2>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono tabular-nums">
            {filtered.length} runs
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search runs..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 pr-3 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 w-44 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            <option value="all">All Statuses</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as any)}
            className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="duration_desc">Longest Duration</option>
          </select>

          {historyRecords.length > 0 && (
            <button
              onClick={() => void clearOldHistory(0)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear History
            </button>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-5xl mx-auto">
          {isLoadingHistory ? (
            <div className="p-12 text-center text-xs text-slate-400">Loading execution history...</div>
          ) : filtered.length === 0 ? (
            <div className="max-w-md mx-auto mt-12 text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8">
              <History className="w-8 h-8 text-indigo-500 mx-auto mb-3" />
              <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-1.5">
                {historyRecords.length === 0 ? 'No Execution History Yet' : 'No Matching Runs'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Completed, failed, and stopped workflow executions are recorded automatically with full node diagnostics and timelines.
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
              {filtered.map((rec) => (
                <div
                  key={rec.executionId}
                  className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {rec.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : rec.status === 'failed' ? (
                      <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                          {rec.workflowName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                            rec.status === 'completed'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : rec.status === 'failed'
                              ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                              : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                          }`}
                        >
                          {rec.status}
                        </span>
                        {rec.retryOfExecutionId && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                            Retry
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center gap-2 flex-wrap">
                        <span>{rec.executionId}</span>
                        <span>•</span>
                        <span>{new Date(rec.startedAt).toLocaleString()}</span>
                      </div>

                      {rec.errorSummary && (
                        <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-1 truncate max-w-2xl">
                          {rec.errorSummary}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <div className="text-right font-mono tabular-nums text-[11px]">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {formatDuration(rec.durationMs)}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {rec.completedSteps}/{rec.totalSteps} steps
                      </div>
                    </div>

                    <button
                      onClick={() => setSelectedReportRecord(rec)}
                      className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 flex items-center gap-1.5 transition"
                    >
                      <FileBarChart2 className="w-3.5 h-3.5" />
                      Report
                    </button>

                    <button
                      onClick={() => void deleteHistoryRecord(rec.executionId)}
                      title="Delete execution record"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
