export interface QueuedExecutionRequest {
  executionId: string;
  workflowId: string;
  enqueuedAt: number;
}

/**
 * Lightweight single-lane execution queue structure prepared for future multi-run scheduling.
 * In Phase 5, prevents duplicate concurrent submissions for the same workflow.
 */
export class ExecutionQueue {
  private queue: QueuedExecutionRequest[] = [];
  private activeRequest: QueuedExecutionRequest | null = null;

  hasActiveOrQueued(workflowId: string): boolean {
    if (this.activeRequest?.workflowId === workflowId) return true;
    return this.queue.some((item) => item.workflowId === workflowId);
  }

  enqueue(req: QueuedExecutionRequest): boolean {
    if (this.hasActiveOrQueued(req.workflowId)) {
      return false;
    }
    if (!this.activeRequest) {
      this.activeRequest = req;
      return true;
    }
    this.queue.push(req);
    return true;
  }

  markFinished(executionId: string): QueuedExecutionRequest | null {
    if (this.activeRequest?.executionId === executionId) {
      this.activeRequest = this.queue.shift() ?? null;
      return this.activeRequest;
    }
    this.queue = this.queue.filter((item) => item.executionId !== executionId);
    return null;
  }

  clear(): void {
    this.queue = [];
    this.activeRequest = null;
  }

  getSize(): number {
    return this.queue.length + (this.activeRequest ? 1 : 0);
  }
}
