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
  // Phase 7 Debugging, Step Execution, Breakpoints, Retry, History & Recovery Messages
  | 'PAUSE_WORKFLOW_EXECUTION'
  | 'RESUME_WORKFLOW_EXECUTION'
  | 'STEP_EXECUTION'
  | 'RETRY_FAILED_NODE'
  | 'EXECUTE_SINGLE_NODE'
  | 'UPDATE_DEBUG_VARIABLE'
  | 'SYNC_BREAKPOINTS'
  | 'GET_EXECUTION_HISTORY'
  | 'DELETE_EXECUTION_HISTORY'
  | 'CLEAR_EXECUTION_HISTORY'
  | 'CHECK_EXECUTION_RECOVERY'
  | 'RESUME_INTERRUPTED_EXECUTION'
  | 'DISCARD_INTERRUPTED_EXECUTION'
  | 'UPDATE_RETENTION_SETTINGS'
  | 'EXECUTE_CLICK'
  | 'EXECUTE_TYPE'
  | 'EXECUTE_GET_TEXT'
  | 'EXECUTE_GET_ATTRIBUTE'
  | 'EXECUTE_GET_INPUT_VALUE'
  | 'EXECUTE_GET_ELEMENT_COUNT'
  | 'EXECUTE_GET_ELEMENTS_DATA'
  | 'WAIT_FOR_ELEMENT'
  // Phase 8 Productivity, Popup Quick-Run & Context Menu Messages
  | 'RUN_WORKFLOW_BY_ID'
  | 'CREATE_WORKFLOW_FROM_PAGE'
  | 'SAVE_PAGE_URL_WORKFLOW'
  // Phase 11 Data Extraction & Safe Selector Testing Messages
  | 'EXECUTE_EXTRACT_TEXT'
  | 'EXECUTE_EXTRACT_MULTIPLE'
  | 'EXECUTE_EXTRACT_LINK'
  | 'EXECUTE_EXTRACT_IMAGE_URL'
  | 'EXECUTE_EXTRACT_ATTRIBUTE'
  | 'EXECUTE_EXTRACT_ELEMENT_INFO'
  | 'TEST_EXTRACTION_SELECTOR'
  // Phase 12 Structured Data & Table Extraction Messages
  | 'EXECUTE_EXTRACT_HTML_TABLE'
  | 'EXECUTE_EXTRACT_TABLE_ROWS'
  | 'EXECUTE_EXTRACT_TABLE_COLUMNS'
  | 'EXECUTE_EXTRACT_JSON_LD'
  | 'EXECUTE_EXTRACT_MICRODATA'
  | 'EXECUTE_EXTRACT_OPEN_GRAPH'
  | 'EXECUTE_EXTRACT_META_TAGS'
  | 'EXECUTE_EXTRACT_REPEATING_RECORDS'
  | 'PREVIEW_STRUCTURED_EXTRACTION'
  // Phase 13 Pagination & Multi-Page Extraction Messages
  | 'EXECUTE_DETECT_PAGINATION'
  | 'PREVIEW_PAGINATION_DETECTION'
  | 'EXECUTE_CLICK_NEXT_PAGE'
  | 'EXECUTE_RESOLVE_NEXT_PAGE_URL'
  | 'EXECUTE_WAIT_FOR_PAGE_CHANGE'
  | 'EXECUTE_INFINITE_SCROLL_STEP'
  // Phase 15 File Operations & Download Management Messages
  | 'GET_DOWNLOADS_STATE'
  | 'CANCEL_DOWNLOAD'
  | 'RETRY_DOWNLOAD'
  | 'PAUSE_DOWNLOAD_QUEUE'
  | 'RESUME_DOWNLOAD_QUEUE'
  | 'CLEAR_DOWNLOAD_HISTORY'
  | 'DOWNLOAD_STATE_UPDATED'
  // Phase 17 Advanced File Management Messages
  | 'GET_DOWNLOAD_CAPABILITIES'
  | 'SHOW_DOWNLOAD_LOCATION'
  | 'OPEN_DOWNLOAD_ITEM'
  | 'REMOVE_DOWNLOAD_FILE';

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

export interface ExecuteExtractTextPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  mode?: 'textContent' | 'innerText';
  trimWhitespace?: boolean;
  normalizeWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractMultiplePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  mode?: 'textContent' | 'innerText';
  maxElements?: number;
  trimWhitespace?: boolean;
  normalizeWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractLinkPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  includeText?: boolean;
  includeUrl?: boolean;
  includeHref?: boolean;
  trimWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractImageUrlPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  includeSrc?: boolean;
  includeRawSrc?: boolean;
  includeAlt?: boolean;
  includeTitle?: boolean;
  lazyAttribute?: string;
  multiple?: boolean;
  maxElements?: number;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractAttributePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  attributeName: string;
  multiple?: boolean;
  maxElements?: number;
  trimWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractElementInfoPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  includeTagName?: boolean;
  includeText?: boolean;
  includeId?: boolean;
  includeClasses?: boolean;
  includeAttributes?: boolean;
  attributeNames?: string[];
  includeUrl?: boolean;
  trimWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface TestExtractionSelectorPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  tabId?: number;
}

export interface TestExtractionSelectorResult {
  found: boolean;
  selector: string;
  matchCount: number;
  tagName?: string;
  samplePreview?: string;
  url?: string;
}

export interface ExecuteExtractHtmlTablePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  hasHeaders?: boolean;
  headerRowIndex?: number;
  includeFooter?: boolean;
  outputFormat?: 'structured' | 'objects' | 'arrays';
  maxRows?: number;
  trimWhitespace?: boolean;
  normalizeWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractTableRowsPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  hasHeaders?: boolean;
  headerRowIndex?: number;
  startRow?: number;
  maxRows?: number;
  rowFormat?: 'objects' | 'arrays';
  trimWhitespace?: boolean;
  normalizeWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractTableColumnsPayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  columnNames?: string[];
  hasHeaders?: boolean;
  headerRowIndex?: number;
  maxRows?: number;
  outputMode?: 'map' | 'single_array';
  trimWhitespace?: boolean;
  normalizeWhitespace?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export interface ExecuteExtractJsonLdPayload {
  schemaType?: string;
  index?: number;
  extractAll?: boolean;
  jsonPath?: string;
  selectedFields?: string[];
  flattenGraph?: boolean;
  maxOutputBytes?: number;
  required?: boolean;
}

export interface ExecuteExtractMicrodataPayload {
  itemTypeFilter?: string;
  rootSelector?: string;
  multiple?: boolean;
  maxItems?: number;
  includeAttributes?: boolean;
  trimWhitespace?: boolean;
  required?: boolean;
}

export interface ExecuteExtractOpenGraphPayload {
  properties?: string[];
  resolveUrls?: boolean;
  stripPrefix?: boolean;
  required?: boolean;
}

export interface ExecuteExtractMetaTagsPayload {
  filterNames?: string[];
  includeStandard?: boolean;
  includeProperty?: boolean;
  includeHttpEquiv?: boolean;
  preserveMultiple?: boolean;
  required?: boolean;
}

export interface ExecuteExtractRepeatingRecordsPayload {
  containerSelector: string;
  containerSelectorType?: 'css' | 'xpath';
  fields: import('../../workflow/schema').RepeatingRecordFieldConfig[];
  maxRecords?: number;
  skipEmptyRecords?: boolean;
  waitForElement?: boolean;
  timeoutMs?: number;
  required?: boolean;
}

export type PreviewStructuredNodeType =
  | 'extract_html_table'
  | 'extract_table_rows'
  | 'extract_table_columns'
  | 'extract_json_ld'
  | 'extract_microdata'
  | 'extract_open_graph'
  | 'extract_meta_tags'
  | 'extract_repeating_records';

export interface PreviewStructuredExtractionPayload {
  nodeType: PreviewStructuredNodeType;
  config: Record<string, unknown>;
  tabId?: number;
}

export interface PreviewStructuredExtractionResult {
  found: boolean;
  nodeType: PreviewStructuredNodeType;
  summary: string;
  count: number;
  headers?: string[];
  columns?: string[];
  sampleData: unknown;
  warnings: string[];
  error?: string;
  url?: string;
}

export interface ExecuteDetectPaginationPayload {
  nextSelectorHint?: string;
  containerSelectorHint?: string;
}

export interface PreviewPaginationDetectionPayload {
  nextSelectorHint?: string;
  containerSelectorHint?: string;
  tabId?: number;
}

export interface PaginationDetectionResultData {
  hasPagination: boolean;
  hasNextPage: boolean;
  currentPage: number | null;
  nextPageUrl: string | null;
  nextButtonSelector: string | null;
  nextButtonText: string | null;
  paginationType:
    | 'next_button'
    | 'numbered_links'
    | 'load_more'
    | 'url_rel_next'
    | 'none'
    | 'unknown';
  confidence: 'high' | 'medium' | 'low';
  isNextDisabled: boolean;
  warnings: string[];
  url: string;
  totalDetectedPageLinks: number;
}

export interface ExecuteClickNextPagePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  textMatch?: string;
  waitBeforeClickMs?: number;
  waitForChange?: boolean;
  waitCondition?: import('../../workflow/schema').PageChangeConditionType;
  waitSelector?: string;
  timeoutMs?: number;
  failIfMissing?: boolean;
  failIfDisabled?: boolean;
  preventDuplicateClick?: boolean;
}

export interface ClickNextPageResultData {
  action: 'click_next_page';
  clicked: boolean;
  reason?: 'missing' | 'disabled' | 'duplicate_guard';
  selector: string;
  previousUrl: string;
  currentUrl: string;
  changed: boolean;
  durationMs: number;
}

export interface ExecuteResolveNextPageUrlPayload {
  sourceMode: 'auto_detect' | 'selector_href' | 'url_pattern';
  selector?: string;
  selectorType?: 'css' | 'xpath';
  urlPattern?: string;
  pageNumber?: number;
  visitedUrls?: string[];
  stopOnRepeatedUrl?: boolean;
  failIfMissing?: boolean;
}

export interface ResolveNextPageUrlResultData {
  action: 'resolve_next_page_url';
  found: boolean;
  nextUrl: string | null;
  currentUrl: string;
  repeated: boolean;
  reason?: string;
}

export interface ExecuteWaitForPageChangePayload {
  condition: import('../../workflow/schema').PageChangeConditionType;
  selector?: string;
  selectorType?: 'css' | 'xpath';
  previousValue?: string;
  baselineUrl?: string;
  baselineTitle?: string;
  baselineDomFingerprint?: string;
  baselineElementText?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
}

export interface WaitForPageChangeResultData {
  action: 'wait_for_page_change';
  condition: import('../../workflow/schema').PageChangeConditionType;
  changed: boolean;
  elapsedMs: number;
  url: string;
  title: string;
  details: string;
}

export interface ExecuteInfiniteScrollStepPayload {
  scrollMode?: 'bottom' | 'distance' | 'container';
  scrollDistancePx?: number;
  scrollContainerSelector?: string;
  selectorType?: 'css' | 'xpath';
  itemsSelector?: string;
  stopSelector?: string;
  waitAfterScrollMs?: number;
}

export interface InfiniteScrollStepResultData {
  action: 'infinite_scroll_step';
  scrolled: boolean;
  previousCount: number;
  newCount: number;
  addedCount: number;
  previousHeight: number;
  newHeight: number;
  newContentDetected: boolean;
  stopSelectorMatched: boolean;
}

export interface MessagePayloadMap {
  GET_EXTENSION_STATUS: undefined;
  GET_BROWSER_INFO: undefined;
  GET_WORKFLOWS: { limit?: number } | undefined;
  OPEN_EDITOR: {
    view?: 'canvas' | 'workflows' | 'templates' | 'settings' | 'logs' | 'running' | 'history' | 'downloads';
  } | undefined;
  OPEN_WORKFLOW: { workflowId: string };
  GET_ACTIVE_TAB: undefined;
  GET_TAB_INFORMATION: { tabId: number };
  PERMISSION_STATUS: undefined;
  REQUEST_PERMISSIONS: PermissionRequest;
  CONTENT_PING: { tabId?: number } | undefined;
  CONTENT_PAGE_METADATA: undefined;
  START_WORKFLOW_EXECUTION: {
    workflow: Workflow;
    mode?: 'normal' | 'debug' | 'step_over' | 'step_into' | 'step_out';
    skipBreakpointsOnce?: boolean;
    pauseOnEntry?: boolean;
  };
  STOP_WORKFLOW_EXECUTION: { executionId?: string; workflowId?: string } | undefined;
  GET_EXECUTION_STATE: { executionId?: string } | undefined;
  CLEAR_EXECUTION_LOGS: undefined;
  EXECUTION_STATE_UPDATED: { snapshot: ExecutionSnapshot };
  PAUSE_WORKFLOW_EXECUTION: undefined;
  RESUME_WORKFLOW_EXECUTION: { mode?: 'normal' | 'debug' | 'step_over' | 'step_into' | 'step_out' } | undefined;
  STEP_EXECUTION: { stepType: 'step_over' | 'step_into' | 'step_out' };
  RETRY_FAILED_NODE: {
    workflow: Workflow;
    failedSnapshot: ExecutionSnapshot;
    nodeId: string;
    confirmed?: boolean;
  };
  EXECUTE_SINGLE_NODE: {
    workflow: Workflow;
    nodeId: string;
    initialVariables?: Record<string, unknown>;
  };
  UPDATE_DEBUG_VARIABLE: {
    name: string;
    value: unknown;
  };
  SYNC_BREAKPOINTS: {
    workflowId: string;
    breakpoints: Array<{ nodeId: string; enabled: boolean; createdAt: number; label?: string }>;
  };
  GET_EXECUTION_HISTORY: undefined;
  DELETE_EXECUTION_HISTORY: { executionId: string };
  CLEAR_EXECUTION_HISTORY: { keepCount?: number } | undefined;
  CHECK_EXECUTION_RECOVERY: undefined;
  RESUME_INTERRUPTED_EXECUTION: { workflow: Workflow; executionId?: string };
  DISCARD_INTERRUPTED_EXECUTION: { executionId: string };
  UPDATE_RETENTION_SETTINGS: {
    maxLogsPerExecution?: number;
    maxHistoryRecords?: number;
    maxSnapshots?: number;
  };
  EXECUTE_CLICK: ExecuteClickPayload;
  EXECUTE_TYPE: ExecuteTypePayload;
  EXECUTE_GET_TEXT: ExecuteGetTextPayload;
  EXECUTE_GET_ATTRIBUTE: ExecuteGetAttributePayload;
  EXECUTE_GET_INPUT_VALUE: ExecuteGetInputValuePayload;
  EXECUTE_GET_ELEMENT_COUNT: ExecuteGetElementCountPayload;
  EXECUTE_GET_ELEMENTS_DATA: ExecuteGetElementsDataPayload;
  WAIT_FOR_ELEMENT: WaitForElementPayload;
  RUN_WORKFLOW_BY_ID: { workflowId: string; mode?: 'normal' | 'debug' };
  CREATE_WORKFLOW_FROM_PAGE: { url: string; title?: string; openInEditor?: boolean };
  SAVE_PAGE_URL_WORKFLOW: { url: string; title?: string };
  EXECUTE_EXTRACT_TEXT: ExecuteExtractTextPayload;
  EXECUTE_EXTRACT_MULTIPLE: ExecuteExtractMultiplePayload;
  EXECUTE_EXTRACT_LINK: ExecuteExtractLinkPayload;
  EXECUTE_EXTRACT_IMAGE_URL: ExecuteExtractImageUrlPayload;
  EXECUTE_EXTRACT_ATTRIBUTE: ExecuteExtractAttributePayload;
  EXECUTE_EXTRACT_ELEMENT_INFO: ExecuteExtractElementInfoPayload;
  TEST_EXTRACTION_SELECTOR: TestExtractionSelectorPayload;
  EXECUTE_EXTRACT_HTML_TABLE: ExecuteExtractHtmlTablePayload;
  EXECUTE_EXTRACT_TABLE_ROWS: ExecuteExtractTableRowsPayload;
  EXECUTE_EXTRACT_TABLE_COLUMNS: ExecuteExtractTableColumnsPayload;
  EXECUTE_EXTRACT_JSON_LD: ExecuteExtractJsonLdPayload;
  EXECUTE_EXTRACT_MICRODATA: ExecuteExtractMicrodataPayload;
  EXECUTE_EXTRACT_OPEN_GRAPH: ExecuteExtractOpenGraphPayload;
  EXECUTE_EXTRACT_META_TAGS: ExecuteExtractMetaTagsPayload;
  EXECUTE_EXTRACT_REPEATING_RECORDS: ExecuteExtractRepeatingRecordsPayload;
  PREVIEW_STRUCTURED_EXTRACTION: PreviewStructuredExtractionPayload;
  EXECUTE_DETECT_PAGINATION: ExecuteDetectPaginationPayload;
  PREVIEW_PAGINATION_DETECTION: PreviewPaginationDetectionPayload;
  EXECUTE_CLICK_NEXT_PAGE: ExecuteClickNextPagePayload;
  EXECUTE_RESOLVE_NEXT_PAGE_URL: ExecuteResolveNextPageUrlPayload;
  EXECUTE_WAIT_FOR_PAGE_CHANGE: ExecuteWaitForPageChangePayload;
  EXECUTE_INFINITE_SCROLL_STEP: ExecuteInfiniteScrollStepPayload;
  GET_DOWNLOADS_STATE: { state?: 'all' | 'in_progress' | 'completed' | 'failed' | 'cancelled'; limit?: number; includeBrowserHistory?: boolean } | undefined;
  CANCEL_DOWNLOAD: { downloadId: string | number };
  RETRY_DOWNLOAD: { downloadId: string };
  PAUSE_DOWNLOAD_QUEUE: undefined;
  RESUME_DOWNLOAD_QUEUE: undefined;
  CLEAR_DOWNLOAD_HISTORY: { downloadId?: string | number; status?: 'completed' | 'failed' | 'cancelled'; eraseBrowserHistory?: boolean } | undefined;
  DOWNLOAD_STATE_UPDATED: { queue: import('../../../services/downloads/DownloadTypes').DownloadQueueSnapshot };
  GET_DOWNLOAD_CAPABILITIES: undefined;
  SHOW_DOWNLOAD_LOCATION: { downloadId?: string | number; openDefaultFolder?: boolean } | undefined;
  OPEN_DOWNLOAD_ITEM: { downloadId: string | number };
  REMOVE_DOWNLOAD_FILE: { downloadId: string | number; confirmed: boolean };
}

export interface WorkflowSummaryItem {
  id: string;
  name: string;
  description: string;
  nodeCount: number;
  updatedAt: number;
  targetBrowser: string;
  isFavorite?: boolean;
  executionCount?: number;
  lastExecutedAt?: number;
  lastExecutionStatus?: string;
  tags?: string[];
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
    | 'wait_for_element'
    | 'extract_text'
    | 'extract_multiple'
    | 'extract_link'
    | 'extract_image_url'
    | 'extract_attribute'
    | 'extract_element_info'
    | 'extract_html_table'
    | 'extract_table_rows'
    | 'extract_table_columns'
    | 'extract_json_ld'
    | 'extract_microdata'
    | 'extract_open_graph'
    | 'extract_meta_tags'
    | 'extract_repeating_records';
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
  extractedValue?: unknown;
  matchCount?: number;
  headers?: string[];
  warnings?: string[];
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
  PAUSE_WORKFLOW_EXECUTION: {
    paused: boolean;
    status: ExecutionStatus;
  };
  RESUME_WORKFLOW_EXECUTION: {
    resumed: boolean;
    status: ExecutionStatus;
  };
  STEP_EXECUTION: {
    stepped: boolean;
    status: ExecutionStatus;
  };
  RETRY_FAILED_NODE: {
    accepted: boolean;
    executionId: string;
    status: ExecutionStatus;
    snapshot: ExecutionSnapshot;
    errorMessage?: string;
  };
  EXECUTE_SINGLE_NODE: {
    accepted: boolean;
    executionId: string;
    status: ExecutionStatus;
    snapshot: ExecutionSnapshot;
  };
  UPDATE_DEBUG_VARIABLE: {
    updated: boolean;
    entry?: import('../../execution/types').VariableEntry;
  };
  SYNC_BREAKPOINTS: {
    synced: boolean;
  };
  GET_EXECUTION_HISTORY: {
    records: import('../../execution/types').ExecutionHistoryRecord[];
  };
  DELETE_EXECUTION_HISTORY: {
    deleted: boolean;
  };
  CLEAR_EXECUTION_HISTORY: {
    removed: number;
  };
  CHECK_EXECUTION_RECOVERY: import('../../execution/types').RecoveryDetectionResult;
  RESUME_INTERRUPTED_EXECUTION: {
    accepted: boolean;
    executionId: string;
    status: ExecutionStatus;
    snapshot: ExecutionSnapshot;
  };
  DISCARD_INTERRUPTED_EXECUTION: {
    discarded: boolean;
  };
  UPDATE_RETENTION_SETTINGS: import('../../execution/types').RetentionSettings;
  EXECUTE_CLICK: AutomationDomResultData;
  EXECUTE_TYPE: AutomationDomResultData;
  EXECUTE_GET_TEXT: AutomationDomResultData;
  EXECUTE_GET_ATTRIBUTE: AutomationDomResultData;
  EXECUTE_GET_INPUT_VALUE: AutomationDomResultData;
  EXECUTE_GET_ELEMENT_COUNT: AutomationDomResultData;
  EXECUTE_GET_ELEMENTS_DATA: AutomationDomResultData;
  WAIT_FOR_ELEMENT: AutomationDomResultData;
  RUN_WORKFLOW_BY_ID: {
    accepted: boolean;
    executionId: string;
    status: ExecutionStatus;
    snapshot: ExecutionSnapshot;
    workflowId: string;
  };
  CREATE_WORKFLOW_FROM_PAGE: {
    created: boolean;
    workflowId: string;
    name: string;
    tabId: number | null;
  };
  SAVE_PAGE_URL_WORKFLOW: {
    saved: boolean;
    workflowId: string;
    name: string;
  };
  EXECUTE_EXTRACT_TEXT: AutomationDomResultData;
  EXECUTE_EXTRACT_MULTIPLE: AutomationDomResultData;
  EXECUTE_EXTRACT_LINK: AutomationDomResultData;
  EXECUTE_EXTRACT_IMAGE_URL: AutomationDomResultData;
  EXECUTE_EXTRACT_ATTRIBUTE: AutomationDomResultData;
  EXECUTE_EXTRACT_ELEMENT_INFO: AutomationDomResultData;
  TEST_EXTRACTION_SELECTOR: TestExtractionSelectorResult;
  EXECUTE_EXTRACT_HTML_TABLE: AutomationDomResultData;
  EXECUTE_EXTRACT_TABLE_ROWS: AutomationDomResultData;
  EXECUTE_EXTRACT_TABLE_COLUMNS: AutomationDomResultData;
  EXECUTE_EXTRACT_JSON_LD: AutomationDomResultData;
  EXECUTE_EXTRACT_MICRODATA: AutomationDomResultData;
  EXECUTE_EXTRACT_OPEN_GRAPH: AutomationDomResultData;
  EXECUTE_EXTRACT_META_TAGS: AutomationDomResultData;
  EXECUTE_EXTRACT_REPEATING_RECORDS: AutomationDomResultData;
  PREVIEW_STRUCTURED_EXTRACTION: PreviewStructuredExtractionResult;
  EXECUTE_DETECT_PAGINATION: PaginationDetectionResultData;
  PREVIEW_PAGINATION_DETECTION: PaginationDetectionResultData;
  EXECUTE_CLICK_NEXT_PAGE: ClickNextPageResultData;
  EXECUTE_RESOLVE_NEXT_PAGE_URL: ResolveNextPageUrlResultData;
  EXECUTE_WAIT_FOR_PAGE_CHANGE: WaitForPageChangeResultData;
  EXECUTE_INFINITE_SCROLL_STEP: InfiniteScrollStepResultData;
  GET_DOWNLOADS_STATE: {
    queue: import('../../../services/downloads/DownloadTypes').DownloadQueueSnapshot;
    permissionGranted: boolean;
    capabilities?: import('../types').DownloadAdapterCapabilities;
  };
  CANCEL_DOWNLOAD: {
    cancelled: boolean;
    download?: import('../../../services/downloads/DownloadTypes').QuickFlowDownload;
  };
  RETRY_DOWNLOAD: {
    retried: boolean;
    download: import('../../../services/downloads/DownloadTypes').QuickFlowDownload;
  };
  PAUSE_DOWNLOAD_QUEUE: { isPaused: boolean };
  RESUME_DOWNLOAD_QUEUE: { isPaused: boolean };
  CLEAR_DOWNLOAD_HISTORY: { removedQuickFlowCount: number; erasedBrowserIds: number[] };
  DOWNLOAD_STATE_UPDATED: { received: boolean };
  GET_DOWNLOAD_CAPABILITIES: {
    capabilities: import('../types').DownloadAdapterCapabilities;
    permissionGranted: boolean;
  };
  SHOW_DOWNLOAD_LOCATION: {
    shown: boolean;
    defaultFolder: boolean;
    browserDownloadId?: number;
  };
  OPEN_DOWNLOAD_ITEM: {
    opened: boolean;
    browserDownloadId: number;
  };
  REMOVE_DOWNLOAD_FILE: {
    removed: boolean;
    browserDownloadId: number;
    quickFlowId?: string;
    filename?: string;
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
    code: ExecutionErrorCode | string;
    message: string;
    details?: string;
  };
  requestId?: string;
}

export type QuickFlowResponse<T> = QuickFlowSuccessResponse<T> | QuickFlowErrorResponse;
