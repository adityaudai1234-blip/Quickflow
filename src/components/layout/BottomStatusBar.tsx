import React, { useState } from 'react';
import {
  Check,
  AlertCircle,
  Layers,
  GitCommit,
  ZoomIn,
  Edit2,
  Clock,
  Keyboard,
} from 'lucide-react';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { usePreferencesStore } from '../../state/preferencesStore';
import { formatShortcutCombo } from '../../core/shortcuts/shortcutRegistry';

export const BottomStatusBar: React.FC = () => {
  const workflowName = useWorkflowStore((s) => s.workflow.name);
  const nodeCount = useWorkflowStore((s) => s.workflow.nodes.length);
  const edgeCount = useWorkflowStore((s) => s.workflow.edges.length);
  const setWorkflowName = useWorkflowStore((s) => s.setWorkflowName);
  const saveStatus = useWorkflowStore((s) => s.saveStatus);
  const lastSavedAt = useWorkflowStore((s) => s.lastSavedAt);
  const validation = useWorkflowStore((s) => s.validation);
  const zoomLevel = useWorkflowStore((s) => s.zoomLevel);

  const browserTarget = useUIStore((s) => s.browserTarget);
  const autoSave = useUIStore((s) => s.autoSave);
  const setSettingsModalOpen = useUIStore((s) => s.setSettingsModalOpen);

  const searchNodesShortcut = usePreferencesStore((s) => s.preferences.shortcuts.search_nodes);
  const persistAutoSave = usePreferencesStore((s) => s.setAutoSave);

  const [isEditingName, setIsEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(workflowName);

  const handleNameSubmit = () => {
    if (nameInput.trim().length > 0) {
      setWorkflowName(nameInput.trim());
    } else {
      setNameInput(workflowName);
    }
    setIsEditingName(false);
  };

  const formattedSaveTime = lastSavedAt
    ? new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Not yet saved';

  return (
    <footer className="h-7 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-3 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 select-none z-20">
      {/* Left: Workflow Name & Edit */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
          {isEditingName ? (
            <input
              type="text"
              value={nameInput}
              autoFocus
              aria-label="Workflow name"
              onChange={(e) => setNameInput(e.target.value)}
              onBlur={handleNameSubmit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleNameSubmit();
                if (e.key === 'Escape') {
                  setNameInput(workflowName);
                  setIsEditingName(false);
                }
              }}
              className="px-1.5 py-0.5 text-[11px] rounded border border-indigo-400 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none"
            />
          ) : (
            <button
              onClick={() => {
                setNameInput(workflowName);
                setIsEditingName(true);
              }}
              className="hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center gap-1 max-w-[200px] sm:max-w-xs truncate group"
              title="Click to rename workflow"
            >
              <span className="truncate">{workflowName}</span>
              <Edit2 className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-slate-400 shrink-0 transition-opacity" />
            </button>
          )}
        </div>

        <div className="h-3 w-px bg-slate-200 dark:bg-slate-800" />

        {/* Node & Connection Counters */}
        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
          <span className="flex items-center gap-1">
            <Layers className="w-3 h-3 text-slate-400" />
            <strong className="font-semibold text-slate-700 dark:text-slate-300">
              {nodeCount}
            </strong>{' '}
            {nodeCount === 1 ? 'block' : 'blocks'}
          </span>

          <span>•</span>

          <span className="flex items-center gap-1">
            <GitCommit className="w-3 h-3 text-slate-400" />
            <strong className="font-semibold text-slate-700 dark:text-slate-300">
              {edgeCount}
            </strong>{' '}
            {edgeCount === 1 ? 'link' : 'links'}
          </span>
        </div>
      </div>

      {/* Right: Validation Status, Save Status, Browser Target, Zoom */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Validation Status */}
        <div className="flex items-center gap-1">
          {validation.isValid ? (
            <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <Check className="w-3 h-3" />
              <span>Valid Graph</span>
            </span>
          ) : (
            <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400 font-medium">
              <AlertCircle className="w-3 h-3" />
              <span>{validation.errors.length} Issues</span>
            </span>
          )}
        </div>

        <div className="h-3 w-px bg-slate-200 dark:bg-slate-800" />

        {/* Save Status */}
        <div className="flex items-center gap-1 text-slate-500">
          <Clock className="w-3 h-3 text-slate-400" />
          <span>
            {saveStatus === 'saved'
              ? `Saved at ${formattedSaveTime}`
              : saveStatus === 'saving'
              ? 'Saving changes...'
              : 'Unsaved changes'}
          </span>
        </div>

        <div className="h-3 w-px bg-slate-200 dark:bg-slate-800" />

        {/* Auto-save toggle */}
        <button
          onClick={() => void persistAutoSave(!autoSave)}
          className={`flex items-center gap-1 px-1.5 py-0.5 rounded transition ${
            autoSave
              ? 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40'
              : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="Toggle Auto-save (commits changes 2s after inactivity)"
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              saveStatus === 'saving'
                ? 'bg-indigo-500 animate-pulse'
                : autoSave
                ? 'bg-indigo-500'
                : 'bg-slate-400'
            }`}
          />
          <span>Auto-save {autoSave ? 'ON' : 'OFF'}</span>
        </button>

        <div className="h-3 w-px bg-slate-200 dark:bg-slate-800" />

        {/* Palette Shortcut Hint */}
        <button
          onClick={() => setSettingsModalOpen(true)}
          className="hidden lg:flex items-center gap-1 text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition"
          title="Customize keyboard shortcuts & preferences"
        >
          <Keyboard className="w-3 h-3 text-slate-400" />
          <span className="font-mono text-[10px]">
            {formatShortcutCombo(searchNodesShortcut)}
          </span>
        </button>

        <div className="hidden lg:block h-3 w-px bg-slate-200 dark:bg-slate-800" />

        {/* Zoom percentage */}
        <div className="flex items-center gap-1 font-mono tabular-nums text-slate-500">
          <ZoomIn className="w-3 h-3 text-slate-400" />
          <span>{zoomLevel}%</span>
        </div>

        <div className="h-3 w-px bg-slate-200 dark:bg-slate-800" />

        {/* Extension Target Engine */}
        <div className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
          {browserTarget === 'chrome' ? 'Chrome MV3' : 'Firefox WebExt'}
        </div>
      </div>
    </footer>
  );
};
