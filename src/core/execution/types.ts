import { NodeType, Workflow, WorkflowNode } from '../workflow/schema';

export type ExecutionStatus =
  | 'idle'
  | 'validating'
  | 'starting'
  | 'running'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelling'
  | 'cancelled';

export type NodeExecutionState = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export type ExecutionLogLevel = 'info' | 'success' | 'warning' | 'error';

export type ExecutionErrorCode =
  | 'INVALID_WORKFLOW'
  | 'MISSING_TRIGGER'
  | 'MISSING_END'
  | 'INVALID_CONNECTION'
  | 'CYCLE_DETECTED'
  | 'UNSUPPORTED_NODE'
  | 'INVALID_URL'
  | 'INVALID_SELECTOR'
  | 'ELEMENT_NOT_FOUND'
  | 'ELEMENT_NOT_INTERACTABLE'
  | 'NAVIGATION_TIMEOUT'
  | 'TAB_CLOSED'
  | 'CONTENT_SCRIPT_UNAVAILABLE'
  | 'RESTRICTED_PAGE'
  | 'PERMISSION_DENIED'
  | 'BROWSER_API_FAILURE'
  | 'EXECUTION_CANCELLED'
  | 'EXECUTION_ALREADY_RUNNING'
  | 'EXECUTION_FAILED';

export interface ExecutionError {
  code: ExecutionErrorCode;
  message: string;
  nodeId?: string;
  executionId: string;
  recoverable: boolean;
  details?: string;
}

export interface ExecutionLogEntry {
  id: string;
  timestamp: number;
  executionId: string;
  workflowId: string;
  nodeId?: string;
  nodeName?: string;
  nodeType?: NodeType | string;
  level: ExecutionLogLevel;
  message: string;
  errorDetails?: string;
}

export interface NodeActionResult {
  ok: boolean;
  summary: string;
  data?: Record<string, unknown>;
  error?: {
    code: ExecutionErrorCode;
    message: string;
    recoverable: boolean;
    details?: string;
  };
}

export interface ExecutionContext {
  workflowId: string;
  workflowName: string;
  executionId: string;
  status: ExecutionStatus;
  currentNodeId: string | null;
  currentTabId: number | null;
  createdTabIds: number[];
  startedAt: number;
  completedAt: number | null;
  /** Reserved placeholder for Phase 6 variables; Phase 5 only records basic extracted preview if needed */
  variables: Record<string, unknown>;
  cancellationRequested: boolean;
  error: ExecutionError | null;
  logs: ExecutionLogEntry[];
  nodeStates: Record<string, NodeExecutionState>;
  nodeResults: Record<string, NodeActionResult>;
  currentStepIndex: number;
  totalExecutableNodes: number;
}

export interface ExecutionSnapshot {
  workflowId: string;
  workflowName: string;
  executionId: string;
  status: ExecutionStatus;
  currentNodeId: string | null;
  currentNodeName: string | null;
  currentTabId: number | null;
  createdTabIds: number[];
  startedAt: number;
  completedAt: number | null;
  error: ExecutionError | null;
  logs: ExecutionLogEntry[];
  nodeStates: Record<string, NodeExecutionState>;
  nodeResults: Record<string, NodeActionResult>;
  currentStepIndex: number;
  totalExecutableNodes: number;
  lastUpdatedAt: number;
}

export interface ExecutionCheckpoint {
  executionId: string;
  workflowId: string;
  workflowName: string;
  status: ExecutionStatus;
  currentNodeId: string | null;
  lastCompletedNodeId: string | null;
  completedNodeIds: string[];
  currentTabId: number | null;
  createdTabIds: number[];
  startedAt: number;
  updatedAt: number;
}

export interface ExecutionPathResult {
  valid: boolean;
  orderedNodes: WorkflowNode[];
  errors: ExecutionError[];
}

export interface NodeExecutorContext {
  workflow: Workflow;
  node: WorkflowNode;
  context: ExecutionContext;
  signal: AbortSignal;
  log: (level: ExecutionLogLevel, message: string, errorDetails?: string) => void;
  setStatus: (status: ExecutionStatus) => void;
}

export type NodeExecutorFn = (
  ctx: NodeExecutorContext
) => Promise<NodeActionResult>;
