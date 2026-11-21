import { describe, it, expect, beforeEach } from 'vitest';
import { useExecutionStore } from '../state/executionStore';
import { SAMPLE_WORKFLOW } from '../core/workflow/sampleWorkflow';
import { ExecutionSnapshot } from '../core/execution/types';

describe('Phase 5 Execution UI State Store', () => {
  beforeEach(() => {
    useExecutionStore.getState().resetExecutionState();
  });

  it('validates workflow before attempting execution and records validation errors cleanly', async () => {
    const invalidWf = {
      ...SAMPLE_WORKFLOW,
      nodes: SAMPLE_WORKFLOW.nodes.filter((n) => n.data.nodeType !== 'trigger'),
      edges: [],
    };

    const result = await useExecutionStore.getState().startExecution(invalidWf);
    const state = useExecutionStore.getState();

    expect(result.started).toBe(false);
    expect(state.isRunning).toBe(false);
    expect(state.lastValidationErrors.length).toBeGreaterThan(0);
    expect(state.snapshot?.status).toBe('failed');
    expect(state.snapshot?.logs.some((l) => l.level === 'error')).toBe(true);
  });

  it('honestly reports browser API requirement in non-extension preview mode without faking success', async () => {
    const result = await useExecutionStore.getState().startExecution(SAMPLE_WORKFLOW);
    const state = useExecutionStore.getState();

    expect(result.started).toBe(false);
    expect(state.isRunning).toBe(false);
    expect(state.snapshot?.status).toBe('failed');
    expect(state.snapshot?.error?.code).toBe('BROWSER_API_FAILURE');
    expect(state.snapshot?.error?.message).toContain('Chrome or Firefox');
  });

  it('tracks live execution snapshots and clears logs cleanly', async () => {
    const runningSnapshot: ExecutionSnapshot = {
      workflowId: SAMPLE_WORKFLOW.id,
      workflowName: SAMPLE_WORKFLOW.name,
      executionId: 'exec_ui_1',
      status: 'running',
      currentNodeId: 'node-newtab-2',
      currentNodeName: 'Open Browser Tab',
      currentTabId: 12,
      createdTabIds: [12],
      startedAt: 1000,
      completedAt: null,
      error: null,
      logs: [
        {
          id: 'l1',
          timestamp: 1001,
          executionId: 'exec_ui_1',
          workflowId: SAMPLE_WORKFLOW.id,
          nodeId: 'node-trigger-1',
          level: 'info',
          message: 'Triggered',
        },
      ],
      nodeStates: {
        'node-trigger-1': 'completed',
        'node-newtab-2': 'running',
        'node-wait-3': 'pending',
      },
      nodeResults: {},
      currentStepIndex: 2,
      totalExecutableNodes: 5,
      lastUpdatedAt: 1001,
    };

    useExecutionStore.getState().applySnapshot(runningSnapshot);
    expect(useExecutionStore.getState().isRunning).toBe(true);
    expect(useExecutionStore.getState().snapshot?.currentNodeId).toBe('node-newtab-2');

    useExecutionStore.getState().applySnapshot({
      ...runningSnapshot,
      status: 'completed',
      currentNodeId: null,
      currentNodeName: null,
      completedAt: 2000,
      nodeStates: {
        'node-trigger-1': 'completed',
        'node-newtab-2': 'completed',
        'node-wait-3': 'completed',
      },
    });
    expect(useExecutionStore.getState().isRunning).toBe(false);
    expect(useExecutionStore.getState().snapshot?.status).toBe('completed');

    await useExecutionStore.getState().clearLogs();
    expect(useExecutionStore.getState().snapshot?.logs).toHaveLength(0);
  });
});
