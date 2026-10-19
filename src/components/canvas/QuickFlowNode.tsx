import React, { memo } from 'react';
import { Handle, Position, NodeProps, Node } from '@xyflow/react';
import * as LucideIcons from 'lucide-react';
import { WorkflowNodeData, NodeType } from '../../core/workflow/schema';
import { getNodeDefinition } from '../../core/workflow/nodeRegistry';
import { useWorkflowStore } from '../../state/workflowStore';

// Dynamic icon resolver
function NodeIcon({ name, className }: { name: string; className?: string }) {
  const IconComponent = (LucideIcons as Record<string, any>)[name] || LucideIcons.Activity;
  return <IconComponent className={className || 'w-4 h-4'} />;
}

export const QuickFlowNode = memo(({ id, data, selected }: NodeProps) => {
  const nodeData = data as unknown as WorkflowNodeData;
  const nodeDef = getNodeDefinition(nodeData.nodeType as NodeType);
  const removeNode = useWorkflowStore((s) => s.removeNode);
  const duplicateNode = useWorkflowStore((s) => s.duplicateNode);

  const summary = nodeDef.summaryFormatter(nodeData.config || {});

  return (
    <div
      className={`relative min-w-[230px] max-w-[270px] rounded-xl bg-white dark:bg-slate-900 border transition-all duration-200 shadow-sm ${
        selected
          ? 'border-indigo-500 ring-2 ring-indigo-500/20 shadow-md scale-[1.01]'
          : 'border-slate-200/90 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow'
      }`}
    >
      {/* Category color indicator strip on top */}
      <div
        className={`h-1.5 w-full rounded-t-xl ${
          nodeData.category === 'trigger'
            ? 'bg-emerald-500'
            : nodeData.category === 'browser'
            ? 'bg-sky-500'
            : nodeData.category === 'actions'
            ? 'bg-indigo-500'
            : nodeData.category === 'data'
            ? 'bg-amber-500'
            : nodeData.category === 'control'
            ? 'bg-purple-500'
            : 'bg-rose-500'
        }`}
      />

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
              <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate leading-tight">
                {nodeData.label || nodeDef.label}
              </h4>
              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-mono block">
                {nodeDef.shortLabel}
              </span>
            </div>
          </div>

          {/* Quick action buttons on hover / selected */}
          <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
            <button
              onClick={(e) => {
                e.stopPropagation();
                duplicateNode(id);
              }}
              title="Duplicate node"
              className="p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LucideIcons.Copy className="w-3 h-3" />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                removeNode(id);
              }}
              title="Delete node"
              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <LucideIcons.Trash2 className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Node configuration preview summary */}
        <div className="bg-slate-50 dark:bg-slate-950/60 rounded-lg px-2.5 py-1.5 border border-slate-100 dark:border-slate-800/80">
          <p className="text-[11px] text-slate-600 dark:text-slate-400 font-mono truncate leading-relaxed">
            {summary}
          </p>
        </div>

        {/* Validation error badge if present */}
        {nodeData.validationErrors && nodeData.validationErrors.length > 0 && (
          <div className="mt-2 flex items-center gap-1 text-[10px] text-amber-600 dark:text-amber-400 font-medium">
            <LucideIcons.AlertTriangle className="w-3 h-3 shrink-0" />
            <span className="truncate">{nodeData.validationErrors[0]}</span>
          </div>
        )}
      </div>

      {/* Input Handles */}
      {nodeDef.handles.inputs.map((handle) => (
        <Handle
          key={handle.id}
          type="target"
          position={Position.Left}
          id={handle.id}
          className="!bg-indigo-500 !border-2 !border-white dark:!border-slate-900 !w-3 !h-3 hover:!scale-125"
          style={{ left: -6 }}
        />
      ))}

      {/* Output Handles */}
      {nodeDef.handles.outputs.map((handle) => {
        const isBottom = handle.position === 'bottom';
        return (
          <div key={handle.id} className="relative">
            <Handle
              type="source"
              position={isBottom ? Position.Bottom : Position.Right}
              id={handle.id}
              className={`!border-2 !border-white dark:!border-slate-900 !w-3 !h-3 hover:!scale-125 ${
                handle.id === 'false'
                  ? '!bg-rose-500'
                  : handle.id === 'true'
                  ? '!bg-emerald-500'
                  : '!bg-indigo-500'
              }`}
              style={
                isBottom
                  ? { bottom: -6, left: '50%', transform: 'translateX(-50%)' }
                  : { right: -6, top: '50%', transform: 'translateY(-50%)' }
              }
            />
            {handle.label && (
              <span
                className={`absolute text-[9px] font-semibold text-slate-400 uppercase tracking-wider select-none pointer-events-none ${
                  isBottom
                    ? 'bottom-2 left-1/2 -translate-x-1/2'
                    : 'right-3 top-1/2 -translate-y-1/2'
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
