/**
 * QuickFlow - Workflow Data Model & Schema Definitions
 * Versioned schema for node-based automation workflows
 */

export const SCHEMA_VERSION = '1.0.0';

export type BrowserTarget = 'chrome' | 'firefox' | 'universal';

export type NodeCategory =
  | 'trigger'
  | 'browser'
  | 'actions'
  | 'data'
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
}

export interface NewTabConfig {
  url: string;
  active: boolean;
  inBackground: boolean;
}

export interface NavigateConfig {
  url: string;
  waitForLoad: boolean;
  timeoutMs: number;
}

export interface WaitConfig {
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
  variableName: string;
  operator: 'equals' | 'not_equals' | 'contains' | 'not_contains' | 'greater_than' | 'less_than' | 'exists';
  compareValue: string;
}

export interface LoopConfig {
  loopType: 'count' | 'elements' | 'while';
  count?: number;
  elementsSelector?: string;
  maxIterations: number;
  itemVariableName?: string;
}

export interface EndConfig {
  status: 'success' | 'warning' | 'error';
  completionMessage: string;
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
  createdAt: number;
  updatedAt: number;
  metadata: WorkflowMetadata;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export interface WorkflowValidationError {
  code:
    | 'MISSING_WORKFLOW_NAME'
    | 'MISSING_NODE_ID'
    | 'DUPLICATE_NODE_ID'
    | 'INVALID_EDGE_SOURCE'
    | 'INVALID_EDGE_TARGET'
    | 'UNSUPPORTED_NODE_TYPE'
    | 'NO_TRIGGER_NODE'
    | 'MULTIPLE_TRIGGER_NODES'
    | 'DISCONNECTED_NODE'
    | 'INVALID_NODE_CONFIG';
  message: string;
  nodeId?: string;
  edgeId?: string;
  severity: 'error' | 'warning';
}

export interface WorkflowValidationResult {
  isValid: boolean;
  errors: WorkflowValidationError[];
  warnings: WorkflowValidationError[];
}
