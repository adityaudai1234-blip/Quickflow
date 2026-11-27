import { ExecutionLogEntry, ExecutionLogLevel } from './types';

const SENSITIVE_SELECTOR_PATTERN = /(password|passwd|pwd|secret|token|pin|cvv|ssn|credit|card)/i;

/**
 * Masks potentially sensitive typed text when selector hints at credentials/secrets
 * and prevents storing raw password inputs in logs.
 */
export function sanitizeTypedTextForLog(selector: string, text: string): string {
  if (SENSITIVE_SELECTOR_PATTERN.test(selector)) {
    return `[REDACTED (${text.length} chars)]`;
  }
  if (text.length > 48) {
    return `"${text.slice(0, 45)}..." (${text.length} chars)`;
  }
  return `"${text}"`;
}

/**
 * Isolated structured execution logger per workflow execution run.
 */
export class ExecutionLogger {
  private entries: ExecutionLogEntry[] = [];
  private readonly listeners = new Set<(entry: ExecutionLogEntry, all: ExecutionLogEntry[]) => void>();

  constructor(
    private readonly executionId: string,
    private readonly workflowId: string,
    initialEntries: ExecutionLogEntry[] = []
  ) {
    this.entries = [...initialEntries];
  }

  append(params: {
    level: ExecutionLogLevel;
    message: string;
    nodeId?: string;
    nodeName?: string;
    nodeType?: string;
    errorDetails?: string;
    category?: ExecutionLogEntry['category'];
  }): ExecutionLogEntry {
    const entry: ExecutionLogEntry = {
      id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      executionId: this.executionId,
      workflowId: this.workflowId,
      nodeId: params.nodeId,
      nodeName: params.nodeName,
      nodeType: params.nodeType,
      level: params.level,
      message: params.message,
      errorDetails: params.errorDetails,
      category: params.category,
    };

    this.entries.push(entry);
    const snapshot = this.getEntries();
    for (const listener of this.listeners) {
      listener(entry, snapshot);
    }
    return entry;
  }

  info(
    message: string,
    meta?: { nodeId?: string; nodeName?: string; nodeType?: string; category?: ExecutionLogEntry['category'] }
  ) {
    return this.append({ level: 'info', message, ...meta });
  }

  success(
    message: string,
    meta?: { nodeId?: string; nodeName?: string; nodeType?: string; category?: ExecutionLogEntry['category'] }
  ) {
    return this.append({ level: 'success', message, ...meta });
  }

  warning(
    message: string,
    meta?: { nodeId?: string; nodeName?: string; nodeType?: string; category?: ExecutionLogEntry['category'] }
  ) {
    return this.append({ level: 'warning', message, ...meta });
  }

  error(
    message: string,
    meta?: {
      nodeId?: string;
      nodeName?: string;
      nodeType?: string;
      errorDetails?: string;
      category?: ExecutionLogEntry['category'];
    }
  ) {
    return this.append({ level: 'error', message, ...meta });
  }

  getEntries(): ExecutionLogEntry[] {
    return [...this.entries];
  }

  subscribe(listener: (entry: ExecutionLogEntry, all: ExecutionLogEntry[]) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
