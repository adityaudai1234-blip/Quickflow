import { IBrowserCompatibilityAdapter, IBrowserStorageArea } from '../browser/types';
import { Workflow } from '../workflow/schema';
import { BrowserActionService } from './BrowserActionService';
import { ExecutionController, isExecutionActiveStatus } from './ExecutionController';
import { ExecutionLogger } from './ExecutionLogger';
import { ExecutionQueue } from './ExecutionQueue';
import { NodeExecutorRegistry } from './NodeExecutorRegistry';
import { validateWorkflowForExecution } from './WorkflowInterpreter';
import { WorkflowRunner } from './WorkflowRunner';
import {
  ExecutionCheckpoint,
  ExecutionError,
  ExecutionSnapshot,
  ExecutionStatus,
  NodeExecutionState,
} from './types';

export const EXECUTION_SNAPSHOT_STORAGE_KEY = 'quickflow:ext:last_execution';
export const EXECUTION_CHECKPOINT_STORAGE_KEY = 'quickflow:ext:execution_checkpoint';

export interface StartExecutionResult {
  accepted: boolean;
  executionId: string;
  status: ExecutionStatus;
  snapshot: ExecutionSnapshot;
  error?: ExecutionError;
}

export class WorkflowEngine {
  private readonly actions: BrowserActionService;
  private readonly registry: NodeExecutorRegistry;
  private readonly controller = new ExecutionController();
  private readonly queue = new ExecutionQueue();
  private readonly listeners = new Set<(snapshot: ExecutionSnapshot) => void>();
  private lastSnapshot: ExecutionSnapshot | null = null;
  private activeRunPromise: Promise<ExecutionSnapshot> | null = null;

  constructor(private readonly adapter: IBrowserCompatibilityAdapter) {
    this.actions = new BrowserActionService(adapter);
    this.registry = new NodeExecutorRegistry(this.actions);
  }

  private getStateStorage(): IBrowserStorageArea {
    return this.adapter.storage.session ?? this.adapter.storage.local;
  }

  private createExecutionId(): string {
    return `exec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  private async persistSnapshot(snapshot: ExecutionSnapshot): Promise<void> {
    this.lastSnapshot = snapshot;
    try {
      await this.getStateStorage().set({
        [EXECUTION_SNAPSHOT_STORAGE_KEY]: snapshot,
      });
    } catch {
      // Ignore transient storage errors while updating UI state
    }
  }

  private emitSnapshot(snapshot: ExecutionSnapshot): void {
    this.lastSnapshot = snapshot;
    void this.persistSnapshot(snapshot);
    for (const listener of this.listeners) {
      try {
        listener(snapshot);
      } catch {
        // Isolate subscriber errors
      }
    }
  }

  subscribe(listener: (snapshot: ExecutionSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  isRunning(workflowId?: string): boolean {
    return this.controller.isRunning(workflowId);
  }

  async getSnapshot(): Promise<ExecutionSnapshot | null> {
    if (this.lastSnapshot) {
      return this.lastSnapshot;
    }
    try {
      const res = await this.getStateStorage().get<ExecutionSnapshot>(
        EXECUTION_SNAPSHOT_STORAGE_KEY
      );
      if (res[EXECUTION_SNAPSHOT_STORAGE_KEY]) {
        this.lastSnapshot = res[EXECUTION_SNAPSHOT_STORAGE_KEY];
        return this.lastSnapshot;
      }
    } catch {
      // Fallback to null
    }
    return null;
  }

  /**
   * Recovers cleanly if the MV3 service worker restarted mid-execution.
   * Never automatically replays interrupted browser actions.
   */
  async recoverInterruptedExecution(): Promise<ExecutionSnapshot | null> {
    if (this.controller.isRunning()) {
      return this.lastSnapshot;
    }

    const storage = this.getStateStorage();
    let snapshot: ExecutionSnapshot | null = null;
    let checkpoint: ExecutionCheckpoint | null = null;

    try {
      const data = await storage.get<unknown>([
        EXECUTION_SNAPSHOT_STORAGE_KEY,
        EXECUTION_CHECKPOINT_STORAGE_KEY,
      ]);
      snapshot = (data[EXECUTION_SNAPSHOT_STORAGE_KEY] as ExecutionSnapshot) || null;
      checkpoint = (data[EXECUTION_CHECKPOINT_STORAGE_KEY] as ExecutionCheckpoint) || null;
    } catch {
      return null;
    }

    if (snapshot && isExecutionActiveStatus(snapshot.status)) {
      const interruptedAt = Date.now();
      const updatedNodeStates = { ...snapshot.nodeStates };
      for (const [nodeId, state] of Object.entries(updatedNodeStates)) {
        if (state === 'running') {
          updatedNodeStates[nodeId] = 'failed';
        } else if (state === 'pending') {
          updatedNodeStates[nodeId] = 'skipped';
        }
      }

      const recoveryError: ExecutionError = {
        code: 'BROWSER_API_FAILURE',
        message:
          'Workflow execution was interrupted when the extension background worker suspended or restarted. Re-run the workflow manually to execute safely.',
        nodeId: snapshot.currentNodeId ?? undefined,
        executionId: snapshot.executionId,
        recoverable: false,
      };

      const recoveredSnapshot: ExecutionSnapshot = {
        ...snapshot,
        status: 'failed',
        currentNodeId: null,
        currentNodeName: null,
        completedAt: interruptedAt,
        lastUpdatedAt: interruptedAt,
        nodeStates: updatedNodeStates,
        error: recoveryError,
        logs: [
          ...snapshot.logs,
          {
            id: `log_recover_${interruptedAt}`,
            timestamp: interruptedAt,
            executionId: snapshot.executionId,
            workflowId: snapshot.workflowId,
            nodeId: snapshot.currentNodeId ?? undefined,
            level: 'error',
            message: recoveryError.message,
          },
        ],
      };

      this.emitSnapshot(recoveredSnapshot);
      if (checkpoint && isExecutionActiveStatus(checkpoint.status)) {
        try {
          await storage.set({
            [EXECUTION_CHECKPOINT_STORAGE_KEY]: {
              ...checkpoint,
              status: 'failed',
              updatedAt: interruptedAt,
            },
          });
        } catch {
          // Ignore
        }
      }
      return recoveredSnapshot;
    }

    if (checkpoint && isExecutionActiveStatus(checkpoint.status) && !snapshot) {
      const interruptedAt = Date.now();
      const nodeStates: Record<string, NodeExecutionState> = {};
      for (const id of checkpoint.completedNodeIds) {
        nodeStates[id] = 'completed';
      }
      if (checkpoint.currentNodeId) {
        nodeStates[checkpoint.currentNodeId] = 'failed';
      }

      const recoveryError: ExecutionError = {
        code: 'BROWSER_API_FAILURE',
        message:
          'Workflow execution checkpoint was interrupted by a background restart. Re-run manually.',
        nodeId: checkpoint.currentNodeId ?? undefined,
        executionId: checkpoint.executionId,
        recoverable: false,
      };

      const syntheticSnapshot: ExecutionSnapshot = {
        workflowId: checkpoint.workflowId,
        workflowName: checkpoint.workflowName,
        executionId: checkpoint.executionId,
        status: 'failed',
        currentNodeId: null,
        currentNodeName: null,
        currentTabId: checkpoint.currentTabId,
        createdTabIds: checkpoint.createdTabIds,
        startedAt: checkpoint.startedAt,
        completedAt: interruptedAt,
        error: recoveryError,
        logs: [
          {
            id: `log_recover_${interruptedAt}`,
            timestamp: interruptedAt,
            executionId: checkpoint.executionId,
            workflowId: checkpoint.workflowId,
            level: 'error',
            message: recoveryError.message,
          },
        ],
        nodeStates,
        nodeResults: {},
        currentStepIndex: checkpoint.completedNodeIds.length,
        totalExecutableNodes: Math.max(1, checkpoint.completedNodeIds.length),
        lastUpdatedAt: interruptedAt,
      };

      this.emitSnapshot(syntheticSnapshot);
      return syntheticSnapshot;
    }

    if (snapshot) {
      this.lastSnapshot = snapshot;
    }
    return snapshot;
  }

  /**
   * Validates, acquires the execution lock, and starts background workflow execution
   * immediately without blocking the message channel until completion.
   */
  async startExecution(workflow: Workflow): Promise<StartExecutionResult> {
    const executionId = this.createExecutionId();

    if (this.controller.isRunning()) {
      const activeId = this.controller.getActiveExecutionId() || 'active';
      const activeWorkflowId = this.controller.getActiveWorkflowId();
      const err: ExecutionError = {
        code: 'EXECUTION_ALREADY_RUNNING',
        message:
          activeWorkflowId === workflow.id
            ? 'This workflow is already running. Stop the current run before starting another.'
            : 'Another workflow execution is currently active. Stop it before starting a new run.',
        executionId,
        recoverable: false,
      };

      const fallbackSnapshot: ExecutionSnapshot = this.lastSnapshot ?? {
        workflowId: workflow.id,
        workflowName: workflow.name,
        executionId: activeId,
        status: 'running',
        currentNodeId: null,
        currentNodeName: null,
        currentTabId: null,
        createdTabIds: [],
        startedAt: Date.now(),
        completedAt: null,
        error: null,
        logs: [],
        nodeStates: {},
        nodeResults: {},
        currentStepIndex: 0,
        totalExecutableNodes: workflow.nodes.length,
        lastUpdatedAt: Date.now(),
      };

      return {
        accepted: false,
        executionId: activeId,
        status: fallbackSnapshot.status,
        snapshot: fallbackSnapshot,
        error: err,
      };
    }

    const pathResult = validateWorkflowForExecution(workflow, executionId);
    if (!pathResult.valid) {
      const primaryError = pathResult.errors[0] || {
        code: 'INVALID_WORKFLOW',
        message: 'Workflow failed validation checks.',
        executionId,
        recoverable: false,
      };

      const logger = new ExecutionLogger(executionId, workflow.id);
      for (const e of pathResult.errors) {
        logger.error(e.message, { nodeId: e.nodeId });
      }

      const nodeStates: Record<string, NodeExecutionState> = {};
      for (const node of workflow.nodes) {
        nodeStates[node.id] =
          primaryError.nodeId === node.id ? 'failed' : 'skipped';
      }

      const failedSnapshot: ExecutionSnapshot = {
        workflowId: workflow.id,
        workflowName: workflow.name,
        executionId,
        status: 'failed',
        currentNodeId: null,
        currentNodeName: null,
        currentTabId: null,
        createdTabIds: [],
        startedAt: Date.now(),
        completedAt: Date.now(),
        variables: {},
        variableEntries: {},
        loopStack: [],
        branchDecisions: {},
        executedEdgeIds: [],
        skippedEdgeIds: [],
        error: primaryError,
        logs: logger.getEntries(),
        nodeStates,
        nodeResults: {},
        currentStepIndex: 0,
        totalExecutableNodes: pathResult.orderedNodes.length,
        lastUpdatedAt: Date.now(),
      };

      this.emitSnapshot(failedSnapshot);
      return {
        accepted: false,
        executionId,
        status: 'failed',
        snapshot: failedSnapshot,
        error: primaryError,
      };
    }

    const enqueued = this.queue.enqueue({
      executionId,
      workflowId: workflow.id,
      enqueuedAt: Date.now(),
    });

    if (!enqueued) {
      const err: ExecutionError = {
        code: 'EXECUTION_ALREADY_RUNNING',
        message: 'Workflow is already queued or executing.',
        executionId,
        recoverable: false,
      };
      return {
        accepted: false,
        executionId,
        status: 'running',
        snapshot: this.lastSnapshot!,
        error: err,
      };
    }

    const signal = this.controller.acquire(executionId, workflow.id);
    const runner = new WorkflowRunner({
      executionId,
      workflow,
      orderedNodes: pathResult.orderedNodes,
      registry: this.registry,
      signal,
      checkpointStorage: this.getStateStorage(),
      checkpointStorageKey: EXECUTION_CHECKPOINT_STORAGE_KEY,
      onSnapshotUpdate: (snapshot) => {
        this.emitSnapshot(snapshot);
      },
    });

    const initialSnapshot = runner.getSnapshot();
    this.emitSnapshot(initialSnapshot);

    this.activeRunPromise = runner
      .run()
      .finally(() => {
        this.controller.release(executionId);
        this.queue.markFinished(executionId);
        this.activeRunPromise = null;
      });

    return {
      accepted: true,
      executionId,
      status: initialSnapshot.status,
      snapshot: initialSnapshot,
    };
  }

  /**
   * Starts execution and awaits completion (useful for deterministic tests and CLI tooling).
   */
  async executeToCompletion(workflow: Workflow): Promise<ExecutionSnapshot> {
    const started = await this.startExecution(workflow);
    if (!started.accepted || !this.activeRunPromise) {
      return started.snapshot;
    }
    return await this.activeRunPromise;
  }

  async waitForCompletion(): Promise<ExecutionSnapshot | null> {
    if (this.activeRunPromise) {
      return await this.activeRunPromise;
    }
    return this.getSnapshot();
  }

  async stopExecution(
    executionId?: string
  ): Promise<{ stopped: boolean; status: ExecutionStatus }> {
    const cancelled = this.controller.requestCancel(executionId);
    if (!cancelled) {
      return {
        stopped: false,
        status: this.lastSnapshot?.status ?? 'idle',
      };
    }

    if (this.lastSnapshot && isExecutionActiveStatus(this.lastSnapshot.status)) {
      const cancellingSnapshot: ExecutionSnapshot = {
        ...this.lastSnapshot,
        status: 'cancelling',
        lastUpdatedAt: Date.now(),
        logs: [
          ...this.lastSnapshot.logs,
          {
            id: `log_cancel_req_${Date.now()}`,
            timestamp: Date.now(),
            executionId: this.lastSnapshot.executionId,
            workflowId: this.lastSnapshot.workflowId,
            level: 'warning',
            message: 'Stop requested by user — cancelling active execution...',
          },
        ],
      };
      this.emitSnapshot(cancellingSnapshot);
    }

    return {
      stopped: true,
      status: 'cancelling',
    };
  }

  async clearLogs(): Promise<void> {
    if (!this.lastSnapshot) {
      await this.getSnapshot();
    }
    if (!this.lastSnapshot) return;

    const clearedSnapshot: ExecutionSnapshot = {
      ...this.lastSnapshot,
      logs: [],
      lastUpdatedAt: Date.now(),
    };
    this.emitSnapshot(clearedSnapshot);
  }
}
