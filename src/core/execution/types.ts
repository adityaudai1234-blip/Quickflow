import { NodeType, VariableType, Workflow, WorkflowNode } from '../workflow/schema';
import type { VariableManager } from './variables/VariableManager';

export type ExecutionStatus =
  | 'idle'
  | 'validating'
  | 'starting'
  | 'running'
  | 'paused'
  | 'waiting'
  | 'completed'
  | 'failed'
  | 'cancelling'
  | 'cancelled';

export type NodeExecutionState = 'pending' | 'running' | 'completed' | 'failed' | 'skipped';

export type ExecutionLogLevel = 'debug' | 'info' | 'success' | 'warning' | 'error';

export type ExecutionLogCategory =
  | 'workflow'
  | 'node'
  | 'browser'
  | 'navigation'
  | 'pagination'
  | 'transformation'
  | 'export'
  | 'download'
  | 'file_reading'
  | 'advanced_file_management'
  | 'variable'
  | 'condition'
  | 'loop'
  | 'debugger'
  | 'recovery'
  | 'permission'
  | 'system'
  | 'execution'
  | 'control';

export type DebugExecutionMode = 'normal' | 'debug' | 'step_over' | 'step_into' | 'step_out';

export type RetrySafetyTier = 'safe' | 'conditional' | 'unsafe';

export interface RetrySafetyAssessment {
  tier: RetrySafetyTier;
  canRetry: boolean;
  requiresConfirmation: boolean;
  reason: string;
  warning?: string;
}

export interface NodeBreakpoint {
  nodeId: string;
  enabled: boolean;
  createdAt: number;
  label?: string;
}

export interface VariableHistoryEntry {
  id: string;
  variableName: string;
  action: 'created' | 'updated';
  previousValue: unknown;
  newValue: unknown;
  sensitive?: boolean;
  nodeId?: string;
  nodeName?: string;
  timestamp: number;
}

export interface NodeExecutionRecord {
  nodeId: string;
  nodeName: string;
  nodeType: NodeType | string;
  status: NodeExecutionState;
  stepIndex: number;
  startedAt: number | null;
  completedAt: number | null;
  durationMs: number | null;
  inputs?: Record<string, unknown>;
  outputs?: Record<string, unknown>;
  error?: ExecutionError;
  retrySafety?: RetrySafetyAssessment;
  retryAttempts?: number;
  branchDecision?: BranchDecision;
  loopIteration?: number;
}

export type TimelineEventType =
  | 'workflow_started'
  | 'node_started'
  | 'node_completed'
  | 'node_failed'
  | 'node_skipped'
  | 'paused'
  | 'resumed'
  | 'breakpoint_hit'
  | 'step_executed'
  | 'branch_evaluated'
  | 'loop_iteration'
  | 'retry_attempted'
  | 'workflow_completed'
  | 'workflow_failed'
  | 'workflow_cancelled';

export interface TimelineEvent {
  id: string;
  timestamp: number;
  type: TimelineEventType;
  nodeId?: string;
  nodeName?: string;
  nodeType?: NodeType | string;
  stepIndex?: number;
  durationMs?: number;
  summary: string;
  details?: Record<string, unknown>;
}

export type PauseReason =
  | 'breakpoint'
  | 'user_pause'
  | 'step_over'
  | 'step_into'
  | 'step_out'
  | 'single_node';

export interface DebugExecutionState {
  mode: DebugExecutionMode;
  paused: boolean;
  pauseReason?: PauseReason;
  currentNodeId: string | null;
  previousNodeId: string | null;
  nextNodeId: string | null;
  skipBreakpointsOnce: boolean;
  breakpointsHitCount: number;
  stepCount: number;
}

export interface RetentionSettings {
  maxLogsPerExecution: number;
  maxHistoryRecords: number;
  maxSnapshots: number;
}

export const DEFAULT_RETENTION_SETTINGS: RetentionSettings = {
  maxLogsPerExecution: 1000,
  maxHistoryRecords: 50,
  maxSnapshots: 10,
};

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
  | 'CONTINUE_OUTSIDE_LOOP'
  // Phase 7 Recovery & Debug safety codes
  | 'RECOVERY_UNSAFE'
  | 'RETRY_BLOCKED'
  // Phase 11 Data Extraction error codes
  | 'INVALID_ATTRIBUTE'
  // Phase 12 Structured Data & Table Extraction error codes
  | 'TABLE_NOT_FOUND'
  | 'INVALID_JSON_LD'
  | 'JSON_PATH_NOT_FOUND'
  | 'OUTPUT_LIMIT_EXCEEDED'
  | 'INVALID_STRUCTURE'
  // Phase 13 Pagination & Multi-Page Extraction error codes
  | 'NEXT_BUTTON_NOT_FOUND'
  | 'NEXT_BUTTON_DISABLED'
  | 'NEXT_URL_MISSING'
  | 'REPEATED_URL_DETECTED'
  | 'PAGE_CHANGE_TIMEOUT'
  | 'NO_NEW_CONTENT'
  | 'MAX_PAGES_REACHED'
  | 'MAX_RECORDS_REACHED'
  | 'AMBIGUOUS_RECOVERY_STATE'
  // Phase 14 Data Transformation & Export error codes
  | 'INVALID_INPUT_TYPE'
  | 'INVALID_REGEX'
  | 'INVALID_DATE'
  | 'INVALID_NUMBER'
  | 'UNSUPPORTED_CONVERSION'
  | 'DUPLICATE_OUTPUT_FIELD'
  | 'INVALID_FIELD_MAPPING'
  | 'CSV_GENERATION_ERROR'
  | 'JSON_SERIALIZATION_ERROR'
  | 'CIRCULAR_REFERENCE'
  | 'INVALID_FILENAME'
  | 'DATA_CONFLICT'
  // Phase 15 File Operations & Downloads error codes
  | 'DOWNLOAD_FAILED'
  | 'DOWNLOAD_CANCELLED'
  | 'DOWNLOAD_INTERRUPTED'
  | 'DOWNLOAD_TIMEOUT'
  | 'FILE_SIZE_LIMIT_EXCEEDED'
  | 'UNSUPPORTED_URL_SCHEME'
  // Phase 16 File Reading & Processing error codes
  | 'MISSING_FILE'
  | 'FILE_REFERENCE_EXPIRED'
  | 'FILE_SELECTION_CANCELLED'
  | 'FILE_SELECTION_REQUIRED'
  | 'FILE_READ_FAILED'
  | 'INVALID_ENCODING'
  | 'CSV_PARSE_ERROR'
  | 'JSON_PARSE_ERROR'
  | 'JSON_DEPTH_EXCEEDED'
  | 'VALIDATION_FAILED'
  | 'CONCURRENCY_LIMIT_EXCEEDED'
  // Phase 17 Advanced File Management error codes
  | 'UNSUPPORTED_OPERATION'
  | 'FILE_CONFLICT'
  | 'INVALID_TEMPLATE'
  | 'CONFIRMATION_REQUIRED'
  | 'CONFIRMATION_CANCELLED'
  | 'NOT_FOUND'
  | 'BATCH_PARTIAL_FAILURE';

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

export type PaginationStopReason =
  | 'active'
  | 'no_next_page'
  | 'next_disabled'
  | 'max_pages_reached'
  | 'max_records_reached'
  | 'max_duration_reached'
  | 'repeated_url'
  | 'no_new_content'
  | 'stop_selector_matched'
  | 'break_signal'
  | 'cancelled'
  | 'completed';

export type PaginationCheckpointPhase =
  | 'idle'
  | 'navigating_next'
  | 'page_completed';

export interface PaginationState {
  loopNodeId?: string;
  currentPage: number;
  processedPages: number;
  extractedRecords: number;
  navigationAttempts: number;
  visitedUrls: string[];
  completedPages: number[];
  lastCheckpointPhase: PaginationCheckpointPhase;
  lastCompletedPageUrl?: string;
  stopReason: PaginationStopReason;
  isRunning: boolean;
  method?: 'next_button' | 'next_url' | 'url_pattern' | 'infinite_scroll';
  duplicatesRemoved?: number;
}

export interface GeneratedFileData {
  filename: string;
  mimeType: string;
  content: string;
  encoding: string;
  size: number;
  format: 'csv' | 'json' | 'txt';
}

export interface LoopFrame {
  loopNodeId: string;
  loopLabel: string;
  loopType: 'count' | 'elements' | 'while' | 'for_each' | 'pagination';
  currentIteration: number; // 1-based while executing body
  maxIterations: number;
  totalItems?: number;
  items?: unknown[];
  itemVariableName?: string;
  indexVariableName?: string;
  pageVariableName?: string;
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
  category?: ExecutionLogCategory;
  metadata?: Record<string, unknown>;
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
  nodeRecords: Record<string, NodeExecutionRecord>;
  variableHistory: VariableHistoryEntry[];
  recentlyChangedVariables: string[];
  timelineEvents: TimelineEvent[];
  debugState?: DebugExecutionState;
  paginationState?: PaginationState;
  generatedFiles?: Record<string, GeneratedFileData>;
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
  nodeRecords?: Record<string, NodeExecutionRecord>;
  variableHistory?: VariableHistoryEntry[];
  recentlyChangedVariables?: string[];
  timelineEvents?: TimelineEvent[];
  debugState?: DebugExecutionState;
  paginationState?: PaginationState;
  generatedFiles?: Record<string, GeneratedFileData>;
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

export const SNAPSHOT_SCHEMA_VERSION = '1.0.0';

export interface VersionedExecutionSnapshot {
  schemaVersion: string;
  snapshotId: string;
  executionId: string;
  workflowId: string;
  workflowName: string;
  workflowUpdatedAt: number;
  nodeCount: number;
  savedAt: number;
  status: ExecutionStatus;
  currentNodeId: string | null;
  nextNodeId: string | null;
  lastCompletedNodeId: string | null;
  completedNodeIds: string[];
  currentTabId: number | null;
  createdTabIds: number[];
  startedAt: number;
  currentStepIndex: number;
  totalExecutableNodes: number;
  variables: Record<string, unknown>;
  variableEntries: Record<string, VariableEntry>;
  loopStack: LoopFrame[];
  branchDecisions: Record<string, BranchDecision>;
  executedEdgeIds: string[];
  skippedEdgeIds: string[];
  nodeStates: Record<string, NodeExecutionState>;
  nodeRecords: Record<string, NodeExecutionRecord>;
  paginationState?: PaginationState;
  pendingAmbiguousAction: boolean;
  pendingActionReason?: string;
}

export interface RecoveryDetectionResult {
  hasInterruptedRun: boolean;
  snapshot: VersionedExecutionSnapshot | null;
  canResumeSafely: boolean;
  reason: string;
  workflowExists: boolean;
  workflowModified: boolean;
  tabExists: boolean | null;
  hasAmbiguousAction: boolean;
  recommendedAction: 'resume' | 'restart' | 'report_only' | 'discard';
}

export interface ExecutionHistoryRecord {
  executionId: string;
  workflowId: string;
  workflowName: string;
  workflowVersion: string;
  startedAt: number;
  completedAt: number;
  durationMs: number;
  status: 'completed' | 'failed' | 'cancelled';
  totalSteps: number;
  completedSteps: number;
  failedSteps: number;
  skippedSteps: number;
  errorSummary?: string;
  error?: ExecutionError | null;
  retryOfExecutionId?: string;
  nodeRecords: Record<string, NodeExecutionRecord>;
  timelineEvents: TimelineEvent[];
  branchDecisions: Record<string, BranchDecision>;
  variableSummary: Record<string, VariableEntry>;
  variableHistory: VariableHistoryEntry[];
  logs: ExecutionLogEntry[];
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
    category?: ExecutionLogEntry['category'],
    metadata?: Record<string, unknown>
  ) => void;
  setStatus: (status: ExecutionStatus) => void;
}

export type NodeExecutorFn = (
  ctx: NodeExecutorContext
) => Promise<NodeActionResult>;
