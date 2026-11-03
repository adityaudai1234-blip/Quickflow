import React from 'react';
import { X, Sliders, Globe, Laptop, Moon, Sun, Shield, Layers } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { browserAdapter } from '../../core/browser/adapter';
import { SCHEMA_VERSION } from '../../core/workflow/schema';

export const SettingsModal: React.FC = () => {
  const {
    isSettingsModalOpen,
    setSettingsModalOpen,
    browserTarget,
    setBrowserTarget,
    theme,
    setTheme,
    autoSave,
    setAutoSave,
  } = useUIStore();

  if (!isSettingsModalOpen) return null;

  const manifest = browserAdapter.getManifestSummary();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Settings &amp; Architecture</h3>
              <p className="text-[11px] text-slate-400">Environment and browser compatibility configuration</p>
            </div>
          </div>
          <button
            onClick={() => setSettingsModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 text-xs text-slate-700 dark:text-slate-300">
          {/* Target Browser Selection */}
          <div>
            <label className="font-semibold block mb-1 text-slate-900 dark:text-white">
              Target Browser Runtime
            </label>
            <p className="text-[11px] text-slate-500 mb-2">
              Select the extension target engine for manifest and API compatibility simulation:
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => setBrowserTarget('chrome')}
                className={`p-3 rounded-xl border text-left transition ${
                  browserTarget === 'chrome'
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  Google Chrome
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  Manifest V3, Service Worker background, Declarative Net Request
                </p>
              </button>

              <button
                onClick={() => setBrowserTarget('firefox')}
                className={`p-3 rounded-xl border text-left transition ${
                  browserTarget === 'firefox'
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                }`}
              >
                <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                  Mozilla Firefox
                </div>
                <p className="text-[10px] text-slate-500 leading-tight">
                  WebExtensions MV3, Gecko background scripts, native Promise APIs
                </p>
              </button>
            </div>
          </div>

          {/* Auto-Save Workflows */}
          <div className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
            <div>
              <span className="font-semibold block text-slate-900 dark:text-white">
                Auto-Save Workflows
              </span>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Automatically persist edits to storage 2 seconds after canvas interaction
              </p>
            </div>
            <button
              type="button"
              onClick={() => setAutoSave(!autoSave)}
              className={`w-11 h-6 flex items-center rounded-full p-1 transition ${
                autoSave
                  ? 'bg-indigo-600 justify-end'
                  : 'bg-slate-300 dark:bg-slate-700 justify-start'
              }`}
            >
              <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
            </button>
          </div>

          {/* Theme Mode */}
          <div>
            <label className="font-semibold block mb-1 text-slate-900 dark:text-white">
              Appearance Theme
            </label>
            <div className="flex gap-2">
              <button
                onClick={() => setTheme('light')}
                className={`px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-medium flex-1 justify-center transition ${
                  theme === 'light'
                    ? 'border-indigo-600 bg-indigo-50/50 text-indigo-600 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light Theme
              </button>
              <button
                onClick={() => setTheme('dark')}
                className={`px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-medium flex-1 justify-center transition ${
                  theme === 'dark'
                    ? 'border-indigo-600 bg-indigo-950/60 text-indigo-400 font-semibold'
                    : 'border-slate-200 dark:border-slate-800 text-slate-400'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark Theme
              </button>
            </div>
          </div>

          {/* Architecture Blueprint Summary */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 space-y-1.5 text-[11px]">
            <div className="flex justify-between">
              <span className="text-slate-500">Schema Version:</span>
              <span className="font-mono font-semibold">{SCHEMA_VERSION}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Storage Engine:</span>
              <span className="font-mono font-semibold">Isolated Adapter (localStorage/browser.storage)</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Cross-Browser Adapter:</span>
              <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">Ready</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex justify-end">
          <button
            onClick={() => setSettingsModalOpen(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
