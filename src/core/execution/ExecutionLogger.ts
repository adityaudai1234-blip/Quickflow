import {
  DEFAULT_RETENTION_SETTINGS,
  ExecutionLogCategory,
  ExecutionLogEntry,
  ExecutionLogLevel,
} from './types';

const SENSITIVE_SELECTOR_PATTERN = /(password|passwd|pwd|secret|token|pin|cvv|ssn|credit|card)/i;
const SENSITIVE_KEY_PATTERN = /(password|passwd|pwd|secret|token|apikey|api_key|auth|credential|cvv|ssn)/i;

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
 * Scrubs potentially sensitive keys from structured metadata or inspector snapshots.
 */
export function sanitizeStructuredRecord(
  record?: Record<string, unknown>,
  sensitiveVariableNames?: Set<string>
): Record<string, unknown> | undefined {
  if (!record || typeof record !== 'object') return undefined;
  const cleaned: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(record)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;

    if (
      SENSITIVE_KEY_PATTERN.test(key) ||
      sensitiveVariableNames?.has(key)
    ) {
      cleaned[key] = '[REDACTED]';
      continue;
    }

    if (value && typeof value === 'object' && !Array.isArray(value)) {
      cleaned[key] = sanitizeStructuredRecord(
        value as Record<string, unknown>,
        sensitiveVariableNames
      );
    } else if (typeof value === 'string' && value.length > 500) {
      cleaned[key] = `${value.slice(0, 497)}...`;
    } else {
      cleaned[key] = value;
    }
  }

  return cleaned;
}

export interface LogAppendMeta {
  nodeId?: string;
  nodeName?: string;
  nodeType?: string;
  errorDetails?: string;
  category?: ExecutionLogCategory;
  metadata?: Record<string, unknown>;
}

/**
 * Isolated structured execution logger per workflow execution run.
 */
export class ExecutionLogger {
  private entries: ExecutionLogEntry[] = [];
  private maxEntries: number;
  private readonly listeners = new Set<
    (entry: ExecutionLogEntry, all: ExecutionLogEntry[]) => void
  >();

  constructor(
    private readonly executionId: string,
    private readonly workflowId: string,
    initialEntries: ExecutionLogEntry[] = [],
    maxEntries = DEFAULT_RETENTION_SETTINGS.maxLogsPerExecution
  ) {
    this.maxEntries = Math.max(50, maxEntries);
    this.entries = initialEntries.slice(-this.maxEntries);
  }

  setMaxEntries(limit: number): void {
    this.maxEntries = Math.max(50, limit);
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }
  }

  append(params: {
    level: ExecutionLogLevel;
    message: string;
    nodeId?: string;
    nodeName?: string;
    nodeType?: string;
    errorDetails?: string;
    category?: ExecutionLogCategory;
    metadata?: Record<string, unknown>;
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
      category: params.category || 'execution',
      metadata: sanitizeStructuredRecord(params.metadata),
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries = this.entries.slice(-this.maxEntries);
    }

    const snapshot = this.getEntries();
    for (const listener of this.listeners) {
      listener(entry, snapshot);
    }
    return entry;
  }

  debug(message: string, meta?: LogAppendMeta) {
    return this.append({ level: 'debug', message, ...meta });
  }

  info(message: string, meta?: LogAppendMeta) {
    return this.append({ level: 'info', message, ...meta });
  }

  success(message: string, meta?: LogAppendMeta) {
    return this.append({ level: 'success', message, ...meta });
  }

  warning(message: string, meta?: LogAppendMeta) {
    return this.append({ level: 'warning', message, ...meta });
  }

  error(message: string, meta?: LogAppendMeta) {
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
