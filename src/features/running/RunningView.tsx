import React, { useEffect, useState } from 'react';
import {
  PlayCircle,
  Cpu,
  Square,
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Loader2,
  Terminal,
  Play,
  Globe,
  XCircle,
  SkipForward,
} from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { useExecutionStore } from '../../state/executionStore';
import { NodeExecutionState } from '../../core/execution/types';

function formatElapsed(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 1000) return `${safe}ms`;
  return `${(safe / 1000).toFixed(1)}s`;
}

export const RunningView: React.FC = () => {
  const { setActiveTab, setActiveNav } = useUIStore();
  const { workflow, selectNode } = useWorkflowStore();
  const { snapshot, isRunning, startExecution, stopExecution } = useExecutionStore();

  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return;
    const timer = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(timer);
  }, [isRunning]);

  const elapsedMs = snapshot
    ? (snapshot.completedAt ?? now) - snapshot.startedAt
    : 0;

  const completedCount = snapshot
    ? Object.values(snapshot.nodeStates).filter((st) => st === 'completed').length
    : 0;
  const totalCount = snapshot ? Math.max(1, snapshot.totalExecutableNodes) : 1;
  const progressPct = snapshot
    ? snapshot.status === 'completed'
      ? 100
      : Math.min(100, Math.round((completedCount / totalCount) * 100))
    : 0;

  const handleOpenNode = (nodeId: string) => {
    setActiveNav('canvas');
    setActiveTab('editor');
    selectNode(nodeId);
  };

  const renderStateIcon = (state: NodeExecutionState) => {
    switch (state) {
      case 'running':
        return <Loader2 className="w-4 h-4 text-indigo-500 animate-spin shrink-0" />;
      case 'completed':
        return <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />;
      case 'failed':
        return <XCircle className="w-4 h-4 text-rose-500 shrink-0" />;
      case 'skipped':
        return <SkipForward className="w-4 h-4 text-slate-400 shrink-0" />;
      default:
        return <Clock className="w-4 h-4 text-amber-500 shrink-0" />;
    }
  };

  return (
    <div className="flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden">
      {/* Running View Header */}
      <div className="h-12 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between shrink-0 select-none">
        <div className="flex items-center gap-3">
          <Cpu className={`w-4 h-4 ${isRunning ? 'text-indigo-500 animate-pulse' : 'text-emerald-500'}`} />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Active Execution Monitor
          </h2>
          <span
            className={`text-[10px] px-2 py-0.5 rounded-full font-mono ${
              isRunning
                ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
            }`}
          >
            {isRunning ? '1 active' : '0 active'}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {snapshot && (
            <button
              onClick={() => setActiveTab('logs')}
              className="px-2.5 py-1 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5 transition"
            >
              <Terminal className="w-3.5 h-3.5" />
              Logs ({snapshot.logs.length})
            </button>
          )}
          {isRunning ? (
            <button
              onClick={() => void stopExecution()}
              disabled={snapshot?.status === 'cancelling'}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white flex items-center gap-1.5 transition"
            >
              <Square className="w-3 h-3 fill-white" />
              {snapshot?.status === 'cancelling' ? 'Stopping...' : 'Stop Execution'}
            </button>
          ) : (
            <button
              onClick={() => void startExecution(workflow)}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 transition"
            >
              <Play className="w-3 h-3 fill-white" />
              Run Current Workflow
            </button>
          )}
        </div>
      </div>

      {/* Main Body */}
      {!snapshot ? (
        <div className="flex-1 flex items-center justify-center p-8 select-none">
          <div className="max-w-md w-full text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
            <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 mx-auto flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-4">
              <PlayCircle className="w-6 h-6" />
            </div>

            <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
              No Workflows Currently Running
            </h3>

            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
              Click <strong>Run</strong> to execute your connected workflow blocks sequentially and inspect step progress, active browser tab IDs, elapsed duration, and stop controls right here.
            </p>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={() => void startExecution(workflow)}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm flex items-center justify-center gap-2 transition"
              >
                <Play className="w-3.5 h-3.5 fill-white" />
                Run "{workflow.name}"
              </button>
              <button
                onClick={() => setActiveTab('editor')}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 flex items-center justify-center gap-1.5 transition"
              >
                Back to Canvas Editor
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-4xl mx-auto space-y-5">
            {/* Execution Status Overview Card */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      {snapshot.workflowName}
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider ${
                        snapshot.status === 'completed'
                          ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                          : snapshot.status === 'failed'
                          ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                          : snapshot.status === 'cancelled' || snapshot.status === 'cancelling'
                          ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                          : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                      }`}
                    >
                      {snapshot.status}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 mt-1">
                    Execution ID: {snapshot.executionId}
                  </p>
                </div>

                <div className="grid grid-cols-3 gap-4 text-right">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Step Progress
                    </div>
                    <div className="text-sm font-bold font-mono text-slate-800 dark:text-slate-100">
                      {snapshot.currentStepIndex} / {snapshot.totalExecutableNodes}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Target Tab
                    </div>
                    <div className="text-sm font-bold font-mono text-slate-800 dark:text-slate-100 flex items-center justify-end gap-1">
                      <Globe className="w-3.5 h-3.5 text-indigo-500" />
                      {snapshot.currentTabId !== null ? `#${snapshot.currentTabId}` : '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Elapsed
                    </div>
                    <div className="text-sm font-bold font-mono text-slate-800 dark:text-slate-100">
                      {formatElapsed(elapsedMs)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Progress Bar */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    {snapshot.currentNodeName
                      ? `Currently executing: ${snapshot.currentNodeName}`
                      : snapshot.status === 'completed'
                      ? 'All workflow steps completed.'
                      : snapshot.status === 'failed'
                      ? 'Execution stopped due to error.'
                      : snapshot.status === 'cancelled'
                      ? 'Execution stopped by user.'
                      : 'Preparing workflow execution...'}
                  </span>
                  <span className="font-mono">{progressPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-200 ${
                      snapshot.status === 'failed'
                        ? 'bg-rose-500'
                        : snapshot.status === 'cancelled'
                        ? 'bg-amber-500'
                        : snapshot.status === 'completed'
                        ? 'bg-emerald-500'
                        : 'bg-indigo-600'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* Error Banner */}
              {snapshot.error && (
                <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 flex items-start gap-2.5 text-xs text-rose-800 dark:text-rose-200">
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="flex-1 space-y-1">
                    <div className="font-semibold flex items-center gap-2">
                      <span>Error ({snapshot.error.code})</span>
                      {snapshot.error.nodeId && (
                        <button
                          onClick={() => handleOpenNode(snapshot.error!.nodeId!)}
                          className="text-[11px] underline text-rose-700 dark:text-rose-300"
                        >
                          Inspect failing block
                        </button>
                      )}
                    </div>
                    <p className="text-rose-700 dark:text-rose-300">{snapshot.error.message}</p>
                  </div>
                </div>
              )}
            </div>

            {/* Step-by-Step Timeline */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
              <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Node Execution Timeline
                </h4>
                <span className="text-[11px] text-slate-400">
                  Click any block to inspect in editor
                </span>
              </div>

              <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {Object.entries(snapshot.nodeStates).map(([nodeId, state]) => {
                  const matchingNode =
                    snapshot.workflowId === workflow.id
                      ? workflow.nodes.find((n) => n.id === nodeId)
                      : undefined;
                  const result = snapshot.nodeResults[nodeId];
                  const extractedValue =
                    result?.data && typeof result.data.value === 'string'
                      ? result.data.value
                      : null;

                  return (
                    <button
                      key={nodeId}
                      onClick={() => handleOpenNode(nodeId)}
                      className="w-full px-5 py-3 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {renderStateIcon(state)}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                            {matchingNode?.data.label || nodeId}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {result?.summary || matchingNode?.data.nodeType || 'Workflow block'}
                          </div>
                          {extractedValue !== null && (
                            <div className="mt-1 px-2 py-1 rounded bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-800/50 font-mono text-[11px] text-emerald-800 dark:text-emerald-300 truncate max-w-lg">
                              Extracted: "{extractedValue}"
                            </div>
                          )}
                        </div>
                      </div>

                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                          state === 'completed'
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : state === 'running'
                            ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                            : state === 'failed'
                            ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                            : state === 'skipped'
                            ? 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {state}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
