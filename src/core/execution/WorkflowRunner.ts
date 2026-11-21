import { IBrowserStorageArea } from '../browser/types';
import { Workflow, WorkflowNode } from '../workflow/schema';
import { ExecutionActionError } from './ContentScriptBridge';
import { ExecutionLogger } from './ExecutionLogger';
import { NodeExecutorRegistry } from './NodeExecutorRegistry';
import {
  ExecutionCheckpoint,
  ExecutionContext,
  ExecutionError,
  ExecutionErrorCode,
  ExecutionSnapshot,
  ExecutionStatus,
  NodeExecutionState,
} from './types';

export interface WorkflowRunnerOptions {
  executionId: string;
  workflow: Workflow;
  orderedNodes: WorkflowNode[];
  registry: NodeExecutorRegistry;
  signal: AbortSignal;
  checkpointStorage?: IBrowserStorageArea;
  checkpointStorageKey?: string;
  onSnapshotUpdate: (snapshot: ExecutionSnapshot) => void;
}

export function toExecutionSnapshot(
  context: ExecutionContext,
  orderedNodes: WorkflowNode[]
): ExecutionSnapshot {
  const currentNode = context.currentNodeId
    ? orderedNodes.find((n) => n.id === context.currentNodeId) ?? null
    : null;

  return {
    workflowId: context.workflowId,
    workflowName: context.workflowName,
    executionId: context.executionId,
    status: context.status,
    currentNodeId: context.currentNodeId,
    currentNodeName: currentNode?.data?.label || null,
    currentTabId: context.currentTabId,
    createdTabIds: [...context.createdTabIds],
    startedAt: context.startedAt,
    completedAt: context.completedAt,
    error: context.error ? { ...context.error } : null,
    logs: [...context.logs],
    nodeStates: { ...context.nodeStates },
    nodeResults: { ...context.nodeResults },
    currentStepIndex: context.currentStepIndex,
    totalExecutableNodes: context.totalExecutableNodes,
    lastUpdatedAt: Date.now(),
  };
}

export class WorkflowRunner {
  private readonly logger: ExecutionLogger;
  private readonly context: ExecutionContext;
  private readonly completedNodeIds: string[] = [];

  constructor(private readonly options: WorkflowRunnerOptions) {
    const { executionId, workflow, orderedNodes } = options;
    this.logger = new ExecutionLogger(executionId, workflow.id);

    const orderedSet = new Set(orderedNodes.map((n) => n.id));
    const initialNodeStates: Record<string, NodeExecutionState> = {};
    for (const node of workflow.nodes) {
      initialNodeStates[node.id] = orderedSet.has(node.id) ? 'pending' : 'skipped';
    }

    this.context = {
      workflowId: workflow.id,
      workflowName: workflow.name,
      executionId,
      status: 'starting',
      currentNodeId: null,
      currentTabId: null,
      createdTabIds: [],
      startedAt: Date.now(),
      completedAt: null,
      variables: {},
      cancellationRequested: options.signal.aborted,
      error: null,
      logs: [],
      nodeStates: initialNodeStates,
      nodeResults: {},
      currentStepIndex: 0,
      totalExecutableNodes: orderedNodes.length,
    };
  }

  getSnapshot(): ExecutionSnapshot {
    return toExecutionSnapshot(this.context, this.options.orderedNodes);
  }

  private emitSnapshot(): ExecutionSnapshot {
    this.context.logs = this.logger.getEntries();
    const snapshot = this.getSnapshot();
    this.options.onSnapshotUpdate(snapshot);
    return snapshot;
  }

  private async saveCheckpoint(lastCompletedNodeId: string | null): Promise<void> {
    const { checkpointStorage, checkpointStorageKey } = this.options;
    if (!checkpointStorage || !checkpointStorageKey) return;

    const checkpoint: ExecutionCheckpoint = {
      executionId: this.context.executionId,
      workflowId: this.context.workflowId,
      workflowName: this.context.workflowName,
      status: this.context.status,
      currentNodeId: this.context.currentNodeId,
      lastCompletedNodeId,
      completedNodeIds: [...this.completedNodeIds],
      currentTabId: this.context.currentTabId,
      createdTabIds: [...this.context.createdTabIds],
      startedAt: this.context.startedAt,
      updatedAt: Date.now(),
    };

    try {
      await checkpointStorage.set({ [checkpointStorageKey]: checkpoint });
    } catch {
      // Checkpointing must not abort active workflow actions if quota/session is unavailable
    }
  }

  private markRemainingSkipped(startIndex: number): void {
    const { orderedNodes } = this.options;
    for (let j = startIndex; j < orderedNodes.length; j++) {
      const remainingId = orderedNodes[j].id;
      if (
        this.context.nodeStates[remainingId] === 'pending' ||
        this.context.nodeStates[remainingId] === 'running'
      ) {
        this.context.nodeStates[remainingId] = 'skipped';
      }
    }
  }

  private normalizeExecutionError(err: unknown, nodeId?: string): ExecutionError {
    if (err instanceof ExecutionActionError) {
      return {
        code: err.code,
        message: err.message,
        nodeId,
        executionId: this.context.executionId,
        recoverable: err.recoverable,
        details: err.details,
      };
    }

    const message = err instanceof Error ? err.message : 'Unexpected workflow execution error.';
    return {
      code: 'EXECUTION_FAILED',
      message,
      nodeId,
      executionId: this.context.executionId,
      recoverable: false,
      details: err instanceof Error ? err.stack : undefined,
    };
  }

  async run(): Promise<ExecutionSnapshot> {
    const { orderedNodes, registry, signal, workflow } = this.options;

    this.context.status = 'running';
    this.logger.info(
      `Started execution of "${workflow.name}" (${orderedNodes.length} step${orderedNodes.length === 1 ? '' : 's'}).`
    );
    this.emitSnapshot();
    await this.saveCheckpoint(null);

    let lastCompletedNodeId: string | null = null;

    for (let i = 0; i < orderedNodes.length; i++) {
      const node = orderedNodes[i];

      if (signal.aborted) {
        this.context.cancellationRequested = true;
        this.markRemainingSkipped(i);
        this.context.status = 'cancelled';
        this.context.currentNodeId = null;
        this.context.completedAt = Date.now();
        this.context.error = {
          code: 'EXECUTION_CANCELLED',
          message: 'Workflow execution was stopped by user.',
          nodeId: node.id,
          executionId: this.context.executionId,
          recoverable: false,
        };
        this.logger.warning(`Execution cancelled before block "${node.data?.label || node.id}".`, {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
        });
        await this.saveCheckpoint(lastCompletedNodeId);
        return this.emitSnapshot();
      }

      this.context.currentNodeId = node.id;
      this.context.currentStepIndex = i + 1;
      this.context.status = 'running';
      this.context.nodeStates[node.id] = 'running';

      this.logger.info(
        `Executing step ${i + 1}/${orderedNodes.length}: ${node.data?.label || node.data?.nodeType}`,
        {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
        }
      );
      this.emitSnapshot();
      await this.saveCheckpoint(lastCompletedNodeId);

      try {
        const executor = registry.getExecutor(node.data.nodeType);

        const result = await executor({
          workflow,
          node,
          context: this.context,
          signal,
          log: (level, message, errorDetails) => {
            this.logger.append({
              level,
              message,
              nodeId: node.id,
              nodeName: node.data?.label,
              nodeType: node.data?.nodeType,
              errorDetails,
            });
            this.emitSnapshot();
          },
          setStatus: (status: ExecutionStatus) => {
            this.context.status = status;
            this.emitSnapshot();
          },
        });

        if (!result.ok) {
          const errCode: ExecutionErrorCode = result.error?.code || 'EXECUTION_FAILED';
          throw new ExecutionActionError(
            errCode,
            result.error?.message || `Block "${node.data?.label || node.id}" failed.`,
            result.error?.recoverable ?? false,
            result.error?.details
          );
        }

        this.context.nodeResults[node.id] = result;
        this.context.nodeStates[node.id] = 'completed';

        // Store non-persistent preview metadata for get_text inspection
        if (
          node.data.nodeType === 'get_text' &&
          result.data &&
          typeof result.data.value === 'string'
        ) {
          const varName = (node.data.config as { variableName?: string })?.variableName;
          if (varName) {
            this.context.variables[varName] = result.data.value;
          }
        }

        lastCompletedNodeId = node.id;
        this.completedNodeIds.push(node.id);
        this.emitSnapshot();
        await this.saveCheckpoint(lastCompletedNodeId);
      } catch (err) {
        const execError = this.normalizeExecutionError(err, node.id);
        const wasCancelled = signal.aborted || execError.code === 'EXECUTION_CANCELLED';

        if (wasCancelled) {
          this.context.cancellationRequested = true;
          this.context.nodeStates[node.id] = 'skipped';
          this.markRemainingSkipped(i + 1);
          this.context.status = 'cancelled';
          this.context.currentNodeId = null;
          this.context.completedAt = Date.now();
          this.context.error = {
            ...execError,
            code: 'EXECUTION_CANCELLED',
            message: execError.message || 'Workflow execution cancelled by user.',
          };
          this.logger.warning(
            `Execution stopped during block "${node.data?.label || node.id}".`,
            {
              nodeId: node.id,
              nodeName: node.data?.label,
              nodeType: node.data?.nodeType,
            }
          );
          await this.saveCheckpoint(lastCompletedNodeId);
          return this.emitSnapshot();
        }

        // Non-cancelled runtime error: fail cleanly and stop execution (no automatic retries in Phase 5)
        this.context.nodeStates[node.id] = 'failed';
        this.markRemainingSkipped(i + 1);
        this.context.status = 'failed';
        this.context.currentNodeId = null;
        this.context.completedAt = Date.now();
        this.context.error = execError;

        this.logger.error(
          `Step failed (${execError.code}): ${execError.message}`,
          {
            nodeId: node.id,
            nodeName: node.data?.label,
            nodeType: node.data?.nodeType,
            errorDetails: execError.details,
          }
        );

        await this.saveCheckpoint(lastCompletedNodeId);
        return this.emitSnapshot();
      }
    }

    this.context.status = 'completed';
    this.context.currentNodeId = null;
    this.context.completedAt = this.context.completedAt ?? Date.now();
    this.logger.success(
      `Workflow "${workflow.name}" finished successfully in ${Math.max(
        0,
        this.context.completedAt - this.context.startedAt
      )}ms.`
    );
    await this.saveCheckpoint(lastCompletedNodeId);
    return this.emitSnapshot();
  }
}
