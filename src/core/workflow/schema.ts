/**
 * QuickFlow - Workflow Data Model & Schema Definitions
 * Versioned schema for node-based automation workflows (Phase 1, 2, & 3)
 */

export type BrowserTarget = 'chrome' | 'firefox' | 'universal';

/**
 * Phase 2 4-category taxonomy with backward compatibility aliases
 */
export type NodeCategory =
  | 'flow'
  | 'browser'
  | 'data'
  | 'logic'
  | 'trigger'
  | 'actions'
  | 'control'
  | 'terminal';

export type NodeType =
  | 'trigger'
  | 'new_tab'
  | 'navigate'
  | 'wait'
  | 'click_element'
  | 'type_text'
  | 'get_text'
  | 'condition'
  | 'loop'
  | 'end';

export interface WorkflowPosition {
  x: number;
  y: number;
}

/**
 * Node-specific configuration data payloads
 */
export interface TriggerConfig {
  triggerType: 'manual' | 'page_load' | 'shortcut' | 'interval';
  shortcutKey?: string;
  intervalMinutes?: number;
  urlMatchPattern?: string;
  description?: string;
}

export interface NewTabConfig {
  url: string;
  destinationMode?: 'foreground' | 'background';
  active: boolean;
  inBackground: boolean;
}

export interface NavigateConfig {
  url: string;
  targetTab?: 'current' | 'new';
  waitForLoad: boolean;
  timeoutMs: number;
}

export interface WaitConfig {
  duration: number;
  unit: 'ms' | 's';
  durationMs: number;
  jitterMs?: number;
  waitType: 'fixed' | 'random' | 'element_visible';
  selector?: string;
}

export interface ClickElementConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  clickType: 'single' | 'double' | 'right';
  delayBeforeMs: number;
  timeoutMs?: number;
  waitForElement: boolean;
}

export interface TypeTextConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  text: string;
  clearExisting: boolean;
  typingDelayMs: number;
}

export interface GetTextConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  variableName: string;
  extractAttribute: string; // 'innerText' or attribute name
  trimWhitespace: boolean;
}

export interface ConditionConfig {
  variableName: string; // Left operand
  operator: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'greater_than' | 'less_than' | 'exists';
  compareValue: string; // Right operand
}

export interface LoopConfig {
  loopType: 'count' | 'elements' | 'while';
  count?: number;
  elementsSelector?: string;
  whileCondition?: string;
  maxIterations: number;
  itemVariableName?: string;
}

export interface EndConfig {
  status: 'success' | 'warning' | 'error';
  completionMessage: string;
  completionLabel?: string;
  closeTab: boolean;
}

export type NodeConfiguration =
  | { type: 'trigger'; data: TriggerConfig }
  | { type: 'new_tab'; data: NewTabConfig }
  | { type: 'navigate'; data: NavigateConfig }
  | { type: 'wait'; data: WaitConfig }
  | { type: 'click_element'; data: ClickElementConfig }
  | { type: 'type_text'; data: TypeTextConfig }
  | { type: 'get_text'; data: GetTextConfig }
  | { type: 'condition'; data: ConditionConfig }
  | { type: 'loop'; data: LoopConfig }
  | { type: 'end'; data: EndConfig };

export interface WorkflowNodeData extends Record<string, unknown> {
  label: string;
  description: string;
  nodeType: NodeType;
  category: NodeCategory;
  config: Record<string, unknown>;
  isValid?: boolean;
  validationErrors?: string[];
  notes?: string;
}

export interface WorkflowNode {
  id: string;
  type: string; // React Flow custom node key, typically 'quickflowNode'
  position: WorkflowPosition;
  data: WorkflowNodeData;
  selected?: boolean;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  animated?: boolean;
  type?: string;
  selected?: boolean;
  data?: {
    edgeType?: 'normal' | 'condition_true' | 'condition_false' | 'loop_body' | 'loop_complete';
  };
}

export const SCHEMA_VERSION = '1.1.0';
export const SUPPORTED_SCHEMA_VERSIONS = ['1.0.0', '1.1.0'] as const;

export interface WorkflowFolder {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowMetadata {
  schemaVersion: string;
  targetBrowser: BrowserTarget;
  author?: string;
  tags?: string[];
  isTemplate?: boolean;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  schemaVersion: string;
  folderId?: string | null;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
  metadata: WorkflowMetadata;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport?: { x: number; y: number; zoom: number };
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface WorkflowValidationError {
  code:
    | 'MISSING_WORKFLOW_NAME'
    | 'MISSING_NODE_ID'
    | 'DUPLICATE_NODE_ID'
    | 'INVALID_EDGE_SOURCE'
    | 'INVALID_EDGE_TARGET'
    | 'SELF_CONNECTION'
    | 'DUPLICATE_EDGE'
    | 'UNSUPPORTED_NODE_TYPE'
    | 'NO_TRIGGER_NODE'
    | 'MULTIPLE_TRIGGER_NODES'
    | 'DISCONNECTED_NODE'
    | 'INVALID_NODE_CONFIG'
    | 'MISSING_REQUIRED_FIELD'
    | 'OUT_OF_RANGE_VALUE'
    | 'INVALID_URL_FORMAT'
    | 'UNCONNECTED_CONDITION_BRANCH';
  message: string;
  nodeId?: string;
  edgeId?: string;
  field?: string;
  severity: ValidationSeverity;
}

export interface WorkflowValidationResult {
  isValid: boolean;
  errors: WorkflowValidationError[];
  warnings: WorkflowValidationError[];
  info: WorkflowValidationError[];
}
