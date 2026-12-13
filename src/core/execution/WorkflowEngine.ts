import { IBrowserCompatibilityAdapter, IBrowserStorageArea } from '../browser/types';
import { DownloadManager } from '../../services/downloads/DownloadManager';
import { FileReaderService } from '../../file-operations/reading';
import { FileManagementService } from '../../file-operations/management';
import { Workflow } from '../workflow/schema';
import { BreakpointManager } from './BreakpointManager';
import { BrowserActionService } from './BrowserActionService';
import { ExecutionActionError } from './ContentScriptBridge';
import { DebugController } from './DebugController';
import { ExecutionController, isExecutionActiveStatus } from './ExecutionController';
import { ExecutionHistoryManager, snapshotToHistoryRecord } from './ExecutionHistoryManager';
import { ExecutionLogger } from './ExecutionLogger';
import { ExecutionQueue } from './ExecutionQueue';
import { ExecutionSnapshotManager } from './ExecutionSnapshotManager';
import { NodeExecutorRegistry } from './NodeExecutorRegistry';
import { RecoveryManager } from './RecoveryManager';
import { assessNodeRetrySafety } from './RetrySafetyManager';
import { validateWorkflowForExecution } from './WorkflowInterpreter';
import { WorkflowRunner } from './WorkflowRunner';
import {
  DEFAULT_RETENTION_SETTINGS,
  DebugExecutionMode,
  ExecutionCheckpoint,
  ExecutionError,
  ExecutionHistoryRecord,
  ExecutionLimits,
  ExecutionSnapshot,
  ExecutionStatus,
  NodeBreakpoint,
  NodeExecutionState,
  RecoveryDetectionResult,
  RetentionSettings,
  VariableEntry,
  VersionedExecutionSnapshot,
} from './types';

export const EXECUTION_SNAPSHOT_STORAGE_KEY = 'quickflow:ext:last_execution';
export const EXECUTION_CHECKPOINT_STORAGE_KEY = 'quickflow:ext:execution_checkpoint';
export const RETENTION_SETTINGS_STORAGE_KEY = 'quickflow:debug:retention';

export interface StartExecutionOptions {
  mode?: DebugExecutionMode;
  skipBreakpointsOnce?: boolean;
  pauseOnEntry?: boolean;
  initialVariables?: Record<string, unknown>;
  initialVariableEntries?: Record<string, VariableEntry>;
  startFromNodeId?: string;
  singleNodeOnly?: boolean;
  retryOfExecutionId?: string;
  retryAttemptCount?: number;
  resumeSnapshot?: VersionedExecutionSnapshot;
  limits?: Partial<ExecutionLimits>;
}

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

  public readonly breakpoints: BreakpointManager;
  public readonly snapshots: ExecutionSnapshotManager;
  public readonly history: ExecutionHistoryManager;
  public readonly downloads: DownloadManager;
  public readonly fileReader: FileReaderService;
  public readonly fileManagement: FileManagementService;

  private retentionSettings: RetentionSettings = { ...DEFAULT_RETENTION_SETTINGS };
  private activeDebugController: DebugController | null = null;
  private activeRunner: WorkflowRunner | null = null;
  private activeRetryOfExecutionId: string | undefined = undefined;
  private lastSnapshot: ExecutionSnapshot | null = null;
  private activeRunPromise: Promise<ExecutionSnapshot> | null = null;

  constructor(
    private readonly adapter: IBrowserCompatibilityAdapter,
    downloadManager?: DownloadManager
  ) {
    this.actions = new BrowserActionService(adapter, downloadManager);
    this.downloads = this.actions.downloads;
    this.fileReader = this.actions.fileReader;
    this.fileManagement = this.actions.fileManagement;
    this.registry = new NodeExecutorRegistry(this.actions);
    const persistentStorage = adapter.storage.local;
    this.breakpoints = new BreakpointManager(persistentStorage);
    this.snapshots = new ExecutionSnapshotManager(
      persistentStorage,
      this.retentionSettings.maxSnapshots
    );
    this.history = new ExecutionHistoryManager(
      persistentStorage,
      this.retentionSettings.maxHistoryRecords
    );
    void this.breakpoints.loadFromStorage();
    void this.loadRetentionSettings();
  }

  private getStateStorage(): IBrowserStorageArea {
    return this.adapter.storage.session ?? this.adapter.storage.local;
  }

  private createExecutionId(): string {
    return `exec_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  async loadRetentionSettings(): Promise<RetentionSettings> {
    try {
      const data = await this.adapter.storage.local.get<Partial<RetentionSettings>>(
        RETENTION_SETTINGS_STORAGE_KEY
      );
      const saved = data[RETENTION_SETTINGS_STORAGE_KEY];
      if (saved && typeof saved === 'object') {
        this.retentionSettings = {
          maxLogsPerExecution:
            typeof saved.maxLogsPerExecution === 'number'
              ? Math.max(50, Math.min(5000, saved.maxLogsPerExecution))
              : DEFAULT_RETENTION_SETTINGS.maxLogsPerExecution,
          maxHistoryRecords:
            typeof saved.maxHistoryRecords === 'number'
              ? Math.max(5, Math.min(500, saved.maxHistoryRecords))
              : DEFAULT_RETENTION_SETTINGS.maxHistoryRecords,
          maxSnapshots:
            typeof saved.maxSnapshots === 'number'
              ? Math.max(1, Math.min(50, saved.maxSnapshots))
              : DEFAULT_RETENTION_SETTINGS.maxSnapshots,
        };
        this.snapshots.setMaxSnapshots(this.retentionSettings.maxSnapshots);
        this.history.setMaxRecords(this.retentionSettings.maxHistoryRecords);
      }
    } catch {
      // Keep defaults
    }
    return { ...this.retentionSettings };
  }

  async updateRetentionSettings(
    patch: Partial<RetentionSettings>
  ): Promise<RetentionSettings> {
    this.retentionSettings = {
      maxLogsPerExecution:
        typeof patch.maxLogsPerExecution === 'number'
          ? Math.max(50, Math.min(5000, patch.maxLogsPerExecution))
          : this.retentionSettings.maxLogsPerExecution,
      maxHistoryRecords:
        typeof patch.maxHistoryRecords === 'number'
          ? Math.max(5, Math.min(500, patch.maxHistoryRecords))
          : this.retentionSettings.maxHistoryRecords,
      maxSnapshots:
        typeof patch.maxSnapshots === 'number'
          ? Math.max(1, Math.min(50, patch.maxSnapshots))
          : this.retentionSettings.maxSnapshots,
    };
    this.snapshots.setMaxSnapshots(this.retentionSettings.maxSnapshots);
    this.history.setMaxRecords(this.retentionSettings.maxHistoryRecords);
    try {
      await this.adapter.storage.local.set({
        [RETENTION_SETTINGS_STORAGE_KEY]: this.retentionSettings,
      });
    } catch {
      // Non-fatal
    }
    return { ...this.retentionSettings };
  }

  getRetentionSettings(): RetentionSettings {
    return { ...this.retentionSettings };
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

  isPaused(): boolean {
    return Boolean(this.activeDebugController?.isPaused());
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

  async detectRecoveryState(
    getWorkflowById: (workflowId: string) => Promise<Workflow | null>
  ): Promise<RecoveryDetectionResult> {
    const recovery = new RecoveryManager({
      adapter: this.adapter,
      snapshotManager: this.snapshots,
      getWorkflowById,
    });
    return await recovery.detectInterruptedExecution();
  }

  async discardInterruptedSnapshot(executionId: string): Promise<void> {
    await this.snapshots.removeSnapshot(executionId);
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
          'Workflow execution was interrupted when the extension background worker suspended or restarted. Inspect recovery options before continuing.',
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
            category: 'recovery',
            message: recoveryError.message,
          },
        ],
      };

      this.emitSnapshot(recoveredSnapshot);
      await this.history.recordExecution(snapshotToHistoryRecord(recoveredSnapshot));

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
            category: 'recovery',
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
      await this.history.recordExecution(snapshotToHistoryRecord(syntheticSnapshot));
      return syntheticSnapshot;
    }

    if (snapshot) {
      this.lastSnapshot = snapshot;
    }
    return snapshot;
  }

  /**
   * Validates, acquires the execution lock, and starts background workflow execution.
   */
  async startExecution(
    workflow: Workflow,
    options: StartExecutionOptions = {}
  ): Promise<StartExecutionResult> {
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

    const pathResult = options.singleNodeOnly
      ? {
          valid: workflow.nodes.some((n) => n.id === options.startFromNodeId),
          orderedNodes: workflow.nodes.filter((n) => n.id === options.startFromNodeId),
          errors: workflow.nodes.some((n) => n.id === options.startFromNodeId)
            ? []
            : [
                {
                  code: 'INVALID_WORKFLOW' as const,
                  message: `Target block "${options.startFromNodeId}" not found.`,
                  executionId,
                  recoverable: false,
                },
              ],
        }
      : validateWorkflowForExecution(workflow, executionId);

    if (!pathResult.valid) {
      const primaryError = pathResult.errors[0] || {
        code: 'INVALID_WORKFLOW',
        message: 'Workflow failed validation checks.',
        executionId,
        recoverable: false,
      };

      const logger = new ExecutionLogger(
        executionId,
        workflow.id,
        [],
        this.retentionSettings.maxLogsPerExecution
      );
      for (const e of pathResult.errors) {
        logger.error(e.message, { nodeId: e.nodeId, category: 'workflow' });
      }

      const nodeStates: Record<string, NodeExecutionState> = {};
      for (const node of workflow.nodes) {
        nodeStates[node.id] = primaryError.nodeId === node.id ? 'failed' : 'skipped';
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
        nodeRecords: {},
        variableHistory: [],
        recentlyChangedVariables: [],
        timelineEvents: [],
        currentStepIndex: 0,
        totalExecutableNodes: pathResult.orderedNodes.length,
        lastUpdatedAt: Date.now(),
      };

      this.emitSnapshot(failedSnapshot);
      await this.history.recordExecution(
        snapshotToHistoryRecord(failedSnapshot, {
          workflowVersion: workflow.schemaVersion,
        })
      );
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
    const mode: DebugExecutionMode = options.mode ?? 'normal';

    this.activeDebugController = new DebugController({
      initialMode: mode,
      skipBreakpointsOnce: Boolean(options.skipBreakpointsOnce),
      pauseOnEntry: Boolean(options.pauseOnEntry),
    });
    this.activeRetryOfExecutionId = options.retryOfExecutionId;

    const resumeSnap = options.resumeSnapshot;

    const runner = new WorkflowRunner({
      executionId,
      workflow,
      orderedNodes: pathResult.orderedNodes,
      registry: this.registry,
      signal,
      limits: options.limits,
      checkpointStorage: this.getStateStorage(),
      checkpointStorageKey: EXECUTION_CHECKPOINT_STORAGE_KEY,
      debugController: this.activeDebugController,
      breakpointManager: this.breakpoints,
      snapshotManager: this.snapshots,
      maxLogEntries: this.retentionSettings.maxLogsPerExecution,
      initialVariables: options.initialVariables ?? resumeSnap?.variables,
      initialVariableEntries:
        options.initialVariableEntries ?? resumeSnap?.variableEntries,
      startFromNodeId: options.startFromNodeId ?? resumeSnap?.nextNodeId ?? undefined,
      initialLoopStack: resumeSnap?.loopStack,
      initialCompletedNodeIds: resumeSnap?.completedNodeIds,
      initialNodeStates: resumeSnap?.nodeStates,
      initialNodeRecords: resumeSnap?.nodeRecords,
      initialBranchDecisions: resumeSnap?.branchDecisions,
      initialTabId: resumeSnap?.currentTabId ?? undefined,
      initialCreatedTabIds: resumeSnap?.createdTabIds,
      initialStepIndex: resumeSnap?.currentStepIndex,
      initialPaginationState: resumeSnap?.paginationState,
      singleNodeOnly: options.singleNodeOnly,
      skipBreakpointsOnce: options.skipBreakpointsOnce,
      retryAttemptCount: options.retryAttemptCount,
      onSnapshotUpdate: (snapshot) => {
        this.emitSnapshot(snapshot);
      },
    });

    this.activeRunner = runner;
    const initialSnapshot = runner.getSnapshot();
    this.emitSnapshot(initialSnapshot);

    const retryOrigin = this.activeRetryOfExecutionId;
    this.activeRunPromise = runner
      .run()
      .then(async (finalSnapshot) => {
        // Persist completed/failed/cancelled run into Execution History
        if (
          finalSnapshot.status === 'completed' ||
          finalSnapshot.status === 'failed' ||
          finalSnapshot.status === 'cancelled'
        ) {
          await this.history.recordExecution(
            snapshotToHistoryRecord(finalSnapshot, {
              workflowVersion: workflow.schemaVersion,
              retryOfExecutionId: retryOrigin,
            })
          );
          if (finalSnapshot.status === 'completed' || finalSnapshot.status === 'cancelled') {
            await this.snapshots.removeSnapshot(finalSnapshot.executionId);
          }
        }
        return finalSnapshot;
      })
      .finally(() => {
        this.controller.release(executionId);
        this.queue.markFinished(executionId);
        this.activeRunPromise = null;
        this.activeRunner = null;
        this.activeDebugController = null;
        this.activeRetryOfExecutionId = undefined;
      });

    return {
      accepted: true,
      executionId,
      status: initialSnapshot.status,
      snapshot: initialSnapshot,
    };
  }

  /**
   * Starts execution and awaits completion.
   */
  async executeToCompletion(
    workflow: Workflow,
    options?: StartExecutionOptions
  ): Promise<ExecutionSnapshot> {
    const started = await this.startExecution(workflow, options);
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

  pauseExecution(): { paused: boolean; status: ExecutionStatus } {
    if (!this.controller.isRunning() || !this.activeDebugController) {
      return { paused: false, status: this.lastSnapshot?.status ?? 'idle' };
    }
    const requested = this.activeDebugController.requestPause();
    return {
      paused: requested,
      status: this.lastSnapshot?.status ?? 'running',
    };
  }

  resumeExecution(mode: DebugExecutionMode = 'debug'): {
    resumed: boolean;
    status: ExecutionStatus;
  } {
    if (!this.activeDebugController || !this.activeRunner) {
      return { resumed: false, status: this.lastSnapshot?.status ?? 'idle' };
    }
    const depth = this.activeRunner.getCurrentLoopDepth();
    const resumed = this.activeDebugController.resume(mode, depth);
    return {
      resumed,
      status: resumed ? 'running' : this.lastSnapshot?.status ?? 'idle',
    };
  }

  stepOver(): { stepped: boolean; status: ExecutionStatus } {
    if (!this.activeDebugController || !this.activeRunner) {
      return { stepped: false, status: this.lastSnapshot?.status ?? 'idle' };
    }
    const stepped = this.activeDebugController.stepOver(
      this.activeRunner.getCurrentLoopDepth()
    );
    return {
      stepped,
      status: stepped ? 'running' : this.lastSnapshot?.status ?? 'idle',
    };
  }

  stepInto(): { stepped: boolean; status: ExecutionStatus } {
    if (!this.activeDebugController || !this.activeRunner) {
      return { stepped: false, status: this.lastSnapshot?.status ?? 'idle' };
    }
    const stepped = this.activeDebugController.stepInto(
      this.activeRunner.getCurrentLoopDepth()
    );
    return {
      stepped,
      status: stepped ? 'running' : this.lastSnapshot?.status ?? 'idle',
    };
  }

  stepOut(): { stepped: boolean; status: ExecutionStatus } {
    if (!this.activeDebugController || !this.activeRunner) {
      return { stepped: false, status: this.lastSnapshot?.status ?? 'idle' };
    }
    const stepped = this.activeDebugController.stepOut(
      this.activeRunner.getCurrentLoopDepth()
    );
    return {
      stepped,
      status: stepped ? 'running' : this.lastSnapshot?.status ?? 'idle',
    };
  }

  async restartExecution(
    workflow: Workflow,
    options?: StartExecutionOptions
  ): Promise<StartExecutionResult> {
    if (this.controller.isRunning()) {
      await this.stopExecution();
      await this.waitForCompletion();
    }
    return await this.startExecution(workflow, options);
  }

  async executeSingleNode(
    workflow: Workflow,
    nodeId: string,
    options?: { initialVariables?: Record<string, unknown> }
  ): Promise<StartExecutionResult> {
    const vars =
      options?.initialVariables ??
      (this.lastSnapshot?.workflowId === workflow.id
        ? this.lastSnapshot.variables
        : undefined);

    return await this.startExecution(workflow, {
      mode: 'debug',
      startFromNodeId: nodeId,
      singleNodeOnly: true,
      initialVariables: vars,
      skipBreakpointsOnce: true,
    });
  }

  /**
   * Retries a failed node cleanly with safety checks:
   * - Unsafe actions are strictly blocked.
   * - Conditional actions require explicit confirmation (`confirmed: true`).
   * - Preserves completed prior state and links `retryOfExecutionId`.
   */
  async retryFailedNode(
    workflow: Workflow,
    failedSnapshot: ExecutionSnapshot,
    nodeId: string,
    confirmed = false
  ): Promise<StartExecutionResult> {
    const node = workflow.nodes.find((n) => n.id === nodeId);
    if (!node) {
      const err: ExecutionError = {
        code: 'INVALID_WORKFLOW',
        message: `Failed block "${nodeId}" no longer exists in workflow.`,
        executionId: failedSnapshot.executionId,
        recoverable: false,
      };
      return {
        accepted: false,
        executionId: failedSnapshot.executionId,
        status: 'failed',
        snapshot: failedSnapshot,
        error: err,
      };
    }

    const safety = assessNodeRetrySafety(node, failedSnapshot.error?.code);
    if (!safety.canRetry) {
      const blockedErr: ExecutionError = {
        code: 'RETRY_BLOCKED',
        message: safety.reason,
        nodeId,
        executionId: failedSnapshot.executionId,
        recoverable: false,
      };
      return {
        accepted: false,
        executionId: failedSnapshot.executionId,
        status: failedSnapshot.status,
        snapshot: failedSnapshot,
        error: blockedErr,
      };
    }

    if (safety.requiresConfirmation && !confirmed) {
      const confirmErr: ExecutionError = {
        code: 'RETRY_BLOCKED',
        message: `Retry confirmation required: ${safety.reason}`,
        nodeId,
        executionId: failedSnapshot.executionId,
        recoverable: true,
      };
      return {
        accepted: false,
        executionId: failedSnapshot.executionId,
        status: failedSnapshot.status,
        snapshot: failedSnapshot,
        error: confirmErr,
      };
    }

    const completedIds = Object.entries(failedSnapshot.nodeStates)
      .filter(([, st]) => st === 'completed')
      .map(([id]) => id);

    const priorAttempts = failedSnapshot.nodeRecords?.[nodeId]?.retryAttempts ?? 0;

    const syntheticResume: VersionedExecutionSnapshot = {
      schemaVersion: '1.0.0',
      snapshotId: `retry_${failedSnapshot.executionId}`,
      executionId: failedSnapshot.executionId,
      workflowId: workflow.id,
      workflowName: workflow.name,
      workflowUpdatedAt: workflow.updatedAt || 0,
      nodeCount: workflow.nodes.length,
      savedAt: Date.now(),
      status: 'paused',
      currentNodeId: nodeId,
      nextNodeId: nodeId,
      lastCompletedNodeId: completedIds[completedIds.length - 1] ?? null,
      completedNodeIds: completedIds,
      currentTabId: failedSnapshot.currentTabId,
      createdTabIds: [...failedSnapshot.createdTabIds],
      startedAt: failedSnapshot.startedAt,
      currentStepIndex: Math.max(0, failedSnapshot.currentStepIndex - 1),
      totalExecutableNodes: failedSnapshot.totalExecutableNodes,
      variables: { ...(failedSnapshot.variables || {}) },
      variableEntries: { ...(failedSnapshot.variableEntries || {}) },
      loopStack: [...(failedSnapshot.loopStack || [])],
      branchDecisions: { ...(failedSnapshot.branchDecisions || {}) },
      executedEdgeIds: [...(failedSnapshot.executedEdgeIds || [])],
      skippedEdgeIds: [...(failedSnapshot.skippedEdgeIds || [])],
      nodeStates: {
        ...failedSnapshot.nodeStates,
        [nodeId]: 'pending',
      },
      nodeRecords: { ...(failedSnapshot.nodeRecords || {}) },
      paginationState: failedSnapshot.paginationState,
      pendingAmbiguousAction: false,
    };

    return await this.startExecution(workflow, {
      mode: 'debug',
      resumeSnapshot: syntheticResume,
      startFromNodeId: nodeId,
      retryOfExecutionId: failedSnapshot.executionId,
      retryAttemptCount: priorAttempts + 1,
    });
  }

  /**
   * Resumes from a validated VersionedExecutionSnapshot ONLY if recovery checks verify it is safe.
   */
  async resumeFromSnapshot(
    workflow: Workflow,
    snapshot: VersionedExecutionSnapshot
  ): Promise<StartExecutionResult> {
    const recovery = new RecoveryManager({
      adapter: this.adapter,
      snapshotManager: this.snapshots,
      getWorkflowById: async (id) => (id === workflow.id ? workflow : null),
    });

    const safety = await recovery.evaluateSnapshotSafety(snapshot);
    if (!safety.canResumeSafely) {
      const err: ExecutionError = {
        code: 'RECOVERY_UNSAFE',
        message: safety.reason,
        nodeId: snapshot.currentNodeId ?? undefined,
        executionId: snapshot.executionId,
        recoverable: false,
      };
      const blockedSnapshot: ExecutionSnapshot = {
        workflowId: snapshot.workflowId,
        workflowName: snapshot.workflowName,
        executionId: snapshot.executionId,
        status: 'failed',
        currentNodeId: null,
        currentNodeName: null,
        currentTabId: snapshot.currentTabId,
        createdTabIds: snapshot.createdTabIds,
        startedAt: snapshot.startedAt,
        completedAt: Date.now(),
        error: err,
        logs: [],
        nodeStates: snapshot.nodeStates,
        nodeResults: {},
        nodeRecords: snapshot.nodeRecords,
        currentStepIndex: snapshot.currentStepIndex,
        totalExecutableNodes: snapshot.totalExecutableNodes,
        lastUpdatedAt: Date.now(),
      };
      return {
        accepted: false,
        executionId: snapshot.executionId,
        status: 'failed',
        snapshot: blockedSnapshot,
        error: err,
      };
    }

    return await this.startExecution(workflow, {
      mode: 'debug',
      resumeSnapshot: snapshot,
      startFromNodeId: snapshot.nextNodeId ?? undefined,
    });
  }

  updateDebugVariable(name: string, rawValue: unknown): VariableEntry {
    if (!this.activeRunner) {
      throw new ExecutionActionError(
        'INVALID_VARIABLE',
        'No active paused debug session.'
      );
    }
    return this.activeRunner.updateVariableInDebugger(name, rawValue);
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

    this.activeDebugController?.forceUnblock();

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
            category: 'control',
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

  async getHistory(): Promise<ExecutionHistoryRecord[]> {
    return await this.history.listRecords();
  }

  async getWorkflowBreakpoints(workflowId: string): Promise<NodeBreakpoint[]> {
    return this.breakpoints.getBreakpointsForWorkflow(workflowId);
  }
}
