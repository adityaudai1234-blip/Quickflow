/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect } from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import { TopToolbar } from './components/toolbar/TopToolbar';
import { LeftSidebar } from './components/layout/LeftSidebar';
import { WorkflowCanvasInner } from './components/canvas/WorkflowCanvas';
import { PropertiesPanel } from './components/panels/PropertiesPanel';
import { BottomStatusBar } from './components/layout/BottomStatusBar';
import { NodePalette } from './components/canvas/NodePalette';
import { LogsView } from './features/logs/LogsView';
import { RunningView } from './features/running/RunningView';
import { WorkflowsDashboard } from './features/workflows/WorkflowsDashboard';
import { HistoryView } from './features/history/HistoryView';
import { DownloadsDashboardView } from './features/downloads/DownloadsDashboardView';
import { DebuggerPanel } from './components/debugger/DebuggerPanel';
import { TemplatesLibraryView } from './components/templates/TemplatesLibraryView';

// Modals & Onboarding
import { RunNoticeModal } from './components/modals/RunNoticeModal';
import { WorkflowsModal } from './components/modals/WorkflowsModal';
import { TemplatesModal } from './components/modals/TemplatesModal';
import { ExportImportModal } from './components/modals/ExportImportModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { HelpModal } from './components/modals/HelpModal';
import { CreateWorkflowModal } from './components/modals/CreateWorkflowModal';
import { SaveAsTemplateModal } from './components/modals/SaveAsTemplateModal';
import { ConfirmDeleteModal } from './components/modals/ConfirmDeleteModal';
import { RenameWorkflowModal } from './components/modals/RenameWorkflowModal';
import { MoveFolderModal } from './components/modals/MoveFolderModal';
import { UnsavedChangesModal } from './components/modals/UnsavedChangesModal';
import { ExecutionReportModal } from './components/modals/ExecutionReportModal';
import { OnboardingModal } from './components/modals/OnboardingModal';
import { GuidedTutorialOverlay } from './components/onboarding/GuidedTutorialOverlay';
import { RecoveryBanner } from './components/modals/RecoveryBanner';
import { FilePickerPromptModal } from './components/panels/FilePickerPromptModal';
import { FileOperationConfirmModal } from './components/panels/FileOperationConfirmModal';
import { ToastContainer } from './components/common/ToastContainer';
import { ErrorBoundary } from './components/common/ErrorBoundary';

// State stores & storage
import { useUIStore } from './state/uiStore';
import { useWorkflowStore } from './state/workflowStore';
import { useExecutionStore } from './state/executionStore';
import { useDebugStore } from './state/debugStore';
import { usePreferencesStore } from './state/preferencesStore';
import { useTemplateStore } from './state/templateStore';
import { useDownloadsStore } from './state/downloadsStore';
import {
  SHORTCUT_DEFINITIONS,
  ShortcutActionId,
  matchesShortcutEvent,
} from './core/shortcuts/shortcutRegistry';
import { workflowStorage } from './core/storage/adapter';
import { browserAdapter } from './core/browser/adapter';

interface AppProps {
  defaultView?: 'workflows' | 'templates' | 'history' | 'downloads' | 'logs' | 'running' | 'settings';
}

export default function App({ defaultView }: AppProps = {}) {
  const {
    activeTab,
    activeNav,
    theme,
    autoSave,
    setActiveNav,
    setActiveTab,
    setSettingsModalOpen,
    setBrowserTarget,
  } = useUIStore();
  const {
    loadWorkflow,
    saveCurrentWorkflow,
    saveStatus,
  } = useWorkflowStore();

  // Initialize workflow from storage and respect extension URL launch params
  useEffect(() => {
    if (browserAdapter.target !== 'universal') {
      setBrowserTarget(browserAdapter.target);
    }

    async function initWorkflow() {
      try {
        const params = new URLSearchParams(window.location.search);
        const requestedWorkflowId = params.get('workflowId');
        const requestedView = params.get('view') ?? defaultView ?? null;

        if (requestedView === 'workflows') {
          setActiveNav('workflows');
        } else if (requestedView === 'templates') {
          setActiveNav('templates');
        } else if (requestedView === 'history') {
          setActiveNav('history');
        } else if (requestedView === 'downloads') {
          setActiveNav('downloads');
        } else if (requestedView === 'logs') {
          setActiveNav('canvas');
          setActiveTab('logs');
        } else if (requestedView === 'running') {
          setActiveNav('canvas');
          setActiveTab('running');
        } else if (requestedView === 'settings') {
          setSettingsModalOpen(true);
        }

        if (requestedWorkflowId) {
          const targetWf = await workflowStorage.getWorkflow(requestedWorkflowId);
          if (targetWf) {
            await workflowStorage.setActiveWorkflowId(targetWf.id);
            loadWorkflow(targetWf);
            return;
          }
        }

        const activeId = await workflowStorage.getActiveWorkflowId();
        const existing = await workflowStorage.getWorkflow(activeId);
        if (existing) {
          loadWorkflow(existing);
        } else {
          const list = await workflowStorage.listWorkflows();
          if (list.length > 0) {
            loadWorkflow(list[0]);
          }
        }
      } catch (err) {
        console.error('Failed to initialize workflow from storage:', err);
      }
    }
    initWorkflow();
  }, [loadWorkflow, setActiveNav, setActiveTab, setSettingsModalOpen, setBrowserTarget]);

  // Synchronize live workflow execution & download updates and initialize preferences/templates/debug state
  useEffect(() => {
    const { subscribeToRuntimeUpdates, syncFromBackground } = useExecutionStore.getState();
    const unsubscribeExec = subscribeToRuntimeUpdates();
    const downloadsStore = useDownloadsStore.getState();
    const unsubscribeDownloads = downloadsStore.subscribeToRuntimeUpdates();
    void syncFromBackground();
    void downloadsStore.refreshState();
    void useDebugStore.getState().initDebugState();
    void usePreferencesStore.getState().initPreferences();
    void useTemplateStore.getState().initTemplates();
    return () => {
      unsubscribeExec();
      unsubscribeDownloads();
    };
  }, []);

  // Synchronize dark mode class to html element
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  // Auto-save debounced sync when changes happen and autoSave is enabled
  useEffect(() => {
    if (!autoSave || saveStatus !== 'unsaved_changes') return;

    const timer = setTimeout(() => {
      saveCurrentWorkflow(true); // silent auto-save
    }, 2000);

    return () => clearTimeout(timer);
  }, [saveStatus, autoSave, saveCurrentWorkflow]);

  // Global Dynamic Keyboard Shortcuts
  useEffect(() => {
    function dispatchShortcutAction(actionId: ShortcutActionId, e: KeyboardEvent): boolean {
      const wfState = useWorkflowStore.getState();
      const uiState = useUIStore.getState();
      const execState = useExecutionStore.getState();
      const debugState = useDebugStore.getState();

      switch (actionId) {
        case 'save_workflow':
          e.preventDefault();
          void wfState.saveCurrentWorkflow(false);
          return true;

        case 'undo':
          if (!wfState.canUndo) return false;
          e.preventDefault();
          wfState.undo();
          return true;

        case 'redo':
          if (!wfState.canRedo) return false;
          e.preventDefault();
          wfState.redo();
          return true;

        case 'copy_nodes':
          if (wfState.selectedNodeIds.length > 0 || wfState.selectedNodeId) {
            e.preventDefault();
            wfState.copySelectedNodes();
            return true;
          }
          return false;

        case 'paste_nodes':
          e.preventDefault();
          wfState.pasteNodes();
          return true;

        case 'duplicate_node':
          if (wfState.selectedNodeId) {
            e.preventDefault();
            wfState.duplicateNode(wfState.selectedNodeId);
            return true;
          }
          return false;

        case 'delete_selected':
          if (
            wfState.selectedNodeIds.length > 0 ||
            wfState.selectedNodeId ||
            wfState.selectedEdgeId
          ) {
            e.preventDefault();
            wfState.deleteSelectedElements();
            return true;
          }
          return false;

        case 'select_all':
          if (uiState.activeNav === 'canvas' && uiState.activeTab === 'editor') {
            e.preventDefault();
            wfState.selectAllNodes();
            return true;
          }
          return false;

        case 'search_nodes':
          e.preventDefault();
          if (uiState.activeNav !== 'canvas' || uiState.activeTab !== 'editor') {
            uiState.setActiveNav('canvas');
            uiState.setActiveTab('editor');
            uiState.setNodePaletteOpen(true);
          } else {
            uiState.toggleNodePalette();
          }
          return true;

        case 'run_workflow':
          e.preventDefault();
          if (!execState.isRunning) {
            void execState.startExecution(wfState.workflow);
          }
          return true;

        case 'stop_execution':
          if (execState.isRunning) {
            e.preventDefault();
            void execState.stopExecution();
            return true;
          }
          if (uiState.isNodePaletteOpen) {
            uiState.setNodePaletteOpen(false);
            return true;
          }
          wfState.selectNode(null);
          wfState.selectEdge(null);
          return false;

        case 'toggle_logs':
          e.preventDefault();
          uiState.setActiveNav('canvas');
          uiState.setActiveTab(uiState.activeTab === 'logs' ? 'editor' : 'logs');
          return true;

        case 'toggle_debugger':
          e.preventDefault();
          uiState.setActiveNav('canvas');
          uiState.setActiveTab('editor');
          debugState.toggleDebuggerPanel();
          return true;

        case 'fit_canvas':
          e.preventDefault();
          window.dispatchEvent(new CustomEvent('quickflow:fit-view'));
          return true;

        default:
          return false;
      }
    }

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const isInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      const bindings = usePreferencesStore.getState().preferences.shortcuts;

      for (const def of SHORTCUT_DEFINITIONS) {
        if (isInput && !def.allowInInput) continue;
        const combo = bindings[def.id];
        if (matchesShortcutEvent(e, combo)) {
          const handled = dispatchShortcutAction(def.id, e);
          if (handled) return;
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <ReactFlowProvider>
      <div className="flex flex-col h-screen w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-100 select-none">
        {/* Top Application Toolbar */}
        <ErrorBoundary fallbackTitle="Toolbar Error">
          <TopToolbar />
        </ErrorBoundary>

        {/* Interrupted Execution Recovery Banner */}
        <RecoveryBanner />

        {/* Main Workspace Area */}
        <div className="flex-1 flex overflow-hidden relative">
          {/* Left Navigation Sidebar */}
          <LeftSidebar />

          {/* Center Content: Workflows Dashboard vs History vs Canvas / Tabs */}
          <main className="flex-1 relative overflow-hidden flex flex-col">
            <ErrorBoundary fallbackTitle="Workspace View Error">
              {activeNav === 'workflows' ? (
                <WorkflowsDashboard />
              ) : activeNav === 'templates' ? (
                <TemplatesLibraryView />
              ) : activeNav === 'history' ? (
                <HistoryView />
              ) : activeNav === 'downloads' ? (
                <DownloadsDashboardView />
              ) : (
                <>
                  {activeTab === 'editor' && (
                    <div className="flex-1 flex flex-col min-h-0 overflow-hidden relative">
                      <div className="flex-1 relative min-h-0 overflow-hidden">
                        <WorkflowCanvasInner />
                        <NodePalette />
                      </div>
                      <ErrorBoundary fallbackTitle="Debugger Panel Error">
                        <DebuggerPanel />
                      </ErrorBoundary>
                    </div>
                  )}

                  {activeTab === 'logs' && <LogsView />}

                  {activeTab === 'running' && <RunningView />}
                </>
              )}
            </ErrorBoundary>
          </main>

          {/* Right Properties Panel (visible in canvas editor view) */}
          {activeNav === 'canvas' && activeTab === 'editor' && (
            <ErrorBoundary fallbackTitle="Properties Panel Error">
              <PropertiesPanel />
            </ErrorBoundary>
          )}
        </div>

        {/* Bottom Status Bar */}
        <ErrorBoundary fallbackTitle="Status Bar Error">
          <BottomStatusBar />
        </ErrorBoundary>

        {/* Modals & Dialogs */}
        <RunNoticeModal />
        <WorkflowsModal />
        <TemplatesModal />
        <ExportImportModal />
        <SettingsModal />
        <HelpModal />
        <CreateWorkflowModal />
        <SaveAsTemplateModal />
        <ConfirmDeleteModal />
        <RenameWorkflowModal />
        <MoveFolderModal />
        <UnsavedChangesModal />
        <ExecutionReportModal />
        <OnboardingModal />
        <GuidedTutorialOverlay />
        <FilePickerPromptModal />
        <FileOperationConfirmModal />

        {/* Global Toast Notifications */}
        <ToastContainer />
      </div>
    </ReactFlowProvider>
  );
}
