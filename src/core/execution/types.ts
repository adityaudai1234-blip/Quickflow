import { NodeType, VariableType, Workflow, WorkflowNode } from '../workflow/schema';
import type { VariableManager } from './variables/VariableManager';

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
  | 'EXECUTION_FAILED'
  // Phase 6 Variable, Logic, Expression & Control Flow error codes
  | 'MISSING_VARIABLE'
  | 'INVALID_VARIABLE'
  | 'INVALID_EXPRESSION'
  | 'EXECUTION_LIMIT_EXCEEDED'
  | 'BREAK_OUTSIDE_LOOP'
  | 'CONTINUE_OUTSIDE_LOOP';

export interface ExecutionLimits {
  maxExecutionSteps: number;
  maxLoopIterations: number;
  maxLoopDepth: number;
  maxDurationMs: number;
}

export const DEFAULT_EXECUTION_LIMITS: ExecutionLimits = {
  maxExecutionSteps: 500,
  maxLoopIterations: 1000,
  maxLoopDepth: 4,
  maxDurationMs: 600_000,
};

export interface VariableEntry {
  name: string;
  type: VariableType;
  value: unknown;
  sensitive?: boolean;
  updatedAt: number;
  sourceNodeId?: string;
}

export type ExecutionSignal =
  | { type: 'NEXT' }
  | { type: 'BRANCH'; branch: 'true' | 'false' }
  | { type: 'BREAK'; reason?: string }
  | { type: 'CONTINUE'; reason?: string }
  | { type: 'END' };

export interface LoopFrame {
  loopNodeId: string;
  loopLabel: string;
  loopType: 'count' | 'elements' | 'while' | 'for_each';
  currentIteration: number; // 1-based while executing body
  maxIterations: number;
  totalItems?: number;
  items?: unknown[];
  itemVariableName?: string;
  indexVariableName?: string;
  bodyStartNodeId: string | null;
  completeTargetNodeId: string | null;
  bodyNodeIds: string[];
}

export interface BranchDecision {
  nodeId: string;
  nodeLabel: string;
  result: boolean;
  selectedHandle: 'true' | 'false';
  summary: string;
  evaluatedAt: number;
}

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
  category?: 'execution' | 'browser' | 'variable' | 'condition' | 'loop' | 'control';
}

export interface NodeActionResult {
  ok: boolean;
  summary: string;
  data?: Record<string, unknown>;
  signal?: ExecutionSignal;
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
  variables: Record<string, unknown>;
  variableEntries: Record<string, VariableEntry>;
  lastActionOutput: unknown;
  loopStack: LoopFrame[];
  branchDecisions: Record<string, BranchDecision>;
  executedEdgeIds: string[];
  skippedEdgeIds: string[];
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
  variables?: Record<string, unknown>;
  variableEntries?: Record<string, VariableEntry>;
  loopStack?: LoopFrame[];
  branchDecisions?: Record<string, BranchDecision>;
  executedEdgeIds?: string[];
  skippedEdgeIds?: string[];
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
  variableManager?: VariableManager;
  signal: AbortSignal;
  log: (
    level: ExecutionLogLevel,
    message: string,
    errorDetails?: string,
    category?: ExecutionLogEntry['category']
  ) => void;
  setStatus: (status: ExecutionStatus) => void;
}

export type NodeExecutorFn = (
  ctx: NodeExecutorContext
) => Promise<NodeActionResult>;
