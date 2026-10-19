import React from 'react';
import { X, HelpCircle, Keyboard, Layers, Cpu, ExternalLink } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { getAllNodeDefinitions } from '../../core/workflow/nodeRegistry';

export const HelpModal: React.FC = () => {
  const { isHelpModalOpen, setHelpModalOpen } = useUIStore();

  if (!isHelpModalOpen) return null;

  const nodeDefinitions = getAllNodeDefinitions();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Help &amp; Documentation</h3>
              <p className="text-[11px] text-slate-400">QuickFlow canvas controls, shortcuts, and block catalog</p>
            </div>
          </div>
          <button
            onClick={() => setHelpModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-6 text-xs text-slate-700 dark:text-slate-300">
          {/* Shortcuts & Interactions */}
          <div>
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-2.5">
              <Keyboard className="w-4 h-4 text-indigo-500" />
              Canvas Controls &amp; Shortcuts
            </h4>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Pan Canvas</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Click &amp; Drag Canvas
                </kbd>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Zoom In / Out</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Scroll Wheel / Pinch
                </kbd>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Connect Blocks</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Drag from handle dot
                </kbd>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Block Context Menu</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Right-Click
                </kbd>
              </div>
            </div>
          </div>

          {/* 10 Initial Node Types Reference */}
          <div>
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-2.5">
              <Layers className="w-4 h-4 text-indigo-500" />
              10 Initial Block Types (Phase 1 Registry)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              {nodeDefinitions.map((def) => (
                <div
                  key={def.type}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{def.label}</span>
                    <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${def.color.badge}`}>
                      {def.category}
                    </span>
                  </div>
                  <p className="text-slate-500 line-clamp-2">{def.description}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex justify-end">
          <button
            onClick={() => setHelpModalOpen(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
