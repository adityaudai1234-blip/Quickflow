import { describe, it, expect, beforeEach } from 'vitest';
import { useWorkflowStore } from '../state/workflowStore';
import { SAMPLE_WORKFLOW } from '../core/workflow/sampleWorkflow';
import { workflowStorage } from '../core/storage/adapter';
import { Workflow } from '../core/workflow/schema';

describe('Editor Operations & Workflow State Management', () => {
  beforeEach(() => {
    // Reset store before each test
    useWorkflowStore.getState().loadWorkflow(JSON.parse(JSON.stringify(SAMPLE_WORKFLOW)));
  });

  it('adds a new node with unique ID and default configuration', () => {
    const store = useWorkflowStore.getState();
    const initialCount = store.workflow.nodes.length;

    const newNodeId = store.addNode('click_element', { x: 500, y: 300 });

    const updatedStore = useWorkflowStore.getState();
    expect(updatedStore.workflow.nodes.length).toBe(initialCount + 1);

    const addedNode = updatedStore.workflow.nodes.find((n) => n.id === newNodeId);
    expect(addedNode).toBeDefined();
    expect(addedNode?.data.nodeType).toBe('click_element');
    expect(addedNode?.position).toEqual({ x: 500, y: 300 });
    expect(addedNode?.data.config.selector).toBeDefined();
    expect(updatedStore.saveStatus).toBe('unsaved_changes');
  });

  it('updates node configuration and data without mutating other nodes', () => {
    const store = useWorkflowStore.getState();
    const targetNodeId = store.workflow.nodes[1].id;

    store.updateNodeConfig(targetNodeId, { url: 'https://custom-site.org' });
    store.updateNodeData(targetNodeId, { label: 'Custom Destination Tab' });

    const updatedStore = useWorkflowStore.getState();
    const modifiedNode = updatedStore.workflow.nodes.find((n) => n.id === targetNodeId);

    expect(modifiedNode?.data.config.url).toBe('https://custom-site.org');
    expect(modifiedNode?.data.label).toBe('Custom Destination Tab');

    // Ensure first node remained unaffected
    expect(updatedStore.workflow.nodes[0].data.label).toBe(SAMPLE_WORKFLOW.nodes[0].data.label);
  });

  it('duplicates a node generating a new unique ID and offset position', () => {
    const store = useWorkflowStore.getState();
    const targetNode = store.workflow.nodes[0];

    const duplicatedId = store.duplicateNode(targetNode.id);
    expect(duplicatedId).toBeTruthy();
    expect(duplicatedId).not.toBe(targetNode.id);

    const updatedStore = useWorkflowStore.getState();
    const clonedNode = updatedStore.workflow.nodes.find((n) => n.id === duplicatedId);

    expect(clonedNode).toBeDefined();
    expect(clonedNode?.data.nodeType).toBe(targetNode.data.nodeType);
    expect(clonedNode?.position.x).toBe(targetNode.position.x + 40);
    expect(clonedNode?.position.y).toBe(targetNode.position.y + 60);
  });

  it('deletes a node and safely removes all associated connected edges', () => {
    const store = useWorkflowStore.getState();
    const nodeToDelete = store.workflow.nodes[1].id; // node-newtab-2

    // Verify it has connected edges initially
    const connectedEdgesBefore = store.workflow.edges.filter(
      (e) => e.source === nodeToDelete || e.target === nodeToDelete
    );
    expect(connectedEdgesBefore.length).toBeGreaterThan(0);

    store.removeNode(nodeToDelete);

    const updatedStore = useWorkflowStore.getState();
    expect(updatedStore.workflow.nodes.find((n) => n.id === nodeToDelete)).toBeUndefined();

    // Verify all associated edges were removed
    const connectedEdgesAfter = updatedStore.workflow.edges.filter(
      (e) => e.source === nodeToDelete || e.target === nodeToDelete
    );
    expect(connectedEdgesAfter).toHaveLength(0);
  });

  it('validates connection and prevents self-connections and duplicate edges', () => {
    const store = useWorkflowStore.getState();
    const node1 = store.workflow.nodes[0].id;
    const node2 = store.workflow.nodes[1].id;

    // Self-connection should be rejected
    const selfConn = { source: node1, target: node1, sourceHandle: 'output', targetHandle: 'input' };
    expect(store.isValidConnection(selfConn)).toBe(false);

    // Existing connection should be rejected as duplicate
    const existingConn = {
      source: SAMPLE_WORKFLOW.edges[0].source,
      target: SAMPLE_WORKFLOW.edges[0].target,
      sourceHandle: SAMPLE_WORKFLOW.edges[0].sourceHandle || null,
      targetHandle: SAMPLE_WORKFLOW.edges[0].targetHandle || null,
    };
    expect(store.isValidConnection(existingConn)).toBe(false);

    // New valid connection from an unconnected source handle
    const freshWait = store.addNode('wait', { x: 200, y: 300 });
    const latestStore = useWorkflowStore.getState();
    const validConn = {
      source: freshWait,
      target: latestStore.workflow.nodes[4].id,
      sourceHandle: 'output',
      targetHandle: 'input',
    };
    expect(latestStore.isValidConnection(validConn)).toBe(true);
  });

  it('supports undo and redo for editing operations', () => {
    const store = useWorkflowStore.getState();
    const initialNodeCount = store.workflow.nodes.length;

    // 1. Add a node
    store.addNode('wait', { x: 800, y: 400 });
    expect(useWorkflowStore.getState().workflow.nodes.length).toBe(initialNodeCount + 1);
    expect(useWorkflowStore.getState().canUndo).toBe(true);

    // 2. Undo addition
    useWorkflowStore.getState().undo();
    expect(useWorkflowStore.getState().workflow.nodes.length).toBe(initialNodeCount);
    expect(useWorkflowStore.getState().canRedo).toBe(true);

    // 3. Redo addition
    useWorkflowStore.getState().redo();
    expect(useWorkflowStore.getState().workflow.nodes.length).toBe(initialNodeCount + 1);
  });

  it('copies and pastes selected nodes with new IDs', () => {
    const store = useWorkflowStore.getState();
    const targetNodeId = store.workflow.nodes[0].id;

    store.selectNode(targetNodeId);
    store.copySelectedNodes();

    expect(useWorkflowStore.getState().clipboard).not.toBeNull();
    expect(useWorkflowStore.getState().clipboard?.nodes).toHaveLength(1);

    const pastedIds = store.pasteNodes({ x: 999, y: 999 });
    expect(pastedIds).toHaveLength(1);
    expect(pastedIds[0]).not.toBe(targetNodeId);

    const updatedStore = useWorkflowStore.getState();
    const pastedNode = updatedStore.workflow.nodes.find((n) => n.id === pastedIds[0]);
    expect(pastedNode?.position).toEqual({ x: 999, y: 999 });
  });

  it('saves and restores complete workflow state through storage adapter', async () => {
    const store = useWorkflowStore.getState();
    const testWorkflow: Workflow = {
      ...SAMPLE_WORKFLOW,
      id: 'wf_test_save_restore',
      name: 'Persisted Unit Test Workflow',
      updatedAt: Date.now(),
    };

    await workflowStorage.saveWorkflow(testWorkflow);

    const retrieved = await workflowStorage.getWorkflow('wf_test_save_restore');
    expect(retrieved).toBeDefined();
    expect(retrieved?.id).toBe('wf_test_save_restore');
    expect(retrieved?.name).toBe('Persisted Unit Test Workflow');
    expect(retrieved?.nodes.length).toBe(testWorkflow.nodes.length);
    expect(retrieved?.edges.length).toBe(testWorkflow.edges.length);

    // Clean up
    await workflowStorage.deleteWorkflow('wf_test_save_restore');
    const afterDelete = await workflowStorage.getWorkflow('wf_test_save_restore');
    expect(afterDelete).toBeNull();
  });
});
