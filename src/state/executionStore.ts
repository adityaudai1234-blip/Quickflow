import { create } from 'zustand';
import { browserAdapter } from '../core/browser/adapter';
import { sendRuntimeMessage } from '../core/browser/messaging/messageClient';
import { isValidMessageEnvelope } from '../core/browser/messaging/messageValidation';
import { isExecutionActiveStatus } from '../core/execution/ExecutionController';
import { validateWorkflowForExecution } from '../core/execution/WorkflowInterpreter';
import { assessNodeRetrySafety } from '../core/execution/RetrySafetyManager';
import {
  DebugExecutionMode,
  ExecutionError,
  ExecutionLogEntry,
  ExecutionSnapshot,
  NodeExecutionState,
} from '../core/execution/types';
import { workflowStorage } from '../core/storage/adapter';
import { Workflow } from '../core/workflow/schema';
import { notify } from './toastStore';
import { useDebugStore } from './debugStore';
import { usePreferencesStore } from './preferencesStore';

export interface ExecutionUIState {
  snapshot: ExecutionSnapshot | null;
  isRunning: boolean;
  isPaused: boolean;
  lastValidationErrors: ExecutionError[];
  isSyncing: boolean;

  // Actions
  startExecution: (
    workflow: Workflow,
    options?: {
      mode?: DebugExecutionMode;
      skipBreakpointsOnce?: boolean;
      pauseOnEntry?: boolean;
    }
  ) => Promise<{ started: boolean; errorMessage?: string }>;
  stopExecution: () => Promise<void>;
  pauseExecution: () => Promise<void>;
  resumeExecution: (mode?: DebugExecutionMode) => Promise<void>;
  stepOver: () => Promise<void>;
  stepInto: () => Promise<void>;
  stepOut: () => Promise<void>;
  restartExecution: (
    workflow: Workflow,
    options?: { mode?: DebugExecutionMode; skipBreakpointsOnce?: boolean }
  ) => Promise<{ started: boolean; errorMessage?: string }>;
  executeSingleNode: (
    workflow: Workflow,
    nodeId: string
  ) => Promise<{ started: boolean; errorMessage?: string }>;
  retryFailedNode: (
    workflow: Workflow,
    nodeId: string,
    confirmed?: boolean
  ) => Promise<{ retried: boolean; needsConfirmation?: boolean; errorMessage?: string }>;
  updateDebugVariable: (name: string, value: unknown) => Promise<boolean>;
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
    nodeRecords: {},
    variableHistory: [],
    recentlyChangedVariables: [],
    timelineEvents: [],
    currentStepIndex: 0,
    totalExecutableNodes: workflow.nodes.length,
    lastUpdatedAt: now,
  };
}

export const useExecutionStore = create<ExecutionUIState>((set, get) => ({
  snapshot: null,
  isRunning: false,
  isPaused: false,
  lastValidationErrors: [],
  isSyncing: false,

  applySnapshot: (nextSnapshot) => {
    const prev = get().snapshot;
    const nextIsRunning = isExecutionActiveStatus(nextSnapshot.status);
    const nextIsPaused =
      nextSnapshot.status === 'paused' || Boolean(nextSnapshot.debugState?.paused);

    const sameExecution = prev?.executionId === nextSnapshot.executionId;
    const wasActive = prev ? isExecutionActiveStatus(prev.status) : false;

    if (!nextIsRunning) {
      stopPolling();
    }

    set({
      snapshot: nextSnapshot,
      isRunning: nextIsRunning,
      isPaused: nextIsPaused,
    });

    if (sameExecution && wasActive && !nextIsRunning) {
      void useDebugStore.getState().loadHistory();
      if (
        nextSnapshot.status === 'completed' ||
        nextSnapshot.status === 'failed' ||
        nextSnapshot.status === 'cancelled'
      ) {
        void workflowStorage.recordWorkflowExecution(
          nextSnapshot.workflowId,
          nextSnapshot.status,
          nextSnapshot.completedAt ?? Date.now()
        );
      }

      const notifPrefs = usePreferencesStore.getState().preferences.notifications;
      if (notifPrefs.toastEnabled) {
        if (nextSnapshot.status === 'completed' && notifPrefs.notifyOnSuccess) {
          notify.success(
            'Workflow Completed',
            `"${nextSnapshot.workflowName}" finished all ${nextSnapshot.totalExecutableNodes} steps.`
          );
        } else if (nextSnapshot.status === 'cancelled') {
          notify.info('Execution Stopped', `"${nextSnapshot.workflowName}" was stopped by user.`);
        } else if (nextSnapshot.status === 'failed' && notifPrefs.notifyOnFailure) {
          notify.error(
            'Workflow Execution Failed',
            nextSnapshot.error?.message || 'An error interrupted workflow execution.'
          );
        }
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

  startExecution: async (workflow, options = {}) => {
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
        category: 'workflow',
        message: err.message,
      }));

      const failedSnap = buildFailedSnapshot(workflow, primary, logs);
      set({
        snapshot: failedSnap,
        isRunning: false,
        isPaused: false,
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
          'Browser tab & DOM automation requires running QuickFlow as a Chrome or Firefox extension. Load chrome-dist/ or firefox-dist/ to run workflows on live browser tabs.',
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
          category: 'system',
          message: `Workflow "${workflow.name}" passed pre-run validation (${pathCheck.orderedNodes.length} steps).`,
        },
        {
          id: `log_preview_err_${now + 1}`,
          timestamp: now + 1,
          executionId: validationId,
          workflowId: workflow.id,
          level: 'error',
          category: 'browser',
          message: previewError.message,
        },
      ];

      set({
        snapshot: buildFailedSnapshot(workflow, previewError, logs),
        isRunning: false,
        isPaused: false,
      });

      notify.error('Extension Runtime Required', previewError.message);
      return { started: false, errorMessage: previewError.message };
    }

    // Sync workflow breakpoints to background before launching
    await useDebugStore.getState().syncWorkflowBreakpoints(workflow.id);

    const res = await sendRuntimeMessage(
      'START_WORKFLOW_EXECUTION',
      {
        workflow,
        mode: options.mode ?? 'normal',
        skipBreakpointsOnce:
          options.skipBreakpointsOnce ?? useDebugStore.getState().skipBreakpointsOnce,
        pauseOnEntry: options.pauseOnEntry,
      },
      10000
    );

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

    const modeLabel =
      options.mode && options.mode !== 'normal' ? ` (${options.mode.replace('_', ' ')} mode)` : '';
    notify.info('Workflow Started', `Executing "${workflow.name}"${modeLabel}...`);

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
      set({ isRunning: false, isPaused: false });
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

  pauseExecution: async () => {
    if (!get().isRunning || get().isPaused) return;
    if (!browserAdapter.isExtensionContext) return;
    const res = await sendRuntimeMessage('PAUSE_WORKFLOW_EXECUTION', undefined, 4000);
    if (!res.ok) {
      notify.error('Pause Failed', res.error.message);
    } else {
      notify.info('Pause Requested', 'Execution will pause cleanly before the next block.');
    }
    await get().syncFromBackground();
  },

  resumeExecution: async (mode = 'debug') => {
    if (!get().isPaused) return;
    if (!browserAdapter.isExtensionContext) return;
    const res = await sendRuntimeMessage('RESUME_WORKFLOW_EXECUTION', { mode }, 4000);
    if (!res.ok) {
      notify.error('Resume Failed', res.error.message);
    }
    await get().syncFromBackground();
  },

  stepOver: async () => {
    if (!get().isPaused || !browserAdapter.isExtensionContext) return;
    const res = await sendRuntimeMessage('STEP_EXECUTION', { stepType: 'step_over' }, 4000);
    if (!res.ok) notify.error('Step Over Failed', res.error.message);
    await get().syncFromBackground();
  },

  stepInto: async () => {
    if (!get().isPaused || !browserAdapter.isExtensionContext) return;
    const res = await sendRuntimeMessage('STEP_EXECUTION', { stepType: 'step_into' }, 4000);
    if (!res.ok) notify.error('Step Into Failed', res.error.message);
    await get().syncFromBackground();
  },

  stepOut: async () => {
    if (!get().isPaused || !browserAdapter.isExtensionContext) return;
    const res = await sendRuntimeMessage('STEP_EXECUTION', { stepType: 'step_out' }, 4000);
    if (!res.ok) notify.error('Step Out Failed', res.error.message);
    await get().syncFromBackground();
  },

  restartExecution: async (workflow, options = {}) => {
    if (get().isRunning) {
      await get().stopExecution();
      await new Promise((r) => setTimeout(r, 250));
    }
    return await get().startExecution(workflow, options);
  },

  executeSingleNode: async (workflow, nodeId) => {
    if (get().isRunning) {
      const msg = 'Stop the active workflow execution before running a single node.';
      notify.warning('Execution Active', msg);
      return { started: false, errorMessage: msg };
    }
    if (!browserAdapter.isExtensionContext) {
      const msg =
        'Single-node DOM/browser execution requires the Chrome or Firefox extension runtime.';
      notify.error('Extension Runtime Required', msg);
      return { started: false, errorMessage: msg };
    }

    const currentSnap = get().snapshot;
    const initialVariables =
      currentSnap?.workflowId === workflow.id ? currentSnap.variables : undefined;

    const res = await sendRuntimeMessage(
      'EXECUTE_SINGLE_NODE',
      { workflow, nodeId, initialVariables },
      8000
    );
    if (!res.ok) {
      notify.error('Single-Node Run Failed', res.error.message);
      return { started: false, errorMessage: res.error.message };
    }
    get().applySnapshot(res.data.snapshot);
    return { started: res.data.accepted };
  },

  retryFailedNode: async (workflow, nodeId, confirmed = false) => {
    const failedSnap = get().snapshot;
    if (!failedSnap) {
      return { retried: false, errorMessage: 'No failed execution snapshot found.' };
    }
    const targetNode = workflow.nodes.find((n) => n.id === nodeId);
    if (!targetNode) {
      return { retried: false, errorMessage: 'Target node not found in workflow.' };
    }

    const safety = assessNodeRetrySafety(targetNode, failedSnap.error?.code);
    if (!safety.canRetry) {
      notify.error('Retry Blocked for Safety', safety.reason);
      return { retried: false, errorMessage: safety.reason };
    }
    if (safety.requiresConfirmation && !confirmed) {
      return { retried: false, needsConfirmation: true, errorMessage: safety.reason };
    }

    if (!browserAdapter.isExtensionContext) {
      const msg = 'Retrying live browser steps requires the Chrome or Firefox extension runtime.';
      notify.error('Extension Runtime Required', msg);
      return { retried: false, errorMessage: msg };
    }

    const res = await sendRuntimeMessage(
      'RETRY_FAILED_NODE',
      { workflow, failedSnapshot: failedSnap, nodeId, confirmed },
      8000
    );
    if (!res.ok) {
      notify.error('Retry Failed', res.error.message);
      return { retried: false, errorMessage: res.error.message };
    }

    get().applySnapshot(res.data.snapshot);
    if (!res.data.accepted) {
      return { retried: false, errorMessage: res.data.errorMessage };
    }

    notify.info('Retrying Failed Step', `Retrying "${targetNode.data.label}" cleanly...`);
    return { retried: true };
  },

  updateDebugVariable: async (name, value) => {
    if (!get().isPaused || !browserAdapter.isExtensionContext) return false;
    const res = await sendRuntimeMessage('UPDATE_DEBUG_VARIABLE', { name, value }, 4000);
    if (!res.ok) {
      notify.error('Variable Update Failed', res.error.message);
      return false;
    }
    await get().syncFromBackground();
    notify.success('Variable Updated', `"${name}" updated for remaining debug steps.`);
    return true;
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
      isPaused: false,
      lastValidationErrors: [],
      isSyncing: false,
    });
  },
}));
