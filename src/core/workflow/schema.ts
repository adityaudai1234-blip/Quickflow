/**
 * QuickFlow - Workflow Data Model & Schema Definitions
 * Versioned schema for node-based automation workflows (Phases 1–6)
 */

export type BrowserTarget = 'chrome' | 'firefox' | 'universal';

/**
 * Phase 2 4-category taxonomy with backward compatibility aliases
 */
export type NodeCategory =
  | 'flow'
  | 'browser'
  | 'data'
  | 'data_extraction'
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
  | 'get_attribute'
  | 'get_input_value'
  | 'get_element_count'
  | 'extract_text'
  | 'extract_multiple'
  | 'extract_link'
  | 'extract_image_url'
  | 'extract_attribute'
  | 'extract_element_info'
  | 'set_variable'
  | 'condition'
  | 'loop'
  | 'break'
  | 'continue'
  | 'end';

export interface WorkflowPosition {
  x: number;
  y: number;
}

export type VariableType = 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null';

export interface VariableDefinition {
  name: string;
  type: VariableType;
  value: unknown;
  description?: string;
  sensitive?: boolean;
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
  timeoutMs?: number;
}

export interface GetAttributeConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  attributeName: string;
  variableName: string;
  trimWhitespace?: boolean;
  timeoutMs?: number;
}

export interface GetInputValueConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  variableName: string;
  trimWhitespace?: boolean;
  timeoutMs?: number;
}

export interface GetElementCountConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  variableName: string;
  timeoutMs?: number;
}

export interface ExtractTextConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  mode: 'textContent' | 'innerText';
  variableName: string;
  trimWhitespace: boolean;
  normalizeWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractMultipleConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  mode: 'textContent' | 'innerText';
  maxElements: number;
  variableName: string;
  trimWhitespace: boolean;
  normalizeWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractLinkConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  includeText: boolean;
  includeUrl: boolean;
  includeHref: boolean;
  trimWhitespace?: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractImageUrlConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  includeSrc: boolean;
  includeRawSrc: boolean;
  includeAlt: boolean;
  includeTitle: boolean;
  lazyAttribute: string;
  multiple: boolean;
  maxElements: number;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractAttributeConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  attributeName: string;
  variableName: string;
  multiple: boolean;
  maxElements: number;
  trimWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractElementInfoConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  includeTagName: boolean;
  includeText: boolean;
  includeId: boolean;
  includeClasses: boolean;
  includeAttributes: boolean;
  attributeNames: string[] | string;
  includeUrl: boolean;
  trimWhitespace?: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface SetVariableConfig {
  variableName: string;
  variableType: VariableType;
  valueSource: 'literal' | 'variable' | 'action_result' | 'expression';
  value: string;
  sensitive?: boolean;
}

export type ConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'greater_than'
  | 'less_than'
  | 'greater_than_or_equal'
  | 'less_than_or_equal'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'matches_regex'
  | 'is_true'
  | 'is_false'
  | 'exists'
  | 'not_exists'
  | 'is_empty'
  | 'is_not_empty'
  | 'contains_item'
  | 'not_contains_item'
  | 'length_equals'
  | 'length_greater_than'
  | 'length_less_than';

export interface ConditionRule {
  id: string;
  leftOperand: string;
  operandType?: 'auto' | 'string' | 'number' | 'boolean' | 'array';
  operator: ConditionOperator;
  rightOperand?: string;
  rightValueType?: 'auto' | 'string' | 'number' | 'boolean';
}

export interface ConditionGroup {
  id: string;
  logicOperator: 'AND' | 'OR';
  rules: ConditionRule[];
}

export interface ConditionConfig {
  variableName: string; // Left operand (legacy / simple mode)
  operator: ConditionOperator;
  compareValue: string; // Right operand (legacy / simple mode)
  conditionMode?: 'simple' | 'group' | 'expression';
  operandType?: 'auto' | 'string' | 'number' | 'boolean' | 'array';
  rightValueType?: 'auto' | 'string' | 'number' | 'boolean';
  logicOperator?: 'AND' | 'OR';
  conditions?: ConditionRule[];
  groups?: ConditionGroup[];
  groupLogicOperator?: 'AND' | 'OR';
  expression?: string;
}

export interface LoopConfig {
  loopType: 'count' | 'elements' | 'while' | 'for_each';
  count?: number | string;
  elementsSelector?: string;
  arrayVariableName?: string;
  whileCondition?: string;
  whileLogicOperator?: 'AND' | 'OR';
  whileRules?: ConditionRule[];
  maxIterations: number;
  itemVariableName?: string;
  indexVariableName?: string;
}

export interface BreakConfig {
  reason?: string;
}

export interface ContinueConfig {
  reason?: string;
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
  | { type: 'get_attribute'; data: GetAttributeConfig }
  | { type: 'get_input_value'; data: GetInputValueConfig }
  | { type: 'get_element_count'; data: GetElementCountConfig }
  | { type: 'extract_text'; data: ExtractTextConfig }
  | { type: 'extract_multiple'; data: ExtractMultipleConfig }
  | { type: 'extract_link'; data: ExtractLinkConfig }
  | { type: 'extract_image_url'; data: ExtractImageUrlConfig }
  | { type: 'extract_attribute'; data: ExtractAttributeConfig }
  | { type: 'extract_element_info'; data: ExtractElementInfoConfig }
  | { type: 'set_variable'; data: SetVariableConfig }
  | { type: 'condition'; data: ConditionConfig }
  | { type: 'loop'; data: LoopConfig }
  | { type: 'break'; data: BreakConfig }
  | { type: 'continue'; data: ContinueConfig }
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
    edgeType?:
      | 'normal'
      | 'condition_true'
      | 'condition_false'
      | 'loop_body'
      | 'loop_complete'
      | 'loop_exit';
  };
}

export const SCHEMA_VERSION = '1.1.0';
export const SUPPORTED_SCHEMA_VERSIONS = ['1.0.0', '1.1.0', '1.2.0'] as const;

export interface WorkflowFolder {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowTag {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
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
  isFavorite?: boolean;
  executionCount?: number;
  lastExecutedAt?: number;
  lastExecutionStatus?: 'completed' | 'failed' | 'cancelled';
  variables?: VariableDefinition[];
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
    | 'UNCONNECTED_CONDITION_BRANCH'
    | 'UNCONNECTED_LOOP_BRANCH'
    | 'INVALID_VARIABLE_NAME'
    | 'INVALID_VARIABLE_REFERENCE'
    | 'INVALID_CONDITION_CONFIG'
    | 'BREAK_OUTSIDE_LOOP'
    | 'CONTINUE_OUTSIDE_LOOP'
    | 'UNSUPPORTED_NESTED_LOOP';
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
