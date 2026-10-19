import React, { useCallback, useMemo, useRef, useState } from 'react';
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
} from '@xyflow/react';
import {
  Plus,
  Maximize2,
  Trash2,
  Copy,
  FolderOpen,
  Sparkles,
  MousePointer,
  HelpCircle,
} from 'lucide-react';
import { QuickFlowNode } from './QuickFlowNode';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { WorkflowNodeData, NodeType } from '../../core/workflow/schema';

interface ContextMenuState {
  isOpen: boolean;
  x: number;
  y: number;
  nodeId?: string;
}

export const WorkflowCanvasInner: React.FC = () => {
  const {
    workflow,
    selectedNodeId,
    onNodesChange,
    onEdgesChange,
    onConnect,
    selectNode,
    selectEdge,
    removeNode,
    duplicateNode,
    addNode,
    resetToSample,
    setZoomLevel,
  } = useWorkflowStore();

  const { theme, toggleNodePalette } = useUIStore();
  const reactFlowInstance = useReactFlow();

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

  const defaultEdgeOptions = useMemo(
    () => ({
      type: 'default', // Smooth curved Bezier edge
      animated: true,
      style: {
        strokeWidth: 2.2,
        stroke: theme === 'dark' ? '#818cf8' : '#6366f1',
      },
    }),
    [theme]
  );

  // Close context menu on pane click
  const onPaneClick = useCallback(() => {
    selectNode(null);
    selectEdge(null);
    setContextMenu({ isOpen: false, x: 0, y: 0 });
  }, [selectNode, selectEdge]);

  // Handle node click
  const onNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => {
      selectNode(node.id);
      setContextMenu({ isOpen: false, x: 0, y: 0 });
    },
    [selectNode]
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
    reactFlowInstance.fitView({ padding: 0.25, duration: 400 });
  }, [reactFlowInstance]);

  const handleAddAtPosition = (type: NodeType) => {
    const position = reactFlowInstance.screenToFlowPosition({
      x: contextMenu.x,
      y: contextMenu.y,
    });
    addNode(type, position);
    setContextMenu({ isOpen: false, x: 0, y: 0 });
  };

  return (
    <div className="relative w-full h-full select-none bg-slate-50 dark:bg-slate-950">
      <ReactFlow
        nodes={workflow.nodes as unknown as Node[]}
        edges={workflow.edges as unknown as Edge[]}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onPaneClick={onPaneClick}
        onNodeClick={onNodeClick}
        onNodeContextMenu={onNodeContextMenu}
        onPaneContextMenu={onPaneContextMenu}
        onMoveEnd={(_, viewport) => setZoomLevel(viewport.zoom)}
        defaultEdgeOptions={defaultEdgeOptions}
        connectionLineType={ConnectionLineType.Bezier}
        connectionLineStyle={{
          stroke: '#6366f1',
          strokeWidth: 2.5,
          strokeDasharray: '5,5',
        }}
        fitView
        minZoom={0.2}
        maxZoom={2}
        className="touch-none"
      >
        {/* Subtle Dotted Canvas Grid */}
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1.5}
          color={theme === 'dark' ? '#334155' : '#cbd5e1'}
          className="opacity-70"
        />

        {/* Pan and Zoom Controls */}
        <Controls
          position="bottom-left"
          showInteractive={false}
          className="!m-4 !border !border-slate-200 dark:!border-slate-800 !rounded-xl !overflow-hidden !shadow-md"
        />

        {/* Minimap for overview navigation */}
        <MiniMap
          position="bottom-right"
          nodeStrokeWidth={3}
          nodeColor={(node) => {
            const cat = (node.data as any)?.category;
            if (cat === 'trigger') return '#10b981';
            if (cat === 'browser') return '#0284c7';
            if (cat === 'actions') return '#6366f1';
            if (cat === 'data') return '#f59e0b';
            if (cat === 'control') return '#a855f7';
            return '#f43f5e';
          }}
          maskColor={theme === 'dark' ? 'rgba(15, 23, 42, 0.7)' : 'rgba(241, 245, 249, 0.7)'}
          className="!m-4 !border !border-slate-200 dark:!border-slate-800 !bg-white/80 dark:!bg-slate-900/80 !backdrop-blur !rounded-xl"
          style={{ width: 140, height: 95 }}
        />

        {/* Top-Right Canvas Helper Controls */}
        <Panel position="top-right" className="!m-4 flex items-center gap-2">
          <button
            onClick={handleFitView}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/90 dark:bg-slate-900/90 backdrop-blur rounded-lg border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white shadow-xs transition"
            title="Fit to Screen (Center view)"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Fit Screen</span>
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
              Start building by adding a Trigger block, or restore the starter demonstration workflow to explore.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                onClick={toggleNodePalette}
                className="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-sm flex items-center justify-center gap-2 transition"
              >
                <Plus className="w-4 h-4" />
                Add First Block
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
                  duplicateNode(contextMenu.nodeId!);
                  setContextMenu({ isOpen: false, x: 0, y: 0 });
                }}
                className="w-full text-left px-3 py-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
              >
                <Copy className="w-3.5 h-3.5 text-slate-400" />
                <span>Duplicate Block</span>
              </button>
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
          ) : (
            <>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Canvas Actions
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
              <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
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
