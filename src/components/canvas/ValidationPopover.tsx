import React from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Info,
  CheckCircle2,
  X,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { useReactFlow } from '@xyflow/react';
import { useWorkflowStore } from '../../state/workflowStore';
import { WorkflowValidationError } from '../../core/workflow/schema';

import { ErrorBoundary } from '../common/ErrorBoundary';

interface ValidationPopoverProps {
  isOpen: boolean;
  onClose: () => void;
}

const ValidationPopoverContent: React.FC<ValidationPopoverProps> = ({ isOpen, onClose }) => {
  const { validation, selectNode, selectEdge, workflow } = useWorkflowStore();
  
  let reactFlowInstance: ReturnType<typeof useReactFlow> | null = null;
  try {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    reactFlowInstance = useReactFlow();
  } catch {
    // ReactFlow context not present, fallback gracefully
  }

  if (!isOpen) return null;

  const handleSelectIssue = (issue: WorkflowValidationError) => {
    if (issue.nodeId) {
      selectNode(issue.nodeId);
      const targetNode = workflow.nodes.find((n) => n.id === issue.nodeId);
      if (targetNode && reactFlowInstance?.setCenter) {
        try {
          reactFlowInstance.setCenter(targetNode.position.x + 120, targetNode.position.y + 50, {
            zoom: 1.1,
            duration: 350,
          });
        } catch {
          // If viewport is not yet ready, selection is sufficient
        }
      }
    } else if (issue.edgeId) {
      selectEdge(issue.edgeId);
    }
  };

  const totalIssues = validation.errors.length + validation.warnings.length + validation.info.length;

  return (
    <div className="absolute top-16 right-4 z-40 w-96 max-h-[460px] flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-150 select-none">
      {/* Header */}
      <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          {validation.isValid ? (
            <div className="p-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          ) : (
            <div className="p-1 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-4 h-4" />
            </div>
          )}
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              Workflow Validation
            </h3>
            <span className="text-[10px] text-slate-400">
              {validation.errors.length} errors, {validation.warnings.length} warnings
            </span>
          </div>
        </div>

        <button
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Issues list */}
      <div className="p-3 overflow-y-auto space-y-2 flex-1">
        {totalIssues === 0 ? (
          <div className="py-8 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto mb-2" />
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-200">
              Workflow is Valid &amp; Ready
            </h4>
            <p className="text-[11px] text-slate-400 mt-1 max-w-[200px] mx-auto">
              All block configurations, connections, endpoints, and names pass schema checks.
            </p>
          </div>
        ) : (
          <>
            {/* Errors */}
            {validation.errors.map((err, i) => (
              <div
                key={`err-${i}`}
                onClick={() => handleSelectIssue(err)}
                className="p-2.5 rounded-xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/40 dark:bg-rose-950/20 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer transition flex items-start gap-2.5 group"
              >
                <AlertCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                      Error
                    </span>
                    <ArrowRight className="w-3 h-3 text-rose-400 opacity-0 group-hover:opacity-100 transition" />
                  </div>
                  <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-snug mt-0.5">
                    {err.message}
                  </p>
                  {err.nodeId && (
                    <span className="text-[9px] font-mono text-slate-400 mt-1 block">
                      Target: #{err.nodeId}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {/* Warnings */}
            {validation.warnings.map((warn, i) => (
              <div
                key={`warn-${i}`}
                onClick={() => handleSelectIssue(warn)}
                className="p-2.5 rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/20 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer transition flex items-start gap-2.5 group"
              >
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      Warning
                    </span>
                    <ArrowRight className="w-3 h-3 text-amber-400 opacity-0 group-hover:opacity-100 transition" />
                  </div>
                  <p className="text-[11px] text-slate-800 dark:text-slate-200 leading-snug mt-0.5">
                    {warn.message}
                  </p>
                  {warn.nodeId && (
                    <span className="text-[9px] font-mono text-slate-400 mt-1 block">
                      Target: #{warn.nodeId}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {/* Info */}
            {validation.info.map((inf, i) => (
              <div
                key={`inf-${i}`}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-start gap-2.5"
              >
                <Info className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400 block">
                    Recommendation
                  </span>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-snug mt-0.5">
                    {inf.message}
                  </p>
                </div>
              </div>
            ))}
          </>
        )}
      </div>

      <div className="p-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-[10px] text-slate-400 text-center">
        Click any issue to highlight &amp; center that block in the canvas
      </div>
    </div>
  );
};

export const ValidationPopover: React.FC<ValidationPopoverProps> = (props) => {
  if (!props.isOpen) return null;
  return (
    <ErrorBoundary fallbackTitle="Validation Inspector Error" fallbackMessage="Unable to display validation overlay.">
      <ValidationPopoverContent {...props} />
    </ErrorBoundary>
  );
};

