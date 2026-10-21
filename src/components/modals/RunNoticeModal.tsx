import React from 'react';
import { X, Play, ShieldAlert, Cpu, ArrowRight, CheckCircle2, Terminal } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';

export const RunNoticeModal: React.FC = () => {
  const { isRunNoticeOpen, setRunNoticeOpen, setActiveTab } = useUIStore();

  if (!isRunNoticeOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Modal Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Execution Engine Notice (Phase 2)
              </h3>
              <p className="text-[11px] text-slate-400">Browser Automation Roadmap</p>
            </div>
          </div>
          <button
            onClick={() => setRunNoticeOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 space-y-2">
            <h4 className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
              Phase 2 Visual Editor Active:
            </h4>
            <ul className="text-[11px] text-slate-500 dark:text-slate-400 space-y-1 list-disc list-inside">
              <li>Interactive graphical workflow manipulation (drag, drop, connect, select, multi-select, delete)</li>
              <li>Searchable &amp; draggable Action Palette with 4-category taxonomy (Flow, Browser, Data, Logic)</li>
              <li>Real-time contextual properties panel with reset-to-defaults and field validation</li>
              <li>Interactive validation popover with click-to-focus on canvas nodes</li>
              <li>Full undo / redo history stack and copy / paste capabilities</li>
            </ul>
          </div>

          <div className="p-3.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/50 space-y-2">
            <h4 className="font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              Browser Automation Engine (Phase 5):
            </h4>
            <p className="text-[11px] text-indigo-950/80 dark:text-indigo-300/80">
              Live browser execution, DOM element clicking, automated typing, content script injection, background service worker execution, and real-time streaming logs are scheduled for Phase 5.
            </p>
          </div>

          <p className="text-[11px] text-slate-500">
            Per development constraints, fake browser automation, simulated successes, and fabricated execution logs are strictly avoided.
          </p>
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex items-center justify-between">
          <button
            onClick={() => {
              setRunNoticeOpen(false);
              setActiveTab('logs');
            }}
            className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 font-medium"
          >
            <Terminal className="w-3.5 h-3.5" />
            View Logs Console
          </button>
          <button
            onClick={() => setRunNoticeOpen(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-xs"
          >
            Understood
          </button>
        </div>
      </div>
    </div>
  );
};
