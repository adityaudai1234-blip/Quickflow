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

// Modals
import { RunNoticeModal } from './components/modals/RunNoticeModal';
import { WorkflowsModal } from './components/modals/WorkflowsModal';
import { TemplatesModal } from './components/modals/TemplatesModal';
import { ExportImportModal } from './components/modals/ExportImportModal';
import { SettingsModal } from './components/modals/SettingsModal';
import { HelpModal } from './components/modals/HelpModal';

// State stores & storage
import { useUIStore } from './state/uiStore';
import { useWorkflowStore } from './state/workflowStore';
import { workflowStorage } from './core/storage/adapter';

export default function App() {
  const { activeTab, theme } = useUIStore();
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
  } = useWorkflowStore();

  // Initialize workflow from storage on first mount
  useEffect(() => {
    async function initWorkflow() {
      try {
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
  }, [loadWorkflow]);

  // Synchronize dark mode class to html element
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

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
        saveCurrentWorkflow();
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
        <TopToolbar />

        {/* Main Workspace Area */}
        <div className="flex-1 flex overflow-hidden relative">
          {/* Left Navigation Sidebar */}
          <LeftSidebar />

          {/* Center Canvas / Tab Views */}
          <main className="flex-1 relative overflow-hidden flex flex-col">
            {activeTab === 'editor' && (
              <>
                <WorkflowCanvasInner />
                <NodePalette />
              </>
            )}

            {activeTab === 'logs' && <LogsView />}

            {activeTab === 'running' && <RunningView />}
          </main>

          {/* Right Properties Panel (visible in editor view) */}
          {activeTab === 'editor' && <PropertiesPanel />}
        </div>

        {/* Bottom Status Bar */}
        <BottomStatusBar />

        {/* Modals & Dialogs */}
        <RunNoticeModal />
        <WorkflowsModal />
        <TemplatesModal />
        <ExportImportModal />
        <SettingsModal />
        <HelpModal />
      </div>
    </ReactFlowProvider>
  );
}
