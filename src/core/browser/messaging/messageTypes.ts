import {
  BrowserInfo,
  ExtensionStatus,
  NormalizedTab,
  PermissionRequest,
  PermissionStatusSummary,
} from '../types';
import { Workflow } from '../../workflow/schema';
import {
  ExecutionErrorCode,
  ExecutionSnapshot,
  ExecutionStatus,
} from '../../execution/types';

export type QuickFlowMessageType =
  | 'GET_EXTENSION_STATUS'
  | 'GET_BROWSER_INFO'
  | 'GET_WORKFLOWS'
  | 'OPEN_EDITOR'
  | 'OPEN_WORKFLOW'
  | 'GET_ACTIVE_TAB'
  | 'GET_TAB_INFORMATION'
  | 'PERMISSION_STATUS'
  | 'REQUEST_PERMISSIONS'
  | 'CONTENT_PING'
  | 'CONTENT_PAGE_METADATA'
  // Phase 5 & 6 Execution & Content Script Automation Messages
  | 'START_WORKFLOW_EXECUTION'
  | 'STOP_WORKFLOW_EXECUTION'
  | 'GET_EXECUTION_STATE'
  | 'CLEAR_EXECUTION_LOGS'
  | 'EXECUTION_STATE_UPDATED'
  | 'EXECUTE_CLICK'
  | 'EXECUTE_TYPE'
  | 'EXECUTE_GET_TEXT'
  | 'EXECUTE_GET_ATTRIBUTE'
  | 'EXECUTE_GET_INPUT_VALUE'
  | 'EXECUTE_GET_ELEMENT_COUNT'
  | 'EXECUTE_GET_ELEMENTS_DATA'
  | 'WAIT_FOR_ELEMENT';

export interface ExecuteClickPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  clickType?: 'single' | 'double' | 'right';
  waitForElement?: boolean;
  timeoutMs?: number;
  delayBeforeMs?: number;
}

export interface ExecuteTypePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  text: string;
  clearExisting?: boolean;
  typingDelayMs?: number;
  waitForElement?: boolean;
  timeoutMs?: number;
}

export interface ExecuteGetTextPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  extractAttribute?: string;
  trimWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
}

export interface ExecuteGetAttributePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  attributeName: string;
  trimWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
}

export interface ExecuteGetInputValuePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  trimWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
}

export interface ExecuteGetElementCountPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
}

export interface ExecuteGetElementsDataPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  maxItems?: number;
}

export interface WaitForElementPayload {
  selector: string;
  timeoutMs?: number;
}

export interface MessagePayloadMap {
  GET_EXTENSION_STATUS: undefined;
  GET_BROWSER_INFO: undefined;
  GET_WORKFLOWS: { limit?: number } | undefined;
  OPEN_EDITOR: { view?: 'canvas' | 'workflows' | 'settings' | 'logs' | 'running' } | undefined;
  OPEN_WORKFLOW: { workflowId: string };
  GET_ACTIVE_TAB: undefined;
  GET_TAB_INFORMATION: { tabId: number };
  PERMISSION_STATUS: undefined;
  REQUEST_PERMISSIONS: PermissionRequest;
  CONTENT_PING: { tabId?: number } | undefined;
  CONTENT_PAGE_METADATA: undefined;
  START_WORKFLOW_EXECUTION: { workflow: Workflow };
  STOP_WORKFLOW_EXECUTION: { executionId?: string; workflowId?: string } | undefined;
  GET_EXECUTION_STATE: { executionId?: string } | undefined;
  CLEAR_EXECUTION_LOGS: undefined;
  EXECUTION_STATE_UPDATED: { snapshot: ExecutionSnapshot };
  EXECUTE_CLICK: ExecuteClickPayload;
  EXECUTE_TYPE: ExecuteTypePayload;
  EXECUTE_GET_TEXT: ExecuteGetTextPayload;
  EXECUTE_GET_ATTRIBUTE: ExecuteGetAttributePayload;
  EXECUTE_GET_INPUT_VALUE: ExecuteGetInputValuePayload;
  EXECUTE_GET_ELEMENT_COUNT: ExecuteGetElementCountPayload;
  EXECUTE_GET_ELEMENTS_DATA: ExecuteGetElementsDataPayload;
  WAIT_FOR_ELEMENT: WaitForElementPayload;
}

export interface WorkflowSummaryItem {
  id: string;
  name: string;
  description: string;
  nodeCount: number;
  updatedAt: number;
  targetBrowser: string;
}

export interface ElementDescriptorItem {
  index: number;
  tagName: string;
  text: string;
  value?: string;
  href?: string;
}

export interface AutomationDomResultData {
  action:
    | 'click'
    | 'type'
    | 'get_text'
    | 'get_attribute'
    | 'get_input_value'
    | 'get_element_count'
    | 'get_elements_data'
    | 'wait_for_element';
  selector: string;
  tagName?: string;
  textPreview?: string;
  value?: string;
  checked?: boolean;
  attributeName?: string;
  count?: number;
  items?: ElementDescriptorItem[];
  length?: number;
  found?: boolean;
}

export interface MessageResponseMap {
  GET_EXTENSION_STATUS: ExtensionStatus;
  GET_BROWSER_INFO: BrowserInfo;
  GET_WORKFLOWS: {
    workflows: WorkflowSummaryItem[];
    fullWorkflows: Workflow[];
    totalCount: number;
  };
  OPEN_EDITOR: { opened: boolean; tabId: number | null; url: string };
  OPEN_WORKFLOW: { opened: boolean; tabId: number | null; workflowId: string };
  GET_ACTIVE_TAB: { tab: NormalizedTab | null };
  GET_TAB_INFORMATION: { tab: NormalizedTab };
  PERMISSION_STATUS: PermissionStatusSummary;
  REQUEST_PERMISSIONS: { granted: boolean; status: PermissionStatusSummary };
  CONTENT_PING: {
    alive: boolean;
    readyState: string;
    url: string;
    restricted: boolean;
    phase: number;
  };
  CONTENT_PAGE_METADATA: {
    title: string;
    url: string;
    readyState: string;
    frameCount: number;
  };
  START_WORKFLOW_EXECUTION: {
    accepted: boolean;
    executionId: string;
    status: ExecutionStatus;
    snapshot: ExecutionSnapshot;
  };
  STOP_WORKFLOW_EXECUTION: {
    stopped: boolean;
    status: ExecutionStatus;
  };
  GET_EXECUTION_STATE: {
    snapshot: ExecutionSnapshot | null;
  };
  CLEAR_EXECUTION_LOGS: {
    cleared: boolean;
  };
  EXECUTION_STATE_UPDATED: {
    received: boolean;
  };
  EXECUTE_CLICK: AutomationDomResultData;
  EXECUTE_TYPE: AutomationDomResultData;
  EXECUTE_GET_TEXT: AutomationDomResultData;
  EXECUTE_GET_ATTRIBUTE: AutomationDomResultData;
  EXECUTE_GET_INPUT_VALUE: AutomationDomResultData;
  EXECUTE_GET_ELEMENT_COUNT: AutomationDomResultData;
  EXECUTE_GET_ELEMENTS_DATA: AutomationDomResultData;
  WAIT_FOR_ELEMENT: AutomationDomResultData;
}

export interface QuickFlowMessageEnvelope<K extends QuickFlowMessageType = QuickFlowMessageType> {
  channel: 'quickflow';
  version: 1;
  type: K;
  payload?: MessagePayloadMap[K];
  requestId?: string;
  timestamp: number;
}

export interface QuickFlowSuccessResponse<T> {
  ok: true;
  data: T;
  requestId?: string;
}

export interface QuickFlowErrorResponse {
  ok: false;
  error: {
    code: ExecutionErrorCode | string;
    message: string;
    details?: string;
  };
  requestId?: string;
}

export type QuickFlowResponse<T> = QuickFlowSuccessResponse<T> | QuickFlowErrorResponse;
