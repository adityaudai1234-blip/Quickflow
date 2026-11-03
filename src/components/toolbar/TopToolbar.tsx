import React, { useState, useRef, useEffect } from 'react';
import {
  Zap,
  Play,
  Save,
  Undo2,
  Redo2,
  MoreVertical,
  Check,
  AlertCircle,
  AlertTriangle,
  Download,
  RefreshCw,
  Plus,
  HelpCircle,
  Sliders,
  ChevronDown,
  Copy,
  FolderKanban,
} from 'lucide-react';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { ValidationPopover } from '../canvas/ValidationPopover';

export const TopToolbar: React.FC = () => {
  const {
    saveStatus,
    saveCurrentWorkflow,
    canUndo,
    canRedo,
    undo,
    redo,
    validation,
    resetToSample,
    duplicateCurrentWorkflow,
  } = useWorkflowStore();

  const {
    activeTab,
    setActiveTab,
    setActiveNav,
    browserTarget,
    setBrowserTarget,
    setRunNoticeOpen,
    setExportImportModalOpen,
    setHelpModalOpen,
    setSettingsModalOpen,
    setCreateWorkflowModalOpen,
    toggleNodePalette,
    isNodePaletteOpen,
  } = useUIStore();

  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isBrowserDropdownOpen, setIsBrowserDropdownOpen] = useState(false);
  const [isValidationOpen, setIsValidationOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const browserMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as HTMLElement)) {
        setIsMoreMenuOpen(false);
      }
      if (browserMenuRef.current && !browserMenuRef.current.contains(event.target as HTMLElement)) {
        setIsBrowserDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-4 flex items-center justify-between z-30 select-none">
      {/* Left: Brand + Navigation Tabs */}
      <div className="flex items-center gap-6">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-sm shadow-indigo-500/30">
            <Zap className="w-4 h-4 fill-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm text-slate-900 dark:text-white tracking-tight">
                QuickFlow
              </span>
              <span className="text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 border border-indigo-200/50 dark:border-indigo-800/50">
                Phase 3
              </span>
            </div>
          </div>
        </div>

        {/* View Tabs: Editor, Logs, Running */}
        <nav className="flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60">
          <button
            onClick={() => {
              setActiveTab('editor');
              setActiveNav('canvas');
            }}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
              activeTab === 'editor'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Editor
          </button>
          <button
            onClick={() => setActiveTab('logs')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
              activeTab === 'logs'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Logs
            <span className="w-1.5 h-1.5 rounded-full bg-slate-400 dark:bg-slate-600" />
          </button>
          <button
            onClick={() => setActiveTab('running')}
            className={`px-3 py-1 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
              activeTab === 'running'
                ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Running
            <span className="px-1.5 py-0.2 text-[9px] font-mono rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
              0
            </span>
          </button>
        </nav>
      </div>

      {/* Middle: Browser Target & Workflow Status Indicator */}
      <div className="hidden md:flex items-center gap-3">
        {/* Browser Target Indicator & Selector */}
        <div className="relative" ref={browserMenuRef}>
          <button
            onClick={() => setIsBrowserDropdownOpen(!isBrowserDropdownOpen)}
            className="flex items-center gap-2 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-100 hover:bg-slate-200/80 dark:bg-slate-800 dark:hover:bg-slate-750 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition"
            title="Active Browser Extension Target"
          >
            <div className="flex items-center gap-1.5">
              {browserTarget === 'chrome' ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Chrome MV3</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                  <span>Firefox WebExt</span>
                </>
              )}
            </div>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {isBrowserDropdownOpen && (
            <div className="absolute top-full mt-1 left-0 w-48 bg-white dark:bg-slate-900 rounded-lg shadow-xl border border-slate-200 dark:border-slate-800 p-1.5 z-50">
              <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Extension Target
              </div>
              <button
                onClick={() => {
                  setBrowserTarget('chrome');
                  setIsBrowserDropdownOpen(false);
                }}
                className={`w-full text-left px-2 py-1.5 rounded text-xs flex items-center justify-between ${
                  browserTarget === 'chrome'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>Google Chrome (MV3)</span>
                {browserTarget === 'chrome' && <Check className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={() => {
                  setBrowserTarget('firefox');
                  setIsBrowserDropdownOpen(false);
                }}
                className={`w-full text-left px-2 py-1.5 rounded text-xs flex items-center justify-between ${
                  browserTarget === 'firefox'
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>Mozilla Firefox</span>
                {browserTarget === 'firefox' && <Check className="w-3.5 h-3.5" />}
              </button>
            </div>
          )}
        </div>

        {/* Workflow Integrity / Status badge (Interactive Popover Toggle) */}
        <button
          onClick={() => setIsValidationOpen(!isValidationOpen)}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border transition ${
            validation.isValid
              ? 'bg-slate-50 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700/60 hover:bg-slate-100'
              : validation.errors.length > 0
              ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
              : 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-700 dark:text-amber-300'
          }`}
          title="Click to view detailed graph validation report"
        >
          {validation.isValid ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-500" />
              <span className="text-slate-600 dark:text-slate-400">Ready</span>
            </>
          ) : validation.errors.length > 0 ? (
            <>
              <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
              <span className="font-semibold">{validation.errors.length} {validation.errors.length === 1 ? 'Error' : 'Errors'}</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              <span className="font-semibold">{validation.warnings.length} {validation.warnings.length === 1 ? 'Warning' : 'Warnings'}</span>
            </>
          )}
        </button>
      </div>

      {/* Right: Actions, Undo/Redo, Run, Save, More */}
      <div className="flex items-center gap-2">
        {/* Add Block Palette Toggle */}
        <button
          onClick={toggleNodePalette}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition ${
            isNodePaletteOpen
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
          title="Add Action Block (Palette)"
          aria-label="Add Action Block"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Add Block</span>
        </button>

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

        {/* Undo / Redo */}
        <div className="flex items-center gap-1">
          <button
            onClick={undo}
            disabled={!canUndo}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent transition"
            title="Undo (Ctrl+Z / Cmd+Z)"
            aria-label="Undo action"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={redo}
            disabled={!canRedo}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent transition"
            title="Redo (Ctrl+Shift+Z / Cmd+Shift+Z)"
            aria-label="Redo action"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

        {/* Run Button - strictly informative Phase 2 notice */}
        <button
          onClick={() => setRunNoticeOpen(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-xs shadow-emerald-600/20 transition active:scale-95"
          title="Run Workflow (Execution engine scheduled for Phase 5)"
          aria-label="Run Workflow"
        >
          <Play className="w-3.5 h-3.5 fill-white" />
          <span>Run</span>
        </button>

        {/* Save Button */}
        <button
          onClick={() => saveCurrentWorkflow()}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
            saveStatus === 'saved'
              ? 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
              : saveStatus === 'saving'
              ? 'bg-indigo-50 dark:bg-indigo-950 text-indigo-600 border-indigo-200 animate-pulse'
              : 'bg-indigo-600 hover:bg-indigo-500 text-white border-transparent shadow-xs shadow-indigo-600/20'
          }`}
          title="Save Workflow (Ctrl+S / Cmd+S)"
          aria-label="Save Workflow"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {saveStatus === 'saved' ? 'Saved' : saveStatus === 'saving' ? 'Saving...' : 'Save'}
          </span>
        </button>

        {/* More Actions Menu */}
        <div className="relative" ref={menuRef}>
          <button
            onClick={() => setIsMoreMenuOpen(!isMoreMenuOpen)}
            className="p-1.5 rounded-md text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="More Actions"
            aria-label="More Actions"
          >
            <MoreVertical className="w-4 h-4" />
          </button>

          {isMoreMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-56 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-50">
              <button
                onClick={() => {
                  setCreateWorkflowModalOpen(true);
                  setIsMoreMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 flex items-center gap-2 font-medium"
              >
                <Plus className="w-4 h-4" />
                <span>New Workflow...</span>
              </button>

              <button
                onClick={() => {
                  setActiveNav('workflows');
                  setIsMoreMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <FolderKanban className="w-4 h-4 text-slate-400" />
                <span>Workflows Dashboard</span>
              </button>

              <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />

              <button
                onClick={async () => {
                  await duplicateCurrentWorkflow();
                  setIsMoreMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Copy className="w-4 h-4 text-slate-400" />
                <span>Duplicate Workflow</span>
              </button>

              <button
                onClick={() => {
                  setExportImportModalOpen(true);
                  setIsMoreMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Download className="w-4 h-4 text-slate-400" />
                <span>Export / Import JSON</span>
              </button>

              <button
                onClick={() => {
                  resetToSample();
                  setIsMoreMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <RefreshCw className="w-4 h-4 text-slate-400" />
                <span>Reset to Sample Workflow</span>
              </button>

              <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />

              <button
                onClick={() => {
                  setSettingsModalOpen(true);
                  setIsMoreMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Sliders className="w-4 h-4 text-slate-400" />
                <span>Settings &amp; Preferences</span>
              </button>

              <button
                onClick={() => {
                  setHelpModalOpen(true);
                  setIsMoreMenuOpen(false);
                }}
                className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <HelpCircle className="w-4 h-4 text-slate-400" />
                <span>Help &amp; Shortcuts</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Interactive Validation Popover */}
      <ValidationPopover
        isOpen={isValidationOpen}
        onClose={() => setIsValidationOpen(false)}
      />
    </header>
  );
};
