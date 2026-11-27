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
  ChevronDown,
  ChevronRight,
  ArrowUpRight,
  Play,
} from 'lucide-react';
import { ExecutionLogEntry, ExecutionLogLevel } from '../../core/execution/types';
import { useExecutionStore } from '../../state/executionStore';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';

function formatLogTimestamp(ts: number): string {
  const date = new Date(ts);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  const ms = String(date.getMilliseconds()).padStart(3, '0');
  return `${hh}:${mm}:${ss}.${ms}`;
}

export const LogsView: React.FC = () => {
  const [logFilter, setLogFilter] = useState<'all' | ExecutionLogLevel>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [autoScroll, setAutoScroll] = useState(true);
  const [expandedLogIds, setExpandedLogIds] = useState<Record<string, boolean>>({});
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const snapshot = useExecutionStore((s) => s.snapshot);
  const isRunning = useExecutionStore((s) => s.isRunning);
  const clearLogs = useExecutionStore((s) => s.clearLogs);
  const startExecution = useExecutionStore((s) => s.startExecution);

  const workflow = useWorkflowStore((s) => s.workflow);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const setActiveTab = useUIStore((s) => s.setActiveTab);
  const setActiveNav = useUIStore((s) => s.setActiveNav);

  const logs = snapshot?.logs ?? [];

  const filteredLogs = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return logs.filter((entry) => {
      if (logFilter !== 'all' && entry.level !== logFilter) return false;
      if (!query) return true;
      return (
        entry.message.toLowerCase().includes(query) ||
        (entry.nodeName || '').toLowerCase().includes(query) ||
        (entry.nodeId || '').toLowerCase().includes(query) ||
        (entry.nodeType || '').toLowerCase().includes(query) ||
        (entry.errorDetails || '').toLowerCase().includes(query)
      );
    });
  }, [logs, logFilter, searchQuery]);

  useEffect(() => {
    if (autoScroll && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [filteredLogs.length, autoScroll]);

  const handleJumpToNode = (nodeId: string) => {
    setActiveNav('canvas');
    setActiveTab('editor');
    selectNode(nodeId);
  };

  const handleExportLogs = () => {
    if (logs.length === 0) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      executionId: snapshot?.executionId,
      workflowId: snapshot?.workflowId,
      workflowName: snapshot?.workflowName,
      status: snapshot?.status,
      error: snapshot?.error ?? null,
      logs,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quickflow-logs-${snapshot?.executionId || 'run'}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const toggleExpand = (id: string) => {
    setExpandedLogIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const levelBadge = (level: ExecutionLogEntry['level']) => {
    switch (level) {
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
      <div className="h-12 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between gap-4 shrink-0 select-none">
        <div className="flex items-center gap-3 min-w-0">
          <Terminal className="w-4 h-4 text-indigo-500 shrink-0" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200 truncate">
            Execution Logs Console
          </h2>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono shrink-0">
            {filteredLogs.length} {filteredLogs.length === 1 ? 'entry' : 'entries'}
          </span>
          {isRunning && (
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-semibold animate-pulse">
              Live
            </span>
          )}
        </div>

        {/* Filters and actions */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search logs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 pr-3 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500 w-44"
            />
          </div>

          <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-[11px]">
            {(['all', 'info', 'success', 'warning', 'error'] as const).map((lvl) => (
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
            onClick={handleExportLogs}
            disabled={logs.length === 0}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
            title="Export execution logs as JSON"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={() => void clearLogs()}
            disabled={logs.length === 0}
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 disabled:cursor-not-allowed transition"
            title="Clear execution logs"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Run summary banner when a run exists */}
      {snapshot && (
        <div className="px-6 py-2.5 bg-white/70 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 text-xs shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
              {snapshot.workflowName}
            </span>
            <span className="font-mono text-[10px] text-slate-400 truncate">
              {snapshot.executionId}
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                snapshot.status === 'completed'
                  ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                  : snapshot.status === 'failed'
                  ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                  : snapshot.status === 'cancelled'
                  ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                  : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
              }`}
            >
              {snapshot.status}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 font-mono shrink-0">
            Steps: {snapshot.currentStepIndex}/{snapshot.totalExecutableNodes}
            {snapshot.currentTabId !== null ? ` • Tab #${snapshot.currentTabId}` : ''}
          </div>
        </div>
      )}

      {/* Main Content */}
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
              Run your workflow from the toolbar to inspect live timestamped step execution, selector matches, extracted text previews, and runtime error traces here.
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
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-1.5">
          {filteredLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No log entries match your current filter criteria.
            </div>
          ) : (
            filteredLogs.map((entry) => {
              const hasDetails = Boolean(entry.errorDetails);
              const isExpanded = Boolean(expandedLogIds[entry.id]);

              return (
                <div
                  key={entry.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs shadow-2xs"
                >
                  <div className="flex items-start gap-3">
                    <span className="font-mono text-[11px] text-slate-400 shrink-0 pt-0.5">
                      {formatLogTimestamp(entry.timestamp)}
                    </span>

                    <div className="shrink-0 pt-0.5">{levelBadge(entry.level)}</div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center flex-wrap gap-2">
                        {entry.nodeId && (
                          <button
                            onClick={() => handleJumpToNode(entry.nodeId!)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 font-medium text-[11px] transition"
                            title={`Focus block ${entry.nodeId} in Canvas Editor`}
                          >
                            <span>{entry.nodeName || entry.nodeId}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        )}
                        {entry.category && entry.category !== 'execution' && (
                          <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border border-indigo-200/50 dark:border-indigo-800/50">
                            {entry.category}
                          </span>
                        )}
                        <span className="text-slate-800 dark:text-slate-200 break-words">
                          {entry.message}
                        </span>
                      </div>

                      {hasDetails && (
                        <div className="mt-1.5">
                          <button
                            onClick={() => toggleExpand(entry.id)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:underline"
                          >
                            {isExpanded ? (
                              <ChevronDown className="w-3 h-3" />
                            ) : (
                              <ChevronRight className="w-3 h-3" />
                            )}
                            <span>{isExpanded ? 'Hide technical details' : 'Show technical details'}</span>
                          </button>
                          {isExpanded && (
                            <pre className="mt-1.5 p-2.5 rounded-lg bg-slate-950 text-rose-300 font-mono text-[11px] overflow-x-auto whitespace-pre-wrap">
                              {entry.errorDetails}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};
