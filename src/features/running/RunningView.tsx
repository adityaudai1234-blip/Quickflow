import React from 'react';
import { PlayCircle, Cpu, Pause, AlertCircle, ArrowRight, ShieldAlert } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';

export const RunningView: React.FC = () => {
  const { setActiveTab, setRunNoticeOpen } = useUIStore();
  const { workflow } = useWorkflowStore();

  return (
    <div className="flex-1 flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden select-none">
      {/* Running View Header */}
      <div className="h-12 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Cpu className="w-4 h-4 text-emerald-500" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-200">
            Active Executions Monitor
          </h2>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono">
            0 active
          </span>
        </div>
      </div>

      {/* Main Empty State Content */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="max-w-md w-full text-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 mx-auto flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-4">
            <PlayCircle className="w-6 h-6" />
          </div>

          <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
            No Workflows Currently Running
          </h3>

          <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
            When workflow execution is enabled in Phase 5, this screen will display real-time block step execution, live browser tab status, elapsed time, paused breakpoints, and stop/cancel controls.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              onClick={() => setActiveTab('editor')}
              className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center justify-center gap-2 transition"
            >
              Back to Canvas Editor
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setRunNoticeOpen(true)}
              className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition"
            >
              Execution Engine Roadmap
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
