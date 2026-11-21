import { create } from 'zustand';
import { browserAdapter } from '../core/browser/adapter';
import { sendRuntimeMessage } from '../core/browser/messaging/messageClient';
import { isValidMessageEnvelope } from '../core/browser/messaging/messageValidation';
import { isExecutionActiveStatus } from '../core/execution/ExecutionController';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
import {
  ExecutionError,
  ExecutionLogEntry,
  ExecutionSnapshot,
  NodeExecutionState,
} from '../core/execution/types';
import { Workflow } from '../core/workflow/schema';
import { notify } from './toastStore';

export interface ExecutionUIState {
  snapshot: ExecutionSnapshot | null;
  isRunning: boolean;
  lastValidationErrors: ExecutionError[];
  isSyncing: boolean;

  // Actions
  startExecution: (workflow: Workflow) => Promise<{ started: boolean; errorMessage?: string }>;
  stopExecution: () => Promise<void>;
  clearLogs: () => Promise<void>;
  syncFromBackground: () => Promise<void>;
  applySnapshot: (snapshot: ExecutionSnapshot) => void;
  subscribeToRuntimeUpdates: () => () => void;
  resetExecutionState: () => void;
}

let activePollTimer: ReturnType<typeof setInterval> | null = null;

function stopPolling() {
  if (activePollTimer !== null) {
    clearInterval(activePollTimer);
    activePollTimer = null;
  }
}

function buildFailedSnapshot(
  workflow: Workflow,
  error: ExecutionError,
  logs: ExecutionLogEntry[]
): ExecutionSnapshot {
  const now = Date.now();
  const nodeStates: Record<string, NodeExecutionState> = {};
  for (const node of workflow.nodes) {
    nodeStates[node.id] = error.nodeId === node.id ? 'failed' : 'skipped';
  }

  return {
    workflowId: workflow.id,
    workflowName: workflow.name,
    executionId: error.executionId,
    status: 'failed',
    currentNodeId: null,
    currentNodeName: null,
    currentTabId: null,
    createdTabIds: [],
    startedAt: now,
    completedAt: now,
    error,
    logs,
    nodeStates,
    nodeResults: {},
    currentStepIndex: 0,
    totalExecutableNodes: workflow.nodes.length,
    lastUpdatedAt: now,
  };
}

export const useExecutionStore = create<ExecutionUIState>((set, get) => ({
  snapshot: null,
  isRunning: false,
  lastValidationErrors: [],
  isSyncing: false,

  applySnapshot: (nextSnapshot) => {
    const prev = get().snapshot;
    const nextIsRunning = isExecutionActiveStatus(nextSnapshot.status);

    // Emit a single completion/failure toast when transitioning out of an active execution
    const sameExecution = prev?.executionId === nextSnapshot.executionId;
    const wasActive = prev ? isExecutionActiveStatus(prev.status) : false;

    if (!nextIsRunning) {
      stopPolling();
    }

    set({
      snapshot: nextSnapshot,
      isRunning: nextIsRunning,
    });

    if (sameExecution && wasActive && !nextIsRunning) {
      if (nextSnapshot.status === 'completed') {
        notify.success(
          'Workflow Completed',
          `"${nextSnapshot.workflowName}" finished all ${nextSnapshot.totalExecutableNodes} steps.`
        );
      } else if (nextSnapshot.status === 'cancelled') {
        notify.info('Execution Stopped', `"${nextSnapshot.workflowName}" was stopped by user.`);
      } else if (nextSnapshot.status === 'failed') {
        notify.error(
          'Workflow Execution Failed',
          nextSnapshot.error?.message || 'An error interrupted workflow execution.'
        );
      }
    }
  },

  syncFromBackground: async () => {
    if (!browserAdapter.isExtensionContext) return;
    set({ isSyncing: true });
    try {
      const res = await sendRuntimeMessage('GET_EXECUTION_STATE', undefined, 5000);
      if (res.ok && res.data.snapshot) {
        get().applySnapshot(res.data.snapshot);
      }
    } finally {
      set({ isSyncing: false });
    }
  },

  startExecution: async (workflow) => {
    if (get().isRunning) {
      const msg = 'A workflow execution is already running. Stop it before starting another run.';
      notify.warning('Execution Already Active', msg);
      return { started: false, errorMessage: msg };
    }

    const validationId = `exec_${Date.now()}`;
    const pathCheck = validateWorkflowForExecution(workflow, validationId);

    if (!pathCheck.valid) {
      const primary = pathCheck.errors[0] || {
        code: 'INVALID_WORKFLOW' as const,
        message: 'Workflow has validation errors and cannot execute.',
        executionId: validationId,
        recoverable: false,
      };

      const now = Date.now();
      const logs: ExecutionLogEntry[] = pathCheck.errors.map((err, idx) => ({
        id: `log_val_${now}_${idx}`,
        timestamp: now + idx,
        executionId: validationId,
        workflowId: workflow.id,
        nodeId: err.nodeId,
        level: 'error',
        message: err.message,
      }));

      const failedSnap = buildFailedSnapshot(workflow, primary, logs);
      set({
        snapshot: failedSnap,
        isRunning: false,
        lastValidationErrors: pathCheck.errors,
      });

      notify.error('Cannot Run Workflow', primary.message);
      return { started: false, errorMessage: primary.message };
    }

    set({ lastValidationErrors: [] });

    // Honest Web Preview handling: never fake browser automation outside extension runtime
    if (!browserAdapter.isExtensionContext) {
      const now = Date.now();
      const previewError: ExecutionError = {
        code: 'BROWSER_API_FAILURE',
        message:
          'Browser tab & DOM automation requires running QuickFlow as a Chrome or Firefox extension. Load dist/chrome or dist/firefox to run workflows on live browser tabs.',
        executionId: validationId,
        recoverable: false,
      };
      const logs: ExecutionLogEntry[] = [
        {
          id: `log_preview_warn_${now}`,
          timestamp: now,
          executionId: validationId,
          workflowId: workflow.id,
          level: 'warning',
          message: `Workflow "${workflow.name}" passed pre-run validation (${pathCheck.orderedNodes.length} steps).`,
        },
        {
          id: `log_preview_err_${now + 1}`,
          timestamp: now + 1,
          executionId: validationId,
          workflowId: workflow.id,
          level: 'error',
          message: previewError.message,
        },
      ];

      set({
        snapshot: buildFailedSnapshot(workflow, previewError, logs),
        isRunning: false,
      });

      notify.error('Extension Runtime Required', previewError.message);
      return { started: false, errorMessage: previewError.message };
    }

    const res = await sendRuntimeMessage('START_WORKFLOW_EXECUTION', { workflow }, 10000);
    if (!res.ok) {
      notify.error('Execution Failed to Start', res.error.message);
      return { started: false, errorMessage: res.error.message };
    }

    get().applySnapshot(res.data.snapshot);

    if (!res.data.accepted) {
      const errMsg =
        res.data.snapshot.error?.message || 'Workflow execution was rejected by background engine.';
      notify.error('Cannot Start Workflow', errMsg);
      return { started: false, errorMessage: errMsg };
    }

    notify.info('Workflow Started', `Executing "${workflow.name}" in background worker...`);

    // Lightweight poll backup while active in case background push arrives before UI mounts
    stopPolling();
    activePollTimer = setInterval(() => {
      if (!get().isRunning) {
        stopPolling();
        return;
      }
      void get().syncFromBackground();
    }, 600);

    return { started: true };
  },

  stopExecution: async () => {
    const current = get().snapshot;
    if (!current || !get().isRunning) return;

    if (!browserAdapter.isExtensionContext) {
      set({ isRunning: false });
      return;
    }

    set({
      snapshot: {
        ...current,
        status: 'cancelling',
        lastUpdatedAt: Date.now(),
      },
    });

    const res = await sendRuntimeMessage(
      'STOP_WORKFLOW_EXECUTION',
      { executionId: current.executionId, workflowId: current.workflowId },
      5000
    );

    if (!res.ok) {
      notify.error('Stop Failed', res.error.message);
    }
    await get().syncFromBackground();
  },

  clearLogs: async () => {
    if (browserAdapter.isExtensionContext) {
      await sendRuntimeMessage('CLEAR_EXECUTION_LOGS', undefined, 4000);
    }
    const current = get().snapshot;
    if (current) {
      set({
        snapshot: {
          ...current,
          logs: [],
          lastUpdatedAt: Date.now(),
        },
      });
    }
  },

  subscribeToRuntimeUpdates: () => {
    if (!browserAdapter.isExtensionContext) {
      return () => {};
    }

    const unsubscribe = browserAdapter.runtime.onMessage((rawMessage) => {
      if (!isValidMessageEnvelope(rawMessage)) return;
      if (rawMessage.type === 'EXECUTION_STATE_UPDATED') {
        const payload = rawMessage.payload as { snapshot?: ExecutionSnapshot } | undefined;
        if (payload?.snapshot) {
          get().applySnapshot(payload.snapshot);
        }
      }
    });

    return () => {
      unsubscribe();
      stopPolling();
    };
  },

  resetExecutionState: () => {
    stopPolling();
    set({
      snapshot: null,
      isRunning: false,
      lastValidationErrors: [],
      isSyncing: false,
    });
  },
}));
