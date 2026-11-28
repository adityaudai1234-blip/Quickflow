import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  assessNodeRetrySafety,
  getErrorTroubleshootingSteps,
} from '../../core/execution/RetrySafetyManager';
import {
  ExecutionError,
  ExecutionSnapshot,
  NodeExecutionRecord,
} from '../../core/execution/types';
import { Workflow, WorkflowNode } from '../../core/workflow/schema';
import { useExecutionStore } from '../../state/executionStore';

interface NodeInspectorProps {
  workflow: Workflow;
  selectedNode: WorkflowNode | null;
  snapshot: ExecutionSnapshot | null;
  externalNodeRecord?: NodeExecutionRecord | null;
  onSelectNode?: (nodeId: string) => void;
}

function formatTs(ts: number | null | undefined): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.toLocaleTimeString([], { hour12: false })}.${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined) return '—';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export const NodeInspector: React.FC<NodeInspectorProps> = ({
  workflow,
  selectedNode,
  snapshot,
  externalNodeRecord,
  onSelectNode,
}) => {
  const { isRunning, executeSingleNode, retryFailedNode } = useExecutionStore();
  const [confirmRetryNodeId, setConfirmRetryNodeId] = useState<string | null>(null);

  const targetNodeId =
    selectedNode?.id ??
    snapshot?.currentNodeId ??
    snapshot?.error?.nodeId ??
    null;

  const node =
    selectedNode ??
    (targetNodeId ? workflow.nodes.find((n) => n.id === targetNodeId) ?? null : null);

  const record: NodeExecutionRecord | undefined =
    externalNodeRecord ??
    (node && snapshot?.workflowId === workflow.id
      ? snapshot.nodeRecords?.[node.id]
      : undefined);

  const nodeError: ExecutionError | undefined =
    record?.error ??
    (node && snapshot?.error?.nodeId === node.id ? snapshot.error : undefined);

  if (!node) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-xs text-slate-400">
        Select a block on the canvas or run a workflow to inspect node inputs, outputs, timings, and errors.
      </div>
    );
  }

  const retryAssessment =
    record?.retrySafety ?? assessNodeRetrySafety(node, nodeError?.code);

  const handleRetryClick = async () => {
    if (!snapshot) return;
    if (retryAssessment.requiresConfirmation && confirmRetryNodeId !== node.id) {
      setConfirmRetryNodeId(node.id);
      return;
    }
    setConfirmRetryNodeId(null);
    await retryFailedNode(workflow, node.id, true);
  };

  return (
    <div className="h-full overflow-y-auto p-3.5 space-y-3 text-xs">
      {/* Node Header & Quick Debug Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
              {node.data.label || node.data.nodeType}
            </span>
            <span className="px-1.5 py-0.5 rounded font-mono text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
              {node.data.nodeType}
            </span>
            <span className="font-mono text-[10px] text-slate-400 truncate">{node.id}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isRunning && (
            <button
              onClick={() => void executeSingleNode(workflow, node.id)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition"
              title="Execute only this selected node using current variables"
            >
              <Play className="w-3 h-3 text-emerald-500" />
              Run Single Node
            </button>
          )}
          {onSelectNode && (
            <button
              onClick={() => onSelectNode(node.id)}
              className="px-2 py-1 rounded-lg text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition"
            >
              Focus Block
            </button>
          )}
        </div>
      </div>

      {/* General Timing & Execution Metadata */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Status</span>
          <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1 mt-0.5 capitalize">
            {record?.status === 'completed' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
            ) : record?.status === 'failed' ? (
              <XCircle className="w-3.5 h-3.5 text-rose-500" />
            ) : (
              <Clock className="w-3.5 h-3.5 text-slate-400" />
            )}
            {record?.status || 'idle'}
          </span>
        </div>
        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Started</span>
          <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5 block">
            {formatTs(record?.startedAt)}
          </span>
        </div>
        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Completed</span>
          <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200 mt-0.5 block">
            {formatTs(record?.completedAt)}
          </span>
        </div>
        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 block">Duration</span>
          <span className="font-mono tabular-nums font-semibold text-slate-800 dark:text-slate-200 mt-0.5 block">
            {formatDuration(record?.durationMs)}
          </span>
        </div>
      </div>

      {/* Inputs & Outputs Two-Column Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 overflow-hidden">
          <div className="px-3 py-1.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <span>Resolved Input Data</span>
            <Terminal className="w-3 h-3" />
          </div>
          <div className="p-2.5">
            {record?.inputs && Object.keys(record.inputs).length > 0 ? (
              <pre className="font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-all">
                {JSON.stringify(record.inputs, null, 2)}
              </pre>
            ) : (
              <p className="text-[11px] text-slate-400 italic">
                No runtime inputs captured yet for this block.
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 overflow-hidden">
          <div className="px-3 py-1.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <span>Output &amp; Evaluation Data</span>
            {record?.loopIteration !== undefined && (
              <span className="font-mono text-purple-600 dark:text-purple-400">
                Iter #{record.loopIteration}
              </span>
            )}
          </div>
          <div className="p-2.5">
            {record?.outputs && Object.keys(record.outputs).length > 0 ? (
              <pre className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 whitespace-pre-wrap break-all">
                {JSON.stringify(record.outputs, null, 2)}
              </pre>
            ) : record?.branchDecision ? (
              <pre className="font-mono text-[11px] text-indigo-700 dark:text-indigo-300 whitespace-pre-wrap break-all">
                {JSON.stringify(record.branchDecision, null, 2)}
              </pre>
            ) : (
              <p className="text-[11px] text-slate-400 italic">
                No execution outputs recorded yet.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Structured Error Information & Safe Retry Controls */}
      {nodeError && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/70 dark:bg-rose-950/30 p-3 space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-2">
                  <span>Error: {nodeError.code}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                      retryAssessment.tier === 'safe'
                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        : retryAssessment.tier === 'conditional'
                        ? 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'
                        : 'bg-rose-200 dark:bg-rose-900 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    Retry Safety: {retryAssessment.tier}
                  </span>
                </div>
                <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">
                  {nodeError.message}
                </p>
              </div>
            </div>

            {snapshot && snapshot.status === 'failed' && !isRunning && (
              <div className="shrink-0">
                {retryAssessment.canRetry ? (
                  <button
                    onClick={() => void handleRetryClick()}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition ${
                      retryAssessment.tier === 'safe'
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-amber-600 hover:bg-amber-500 text-white'
                    }`}
                  >
                    <RotateCcw className="w-3 h-3" />
                    {confirmRetryNodeId === node.id ? 'Confirm Retry' : 'Retry Failed Step'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-[10px] font-semibold">
                    <ShieldAlert className="w-3 h-3" />
                    Retry Disabled
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5 bg-white/70 dark:bg-slate-900/70 rounded-lg p-2 border border-slate-200/70 dark:border-slate-800">
            {retryAssessment.canRetry ? (
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
            )}
            <span>{retryAssessment.reason}</span>
          </div>

          {confirmRetryNodeId === node.id && (
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 flex items-center justify-between gap-2 text-[11px] text-amber-800 dark:text-amber-200">
              <span>
                {retryAssessment.warning || 'Confirm you want to retry this browser interaction.'}
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setConfirmRetryNodeId(null)}
                  className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  onClick={() => void handleRetryClick()}
                  className="px-2 py-1 rounded bg-amber-600 text-white font-semibold"
                >
                  Proceed
                </button>
              </div>
            </div>
          )}

          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1 mb-1">
              <Wrench className="w-3 h-3" />
              Troubleshooting Steps
            </div>
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-700 dark:text-slate-300">
              {getErrorTroubleshootingSteps(nodeError.code).map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
