import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Search,
  Download,
  Trash2,
  Terminal,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Info,
  Bug,
  ArrowUpRight,
  Play,
  Copy,
  Check,
  ArrowDownUp,
  X,
} from 'lucide-react';
import {
  ExecutionError,
  ExecutionLogCategory,
  ExecutionLogEntry,
  ExecutionLogLevel,
} from '../../core/execution/types';
import { useExecutionStore } from '../../state/executionStore';
import { useDebugStore } from '../../state/debugStore';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { notify } from '../../state/toastStore';

function formatLogTimestamp(ts: number): string {
  const date = new Date(ts);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

const LOG_CATEGORIES: Array<'all' | ExecutionLogCategory> = [
  'all',
  'workflow',
  'node',
  'browser',
  'navigation',
  'pagination',
  'transformation',
  'export',
  'download',
  'file_reading',
  'advanced_file_management',
  'variable',
  'condition',
  'loop',
  'debugger',
  'recovery',
  'permission',
  'control',
  'system',
  'execution',
];

const PAGE_SIZE = 150;

export const LogsView: React.FC = () => {
  const [selectedRunId, setSelectedRunId] = useState<'live' | string>('live');
  const [logFilter, setLogFilter] = useState<'all' | ExecutionLogLevel>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExecutionLogCategory>('all');
  const [nodeFilter, setNodeFilter] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [selectedLog, setSelectedLog] = useState<ExecutionLogEntry | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const snapshot = useExecutionStore((s) => s.snapshot);
  const isRunning = useExecutionStore((s) => s.isRunning);
  const clearLogs = useExecutionStore((s) => s.clearLogs);
  const startExecution = useExecutionStore((s) => s.startExecution);

  const historyRecords = useDebugStore((s) => s.historyRecords);
  const loadHistory = useDebugStore((s) => s.loadHistory);
  const setDebuggerOpen = useDebugStore((s) => s.setDebuggerOpen);
  const setDebuggerTab = useDebugStore((s) => s.setDebuggerTab);

  const workflow = useWorkflowStore((s) => s.workflow);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const setActiveNav = useUIStore((s) => s.setActiveNav);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const activeRunMeta = useMemo(() => {
    if (selectedRunId === 'live' || (snapshot && snapshot.executionId === selectedRunId)) {
      if (!snapshot) return null;
      return {
        isLive: true,
        executionId: snapshot.executionId,
        workflowId: snapshot.workflowId,
        workflowName: snapshot.workflowName,
        status: snapshot.status,
        error: snapshot.error,
        currentStepIndex: snapshot.currentStepIndex,
        totalExecutableNodes: snapshot.totalExecutableNodes,
        currentTabId: snapshot.currentTabId,
        logs: snapshot.logs ?? [],
      };
    }

    const hist = historyRecords.find((r) => r.executionId === selectedRunId);
    if (!hist) {
      if (!snapshot) return null;
      return {
        isLive: true,
        executionId: snapshot.executionId,
        workflowId: snapshot.workflowId,
        workflowName: snapshot.workflowName,
        status: snapshot.status,
        error: snapshot.error,
        currentStepIndex: snapshot.currentStepIndex,
        totalExecutableNodes: snapshot.totalExecutableNodes,
        currentTabId: snapshot.currentTabId,
        logs: snapshot.logs ?? [],
      };
    }

    return {
      isLive: false,
      executionId: hist.executionId,
      workflowId: hist.workflowId,
      workflowName: hist.workflowName,
      status: hist.status,
      error: hist.error as ExecutionError | null,
      currentStepIndex: hist.completedSteps,
      totalExecutableNodes: hist.totalSteps,
      currentTabId: null as number | null,
      logs: hist.logs ?? [],
    };
  }, [selectedRunId, snapshot, historyRecords]);

  const logs = activeRunMeta?.logs ?? [];

  const distinctNodes = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of logs) {
      if (l.nodeId) {
        map.set(l.nodeId, l.nodeName || l.nodeId);
      }
    }
    return Array.from(map.entries());
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = logs.filter((entry) => {
      if (logFilter !== 'all' && entry.level !== logFilter) return false;
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (nodeFilter !== 'all' && entry.nodeId !== nodeFilter) return false;
      if (!query) return true;
      return (
        entry.message.toLowerCase().includes(query) ||
        (entry.nodeName || '').toLowerCase().includes(query) ||
        (entry.nodeId || '').toLowerCase().includes(query) ||
        (entry.nodeType || '').toLowerCase().includes(query) ||
        (entry.category || '').toLowerCase().includes(query) ||
        (entry.errorDetails || '').toLowerCase().includes(query)
      );
    });
    return sortOrder === 'desc' ? [...list].reverse() : list;
  }, [logs, logFilter, categoryFilter, nodeFilter, searchQuery, sortOrder]);

  const visibleLogs = useMemo(
    () => filteredLogs.slice(0, visibleLimit),
    [filteredLogs, visibleLimit]
  );

  useEffect(() => {
    setVisibleLimit(PAGE_SIZE);
  }, [selectedRunId, logFilter, categoryFilter, nodeFilter, searchQuery]);

  useEffect(() => {
    if (
      autoScroll &&
      sortOrder === 'asc' &&
      activeRunMeta?.isLive &&
      scrollContainerRef.current
    ) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [filteredLogs.length, autoScroll, sortOrder, activeRunMeta?.isLive]);

  const handleJumpToNode = (nodeId: string) => {
    setActiveNav('canvas');
    setActiveTab('editor');
    selectNode(nodeId);
    setDebuggerOpen(true);
    setDebuggerTab('inspector');
  };

  const handleCopyText = async (text: string, labelId: string, toastLabel: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(labelId);
      setTimeout(() => setCopiedId((prev) => (prev === labelId ? null : prev)), 1500);
      notify.success('Copied', toastLabel);
    } catch {
      notify.error('Copy Failed', 'Clipboard permission is unavailable.');
    }
  };

  const handleExportLogs = () => {
    if (!activeRunMeta || logs.length === 0) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      executionId: activeRunMeta.executionId,
      workflowId: activeRunMeta.workflowId,
      workflowName: activeRunMeta.workflowName,
      status: activeRunMeta.status,
      error: activeRunMeta.error ?? null,
      logs: filteredLogs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quickflow-logs-${activeRunMeta.executionId}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const levelBadge = (level: ExecutionLogEntry['level']) => {
    switch (level) {
      case 'debug':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            <Bug className="w-3 h-3" />
            debug
          </span>
        );
      case 'success':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
            <CheckCircle2 className="w-3 h-3" />
            success
          </span>
        );
      case 'warning':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/70 dark:border-amber-800/60">
            <AlertTriangle className="w-3 h-3" />
            warn
          </span>
        );
      case 'error':
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200/70 dark:border-rose-800/60">
            <AlertCircle className="w-3 h-3" />
            error
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60">
            <Info className="w-3 h-3" />
            info
          </span>
        );
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Logs View Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 select-none">
        <div className="flex items-center gap-2.5 min-w-0">
          <Terminal className="w-4 h-4 text-indigo-500 shrink-0" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 truncate">
            Structured Logs
          </h2>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono tabular-nums shrink-0">
            {filteredLogs.length} / {logs.length}
          </span>
          {isRunning && activeRunMeta?.isLive && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-semibold">
              Live
            </span>
          )}
        </div>

        {/* Filters and actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Execution Selector */}
          <select
            value={selectedRunId}
            onChange={(e) => {
              setSelectedRunId(e.target.value);
              setNodeFilter('all');
              setSelectedLog(null);
            }}
            aria-label="Select execution run"
            className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 max-w-[200px]"
          >
            {snapshot && (
              <option value="live">
                Live/Current: {snapshot.workflowName} ({snapshot.status})
              </option>
            )}
            {historyRecords
              .filter((h) => !snapshot || h.executionId !== snapshot.executionId)
              .map((h) => (
                <option key={h.executionId} value={h.executionId}>
                  {new Date(h.startedAt).toLocaleTimeString()} — {h.workflowName} ({h.status})
                </option>
              ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search logs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 w-36"
            />
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-[11px]">
            {(['all', 'debug', 'info', 'success', 'warning', 'error'] as const).map((lvl) => (
              <button
                key={lvl}
                onClick={() => setLogFilter(lvl)}
                className={`px-2 py-0.5 rounded uppercase font-medium transition ${
                  logFilter === lvl
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {lvl === 'warning' ? 'warn' : lvl}
              </button>
            ))}
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as any)}
            aria-label="Filter by category"
            className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300"
          >
            {LOG_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat === 'all' ? 'All Categories' : cat}
              </option>
            ))}
          </select>

          {distinctNodes.length > 0 && (
            <select
              value={nodeFilter}
              onChange={(e) => setNodeFilter(e.target.value)}
              aria-label="Filter by node"
              className="px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 max-w-[150px]"
            >
              <option value="all">All Blocks</option>
              {distinctNodes.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={() => setSortOrder((s) => (s === 'asc' ? 'desc' : 'asc'))}
            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-800 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1"
            title="Toggle chronological sort direction"
          >
            <ArrowDownUp className="w-3 h-3" />
            {sortOrder === 'asc' ? 'Oldest' : 'Newest'}
          </button>

          <button
            onClick={() => setAutoScroll((v) => !v)}
            className={`px-2 py-1 rounded-lg border text-[11px] font-medium transition ${
              autoScroll
                ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
            }`}
            title="Toggle auto-scroll to latest entry"
          >
            Auto-scroll
          </button>

          <button
            onClick={() =>
              void handleCopyText(
                JSON.stringify(filteredLogs, null, 2),
                'all',
                `Copied ${filteredLogs.length} filtered log entries.`
              )
            }
            disabled={filteredLogs.length === 0}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition"
            title="Copy filtered logs as JSON"
            aria-label="Copy filtered logs as JSON"
          >
            {copiedId === 'all' ? (
              <Check className="w-3.5 h-3.5 text-emerald-500" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            onClick={handleExportLogs}
            disabled={filteredLogs.length === 0}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition"
            title="Export execution logs as JSON"
            aria-label="Export execution logs as JSON"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          {activeRunMeta?.isLive && (
            <button
              onClick={() => {
                setSelectedLog(null);
                void clearLogs();
              }}
              disabled={logs.length === 0}
              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 transition"
              title="Clear live execution logs"
              aria-label="Clear live execution logs"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Run summary banner */}
      {activeRunMeta && (
        <div className="px-6 py-2 bg-white/70 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
              {activeRunMeta.workflowName}
            </span>
            <span className="font-mono text-[10px] text-slate-400 truncate">
              {activeRunMeta.executionId}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                activeRunMeta.status === 'completed'
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                  : activeRunMeta.status === 'failed'
                  ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                  : activeRunMeta.status === 'paused'
                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                  : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
              }`}
            >
              {activeRunMeta.status}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
            Steps: {activeRunMeta.currentStepIndex}/{activeRunMeta.totalExecutableNodes}
            {activeRunMeta.currentTabId !== null ? ` • Tab #${activeRunMeta.currentTabId}` : ''}
          </div>
        </div>
      )}

      {/* Main Content + Detail Drawer */}
      {logs.length === 0 ? (
        <div className="flex-1 flex items-center justify-center p-8 select-none">
          <div className="max-w-md w-full text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 mx-auto flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-4">
              <FileText className="w-6 h-6" />
            </div>

            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
              No Execution Logs Recorded Yet
            </h3>

            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
              Run or debug your workflow from the toolbar to inspect structured timestamped events, variable mutations, branch choices, and error diagnostics here.
            </p>

            <div className="flex items-center justify-center gap-2.5">
              <button
                onClick={() => void startExecution(workflow)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs flex items-center gap-1.5 transition"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                Run Current Workflow
              </button>
              <button
                onClick={() => {
                  setActiveNav('canvas');
                  setActiveTab('editor');
                }}
                className="px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition"
              >
                Back to Editor
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-1.5">
            {visibleLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No log entries match your current filter criteria.
              </div>
            ) : (
              visibleLogs.map((entry) => {
                const isSelected = selectedLog?.id === entry.id;
                const hasExtra = Boolean(entry.errorDetails || entry.metadata);
                return (
                  <div
                    key={entry.id}
                    onClick={() => setSelectedLog(entry)}
                    className={`cursor-pointer bg-white dark:bg-slate-900 border rounded-xl px-3.5 py-2 text-xs shadow-2xs transition ${
                      isSelected
                        ? 'border-indigo-400 dark:border-indigo-600 ring-1 ring-indigo-500/20'
                        : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="font-mono tabular-nums text-[11px] text-slate-400 shrink-0 pt-0.5">
                        {formatLogTimestamp(entry.timestamp)}
                      </span>

                      <div className="shrink-0 pt-0.5">{levelBadge(entry.level)}</div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center flex-wrap gap-2">
                          {entry.nodeId && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleJumpToNode(entry.nodeId!);
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-medium text-[11px] transition"
                              title={`Inspect block ${entry.nodeId} in Canvas`}
                            >
                              <span>{entry.nodeName || entry.nodeId}</span>
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                          {entry.category && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/50 dark:border-indigo-800/50">
                              {entry.category}
                            </span>
                          )}
                          <span className="text-slate-800 dark:text-slate-200 break-words">
                            {entry.message}
                          </span>
                          {hasExtra && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              [details]
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopyText(
                            JSON.stringify(entry, null, 2),
                            entry.id,
                            'Copied log entry JSON.'
                          );
                        }}
                        title="Copy log entry JSON"
                        aria-label="Copy log entry JSON"
                        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded shrink-0"
                      >
                        {copiedId === entry.id ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )}

            {filteredLogs.length > visibleLimit && (
              <div className="pt-2 flex items-center justify-center gap-2">
                <button
                  onClick={() => setVisibleLimit((v) => v + PAGE_SIZE)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-slate-50"
                >
                  Load more (+{Math.min(PAGE_SIZE, filteredLogs.length - visibleLimit)})
                </button>
                <button
                  onClick={() => setVisibleLimit(filteredLogs.length)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-500 hover:bg-slate-50"
                >
                  Show all ({filteredLogs.length})
                </button>
              </div>
            )}
          </div>

          {/* Selected Log Detail Drawer */}
          {selectedLog && (
            <aside className="w-80 lg:w-96 border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0 overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Log Entry Details
                </span>
                <button
                  onClick={() => setSelectedLog(null)}
                  aria-label="Close log details drawer"
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="p-4 overflow-y-auto flex-1 space-y-3 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Level / Category</span>
                    <div className="flex items-center gap-1.5">
                      {levelBadge(selectedLog.level)}
                      {selectedLog.category && (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px]">
                          {selectedLog.category}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Timestamp</span>
                    <span className="font-mono text-[11px]">
                      {new Date(selectedLog.timestamp).toLocaleString()}
                    </span>
                  </div>
                  {selectedLog.nodeId && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-400">Block</span>
                      <button
                        onClick={() => handleJumpToNode(selectedLog.nodeId!)}
                        className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium flex items-center gap-1"
                      >
                        {selectedLog.nodeName || selectedLog.nodeId}
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                    Message
                  </span>
                  <p className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 break-words">
                    {selectedLog.message}
                  </p>
                </div>

                {selectedLog.errorDetails && (
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-500 block mb-1">
                      Technical Error Details
                    </span>
                    <pre className="p-2.5 rounded-lg bg-slate-950 text-rose-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                      {selectedLog.errorDetails}
                    </pre>
                  </div>
                )}

                {selectedLog.metadata && (
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block mb-1">
                      Structured Metadata
                    </span>
                    <pre className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[10px] overflow-x-auto whitespace-pre-wrap">
                      {JSON.stringify(selectedLog.metadata, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>
      )}
    </div>
  );
};
