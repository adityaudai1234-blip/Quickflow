import React from 'react';
import { X, HelpCircle, Keyboard, Layers, Compass, Sliders } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { usePreferencesStore } from '../../state/preferencesStore';
import {
  SHORTCUT_DEFINITIONS,
  formatShortcutCombo,
} from '../../core/shortcuts/shortcutRegistry';
import {
  getAllNodeDefinitions,
  normalizeCategory,
  CATEGORY_METADATA,
} from '../../core/workflow/nodeRegistry';

export const HelpModal: React.FC = () => {
  const {
    isHelpModalOpen,
    setHelpModalOpen,
    setSettingsModalOpen,
    setGuidedTutorialActive,
  } = useUIStore();
  const { preferences, restartOnboarding } = usePreferencesStore();

  if (!isHelpModalOpen) return null;

  const nodeDefinitions = getAllNodeDefinitions();

  const handleRestartTutorial = async () => {
    await restartOnboarding();
    setHelpModalOpen(false);
    setGuidedTutorialActive(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="help-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 id="help-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                QuickFlow Documentation &amp; Shortcuts
              </h3>
              <p className="text-[11px] text-slate-400">
                Interactive guide, active keyboard shortcuts, and supported action block catalog
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setHelpModalOpen(false)}
            aria-label="Close help"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Tour / Shortcuts Banner */}
        <div className="px-5 py-3 bg-indigo-50/60 dark:bg-indigo-950/30 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-slate-700 dark:text-slate-300">
            Want a quick walkthrough inside a safe sandbox workflow?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setHelpModalOpen(false);
                setSettingsModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold flex items-center gap-1.5"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Customize Shortcuts</span>
            </button>
            <button
              type="button"
              onClick={() => void handleRestartTutorial()}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Start Guided Tour</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-6 text-xs text-slate-700 dark:text-slate-300">
          <div>
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-2.5">
              <Keyboard className="w-4 h-4 text-indigo-500" />
              Active Editor Keyboard Shortcuts
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              {SHORTCUT_DEFINITIONS.map((def) => (
                <div
                  key={def.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 flex justify-between items-center gap-2"
                >
                  <span className="text-slate-600 dark:text-slate-300 truncate">{def.label}</span>
                  <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-mono text-[10px] shrink-0">
                    {formatShortcutCombo(preferences.shortcuts[def.id])}
                  </kbd>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h4 className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-2.5">
              <Layers className="w-4 h-4 text-indigo-500" />
              Supported Action Blocks ({nodeDefinitions.length})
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
                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                        {def.label}
                      </span>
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
            type="button"
            onClick={() => setHelpModalOpen(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
