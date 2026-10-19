import { create } from 'zustand';
import {
  Connection,
  Edge,
  EdgeChange,
  Node,
  NodeChange,
  addEdge,
  applyEdgeChanges,
  applyNodeChanges,
} from '@xyflow/react';
import {
  NodeType,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeData,
  WorkflowValidationResult,
} from '../core/workflow/schema';
import { SAMPLE_WORKFLOW } from '../core/workflow/sampleWorkflow';
import { getNodeDefinition } from '../core/workflow/nodeRegistry';
import { validateWorkflow } from '../core/workflow/validation';
import { workflowStorage } from '../core/storage/adapter';

export type SaveStatus = 'saved' | 'saving' | 'unsaved_changes';

interface HistorySnapshot {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

const MAX_HISTORY = 30;

export interface WorkflowState {
  workflow: Workflow;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  validation: WorkflowValidationResult;
  zoomLevel: number;

  // History for Undo/Redo
  past: HistorySnapshot[];
  future: HistorySnapshot[];

  // Actions
  loadWorkflow: (workflow: Workflow) => void;
  setWorkflowName: (name: string) => void;
  setWorkflowDescription: (desc: string) => void;

  // React Flow handlers
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange<Edge>[]) => void;
  onConnect: (connection: Connection) => void;

  // Node operations
  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  addNode: (type: NodeType, position?: { x: number; y: number }) => string;
  updateNodeData: (id: string, dataPatch: Partial<WorkflowNodeData>) => void;
  updateNodeConfig: (id: string, configPatch: Record<string, unknown>) => void;
  removeNode: (id: string) => void;
  duplicateNode: (id: string) => string | null;

  // Edge operations
  removeEdge: (id: string) => void;

  // History operations
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;

  // Viewport & Zoom
  setZoomLevel: (zoom: number) => void;

  // Persistence
  saveCurrentWorkflow: () => Promise<void>;
  resetToSample: () => void;
  clearCanvas: () => void;
}

function createHistorySnapshot(nodes: WorkflowNode[], edges: WorkflowEdge[]): HistorySnapshot {
  return {
    nodes: JSON.parse(JSON.stringify(nodes)),
    edges: JSON.parse(JSON.stringify(edges)),
  };
}

export const useWorkflowStore = create<WorkflowState>((set, get) => {
  const initialWorkflow = SAMPLE_WORKFLOW;
  const initialValidation = validateWorkflow(initialWorkflow);

  return {
    workflow: initialWorkflow,
    selectedNodeId: null,
    selectedEdgeId: null,
    saveStatus: 'saved',
    lastSavedAt: initialWorkflow.updatedAt,
    validation: initialValidation,
    zoomLevel: 100,
    past: [],
    future: [],
    canUndo: false,
    canRedo: false,

    loadWorkflow: (wf: Workflow) => {
      const validation = validateWorkflow(wf);
      set({
        workflow: wf,
        selectedNodeId: null,
        selectedEdgeId: null,
        saveStatus: 'saved',
        lastSavedAt: wf.updatedAt,
        validation,
        past: [],
        future: [],
        canUndo: false,
        canRedo: false,
      });
    },

    setWorkflowName: (name: string) => {
      const { workflow } = get();
      const updated = { ...workflow, name, updatedAt: Date.now() };
      const validation = validateWorkflow(updated);
      set({
        workflow: updated,
        saveStatus: 'unsaved_changes',
        validation,
      });
    },

    setWorkflowDescription: (description: string) => {
      const { workflow } = get();
      const updated = { ...workflow, description, updatedAt: Date.now() };
      set({
        workflow: updated,
        saveStatus: 'unsaved_changes',
      });
    },

    onNodesChange: (changes: NodeChange[]) => {
      const { workflow, past } = get();
      const currentNodes = workflow.nodes as unknown as Node[];
      const updatedNodes = applyNodeChanges(changes, currentNodes) as unknown as WorkflowNode[];

      // Only push to past history if changes involve position end or dimensions
      const hasSignificantChange = changes.some(
        (c) => c.type === 'remove' || (c.type === 'position' && !c.dragging)
      );

      let newPast = past;
      if (hasSignificantChange) {
        newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];
      }

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: updatedNodes,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: hasSignificantChange ? [] : get().future,
        canUndo: newPast.length > 0,
        canRedo: hasSignificantChange ? false : get().future.length > 0,
      });
    },

    onEdgesChange: (changes: EdgeChange<Edge>[]) => {
      const { workflow, past } = get();
      const currentEdges = workflow.edges as unknown as Edge[];
      const updatedEdges = applyEdgeChanges(changes, currentEdges) as unknown as WorkflowEdge[];

      const hasRemove = changes.some((c) => c.type === 'remove');
      let newPast = past;
      if (hasRemove) {
        newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];
      }

      const updatedWorkflow: Workflow = {
        ...workflow,
        edges: updatedEdges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: hasRemove ? [] : get().future,
        canUndo: newPast.length > 0,
        canRedo: hasRemove ? false : get().future.length > 0,
      });
    },

    onConnect: (connection: Connection) => {
      const { workflow, past } = get();
      if (!connection.source || !connection.target) return;

      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      const currentEdges = workflow.edges as unknown as Edge[];
      const newEdgeConfig = {
        ...connection,
        animated: true,
      };
      const updatedEdges = addEdge(newEdgeConfig, currentEdges) as unknown as WorkflowEdge[];

      const updatedWorkflow: Workflow = {
        ...workflow,
        edges: updatedEdges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },

    selectNode: (id: string | null) => {
      set({
        selectedNodeId: id,
        selectedEdgeId: null,
      });
    },

    selectEdge: (id: string | null) => {
      set({
        selectedEdgeId: id,
        selectedNodeId: null,
      });
    },

    addNode: (type: NodeType, position?: { x: number; y: number }) => {
      const { workflow, past } = get();
      const def = getNodeDefinition(type);

      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      // Calculate a comfortable placement if not provided
      let finalPos = position;
      if (!finalPos) {
        const lastNode = workflow.nodes[workflow.nodes.length - 1];
        if (lastNode) {
          finalPos = {
            x: lastNode.position.x + 280,
            y: lastNode.position.y,
          };
        } else {
          finalPos = { x: 250, y: 200 };
        }
      }

      const newNodeId = `node_${type}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`;
      const newNode: WorkflowNode = {
        id: newNodeId,
        type: 'quickflowNode',
        position: finalPos,
        data: {
          label: def.label,
          description: def.description,
          nodeType: type,
          category: def.category,
          config: JSON.parse(JSON.stringify(def.defaultConfig)),
        },
      };

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: [...workflow.nodes, newNode],
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedNodeId: newNodeId,
        selectedEdgeId: null,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });

      return newNodeId;
    },

    updateNodeData: (id: string, dataPatch: Partial<WorkflowNodeData>) => {
      const { workflow } = get();
      const updatedNodes = workflow.nodes.map((node) => {
        if (node.id === id) {
          return {
            ...node,
            data: {
              ...node.data,
              ...dataPatch,
            },
          };
        }
        return node;
      });

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: updatedNodes,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        saveStatus: 'unsaved_changes',
        validation,
      });
    },

    updateNodeConfig: (id: string, configPatch: Record<string, unknown>) => {
      const { workflow } = get();
      const updatedNodes = workflow.nodes.map((node) => {
        if (node.id === id) {
          return {
            ...node,
            data: {
              ...node.data,
              config: {
                ...node.data.config,
                ...configPatch,
              },
            },
          };
        }
        return node;
      });

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: updatedNodes,
        updatedAt: Date.now(),
      };

      set({
        workflow: updatedWorkflow,
        saveStatus: 'unsaved_changes',
      });
    },

    removeNode: (id: string) => {
      const { workflow, past, selectedNodeId } = get();
      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      const updatedNodes = workflow.nodes.filter((n) => n.id !== id);
      const updatedEdges = workflow.edges.filter((e) => e.source !== id && e.target !== id);

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: updatedNodes,
        edges: updatedEdges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedNodeId: selectedNodeId === id ? null : selectedNodeId,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },

    duplicateNode: (id: string) => {
      const { workflow, past } = get();
      const targetNode = workflow.nodes.find((n) => n.id === id);
      if (!targetNode) return null;

      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      const clonedId = `node_${targetNode.data.nodeType}_copy_${Date.now().toString(36)}`;
      const clonedNode: WorkflowNode = {
        id: clonedId,
        type: targetNode.type,
        position: {
          x: targetNode.position.x + 40,
          y: targetNode.position.y + 60,
        },
        data: {
          ...targetNode.data,
          label: `${targetNode.data.label} (Copy)`,
          config: JSON.parse(JSON.stringify(targetNode.data.config)),
        },
      };

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: [...workflow.nodes, clonedNode],
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedNodeId: clonedId,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });

      return clonedId;
    },

    removeEdge: (id: string) => {
      const { workflow, past, selectedEdgeId } = get();
      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      const updatedEdges = workflow.edges.filter((e) => e.id !== id);
      const updatedWorkflow: Workflow = {
        ...workflow,
        edges: updatedEdges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedEdgeId: selectedEdgeId === id ? null : selectedEdgeId,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },

    undo: () => {
      const { past, future, workflow } = get();
      if (past.length === 0) return;

      const previous = past[past.length - 1];
      const newPast = past.slice(0, past.length - 1);
      const newFuture = [createHistorySnapshot(workflow.nodes, workflow.edges), ...future];

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: previous.nodes,
        edges: previous.edges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        past: newPast,
        future: newFuture,
        canUndo: newPast.length > 0,
        canRedo: true,
        saveStatus: 'unsaved_changes',
        validation,
      });
    },

    redo: () => {
      const { past, future, workflow } = get();
      if (future.length === 0) return;

      const next = future[0];
      const newFuture = future.slice(1);
      const newPast = [...past, createHistorySnapshot(workflow.nodes, workflow.edges)];

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: next.nodes,
        edges: next.edges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        past: newPast,
        future: newFuture,
        canUndo: true,
        canRedo: newFuture.length > 0,
        saveStatus: 'unsaved_changes',
        validation,
      });
    },

    setZoomLevel: (zoom: number) => {
      set({ zoomLevel: Math.round(zoom * 100) });
    },

    saveCurrentWorkflow: async () => {
      const { workflow } = get();
      set({ saveStatus: 'saving' });
      try {
        await workflowStorage.saveWorkflow(workflow);
        set({
          saveStatus: 'saved',
          lastSavedAt: Date.now(),
        });
      } catch (err) {
        console.error('Failed to save workflow:', err);
        set({ saveStatus: 'unsaved_changes' });
      }
    },

    resetToSample: () => {
      const { past, workflow } = get();
      const newPast = [...past, createHistorySnapshot(workflow.nodes, workflow.edges)];
      const sample = JSON.parse(JSON.stringify(SAMPLE_WORKFLOW));
      set({
        workflow: sample,
        selectedNodeId: null,
        selectedEdgeId: null,
        saveStatus: 'unsaved_changes',
        validation: validateWorkflow(sample),
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },

    clearCanvas: () => {
      const { past, workflow } = get();
      const newPast = [...past, createHistorySnapshot(workflow.nodes, workflow.edges)];
      const emptyWf: Workflow = {
        ...workflow,
        nodes: [],
        edges: [],
        updatedAt: Date.now(),
      };
      set({
        workflow: emptyWf,
        selectedNodeId: null,
        selectedEdgeId: null,
        saveStatus: 'unsaved_changes',
        validation: validateWorkflow(emptyWf),
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },
  };
});
