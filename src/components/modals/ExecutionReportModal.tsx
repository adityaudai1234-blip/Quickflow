import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  GitBranch,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
import { getErrorTroubleshootingSteps } from '../../core/execution/RetrySafetyManager';
import { ExecutionHistoryRecord, NodeExecutionRecord } from '../../core/execution/types';
import { useDebugStore } from '../../state/debugStore';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { ExecutionTimeline } from '../debugger/ExecutionTimeline';

export const ExecutionReportModal: React.FC = () => {
  const { selectedReportRecord, setSelectedReportRecord, setDebuggerOpen, setDebuggerTab } =
    useDebugStore();
  const { setActiveNav, setActiveTab } = useUIStore();
  const { selectNode, workflow } = useWorkflowStore();
  const [selectedRecordNode, setSelectedRecordNode] = useState<NodeExecutionRecord | null>(null);

  useEffect(() => {
    if (!selectedReportRecord) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedReportRecord(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedReportRecord, setSelectedReportRecord]);

  if (!selectedReportRecord) return null;

  const r: ExecutionHistoryRecord = selectedReportRecord;
  const nodeRecords = Object.values(r.nodeRecords || {});
  const branches = Object.values(r.branchDecisions || {});

  const handleJumpToNodeInCanvas = (nodeId: string) => {
    if (workflow.id === r.workflowId) {
      setSelectedReportRecord(null);
      setActiveNav('canvas');
      setActiveTab('editor');
      selectNode(nodeId);
      setDebuggerOpen(true);
      setDebuggerTab('inspector');
    } else {
      const rec = r.nodeRecords[nodeId];
      if (rec) setSelectedRecordNode(rec);
    }
  };

  const handleExportReport = () => {
    const blob = new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `quickflow-report-${r.executionId}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="execution-report-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs select-none"
    >
      <div className="w-full max-w-4xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3
                  id="execution-report-modal-title"
                  className="text-sm font-bold text-slate-900 dark:text-white truncate"
                >
                  Execution Report: {r.workflowName}
                </h3>
                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                    r.status === 'completed'
                      ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                      : r.status === 'failed'
                      ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                      : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-400 truncate mt-0.5">
                {r.executionId} • Schema v{r.workflowVersion}
                {r.retryOfExecutionId ? ` • Retry of ${r.retryOfExecutionId}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExportReport}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              onClick={() => setSelectedReportRecord(null)}
              aria-label="Close execution report"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Report Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">
          {/* Summary Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                Duration
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 block">
                {r.durationMs < 1000 ? `${r.durationMs} ms` : `${(r.durationMs / 1000).toFixed(2)} s`}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                Total Nodes
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5 block">
                {r.totalSteps}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                Completed
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                {r.completedSteps}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                Failed
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5 block">
                {r.failedSteps}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                Skipped
              </span>
              <span className="text-sm font-bold font-mono tabular-nums text-slate-500 mt-0.5 block">
                {r.skippedSteps}
              </span>
            </div>
          </div>

          {/* Failure Diagnostics */}
          {r.error && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/70 dark:bg-rose-950/30 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                  <span>Failure Diagnostics ({r.error.code})</span>
                </div>
                {r.error.nodeId && (
                  <button
                    onClick={() => handleJumpToNodeInCanvas(r.error!.nodeId!)}
                    className="text-[11px] font-medium text-rose-700 dark:text-rose-300 underline flex items-center gap-1"
                  >
                    Inspect Failing Block <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
              <p className="text-rose-700 dark:text-rose-300">{r.error.message}</p>
              <div className="pt-1">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1 mb-1">
                  <Wrench className="w-3 h-3" />
                  Recommended Troubleshooting
                </div>
                <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300">
                  {getErrorTroubleshootingSteps(r.error.code).map((s, idx) => (
                    <li key={idx}>{s}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* Branch Decisions */}
          {branches.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 font-bold uppercase tracking-wider text-[10px] text-slate-500 flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-indigo-500" />
                Branch Evaluations ({branches.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {branches.map((b) => (
                  <div key={b.nodeId} className="px-4 py-2 flex items-center justify-between">
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {b.nodeLabel}
                      </span>
                      <span className="ml-2 font-mono text-[11px] text-slate-500">{b.summary}</span>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        b.result
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {b.selectedHandle}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Per-Node Execution Breakdown & Timeline */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-72">
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 font-bold uppercase tracking-wider text-[10px] text-slate-500">
                Node Execution Summary ({nodeRecords.length})
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 overflow-y-auto">
                {nodeRecords.map((rec) => (
                  <button
                    key={rec.nodeId}
                    onClick={() => setSelectedRecordNode(rec)}
                    className="w-full px-4 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {rec.status === 'completed' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      ) : rec.status === 'failed' ? (
                        <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {rec.nodeName}
                      </span>
                    </div>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500 shrink-0">
                      {rec.durationMs !== null ? `${rec.durationMs}ms` : '—'}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-72">
              <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 font-bold uppercase tracking-wider text-[10px] text-slate-500">
                Chronological Timeline ({r.timelineEvents.length})
              </div>
              <div className="flex-1 overflow-hidden">
                <ExecutionTimeline
                  events={r.timelineEvents}
                  onSelectNode={handleJumpToNodeInCanvas}
                />
              </div>
            </div>
          </div>

          {/* Selected Node Detail Inside Report */}
          {selectedRecordNode && (
            <div className="rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-white">
                  Node Detail: {selectedRecordNode.nodeName} ({selectedRecordNode.nodeType})
                </span>
                <button
                  onClick={() => handleJumpToNodeInCanvas(selectedRecordNode.nodeId)}
                  className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                >
                  Open in Canvas Inspector <ArrowUpRight className="w-3 h-3" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                <pre className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[10px] overflow-x-auto">
                  Inputs: {JSON.stringify(selectedRecordNode.inputs || {}, null, 2)}
                </pre>
                <pre className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[10px] overflow-x-auto">
                  Outputs: {JSON.stringify(selectedRecordNode.outputs || {}, null, 2)}
                </pre>
              </div>
            </div>
          )}

          {/* Final Variables Summary (Masked Sensitive Values) */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 font-bold uppercase tracking-wider text-[10px] text-slate-500">
              Final Variables Summary ({Object.keys(r.variableSummary || {}).length})
            </div>
            {Object.keys(r.variableSummary || {}).length === 0 ? (
              <div className="p-4 text-slate-400">No variables recorded.</div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                {Object.values(r.variableSummary).map((v) => (
                  <div
                    key={v.name}
                    className="px-4 py-2 flex items-center justify-between gap-3 font-mono text-[11px]"
                  >
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {v.name}{' '}
                      <span className="text-[10px] font-normal text-slate-400">({v.type})</span>
                    </span>
                    <span className="text-indigo-700 dark:text-indigo-300 truncate max-w-md">
                      {v.sensitive ? '••••••••' : JSON.stringify(v.value)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
