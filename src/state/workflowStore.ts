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
  VariableDefinition,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
  WorkflowNodeData,
  WorkflowValidationResult,
  SCHEMA_VERSION,
} from '../core/workflow/schema';
import { SAMPLE_WORKFLOW } from '../core/workflow/sampleWorkflow';
import { getNodeDefinition } from '../core/workflow/nodeRegistry';
import { validateWorkflow } from '../core/workflow/validation';
import { workflowStorage } from '../core/storage/adapter';
import { notify } from './toastStore';
import { usePreferencesStore } from './preferencesStore';

export type SaveStatus = 'saved' | 'saving' | 'unsaved_changes';

interface HistorySnapshot {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

const MAX_HISTORY = 50;

export interface WorkflowState {
  workflow: Workflow;
  selectedNodeId: string | null;
  selectedNodeIds: string[];
  selectedEdgeId: string | null;
  selectedEdgeIds: string[];
  saveStatus: SaveStatus;
  lastSavedAt: number | null;
  validation: WorkflowValidationResult;
  zoomLevel: number;
  clipboard: { nodes: WorkflowNode[]; edges: WorkflowEdge[] } | null;

  // History for Undo/Redo
  past: HistorySnapshot[];
  future: HistorySnapshot[];
  canUndo: boolean;
  canRedo: boolean;

  // Actions
  loadWorkflow: (workflow: Workflow) => void;
  setWorkflowName: (name: string) => void;
  setWorkflowDescription: (desc: string) => void;
  setWorkflowFolder: (folderId: string | null) => Promise<void>;
  setWorkflowTags: (tags: string[]) => void;
  setWorkflowVariables: (variables: VariableDefinition[]) => void;
  createNewWorkflow: (
    name: string,
    description?: string,
    templateType?: string,
    folderId?: string | null
  ) => Promise<Workflow>;

  // React Flow handlers
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange<Edge>[]) => void;
  onConnect: (connection: Connection) => void;
  isValidConnection: (connection: Connection | Edge) => boolean;

  // Node operations
  selectNode: (id: string | null) => void;
  setSelectedNodes: (ids: string[]) => void;
  selectAllNodes: () => void;
  selectEdge: (id: string | null) => void;
  setSelectedEdges: (ids: string[]) => void;
  addNode: (type: NodeType, position?: { x: number; y: number }) => string;
  addNodeRelativeToSelected: (type: NodeType) => { nodeId: string; connected: boolean };
  updateNodeData: (id: string, dataPatch: Partial<WorkflowNodeData>) => void;
  updateNodeConfig: (id: string, configPatch: Record<string, unknown>) => void;
  updateNodePosition: (id: string, position: { x: number; y: number }) => void;
  resetNodeToDefault: (id: string) => void;
  removeNode: (id: string) => void;
  duplicateNode: (id: string) => string | null;
  deleteSelectedElements: () => void;

  // Clipboard operations
  copySelectedNodes: () => void;
  pasteNodes: (targetPosition?: { x: number; y: number }) => string[];

  // Edge operations
  removeEdge: (id: string) => void;

  // Workflow operations
  duplicateCurrentWorkflow: () => Promise<Workflow>;
  toggleCurrentWorkflowFavorite: () => Promise<boolean>;

  // History operations
  undo: () => void;
  redo: () => void;

  // Viewport & Zoom
  setZoomLevel: (zoom: number) => void;

  // Persistence
  saveCurrentWorkflow: (silent?: boolean) => Promise<void>;
  resetToSample: () => void;
  clearCanvas: () => void;
}

function createHistorySnapshot(nodes: WorkflowNode[], edges: WorkflowEdge[]): HistorySnapshot {
  return {
    nodes: JSON.parse(JSON.stringify(nodes)),
    edges: JSON.parse(JSON.stringify(edges)),
  };
}

export function createStarterWorkflow(
  name: string,
  description = '',
  templateType = 'standard',
  folderId: string | null = null
): Workflow {
  const timestamp = Date.now();
  const id = `wf_${timestamp}_${Math.random().toString(36).substring(2, 6)}`;

  let nodes: WorkflowNode[] = [];
  let edges: WorkflowEdge[] = [];

  const triggerNode: WorkflowNode = {
    id: `node_trig_${timestamp}`,
    type: 'quickflowNode',
    position: { x: 120, y: 200 },
    data: {
      label: 'Manual Trigger',
      description: 'Start workflow manually via extension button',
      nodeType: 'trigger',
      category: 'trigger',
      config: { triggerType: 'manual' },
    },
  };

  if (templateType === 'blank') {
    nodes = [triggerNode];
  } else if (templateType === 'scraper') {
    const navNode: WorkflowNode = {
      id: `node_nav_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 420, y: 200 },
      data: {
        label: 'Navigate to Site',
        description: 'Navigate to source data page',
        nodeType: 'navigate',
        category: 'browser',
        config: { url: 'https://example.com', waitForLoad: true, timeoutMs: 15000 },
      },
    };
    const waitNode: WorkflowNode = {
      id: `node_wait_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 720, y: 200 },
      data: {
        label: 'Wait for Content',
        description: 'Wait 1500ms for DOM content',
        nodeType: 'wait',
        category: 'actions',
        config: { durationMs: 1500, waitType: 'fixed' },
      },
    };
    const getTextNode: WorkflowNode = {
      id: `node_text_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 1020, y: 200 },
      data: {
        label: 'Scrape Heading Text',
        description: 'Extract text from CSS selector h1',
        nodeType: 'get_text',
        category: 'data',
        config: { selector: 'h1', variableName: 'page_title', trim: true },
      },
    };
    const endNode: WorkflowNode = {
      id: `node_end_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 1320, y: 200 },
      data: {
        label: 'Finish',
        description: 'Workflow execution complete',
        nodeType: 'end',
        category: 'terminal',
        config: { status: 'success', completionMessage: 'Scraping complete.' },
      },
    };
    nodes = [triggerNode, navNode, waitNode, getTextNode, endNode];
    edges = [
      { id: `e1_${timestamp}`, source: triggerNode.id, target: navNode.id, sourceHandle: 'output', targetHandle: 'input' },
      { id: `e2_${timestamp}`, source: navNode.id, target: waitNode.id, sourceHandle: 'output', targetHandle: 'input' },
      { id: `e3_${timestamp}`, source: waitNode.id, target: getTextNode.id, sourceHandle: 'output', targetHandle: 'input' },
      { id: `e4_${timestamp}`, source: getTextNode.id, target: endNode.id, sourceHandle: 'output', targetHandle: 'input' },
    ];
  } else if (templateType === 'form') {
    const navNode: WorkflowNode = {
      id: `node_nav_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 420, y: 200 },
      data: {
        label: 'Navigate to Form',
        description: 'Open login or input form',
        nodeType: 'navigate',
        category: 'browser',
        config: { url: 'https://example.com/login', waitForLoad: true, timeoutMs: 15000 },
      },
    };
    const typeNode: WorkflowNode = {
      id: `node_type_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 720, y: 200 },
      data: {
        label: 'Fill Form Field',
        description: 'Type input into form selector',
        nodeType: 'type_text',
        category: 'actions',
        config: { selector: 'input[name="search"]', text: 'QuickFlow test', clearFirst: true },
      },
    };
    const clickNode: WorkflowNode = {
      id: `node_click_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 1020, y: 200 },
      data: {
        label: 'Click Submit Button',
        description: 'Submit form action',
        nodeType: 'click_element',
        category: 'actions',
        config: { selector: 'button[type="submit"]', clickType: 'single', waitForNavigation: true },
      },
    };
    nodes = [triggerNode, navNode, typeNode, clickNode];
    edges = [
      { id: `e1_${timestamp}`, source: triggerNode.id, target: navNode.id, sourceHandle: 'output', targetHandle: 'input' },
      { id: `e2_${timestamp}`, source: navNode.id, target: typeNode.id, sourceHandle: 'output', targetHandle: 'input' },
      { id: `e3_${timestamp}`, source: typeNode.id, target: clickNode.id, sourceHandle: 'output', targetHandle: 'input' },
    ];
  } else {
    // Standard template
    const newTabNode: WorkflowNode = {
      id: `node_tab_${timestamp}`,
      type: 'quickflowNode',
      position: { x: 440, y: 200 },
      data: {
        label: 'Open Browser Tab',
        description: 'Open clean automation tab',
        nodeType: 'new_tab',
        category: 'browser',
        config: { url: 'https://example.com', active: true, inBackground: false },
      },
    };
    nodes = [triggerNode, newTabNode];
    edges = [
      { id: `e1_${timestamp}`, source: triggerNode.id, target: newTabNode.id, sourceHandle: 'output', targetHandle: 'input' },
    ];
  }

  return {
    id,
    name: name.trim() || 'Untitled Workflow',
    description: description.trim() || 'Custom browser automation workflow',
    schemaVersion: SCHEMA_VERSION,
    folderId,
    tags: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: 'universal',
      author: 'QuickFlow User',
      tags: [],
    },
    nodes,
    edges,
    viewport: { x: 0, y: 0, zoom: 1 },
  };
}

export const useWorkflowStore = create<WorkflowState>((set, get) => {
  const initialWorkflow = SAMPLE_WORKFLOW;
  const initialValidation = validateWorkflow(initialWorkflow);

  return {
    workflow: initialWorkflow,
    selectedNodeId: null,
    selectedNodeIds: [],
    selectedEdgeId: null,
    selectedEdgeIds: [],
    saveStatus: 'saved',
    lastSavedAt: initialWorkflow.updatedAt,
    validation: initialValidation,
    zoomLevel: 100,
    clipboard: null,
    past: [],
    future: [],
    canUndo: false,
    canRedo: false,

    loadWorkflow: (wf: Workflow) => {
      const validation = validateWorkflow(wf);
      set({
        workflow: wf,
        selectedNodeId: null,
        selectedNodeIds: [],
        selectedEdgeId: null,
        selectedEdgeIds: [],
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

    isValidConnection: (connection: Connection | Edge) => {
      const { workflow } = get();

      // Rule 1: No self-connections
      if (!connection.source || !connection.target || connection.source === connection.target) {
        return false;
      }

      // Rule 2: Prevent duplicate connections with the same endpoints and handles
      const isDuplicate = workflow.edges.some(
        (e) =>
          e.source === connection.source &&
          e.target === connection.target &&
          (e.sourceHandle || null) === (connection.sourceHandle || null) &&
          (e.targetHandle || null) === (connection.targetHandle || null)
      );

      if (isDuplicate) {
        return false;
      }

      // Rule 3: Valid source and target nodes and handle cardinality
      const sourceNode = workflow.nodes.find((n) => n.id === connection.source);
      const targetNode = workflow.nodes.find((n) => n.id === connection.target);

      if (!sourceNode || !targetNode) {
        return false;
      }

      const sourceType = sourceNode.data?.nodeType;
      const targetType = targetNode.data?.nodeType;

      // Terminal/control nodes with no outputs cannot be edge sources
      if (sourceType === 'end' || sourceType === 'break' || sourceType === 'continue') {
        return false;
      }

      // Trigger nodes cannot accept incoming edges
      if (targetType === 'trigger') {
        return false;
      }

      // Enforce at most 1 outgoing edge per source handle (output / true / false / body / complete)
      const sourceHandleKey = connection.sourceHandle || 'output';
      const handleAlreadyUsed = workflow.edges.some(
        (e) => e.source === connection.source && (e.sourceHandle || 'output') === sourceHandleKey
      );
      if (handleAlreadyUsed) {
        return false;
      }

      return true;
    },

    onNodesChange: (changes: NodeChange[]) => {
      const { workflow, past } = get();
      const currentNodes = workflow.nodes as unknown as Node[];
      const updatedNodes = applyNodeChanges(changes, currentNodes) as unknown as WorkflowNode[];

      // Capture history snapshot on removal or when dragging stops
      const hasSignificantChange = changes.some(
        (c) => c.type === 'remove' || (c.type === 'position' && !c.dragging)
      );

      let newPast = past;
      if (hasSignificantChange) {
        newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];
      }

      // Sync multi-selected node IDs from changes if any selection changes occurred
      let selectedIds = get().selectedNodeIds;
      const selectionChanged = changes.some((c) => c.type === 'select');
      if (selectionChanged) {
        selectedIds = updatedNodes.filter((n) => n.selected).map((n) => n.id);
      }

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: updatedNodes,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedNodeIds: selectedIds,
        selectedNodeId: selectedIds.length === 1 ? selectedIds[0] : selectedIds.length > 1 ? selectedIds[selectedIds.length - 1] : get().selectedNodeId,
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

      // Sync selected edge IDs
      let selectedEdgeIds = get().selectedEdgeIds;
      const selectionChanged = changes.some((c) => c.type === 'select');
      if (selectionChanged) {
        selectedEdgeIds = updatedEdges.filter((e) => e.selected).map((e) => e.id);
      }

      const updatedWorkflow: Workflow = {
        ...workflow,
        edges: updatedEdges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedEdgeIds,
        selectedEdgeId: selectedEdgeIds.length > 0 ? selectedEdgeIds[0] : null,
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: hasRemove ? [] : get().future,
        canUndo: newPast.length > 0,
        canRedo: hasRemove ? false : get().future.length > 0,
      });
    },

    onConnect: (connection: Connection) => {
      const { workflow, past, isValidConnection } = get();
      if (!isValidConnection(connection)) return;

      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      // Check if connection originates from Condition or Loop to assign distinct labels & edgeType
      const sourceNode = workflow.nodes.find((n) => n.id === connection.source);
      let edgeLabel: string | undefined = undefined;
      let edgeType: 'normal' | 'condition_true' | 'condition_false' | 'loop_body' | 'loop_complete' = 'normal';

      if (sourceNode?.data.nodeType === 'condition') {
        if (connection.sourceHandle === 'true') {
          edgeLabel = 'True';
          edgeType = 'condition_true';
        } else if (connection.sourceHandle === 'false') {
          edgeLabel = 'False';
          edgeType = 'condition_false';
        }
      } else if (sourceNode?.data.nodeType === 'loop') {
        if (connection.sourceHandle === 'body') {
          edgeLabel = 'Body';
          edgeType = 'loop_body';
        } else if (connection.sourceHandle === 'complete') {
          edgeLabel = 'Done';
          edgeType = 'loop_complete';
        }
      }

      const currentEdges = workflow.edges as unknown as Edge[];
      const newEdgeConfig = {
        ...connection,
        label: edgeLabel,
        animated: true,
        data: { edgeType },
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
      const { workflow } = get();
      const updatedNodes = workflow.nodes.map((n) => ({
        ...n,
        selected: id ? n.id === id : false,
      }));

      set({
        workflow: { ...workflow, nodes: updatedNodes },
        selectedNodeId: id,
        selectedNodeIds: id ? [id] : [],
        selectedEdgeId: null,
        selectedEdgeIds: [],
      });
    },

    setSelectedNodes: (ids: string[]) => {
      const { workflow } = get();
      const updatedNodes = workflow.nodes.map((n) => ({
        ...n,
        selected: ids.includes(n.id),
      }));

      set({
        workflow: { ...workflow, nodes: updatedNodes },
        selectedNodeIds: ids,
        selectedNodeId: ids.length > 0 ? ids[ids.length - 1] : null,
      });
    },

    selectEdge: (id: string | null) => {
      const { workflow } = get();
      const updatedEdges = workflow.edges.map((e) => ({
        ...e,
        selected: id ? e.id === id : false,
      }));

      set({
        workflow: { ...workflow, edges: updatedEdges },
        selectedEdgeId: id,
        selectedEdgeIds: id ? [id] : [],
        selectedNodeId: null,
        selectedNodeIds: [],
      });
    },

    setSelectedEdges: (ids: string[]) => {
      const { workflow } = get();
      const updatedEdges = workflow.edges.map((e) => ({
        ...e,
        selected: ids.includes(e.id),
      }));

      set({
        workflow: { ...workflow, edges: updatedEdges },
        selectedEdgeIds: ids,
        selectedEdgeId: ids.length > 0 ? ids[0] : null,
      });
    },

    selectAllNodes: () => {
      const { workflow } = get();
      const allIds = workflow.nodes.map((n) => n.id);
      const updatedNodes = workflow.nodes.map((n) => ({ ...n, selected: true }));
      set({
        workflow: { ...workflow, nodes: updatedNodes },
        selectedNodeIds: allIds,
        selectedNodeId: allIds[allIds.length - 1] ?? null,
        selectedEdgeId: null,
        selectedEdgeIds: [],
      });
    },

    addNode: (type: NodeType, position?: { x: number; y: number }) => {
      const { workflow, past } = get();
      const def = getNodeDefinition(type);
      const defaults = usePreferencesStore.getState().preferences.workflowDefaults;
      void usePreferencesStore.getState().recordRecentNode(type);

      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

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

      const config = JSON.parse(JSON.stringify(def.defaultConfig)) as Record<string, unknown>;
      if (type === 'navigate') {
        config.timeoutMs = defaults.defaultNavigationTimeoutMs;
      } else if (type === 'wait') {
        config.durationMs = defaults.defaultWaitMs;
      } else if (type === 'type_text') {
        config.typingDelayMs = defaults.defaultTypingDelayMs;
        config.waitForElement = defaults.waitForElementByDefault;
      } else if (type === 'click_element') {
        config.waitForElement = defaults.waitForElementByDefault;
      }

      const newNodeId = `node_${type}_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`;
      const newNode: WorkflowNode = {
        id: newNodeId,
        type: 'quickflowNode',
        position: finalPos,
        selected: true,
        data: {
          label: def.label,
          description: def.description,
          nodeType: type,
          category: def.category,
          config,
        },
      };

      // Deselect all existing nodes
      const deselectedNodes = workflow.nodes.map((n) => ({ ...n, selected: false }));

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: [...deselectedNodes, newNode],
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedNodeId: newNodeId,
        selectedNodeIds: [newNodeId],
        selectedEdgeId: null,
        selectedEdgeIds: [],
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });

      return newNodeId;
    },

    addNodeRelativeToSelected: (type: NodeType) => {
      const { selectedNodeId, workflow, addNode, onConnect } = get();
      const sourceNode = selectedNodeId
        ? workflow.nodes.find((n) => n.id === selectedNodeId)
        : undefined;

      if (!sourceNode) {
        const nodeId = addNode(type);
        return { nodeId, connected: false };
      }

      const sourceType = sourceNode.data?.nodeType;
      const canHaveOutgoing =
        sourceType !== 'end' &&
        sourceType !== 'break' &&
        sourceType !== 'continue' &&
        type !== 'trigger';

      let chosenHandle: string | undefined = undefined;
      if (canHaveOutgoing) {
        const candidateHandles =
          sourceType === 'condition'
            ? ['true', 'false']
            : sourceType === 'loop'
            ? ['body', 'complete']
            : ['output'];

        chosenHandle = candidateHandles.find(
          (h) =>
            !workflow.edges.some(
              (e) => e.source === sourceNode.id && (e.sourceHandle || 'output') === h
            )
        );
      }

      const pos = {
        x: sourceNode.position.x + 290,
        y: chosenHandle === 'false' || chosenHandle === 'complete' ? sourceNode.position.y + 130 : sourceNode.position.y,
      };
      const nodeId = addNode(type, pos);

      if (chosenHandle) {
        onConnect({
          source: sourceNode.id,
          sourceHandle: chosenHandle,
          target: nodeId,
          targetHandle: 'input',
        });
        return { nodeId, connected: true };
      }

      return { nodeId, connected: false };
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
      const { workflow, past } = get();

      // Push history snapshot before config change if first change in batch
      const targetNode = workflow.nodes.find((n) => n.id === id);
      if (!targetNode) return;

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
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        saveStatus: 'unsaved_changes',
        validation,
      });
    },

    updateNodePosition: (id: string, position: { x: number; y: number }) => {
      const { workflow } = get();
      const updatedNodes = workflow.nodes.map((n) => (n.id === id ? { ...n, position } : n));
      set({
        workflow: {
          ...workflow,
          nodes: updatedNodes,
          updatedAt: Date.now(),
        },
        saveStatus: 'unsaved_changes',
      });
    },

    resetNodeToDefault: (id: string) => {
      const { workflow, past } = get();
      const targetNode = workflow.nodes.find((n) => n.id === id);
      if (!targetNode) return;

      const def = getNodeDefinition(targetNode.data.nodeType);
      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      const updatedNodes = workflow.nodes.map((node) => {
        if (node.id === id) {
          return {
            ...node,
            data: {
              ...node.data,
              label: def.label,
              config: JSON.parse(JSON.stringify(def.defaultConfig)),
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
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },

    removeNode: (id: string) => {
      const { workflow, past, selectedNodeId, selectedNodeIds } = get();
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
        selectedNodeIds: selectedNodeIds.filter((nodeId) => nodeId !== id),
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

      const clonedId = `node_${targetNode.data.nodeType}_copy_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`;
      const clonedNode: WorkflowNode = {
        id: clonedId,
        type: targetNode.type,
        position: {
          x: targetNode.position.x + 40,
          y: targetNode.position.y + 60,
        },
        selected: true,
        data: {
          ...targetNode.data,
          label: `${targetNode.data.label} (Copy)`,
          config: JSON.parse(JSON.stringify(targetNode.data.config)),
        },
      };

      // Deselect other nodes
      const deselected = workflow.nodes.map((n) => ({ ...n, selected: false }));

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: [...deselected, clonedNode],
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedNodeId: clonedId,
        selectedNodeIds: [clonedId],
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });

      return clonedId;
    },

    deleteSelectedElements: () => {
      const { workflow, past, selectedNodeIds, selectedNodeId, selectedEdgeIds, selectedEdgeId } = get();
      const nodesToDelete = new Set(selectedNodeIds.length > 0 ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : []);
      const edgesToDelete = new Set(selectedEdgeIds.length > 0 ? selectedEdgeIds : selectedEdgeId ? [selectedEdgeId] : []);

      if (nodesToDelete.size === 0 && edgesToDelete.size === 0) return;

      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      const updatedNodes = workflow.nodes.filter((n) => !nodesToDelete.has(n.id));
      const updatedEdges = workflow.edges.filter(
        (e) => !edgesToDelete.has(e.id) && !nodesToDelete.has(e.source) && !nodesToDelete.has(e.target)
      );

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: updatedNodes,
        edges: updatedEdges,
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      set({
        workflow: updatedWorkflow,
        selectedNodeId: null,
        selectedNodeIds: [],
        selectedEdgeId: null,
        selectedEdgeIds: [],
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },

    copySelectedNodes: () => {
      const { workflow, selectedNodeIds, selectedNodeId } = get();
      const targetIds = new Set(selectedNodeIds.length > 0 ? selectedNodeIds : selectedNodeId ? [selectedNodeId] : []);
      if (targetIds.size === 0) return;

      const nodesToCopy = workflow.nodes.filter((n) => targetIds.has(n.id));
      // Copy edges that connect only between the copied nodes
      const internalEdges = workflow.edges.filter((e) => targetIds.has(e.source) && targetIds.has(e.target));

      set({
        clipboard: {
          nodes: JSON.parse(JSON.stringify(nodesToCopy)),
          edges: JSON.parse(JSON.stringify(internalEdges)),
        },
      });
    },

    pasteNodes: (targetPosition?: { x: number; y: number }) => {
      const { clipboard, workflow, past } = get();
      if (!clipboard || clipboard.nodes.length === 0) return [];

      const newPast = [...past.slice(-(MAX_HISTORY - 1)), createHistorySnapshot(workflow.nodes, workflow.edges)];

      // Calculate placement offset
      let offsetX = 50;
      let offsetY = 50;

      if (targetPosition) {
        const minX = Math.min(...clipboard.nodes.map((n) => n.position.x));
        const minY = Math.min(...clipboard.nodes.map((n) => n.position.y));
        offsetX = targetPosition.x - minX;
        offsetY = targetPosition.y - minY;
      }

      const idMap = new Map<string, string>();
      const pastedNodes: WorkflowNode[] = clipboard.nodes.map((n) => {
        const newId = `node_${n.data.nodeType}_paste_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`;
        idMap.set(n.id, newId);
        return {
          ...n,
          id: newId,
          position: {
            x: n.position.x + offsetX,
            y: n.position.y + offsetY,
          },
          selected: true,
          data: {
            ...n.data,
            label: `${n.data.label} (Paste)`,
            config: JSON.parse(JSON.stringify(n.data.config)),
          },
        };
      });

      const pastedEdges: WorkflowEdge[] = clipboard.edges.map((e) => ({
        ...e,
        id: `edge_paste_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`,
        source: idMap.get(e.source) || e.source,
        target: idMap.get(e.target) || e.target,
        selected: false,
      }));

      // Deselect existing nodes
      const deselectedNodes = workflow.nodes.map((n) => ({ ...n, selected: false }));

      const updatedWorkflow: Workflow = {
        ...workflow,
        nodes: [...deselectedNodes, ...pastedNodes],
        edges: [...workflow.edges, ...pastedEdges],
        updatedAt: Date.now(),
      };
      const validation = validateWorkflow(updatedWorkflow);

      const pastedIds = pastedNodes.map((n) => n.id);

      set({
        workflow: updatedWorkflow,
        selectedNodeIds: pastedIds,
        selectedNodeId: pastedIds[pastedIds.length - 1],
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });

      return pastedIds;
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
        selectedEdgeIds: get().selectedEdgeIds.filter((eId) => eId !== id),
        saveStatus: 'unsaved_changes',
        validation,
        past: newPast,
        future: [],
        canUndo: true,
        canRedo: false,
      });
    },

    setWorkflowFolder: async (folderId: string | null) => {
      const { workflow } = get();
      const updated = { ...workflow, folderId, updatedAt: Date.now() };
      set({ workflow: updated, saveStatus: 'unsaved_changes' });
      await workflowStorage.saveWorkflow(updated);
      set({ saveStatus: 'saved', lastSavedAt: Date.now() });
      notify.success('Folder Updated', 'Workflow folder location updated.');
    },

    setWorkflowTags: (tags: string[]) => {
      const { workflow } = get();
      const updated = { ...workflow, tags, updatedAt: Date.now() };
      set({ workflow: updated, saveStatus: 'unsaved_changes' });
    },

    setWorkflowVariables: (variables: VariableDefinition[]) => {
      const { workflow } = get();
      const updated = { ...workflow, variables, updatedAt: Date.now() };
      const validation = validateWorkflow(updated);
      set({
        workflow: updated,
        saveStatus: 'unsaved_changes',
        validation,
      });
    },

    createNewWorkflow: async (
      name: string,
      description = '',
      templateType = 'standard',
      folderId: string | null = null
    ) => {
      const newWf = createStarterWorkflow(name, description, templateType, folderId);
      await workflowStorage.saveWorkflow(newWf);
      await workflowStorage.setActiveWorkflowId(newWf.id);
      get().loadWorkflow(newWf);
      notify.success('Workflow Created', `"${newWf.name}" is now open on the canvas.`);
      return newWf;
    },

    duplicateCurrentWorkflow: async () => {
      const { workflow } = get();
      try {
        const cloned = await workflowStorage.duplicateWorkflow(workflow.id);
        get().loadWorkflow(cloned);
        await workflowStorage.setActiveWorkflowId(cloned.id);
        notify.success('Workflow Duplicated', `Created "${cloned.name}".`);
        return cloned;
      } catch (err: any) {
        notify.error('Duplicate Failed', err?.message || 'Could not duplicate workflow.');
        throw err;
      }
    },

    toggleCurrentWorkflowFavorite: async () => {
      const { workflow } = get();
      const nextFav = await workflowStorage.toggleFavorite(workflow.id);
      set({
        workflow: { ...workflow, isFavorite: nextFav },
      });
      return nextFav;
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

    saveCurrentWorkflow: async (silent = false) => {
      const { workflow } = get();
      set({ saveStatus: 'saving' });
      try {
        await workflowStorage.saveWorkflow(workflow);
        await workflowStorage.setActiveWorkflowId(workflow.id);
        set({
          saveStatus: 'saved',
          lastSavedAt: Date.now(),
        });
        if (!silent) {
          notify.success('Workflow Saved', `"${workflow.name}" is stored persistently.`);
        }
      } catch (err: any) {
        console.error('Failed to save workflow:', err);
        set({ saveStatus: 'unsaved_changes' });
        notify.error('Save Failed', err?.message || 'Storage error while saving workflow.');
      }
    },

    resetToSample: () => {
      const { past, workflow } = get();
      const newPast = [...past, createHistorySnapshot(workflow.nodes, workflow.edges)];
      const sample = JSON.parse(JSON.stringify(SAMPLE_WORKFLOW));
      set({
        workflow: sample,
        selectedNodeId: null,
        selectedNodeIds: [],
        selectedEdgeId: null,
        selectedEdgeIds: [],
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
        selectedNodeIds: [],
        selectedEdgeId: null,
        selectedEdgeIds: [],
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
