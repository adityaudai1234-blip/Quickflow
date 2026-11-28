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
import { DebuggerPanel } from './components/debugger/DebuggerPanel';

// Modals
import { RunNoticeModal } from './components/modals/RunNoticeModal';
import { WorkflowsModal } from './components/modals/WorkflowsModal';
import { TemplatesModal } from './components/modals/TemplatesModal';
import { ExportImportModal } from './components/modals/ExportImportModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { HelpModal } from './components/modals/HelpModal';
import { CreateWorkflowModal } from './components/modals/CreateWorkflowModal';
import { ConfirmDeleteModal } from './components/modals/ConfirmDeleteModal';
import { RenameWorkflowModal } from './components/modals/RenameWorkflowModal';
import { MoveFolderModal } from './components/modals/MoveFolderModal';
import { UnsavedChangesModal } from './components/modals/UnsavedChangesModal';
import { ExecutionReportModal } from './components/modals/ExecutionReportModal';
import { RecoveryBanner } from './components/modals/RecoveryBanner';
import { ToastContainer } from './components/common/ToastContainer';
import { ErrorBoundary } from './components/common/ErrorBoundary';

// State stores & storage
import { useUIStore } from './state/uiStore';
import { useWorkflowStore } from './state/workflowStore';
import { useExecutionStore } from './state/executionStore';
import { useDebugStore } from './state/debugStore';
import { workflowStorage } from './core/storage/adapter';
import { browserAdapter } from './core/browser/adapter';

export default function App() {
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
    undo,
    redo,
    canUndo,
    canRedo,
    selectedNodeId,
    selectedNodeIds,
    selectedEdgeId,
    deleteSelectedElements,
    copySelectedNodes,
    pasteNodes,
    selectNode,
    selectEdge,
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
        const requestedView = params.get('view');

        if (requestedView === 'workflows') {
          setActiveNav('workflows');
        } else if (requestedView === 'history') {
          setActiveNav('history');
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

  // Synchronize live workflow execution updates and initialize debug/recovery state
  useEffect(() => {
    const { subscribeToRuntimeUpdates, syncFromBackground } = useExecutionStore.getState();
    const unsubscribe = subscribeToRuntimeUpdates();
    void syncFromBackground();
    void useDebugStore.getState().initDebugState();
    return () => unsubscribe();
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

  // Global Keyboard Shortcuts
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const isInput =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement;

      // Ctrl/Cmd + S: Save
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveCurrentWorkflow(false);
        return;
      }

      // Ctrl/Cmd + Z / Ctrl/Cmd + Shift + Z: Undo / Redo
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (isInput) return;
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) redo();
        } else {
          if (canUndo) undo();
        }
        return;
      }

      // Ctrl/Cmd + C: Copy selected nodes
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        if (isInput) return;
        if (selectedNodeIds.length > 0 || selectedNodeId) {
          e.preventDefault();
          copySelectedNodes();
          return;
        }
      }

      // Ctrl/Cmd + V: Paste copied nodes
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        if (isInput) return;
        e.preventDefault();
        pasteNodes();
        return;
      }

      // Delete or Backspace to delete selected block(s) or connection
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isInput) {
        if (selectedNodeIds.length > 0 || selectedNodeId || selectedEdgeId) {
          e.preventDefault();
          deleteSelectedElements();
          return;
        }
      }

      // Escape: Deselect all blocks & connections
      if (e.key === 'Escape') {
        selectNode(null);
        selectEdge(null);
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    saveCurrentWorkflow,
    canUndo,
    canRedo,
    undo,
    redo,
    selectedNodeId,
    selectedNodeIds,
    selectedEdgeId,
    deleteSelectedElements,
    copySelectedNodes,
    pasteNodes,
    selectNode,
    selectEdge,
  ]);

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
              ) : activeNav === 'history' ? (
                <HistoryView />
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
        <ConfirmDeleteModal />
        <RenameWorkflowModal />
        <MoveFolderModal />
        <UnsavedChangesModal />
        <ExecutionReportModal />

        {/* Global Toast Notifications */}
        <ToastContainer />
      </div>
    </ReactFlowProvider>
  );
}
