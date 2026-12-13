import React, { useCallback, useMemo, useState, useRef, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  BackgroundVariant,
  ConnectionLineType,
  Node,
  Edge,
  useReactFlow,
  Panel,
  SelectionMode,
} from '@xyflow/react';
import {
  Plus,
  Maximize2,
  Trash2,
  Copy,
  Sparkles,
  MousePointer,
  Crosshair,
} from 'lucide-react';
import { QuickFlowNode } from './QuickFlowNode';
import { QuickFlowEdge } from './QuickFlowEdge';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { usePreferencesStore } from '../../state/preferencesStore';
import { formatShortcutCombo } from '../../core/shortcuts/shortcutRegistry';
import { NodeType } from '../../core/workflow/schema';

interface ContextMenuState {
  isOpen: boolean;
  x: number;
  y: number;
  nodeId?: string;
  edgeId?: string;
}

export const WorkflowCanvasInner: React.FC = () => {
  const {
    workflow,
    selectedNodeId,
    selectedNodeIds,
    selectedEdgeId,
    onNodesChange,
    onEdgesChange,
    onConnect,
    isValidConnection,
    selectNode,
    selectEdge,
    removeNode,
    removeEdge,
    duplicateNode,
    addNode,
    resetToSample,
    setZoomLevel,
    deleteSelectedElements,
    copySelectedNodes,
    pasteNodes,
  } = useWorkflowStore();

  const { theme, toggleNodePalette } = useUIStore();
  const preferences = usePreferencesStore((s) => s.preferences);
  const reactFlowInstance = useReactFlow();
  const canvasWrapperRef = useRef<HTMLDivElement>(null);

  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    isOpen: false,
    x: 0,
    y: 0,
  });

  const nodeTypes = useMemo(
    () => ({
      quickflowNode: QuickFlowNode,
    }),
    []
  );

  const edgeTypes = useMemo(
    () => ({
      quickflowEdge: QuickFlowEdge,
      default: QuickFlowEdge,
    }),
    []
  );

  const defaultEdgeOptions = useMemo(
    () => ({
      type: 'quickflowEdge',
      animated: true,
      style: {
        strokeWidth: 2.2,
      },
    }),
    []
  );

  // Close context menu on pane click & deselect
  const onPaneClick = useCallback(() => {
    selectNode(null);
    selectEdge(null);
    setContextMenu({ isOpen: false, x: 0, y: 0 });
  }, [selectNode, selectEdge]);

  // Handle single node click
  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      selectNode(node.id);
      setContextMenu({ isOpen: false, x: 0, y: 0 });
    },
    [selectNode]
  );

  // Handle edge click
  const onEdgeClick = useCallback(
    (_: React.MouseEvent, edge: Edge) => {
      selectEdge(edge.id);
      setContextMenu({ isOpen: false, x: 0, y: 0 });
    },
    [selectEdge]
  );

  // Handle node context menu (right click)
  const onNodeContextMenu = useCallback(
    (event: React.MouseEvent, node: Node) => {
      event.preventDefault();
      selectNode(node.id);
      setContextMenu({
        isOpen: true,
        x: event.clientX,
        y: event.clientY,
        nodeId: node.id,
      });
    },
    [selectNode]
  );

  // Handle edge context menu (right click)
  const onEdgeContextMenu = useCallback(
    (event: React.MouseEvent, edge: Edge) => {
      event.preventDefault();
      selectEdge(edge.id);
      setContextMenu({
        isOpen: true,
        x: event.clientX,
        y: event.clientY,
        edgeId: edge.id,
      });
    },
    [selectEdge]
  );

  // Handle pane context menu (right click on background)
  const onPaneContextMenu = useCallback(
    (event: React.MouseEvent | MouseEvent) => {
      event.preventDefault();
      setContextMenu({
        isOpen: true,
        x: event.clientX,
        y: event.clientY,
      });
    },
    []
  );

  const handleFitView = useCallback(() => {
    reactFlowInstance.fitView({ padding: 0.25, duration: 350 });
  }, [reactFlowInstance]);

  useEffect(() => {
    const onFitEvent = () => handleFitView();
    window.addEventListener('quickflow:fit-view', onFitEvent);
    return () => window.removeEventListener('quickflow:fit-view', onFitEvent);
  }, [handleFitView]);

  const onMoveEnd = useCallback(
    (_: unknown, viewport: { zoom: number }) => {
      setZoomLevel(viewport.zoom);
    },
    [setZoomLevel]
  );

  useEffect(() => {
    if (!contextMenu.isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu({ isOpen: false, x: 0, y: 0 });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [contextMenu.isOpen]);

  const handleCenterWorkflow = useCallback(() => {
    if (workflow.nodes.length === 0) return;
    const avgX = workflow.nodes.reduce((sum, n) => sum + n.position.x, 0) / workflow.nodes.length;
    const avgY = workflow.nodes.reduce((sum, n) => sum + n.position.y, 0) / workflow.nodes.length;
    reactFlowInstance.setCenter(avgX, avgY, { zoom: 1, duration: 350 });
  }, [workflow.nodes, reactFlowInstance]);

  // Drag and drop from action palette
  const onDragOver = useCallback((event: React.DragEvent) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const nodeType = event.dataTransfer.getData('application/quickflow-node-type') as NodeType;
      if (!nodeType) return;

      const position = reactFlowInstance.screenToFlowPosition({
        x: event.clientX,
        y: event.clientY,
      });

      addNode(nodeType, position);
    },
    [addNode, reactFlowInstance]
  );

  const handleAddAtPosition = (type: NodeType) => {
    const position = reactFlowInstance.screenToFlowPosition({
      x: contextMenu.x,
      y: contextMenu.y,
    });
    addNode(type, position);
    setContextMenu({ isOpen: false, x: 0, y: 0 });
  };

  const handlePasteAtPosition = () => {
    const position = reactFlowInstance.screenToFlowPosition({
      x: contextMenu.x,
      y: contextMenu.y,
    });
    pasteNodes(position);
    setContextMenu({ isOpen: false, x: 0, y: 0 });
  };

  return (
    <div
      ref={canvasWrapperRef}
      onDragOver={onDragOver}
      onDrop={onDrop}
      className="relative w-full h-full select-none bg-slate-50 dark:bg-slate-950"
    >
      <ReactFlow
        nodes={workflow.nodes as unknown as Node[]}
        edges={workflow.edges as unknown as Edge[]}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onPaneClick={onPaneClick}
        onNodeClick={onNodeClick}
        onEdgeClick={onEdgeClick}
        onNodeContextMenu={onNodeContextMenu}
        onEdgeContextMenu={onEdgeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onMoveEnd={onMoveEnd}
        defaultEdgeOptions={defaultEdgeOptions}
        connectionLineType={ConnectionLineType.Bezier}
        connectionLineStyle={{
          stroke: '#6366f1',
          strokeWidth: 2.5,
          strokeDasharray: '5,5',
        }}
        selectionMode={SelectionMode.Partial}
        multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
        deleteKeyCode={null} // Handled via our centralized shortcut registry
        snapToGrid={preferences.editor.snapToGrid}
        snapGrid={[preferences.editor.snapGridSize, preferences.editor.snapGridSize]}
        fitView
        minZoom={0.2}
        maxZoom={2}
        className="touch-none"
      >
        {/* Subtle Dotted Canvas Grid */}
        {preferences.editor.gridEnabled && (
          <Background
            variant={BackgroundVariant.Dots}
            gap={preferences.editor.snapGridSize}
            size={1.5}
            color={theme === 'dark' ? '#334155' : '#cbd5e1'}
            className="opacity-70"
          />
        )}

        {/* Pan and Zoom Controls */}
        <Controls
          position="bottom-left"
          showInteractive={false}
          className="!m-4 !border !border-slate-200 dark:!border-slate-800 !rounded-xl !overflow-hidden !shadow-md"
        />

        {/* Minimap for overview navigation */}
        {preferences.editor.showMinimap && (
          <MiniMap
            position="bottom-right"
            nodeStrokeWidth={3}
            nodeColor={(node) => {
              const cat = (node.data as any)?.category;
              if (cat === 'flow' || cat === 'trigger' || cat === 'terminal') return '#10b981';
              if (cat === 'browser' || cat === 'actions') return '#0284c7';
              if (cat === 'data') return '#f59e0b';
              if (cat === 'logic' || cat === 'control') return '#a855f7';
              return '#6366f1';
            }}
            maskColor={theme === 'dark' ? 'rgba(15, 23, 42, 0.7)' : 'rgba(241, 245, 249, 0.7)'}
            className="!m-4 !border !border-slate-200 dark:!border-slate-800 !bg-white/80 dark:!bg-slate-900/80 !backdrop-blur !rounded-xl"
            style={{ width: 140, height: 95 }}
          />
        )}

        {/* Top-Right Canvas Helper Controls */}
        <Panel position="top-right" className="!m-4 flex items-center gap-2">
          <button
            onClick={handleCenterWorkflow}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-xs transition"
            title="Center workflow at 100% zoom"
          >
            <Crosshair className="w-3.5 h-3.5 text-indigo-500" />
            <span className="hidden sm:inline">Center</span>
          </button>
          <button
            onClick={handleFitView}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-xs transition"
            title="Fit to Screen (Center & fit all blocks)"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fit View</span>
          </button>
        </Panel>
      </ReactFlow>

      {/* Empty State Guidance (when no blocks are in workflow) */}
      {workflow.nodes.length === 0 && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div className="pointer-events-auto max-w-md p-8 text-center bg-white/95 dark:bg-slate-900/95 backdrop-blur-md rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-4">
              <Sparkles className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white mb-1">
              Your Automation Canvas is Empty
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-6 leading-relaxed">
              Drag actions from the block palette or right-click anywhere to add nodes. You can also restore the demo starter workflow.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={toggleNodePalette}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs flex items-center justify-center gap-2 transition"
              >
                <Plus className="w-4 h-4" />
                Open Block Palette
              </button>
              <button
                onClick={resetToSample}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 transition"
              >
                Restore Sample Workflow
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Selection Counter Indicator */}
      {selectedNodeIds.length > 1 && (
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-30 px-3.5 py-1.5 rounded-full bg-slate-900/90 text-white dark:bg-white/90 dark:text-slate-900 backdrop-blur shadow-lg text-xs font-medium flex items-center gap-2.5">
          <span>{selectedNodeIds.length} blocks selected</span>
          <button
            onClick={copySelectedNodes}
            className="px-2 py-0.5 rounded bg-slate-700 dark:bg-slate-200 hover:bg-slate-600 text-[11px] transition"
            title="Copy selected blocks (Ctrl+C)"
          >
            Copy
          </button>
          <button
            onClick={deleteSelectedElements}
            className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] transition"
            title="Delete selected blocks (Delete)"
          >
            Delete
          </button>
        </div>
      )}

      {/* Custom Context Menu */}
      {contextMenu.isOpen && (
        <div
          className="fixed z-50 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-800 py-1.5 w-48 text-xs animate-in fade-in zoom-in-95 duration-100"
          style={{ top: contextMenu.y, left: contextMenu.x }}
          onClick={(e) => e.stopPropagation()}
        >
          {contextMenu.nodeId ? (
            <>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Block Actions
              </div>
              <button
                onClick={() => {
                  copySelectedNodes();
                  setContextMenu({ isOpen: false, x: 0, y: 0 });
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Copy Block ({formatShortcutCombo(preferences.shortcuts.copy_nodes)})</span>
              </button>
              <button
                onClick={() => {
                  duplicateNode(contextMenu.nodeId!);
                  setContextMenu({ isOpen: false, x: 0, y: 0 });
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-slate-400" />
                <span>Duplicate Block</span>
              </button>
              <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
              <button
                onClick={() => {
                  removeNode(contextMenu.nodeId!);
                  setContextMenu({ isOpen: false, x: 0, y: 0 });
                }}
                className="w-full text-left px-3 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Block</span>
              </button>
            </>
          ) : contextMenu.edgeId ? (
            <>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Connection
              </div>
              <button
                onClick={() => {
                  removeEdge(contextMenu.edgeId!);
                  setContextMenu({ isOpen: false, x: 0, y: 0 });
                }}
                className="w-full text-left px-3 py-1.5 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Connection</span>
              </button>
            </>
          ) : (
            <>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Insert Action
              </div>
              <button
                onClick={() => handleAddAtPosition('new_tab')}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-slate-400" />
                <span>Add New Tab</span>
              </button>
              <button
                onClick={() => handleAddAtPosition('click_element')}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <MousePointer className="w-3.5 h-3.5 text-slate-400" />
                <span>Add Click Element</span>
              </button>
              <button
                onClick={() => handleAddAtPosition('wait')}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-slate-400" />
                <span>Add Wait / Delay</span>
              </button>
              <button
                onClick={() => handleAddAtPosition('condition')}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-slate-400" />
                <span>Add Condition</span>
              </button>
              <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
              <button
                onClick={handlePasteAtPosition}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Paste ({formatShortcutCombo(preferences.shortcuts.paste_nodes)})</span>
              </button>
              <button
                onClick={() => {
                  handleFitView();
                  setContextMenu({ isOpen: false, x: 0, y: 0 });
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Maximize2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Fit All Blocks</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
