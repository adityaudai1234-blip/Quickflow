import React, { memo } from 'react';
import { Handle, Position, NodeProps } from '@xyflow/react';
import * as LucideIcons from 'lucide-react';
import { WorkflowNodeData, NodeType } from '../../core/workflow/schema';
import { getNodeDefinition, normalizeCategory, CATEGORY_METADATA } from '../../core/workflow/nodeRegistry';
import { useWorkflowStore } from '../../state/workflowStore';
import { useExecutionStore } from '../../state/executionStore';
import { useDebugStore } from '../../state/debugStore';
import { NodeExecutionState } from '../../core/execution/types';

function NodeIcon({ name, className }: { name: string; className?: string }) {
  const IconComponent = (LucideIcons as Record<string, any>)[name] || LucideIcons.Activity;
  return <IconComponent className={className || 'w-4 h-4'} />;
}

export const QuickFlowNode = memo(({ id, data, selected }: NodeProps) => {
  const nodeData = data as unknown as WorkflowNodeData;
  const nodeDef = getNodeDefinition(nodeData.nodeType as NodeType);
  const removeNode = useWorkflowStore((s) => s.removeNode);
  const duplicateNode = useWorkflowStore((s) => s.duplicateNode);
  const selectNode = useWorkflowStore((s) => s.selectNode);
  const validation = useWorkflowStore((s) => s.validation);
  const currentWorkflowId = useWorkflowStore((s) => s.workflow.id);
  const snapshot = useExecutionStore((s) => s.snapshot);
  const isRunning = useExecutionStore((s) => s.isRunning);
  const isPaused = useExecutionStore((s) => s.isPaused);
  const executeSingleNode = useExecutionStore((s) => s.executeSingleNode);
  const breakpoint = useDebugStore((s) => s.breakpointsByWorkflow[currentWorkflowId]?.[id]);
  const toggleBreakpoint = useDebugStore((s) => s.toggleBreakpoint);
  const setDebuggerOpen = useDebugStore((s) => s.setDebuggerOpen);
  const setDebuggerTab = useDebugStore((s) => s.setDebuggerTab);

  const isSameWorkflowSnapshot = snapshot?.workflowId === currentWorkflowId;
  const execState: NodeExecutionState | undefined = isSameWorkflowSnapshot
    ? snapshot?.nodeStates[id]
    : undefined;
  const isPausedAtNode =
    isSameWorkflowSnapshot &&
    isPaused &&
    (snapshot?.debugState?.currentNodeId === id || snapshot?.currentNodeId === id);
  const isCurrentlyExecuting =
    isSameWorkflowSnapshot && snapshot?.currentNodeId === id && !isPausedAtNode;
  const activeLoopFrame = isSameWorkflowSnapshot
    ? snapshot?.loopStack?.find((f) => f.loopNodeId === id)
    : undefined;
  const activePagination =
    isSameWorkflowSnapshot && snapshot?.paginationState?.loopNodeId === id
      ? snapshot.paginationState
      : undefined;
  const branchDecision = isSameWorkflowSnapshot
    ? snapshot?.branchDecisions?.[id]
    : undefined;
  const usesDynamicVar = Object.values(nodeData.config || {}).some(
    (v) => typeof v === 'string' && v.includes('{{') && v.includes('}}')
  );

  // Check if this node has errors or warnings
  const nodeErrors = validation.errors.filter((e) => e.nodeId === id);
  const nodeWarnings = validation.warnings.filter((w) => w.nodeId === id);
  const hasError = nodeErrors.length > 0;
  const hasWarning = nodeWarnings.length > 0;

  const category = normalizeCategory(nodeData.category || nodeDef.category);
  const categoryMeta = CATEGORY_METADATA[category];
  const summary = nodeDef.summaryFormatter(nodeData.config || {});

  // Category border & accent styling
  const categoryStripColor =
    category === 'flow'
      ? 'bg-emerald-500'
      : category === 'browser'
      ? 'bg-sky-500'
      : category === 'data'
      ? 'bg-amber-500'
      : category === 'data_extraction'
      ? 'bg-teal-500'
      : category === 'structured_data'
      ? 'bg-indigo-500'
      : category === 'pagination'
      ? 'bg-orange-500'
      : category === 'data_transformation'
      ? 'bg-cyan-500'
      : category === 'file_operations'
      ? 'bg-blue-500'
      : category === 'file_reading'
      ? 'bg-violet-500'
      : category === 'advanced_file_management'
      ? 'bg-rose-500'
      : 'bg-purple-500';

  const executionBorderClass =
    isPausedAtNode
      ? 'border-amber-500 ring-2 ring-amber-500/45 shadow-md shadow-amber-500/15'
      : execState === 'running' || isCurrentlyExecuting
      ? 'border-indigo-500 ring-2 ring-indigo-500/40 shadow-md shadow-indigo-500/10'
      : execState === 'failed'
      ? 'border-rose-500 ring-2 ring-rose-500/25'
      : execState === 'completed'
      ? 'border-emerald-500/80 ring-1 ring-emerald-500/20'
      : '';

  const effectiveExecLabel = isPausedAtNode ? 'paused' : execState;

  return (
    <div
      className={`relative min-w-[240px] max-w-[280px] rounded-xl bg-white dark:bg-slate-900 border transition-all duration-150 shadow-xs group ${
        executionBorderClass
          ? executionBorderClass
          : selected
          ? 'border-indigo-500 ring-2 ring-indigo-500/25 shadow-md scale-[1.01]'
          : hasError
          ? 'border-rose-400 dark:border-rose-600/80 hover:border-rose-500'
          : hasWarning
          ? 'border-amber-400 dark:border-amber-600/80 hover:border-amber-500'
          : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-xs'
      }`}
    >
      {/* Breakpoint gutter marker (top-left) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          void toggleBreakpoint(currentWorkflowId, id, nodeData.label || nodeDef.label);
        }}
        title={
          breakpoint
            ? breakpoint.enabled
              ? 'Breakpoint active — click to remove/toggle'
              : 'Breakpoint disabled — click to update'
            : 'Add breakpoint before this block'
        }
        aria-label={`Toggle breakpoint on ${nodeData.label || nodeDef.label}`}
        className={`nodrag absolute -top-2 -left-2 w-4 h-4 rounded-full border-2 flex items-center justify-center transition z-10 ${
          breakpoint?.enabled
            ? 'bg-rose-600 border-white dark:border-slate-900 shadow-sm opacity-100 scale-100'
            : breakpoint
            ? 'bg-white dark:bg-slate-900 border-rose-400 opacity-95'
            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 opacity-0 group-hover:opacity-100 hover:border-rose-500'
        }`}
      >
        {breakpoint?.enabled && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
      </button>

      {/* Category color indicator strip on top */}
      <div className={`h-1.5 w-full rounded-t-xl ${categoryStripColor}`} />

      {/* Live Execution State Badge */}
      {effectiveExecLabel && (
        <div
          className={`absolute -top-2.5 right-2.5 px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wider border shadow-xs flex items-center gap-1 ${
            effectiveExecLabel === 'paused'
              ? 'bg-amber-500 text-white border-amber-400'
              : effectiveExecLabel === 'running'
              ? 'bg-indigo-600 text-white border-indigo-500'
              : effectiveExecLabel === 'completed'
              ? 'bg-emerald-600 text-white border-emerald-500'
              : effectiveExecLabel === 'failed'
              ? 'bg-rose-600 text-white border-rose-500'
              : effectiveExecLabel === 'skipped'
              ? 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700'
              : 'bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800'
          }`}
        >
          {effectiveExecLabel === 'paused' && <LucideIcons.Pause className="w-2.5 h-2.5" />}
          {effectiveExecLabel === 'running' && <LucideIcons.Loader2 className="w-2.5 h-2.5 animate-spin" />}
          {effectiveExecLabel === 'completed' && <LucideIcons.Check className="w-2.5 h-2.5" />}
          {effectiveExecLabel === 'failed' && <LucideIcons.X className="w-2.5 h-2.5" />}
          <span>{effectiveExecLabel}</span>
        </div>
      )}

      {/* Main card body */}
      <div className="p-3.5">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`p-2 rounded-lg shrink-0 flex items-center justify-center ${nodeDef.color.bg} ${nodeDef.color.accent}`}
            >
              <NodeIcon name={nodeDef.icon} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">
                {nodeData.label || nodeDef.label}
              </h4>
              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                  {nodeDef.shortLabel}
                </span>
                <span className="text-[9px] px-1.5 py-0.2 rounded-full font-medium uppercase tracking-wider text-slate-500 bg-slate-100 dark:bg-slate-800">
                  {categoryMeta.label}
                </span>
                {usesDynamicVar && (
                  <span
                    className="text-[9px] px-1.5 py-0.2 rounded font-mono font-semibold text-indigo-600 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60"
                    title="Uses dynamic variable interpolation"
                  >
                    {'{{x}}'}
                  </span>
                )}
                {activePagination && (
                  <span className="text-[9px] px-1.5 py-0.2 rounded font-mono font-bold text-orange-700 dark:text-orange-300 bg-orange-100 dark:bg-orange-950">
                    Page {activePagination.currentPage} ({activePagination.extractedRecords} rec)
                  </span>
                )}
                {activeLoopFrame && !activePagination && (
                  <span className="text-[9px] px-1.5 py-0.2 rounded font-mono font-bold text-purple-700 dark:text-purple-300 bg-purple-100 dark:bg-purple-950">
                    Iter {activeLoopFrame.currentIteration}
                    {activeLoopFrame.totalItems !== undefined ? `/${activeLoopFrame.totalItems}` : ''}
                  </span>
                )}
                {branchDecision && (
                  <span
                    className={`text-[9px] px-1.5 py-0.2 rounded font-bold uppercase ${
                      branchDecision.result
                        ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {branchDecision.result ? 'TRUE' : 'FALSE'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Quick action buttons on hover / selected */}
          <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity nodrag">
            {!isRunning && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  selectNode(id);
                  setDebuggerOpen(true);
                  setDebuggerTab('inspector');
                  void executeSingleNode(useWorkflowStore.getState().workflow, id);
                }}
                title="Run this single block & inspect output"
                className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 rounded hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition"
              >
                <LucideIcons.PlayCircle className="w-3 h-3" />
              </button>
            )}
            <button
              onClick={(e) => {
                e.stopPropagation();
                duplicateNode(id);
              }}
              title="Duplicate block (Ctrl+C / Ctrl+V)"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <LucideIcons.Copy className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                removeNode(id);
              }}
              title="Delete block (Delete / Backspace)"
              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
            >
              <LucideIcons.Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Node configuration preview summary */}
        <div className="bg-slate-50 dark:bg-slate-950/70 rounded-lg px-2.5 py-1.5 border border-slate-100 dark:border-slate-800/80">
          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono truncate leading-relaxed">
            {summary}
          </p>
        </div>

        {/* Validation indicators */}
        {hasError ? (
          <div className="mt-2 flex items-center gap-1.5 text-[10px] text-rose-600 dark:text-rose-400 font-medium bg-rose-50 dark:bg-rose-950/40 px-2 py-1 rounded-md border border-rose-200/60 dark:border-rose-900/40">
            <LucideIcons.AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{nodeErrors[0].message}</span>
          </div>
        ) : hasWarning ? (
          <div className="mt-2 flex items-center gap-1.5 text-[10px] text-amber-600 dark:text-amber-400 font-medium bg-amber-50 dark:bg-amber-950/40 px-2 py-1 rounded-md border border-amber-200/60 dark:border-amber-900/40">
            <LucideIcons.AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{nodeWarnings[0].message}</span>
          </div>
        ) : null}
      </div>

      {/* Input Handles */}
      {nodeDef.handles.inputs.map((handle) => (
        <Handle
          key={handle.id}
          type="target"
          position={Position.Left}
          id={handle.id}
          className="!bg-indigo-500 !border-2 !border-white dark:!border-slate-900 !w-3 !h-3 hover:!scale-125 !transition-transform"
          style={{ left: -6 }}
        />
      ))}

      {/* Output Handles */}
      {nodeDef.handles.outputs.map((handle) => {
        const isBottom = handle.position === 'bottom';
        const isTrue = handle.id === 'true';
        const isFalse = handle.id === 'false';
        const isLoopBody = handle.id === 'body';

        const handleColor = isTrue
          ? '!bg-emerald-500'
          : isFalse
          ? '!bg-rose-500'
          : isLoopBody
          ? '!bg-purple-500'
          : '!bg-indigo-500';

        return (
          <div key={handle.id} className="relative">
            <Handle
              type="source"
              position={isBottom ? Position.Bottom : Position.Right}
              id={handle.id}
              className={`!border-2 !border-white dark:!border-slate-900 !w-3 !h-3 hover:!scale-125 !transition-transform ${handleColor}`}
              style={
                isBottom
                  ? { bottom: -6, left: '50%', transform: 'translateX(-50%)' }
                  : { right: -6, top: '50%', transform: 'translateY(-50%)' }
              }
            />
            {handle.label && (
              <span
                className={`absolute text-[9px] font-semibold uppercase tracking-wider select-none pointer-events-none ${
                  isTrue
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : isFalse
                    ? 'text-rose-600 dark:text-rose-400'
                    : isLoopBody
                    ? 'text-purple-600 dark:text-purple-400'
                    : 'text-slate-400'
                } ${
                  isBottom
                    ? 'bottom-2 left-1/2 -translate-x-1/2'
                    : 'right-3.5 top-1/2 -translate-y-1/2'
                }`}
              >
                {handle.label}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
});

QuickFlowNode.displayName = 'QuickFlowNode';
