import React from 'react';
import { X, HelpCircle, Keyboard, Layers, MousePointer, ShieldCheck } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { getAllNodeDefinitions, normalizeCategory, CATEGORY_METADATA } from '../../core/workflow/nodeRegistry';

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
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">QuickFlow Documentation</h3>
              <p className="text-[11px] text-slate-400">Phase 2: Visual canvas shortcuts, operations, and action catalog</p>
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
          {/* Shortcuts & Operations */}
          <div>
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-2.5">
              <Keyboard className="w-4 h-4 text-indigo-500" />
              Keyboard Shortcuts &amp; Canvas Operations
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Delete Block(s) or Link</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Delete / Backspace
                </kbd>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Undo Action</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Ctrl + Z / Cmd + Z
                </kbd>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Redo Action</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Ctrl + Shift + Z
                </kbd>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Copy Block(s)</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Ctrl + C / Cmd + C
                </kbd>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Paste Copied Block(s)</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Ctrl + V / Cmd + V
                </kbd>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Save Workflow</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Ctrl + S / Cmd + S
                </kbd>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Multi-Select Blocks</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Shift + Click / Drag
                </kbd>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center">
                <span className="text-slate-500">Deselect / Clear</span>
                <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border text-slate-700 dark:text-slate-300 font-mono text-[10px]">
                  Escape
                </kbd>
              </div>
            </div>
          </div>

          {/* 10 Block Types Reference */}
          <div>
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-2.5">
              <Layers className="w-4 h-4 text-indigo-500" />
              Supported Action Blocks (Phase 2 Taxonomy)
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              {nodeDefinitions.map((def) => {
                const cat = normalizeCategory(def.category);
                const catMeta = CATEGORY_METADATA[cat];
                return (
                  <div
                    key={def.type}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">{def.label}</span>
                      <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${catMeta.badge}`}>
                        {catMeta.label}
                      </span>
                    </div>
                    <p className="text-slate-500 line-clamp-2">{def.description}</p>
                  </div>
                );
              })}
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
