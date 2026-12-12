import { ExecutionActionError } from '../../core/execution/ContentScriptBridge';
import { ExecutionErrorCode } from '../../core/execution/types';

export class FileProcessingError extends ExecutionActionError {
  constructor(
    code: ExecutionErrorCode,
    message: string,
    recoverable = false,
    details?: string
  ) {
    super(code, message, recoverable, details);
    this.name = 'FileProcessingError';
  }
}

export function throwIfFileAborted(signal?: AbortSignal, action = 'File operation'): void {
  if (signal?.aborted) {
    throw new FileProcessingError('EXECUTION_CANCELLED', `${action} was cancelled.`);
  }
}

export async function yieldToEventLoop(signal?: AbortSignal): Promise<void> {
  throwIfFileAborted(signal);
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  throwIfFileAborted(signal);
}
