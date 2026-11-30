import React from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  EdgeProps,
  getBezierPath,
} from '@xyflow/react';
import { X } from 'lucide-react';
import { useWorkflowStore } from '../../state/workflowStore';
import { useExecutionStore } from '../../state/executionStore';

export const QuickFlowEdge: React.FC<EdgeProps> = React.memo(({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  label,
  selected,
  data,
}) => {
  const removeEdge = useWorkflowStore((s) => s.removeEdge);
  const currentWorkflowId = useWorkflowStore((s) => s.workflow.id);
  const snapshot = useExecutionStore((s) => s.snapshot);

  const isSameWf = snapshot?.workflowId === currentWorkflowId;
  const isExecuted = isSameWf && Boolean(snapshot?.executedEdgeIds?.includes(id));
  const isSkipped = isSameWf && Boolean(snapshot?.skippedEdgeIds?.includes(id));

  const [edgePath, labelX, labelY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  });

  const edgeType = (data as any)?.edgeType || 'normal';

  let strokeColor = '#6366f1';
  if (edgeType === 'condition_true') strokeColor = '#10b981';
  else if (edgeType === 'condition_false') strokeColor = '#f43f5e';
  else if (edgeType === 'loop_body') strokeColor = '#a855f7';
  else if (edgeType === 'loop_complete' || edgeType === 'loop_exit') strokeColor = '#64748b';

  return (
    <>
      <BaseEdge
        path={edgePath}
        markerEnd={markerEnd}
        style={{
          ...style,
          stroke: selected ? '#4f46e5' : isSkipped ? '#94a3b8' : strokeColor,
          strokeWidth: selected ? 3.5 : isExecuted ? 3 : 2.2,
          strokeDasharray: isSkipped ? '5 4' : undefined,
          opacity: isSkipped ? 0.45 : 1,
          transition: 'stroke 0.15s ease, stroke-width 0.15s ease, opacity 0.15s ease',
        }}
      />
      <EdgeLabelRenderer>
        <div
          style={{
            position: 'absolute',
            transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
            pointerEvents: 'all',
          }}
          className="nodrag nopan flex items-center gap-1 group/edge select-none"
        >
          {label && (
            <span
              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shadow-xs transition ${
                edgeType === 'condition_true'
                  ? 'bg-emerald-50 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800'
                  : edgeType === 'condition_false'
                  ? 'bg-rose-50 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800'
                  : edgeType === 'loop_body'
                  ? 'bg-purple-50 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300 border-purple-300 dark:border-purple-800'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              }`}
            >
              {label}
            </span>
          )}

          {/* Quick edge delete button on hover or selection */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              removeEdge(id);
            }}
            className={`p-1 rounded-full bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-700 shadow-xs transition ${
              selected ? 'opacity-100 scale-100' : 'opacity-0 group-hover/edge:opacity-100 scale-90 hover:scale-110'
            }`}
            title="Delete Connection"
            aria-label="Delete Connection"
          >
            <X className="w-2.5 h-2.5" />
          </button>
        </div>
      </EdgeLabelRenderer>
    </>
  );
});
QuickFlowEdge.displayName = 'QuickFlowEdge';
