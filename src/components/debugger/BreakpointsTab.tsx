import React from 'react';
import { ArrowUpRight, CircleDot, Trash2 } from 'lucide-react';
import { Workflow } from '../../core/workflow/schema';
import { useDebugStore } from '../../state/debugStore';

interface BreakpointsTabProps {
  workflow: Workflow;
  onFocusNode: (nodeId: string) => void;
}

export const BreakpointsTab: React.FC<BreakpointsTabProps> = ({
  workflow,
  onFocusNode,
}) => {
  const {
    breakpointsByWorkflow,
    skipBreakpointsOnce,
    setSkipBreakpointsOnce,
    toggleBreakpoint,
    setBreakpointEnabled,
    clearWorkflowBreakpoints,
  } = useDebugStore();

  const bpList = Object.values(breakpointsByWorkflow[workflow.id] || {});

  return (
    <div className="h-full flex flex-col overflow-hidden text-xs">
      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={skipBreakpointsOnce}
            onChange={(e) => setSkipBreakpointsOnce(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Skip all breakpoints for next execution</span>
        </label>

        {bpList.length > 0 && (
          <button
            onClick={() => void clearWorkflowBreakpoints(workflow.id)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 transition"
          >
            <Trash2 className="w-3 h-3" />
            Clear All ({bpList.length})
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {bpList.length === 0 ? (
          <div className="p-6 text-center text-slate-400">
            No breakpoints set on &ldquo;{workflow.name}&rdquo;. Click the breakpoint dot on any canvas block to add one.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {bpList.map((bp) => {
              const node = workflow.nodes.find((n) => n.id === bp.nodeId);
              return (
                <div
                  key={bp.nodeId}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={bp.enabled}
                      onChange={(e) =>
                        void setBreakpointEnabled(workflow.id, bp.nodeId, e.target.checked)
                      }
                      aria-label={`Enable breakpoint on ${node?.data.label || bp.nodeId}`}
                      className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                    />
                    <CircleDot
                      className={`w-3.5 h-3.5 shrink-0 ${
                        bp.enabled ? 'text-rose-500' : 'text-slate-400'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                        {node?.data.label || bp.label || bp.nodeId}
                      </div>
                      <div className="font-mono text-[10px] text-slate-400 truncate">
                        {node?.data.nodeType || 'missing'} • {bp.nodeId}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => onFocusNode(bp.nodeId)}
                      className="px-2 py-1 rounded text-[11px] text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-1"
                    >
                      <span>Focus</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                    <button
                      onClick={() => void toggleBreakpoint(workflow.id, bp.nodeId)}
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      title="Remove breakpoint"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
