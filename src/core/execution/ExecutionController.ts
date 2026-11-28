import { ExecutionStatus } from './types';

export const ACTIVE_EXECUTION_STATUSES = new Set<ExecutionStatus>([
  'validating',
  'starting',
  'running',
  'paused',
  'waiting',
  'cancelling',
]);

export function isExecutionActiveStatus(status: ExecutionStatus): boolean {
  return ACTIVE_EXECUTION_STATUSES.has(status);
}

/**
 * Controls active execution cancellation signals and tracks running workflow locks
 * so duplicate simultaneous runs are prevented.
 */
export class ExecutionController {
  private activeAbortController: AbortController | null = null;
  private activeExecutionId: string | null = null;
  private activeWorkflowId: string | null = null;

  isRunning(workflowId?: string): boolean {
    if (!this.activeExecutionId) return false;
    if (workflowId) {
      return this.activeWorkflowId === workflowId;
    }
    return true;
  }

  getActiveExecutionId(): string | null {
    return this.activeExecutionId;
  }

  getActiveWorkflowId(): string | null {
    return this.activeWorkflowId;
  }

  acquire(executionId: string, workflowId: string): AbortSignal {
    if (this.activeExecutionId) {
      throw new Error(
        `Execution "${this.activeExecutionId}" is already active for workflow "${this.activeWorkflowId}".`
      );
    }
    this.activeExecutionId = executionId;
    this.activeWorkflowId = workflowId;
    this.activeAbortController = new AbortController();
    return this.activeAbortController.signal;
  }

  requestCancel(targetExecutionId?: string): boolean {
    if (!this.activeExecutionId || !this.activeAbortController) {
      return false;
    }
    if (targetExecutionId && targetExecutionId !== this.activeExecutionId) {
      return false;
    }
    if (!this.activeAbortController.signal.aborted) {
      this.activeAbortController.abort('Cancelled by user');
    }
    return true;
  }

  release(executionId: string): void {
    if (this.activeExecutionId === executionId) {
      this.activeExecutionId = null;
      this.activeWorkflowId = null;
      this.activeAbortController = null;
    }
  }
}
