import {
  BrowserInfo,
  ExtensionStatus,
  NormalizedTab,
  PermissionRequest,
  PermissionStatusSummary,
} from '../types';
import { Workflow } from '../../workflow/schema';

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
  | 'CONTENT_PAGE_METADATA';

export interface MessagePayloadMap {
  GET_EXTENSION_STATUS: undefined;
  GET_BROWSER_INFO: undefined;
  GET_WORKFLOWS: { limit?: number } | undefined;
  OPEN_EDITOR: { view?: 'canvas' | 'workflows' | 'settings' | 'logs' } | undefined;
  OPEN_WORKFLOW: { workflowId: string };
  GET_ACTIVE_TAB: undefined;
  GET_TAB_INFORMATION: { tabId: number };
  PERMISSION_STATUS: undefined;
  REQUEST_PERMISSIONS: PermissionRequest;
  CONTENT_PING: { tabId?: number } | undefined;
  CONTENT_PAGE_METADATA: undefined;
}

export interface WorkflowSummaryItem {
  id: string;
  name: string;
  description: string;
  nodeCount: number;
  updatedAt: number;
  targetBrowser: string;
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
    code: string;
    message: string;
  };
  requestId?: string;
}

export type QuickFlowResponse<T> = QuickFlowSuccessResponse<T> | QuickFlowErrorResponse;
