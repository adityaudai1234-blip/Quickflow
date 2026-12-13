import {
  ALLOWED_OPTIONAL_API_PERMISSIONS,
  ALLOWED_OPTIONAL_HOST_PERMISSIONS,
} from '../permissionCatalog';
import { QuickFlowMessageEnvelope, QuickFlowMessageType } from './messageTypes';

const VALID_MESSAGE_TYPES = new Set<QuickFlowMessageType>([
  'GET_EXTENSION_STATUS',
  'GET_BROWSER_INFO',
  'GET_WORKFLOWS',
  'OPEN_EDITOR',
  'OPEN_WORKFLOW',
  'GET_ACTIVE_TAB',
  'GET_TAB_INFORMATION',
  'PERMISSION_STATUS',
  'REQUEST_PERMISSIONS',
  'CONTENT_PING',
  'CONTENT_PAGE_METADATA',
  'START_WORKFLOW_EXECUTION',
  'STOP_WORKFLOW_EXECUTION',
  'GET_EXECUTION_STATE',
  'CLEAR_EXECUTION_LOGS',
  'EXECUTION_STATE_UPDATED',
  'PAUSE_WORKFLOW_EXECUTION',
  'RESUME_WORKFLOW_EXECUTION',
  'STEP_EXECUTION',
  'RETRY_FAILED_NODE',
  'EXECUTE_SINGLE_NODE',
  'UPDATE_DEBUG_VARIABLE',
  'SYNC_BREAKPOINTS',
  'GET_EXECUTION_HISTORY',
  'DELETE_EXECUTION_HISTORY',
  'CLEAR_EXECUTION_HISTORY',
  'CHECK_EXECUTION_RECOVERY',
  'RESUME_INTERRUPTED_EXECUTION',
  'DISCARD_INTERRUPTED_EXECUTION',
  'UPDATE_RETENTION_SETTINGS',
  'EXECUTE_CLICK',
  'EXECUTE_TYPE',
  'EXECUTE_GET_TEXT',
  'EXECUTE_GET_ATTRIBUTE',
  'EXECUTE_GET_INPUT_VALUE',
  'EXECUTE_GET_ELEMENT_COUNT',
  'EXECUTE_GET_ELEMENTS_DATA',
  'WAIT_FOR_ELEMENT',
  'RUN_WORKFLOW_BY_ID',
  'CREATE_WORKFLOW_FROM_PAGE',
  'SAVE_PAGE_URL_WORKFLOW',
  'EXECUTE_EXTRACT_TEXT',
  'EXECUTE_EXTRACT_MULTIPLE',
  'EXECUTE_EXTRACT_LINK',
  'EXECUTE_EXTRACT_IMAGE_URL',
  'EXECUTE_EXTRACT_ATTRIBUTE',
  'EXECUTE_EXTRACT_ELEMENT_INFO',
  'TEST_EXTRACTION_SELECTOR',
  'EXECUTE_EXTRACT_HTML_TABLE',
  'EXECUTE_EXTRACT_TABLE_ROWS',
  'EXECUTE_EXTRACT_TABLE_COLUMNS',
  'EXECUTE_EXTRACT_JSON_LD',
  'EXECUTE_EXTRACT_MICRODATA',
  'EXECUTE_EXTRACT_OPEN_GRAPH',
  'EXECUTE_EXTRACT_META_TAGS',
  'EXECUTE_EXTRACT_REPEATING_RECORDS',
  'PREVIEW_STRUCTURED_EXTRACTION',
  'EXECUTE_DETECT_PAGINATION',
  'PREVIEW_PAGINATION_DETECTION',
  'EXECUTE_CLICK_NEXT_PAGE',
  'EXECUTE_RESOLVE_NEXT_PAGE_URL',
  'EXECUTE_WAIT_FOR_PAGE_CHANGE',
  'EXECUTE_INFINITE_SCROLL_STEP',
  'GET_DOWNLOADS_STATE',
  'CANCEL_DOWNLOAD',
  'RETRY_DOWNLOAD',
  'PAUSE_DOWNLOAD_QUEUE',
  'RESUME_DOWNLOAD_QUEUE',
  'CLEAR_DOWNLOAD_HISTORY',
  'DOWNLOAD_STATE_UPDATED',
  'GET_DOWNLOAD_CAPABILITIES',
  'SHOW_DOWNLOAD_LOCATION',
  'OPEN_DOWNLOAD_ITEM',
  'REMOVE_DOWNLOAD_FILE',
]);

const FORBIDDEN_URL_PROTOCOLS = ['javascript:', 'data:', 'vbscript:', 'file:'];

const RESTRICTED_BROWSER_PREFIXES = [
  'chrome://',
  'chrome-extension://',
  'chrome-search://',
  'devtools://',
  'edge://',
  'about:',
  'moz-extension://',
  'view-source:',
  'https://chrome.google.com/webstore',
  'https://chromewebstore.google.com',
  'https://addons.mozilla.org',
];

export interface ValidationCheckResult<T = unknown> {
  valid: boolean;
  error?: string;
  data?: T;
}

export function isValidMessageType(value: unknown): value is QuickFlowMessageType {
  return typeof value === 'string' && VALID_MESSAGE_TYPES.has(value as QuickFlowMessageType);
}

/**
 * Validates URLs intended for navigation or tab creation.
 * Only permits safe http/https URLs and rejects javascript:, data:, etc.
 */
export function isAllowedNavigationUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  const lower = trimmed.toLowerCase();
  if (FORBIDDEN_URL_PROTOCOLS.some((p) => lower.startsWith(p))) {
    return false;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Checks whether a URL belongs to a restricted internal browser page or extension store
 * where content scripts must never be injected.
 */
export function isRestrictedBrowserUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) return true;
  const lower = rawUrl.trim().toLowerCase();
  return RESTRICTED_BROWSER_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

function validateSelectorField(selector: unknown, label: string): ValidationCheckResult<string> {
  if (typeof selector !== 'string') {
    return { valid: false, error: `${label} selector must be a string.` };
  }
  const trimmed = selector.trim();
  if (!trimmed) {
    return { valid: false, error: `${label} selector cannot be empty.` };
  }
  if (trimmed.length > 1000) {
    return { valid: false, error: `${label} selector exceeds maximum length (1000 chars).` };
  }
  return { valid: true, data: trimmed };
}

export function isValidMessageEnvelope(msg: unknown): msg is QuickFlowMessageEnvelope {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return false;
  }

  const candidate = msg as Record<string, unknown>;
  if (candidate.channel !== 'quickflow') return false;
  if (candidate.version !== 1) return false;
  if (!isValidMessageType(candidate.type)) return false;

  // Reject prototype pollution keys
  if (
    Object.prototype.hasOwnProperty.call(candidate, '__proto__') ||
    Object.prototype.hasOwnProperty.call(candidate, 'constructor')
  ) {
    return false;
  }

  return true;
}

export function validateMessagePayload(
  type: QuickFlowMessageType,
  payload: unknown
): ValidationCheckResult {
  switch (type) {
    case 'GET_EXTENSION_STATUS':
    case 'GET_BROWSER_INFO':
    case 'GET_ACTIVE_TAB':
    case 'PERMISSION_STATUS':
    case 'CONTENT_PAGE_METADATA':
    case 'CLEAR_EXECUTION_LOGS':
    case 'PAUSE_WORKFLOW_EXECUTION':
    case 'GET_EXECUTION_HISTORY':
    case 'CHECK_EXECUTION_RECOVERY': {
      return { valid: true, data: undefined };
    }

    case 'GET_WORKFLOWS': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'GET_WORKFLOWS payload must be an object' };
      }
      const limit = (payload as { limit?: unknown }).limit;
      if (limit !== undefined && (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 200)) {
        return { valid: false, error: 'GET_WORKFLOWS limit must be an integer between 1 and 200' };
      }
      return { valid: true, data: payload };
    }

    case 'OPEN_EDITOR': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'OPEN_EDITOR payload must be an object' };
      }
      const view = (payload as { view?: unknown }).view;
      if (
        view !== undefined &&
        !['canvas', 'workflows', 'templates', 'settings', 'logs', 'running', 'history', 'downloads'].includes(String(view))
      ) {
        return { valid: false, error: 'Invalid editor view specified' };
      }
      return { valid: true, data: payload };
    }

    case 'OPEN_WORKFLOW': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'OPEN_WORKFLOW requires a payload object' };
      }
      const workflowId = (payload as { workflowId?: unknown }).workflowId;
      if (typeof workflowId !== 'string' || workflowId.trim().length === 0 || workflowId.length > 128) {
        return { valid: false, error: 'OPEN_WORKFLOW requires a valid workflowId string' };
      }
      return { valid: true, data: { workflowId: workflowId.trim() } };
    }

    case 'GET_TAB_INFORMATION': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'GET_TAB_INFORMATION requires a payload object' };
      }
      const tabId = (payload as { tabId?: unknown }).tabId;
      if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0) {
        return { valid: false, error: 'GET_TAB_INFORMATION requires a valid non-negative integer tabId' };
      }
      return { valid: true, data: { tabId } };
    }

    case 'REQUEST_PERMISSIONS': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'REQUEST_PERMISSIONS requires a payload object' };
      }
      const req = payload as { permissions?: unknown; origins?: unknown };
      const permissions = Array.isArray(req.permissions) ? req.permissions : [];
      const origins = Array.isArray(req.origins) ? req.origins : [];

      for (const perm of permissions) {
        if (typeof perm !== 'string' || !ALLOWED_OPTIONAL_API_PERMISSIONS.has(perm)) {
          return { valid: false, error: `Unsupported or non-optional API permission: ${String(perm)}` };
        }
      }

      for (const origin of origins) {
        if (typeof origin !== 'string' || !ALLOWED_OPTIONAL_HOST_PERMISSIONS.has(origin)) {
          return { valid: false, error: `Unsupported optional host permission: ${String(origin)}` };
        }
      }

      if (permissions.length === 0 && origins.length === 0) {
        return { valid: false, error: 'At least one permission or origin must be specified' };
      }

      return { valid: true, data: { permissions, origins } };
    }

    case 'CONTENT_PING': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'CONTENT_PING payload must be an object' };
      }
      const tabId = (payload as { tabId?: unknown }).tabId;
      if (tabId !== undefined && (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0)) {
        return { valid: false, error: 'CONTENT_PING tabId must be a valid integer' };
      }
      return { valid: true, data: payload };
    }

    case 'START_WORKFLOW_EXECUTION': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'START_WORKFLOW_EXECUTION requires a workflow payload' };
      }
      const p = payload as Record<string, unknown>;
      const wf = p.workflow as Record<string, unknown> | undefined;
      if (!wf || typeof wf !== 'object' || typeof wf.id !== 'string' || !Array.isArray(wf.nodes) || !Array.isArray(wf.edges)) {
        return { valid: false, error: 'Invalid workflow structure provided for execution' };
      }
      const allowedModes = ['normal', 'debug', 'step_over', 'step_into', 'step_out'];
      const mode = typeof p.mode === 'string' && allowedModes.includes(p.mode) ? p.mode : 'normal';
      return {
        valid: true,
        data: {
          workflow: wf,
          mode,
          skipBreakpointsOnce: Boolean(p.skipBreakpointsOnce),
          pauseOnEntry: Boolean(p.pauseOnEntry),
        },
      };
    }

    case 'RESUME_WORKFLOW_EXECUTION': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: { mode: 'debug' } };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'RESUME_WORKFLOW_EXECUTION payload must be an object' };
      }
      const mode = (payload as { mode?: unknown }).mode;
      const allowed = ['normal', 'debug', 'step_over', 'step_into', 'step_out'];
      if (mode !== undefined && !allowed.includes(String(mode))) {
        return { valid: false, error: 'Invalid debug resume mode' };
      }
      return { valid: true, data: { mode: mode || 'debug' } };
    }

    case 'STEP_EXECUTION': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'STEP_EXECUTION requires a stepType payload' };
      }
      const stepType = (payload as { stepType?: unknown }).stepType;
      if (stepType !== 'step_over' && stepType !== 'step_into' && stepType !== 'step_out') {
        return { valid: false, error: 'STEP_EXECUTION requires step_over, step_into, or step_out' };
      }
      return { valid: true, data: { stepType } };
    }

    case 'RETRY_FAILED_NODE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'RETRY_FAILED_NODE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      if (!p.workflow || !p.failedSnapshot || typeof p.nodeId !== 'string' || !p.nodeId.trim()) {
        return { valid: false, error: 'RETRY_FAILED_NODE requires workflow, failedSnapshot, and nodeId' };
      }
      return {
        valid: true,
        data: {
          workflow: p.workflow,
          failedSnapshot: p.failedSnapshot,
          nodeId: p.nodeId.trim(),
          confirmed: Boolean(p.confirmed),
        },
      };
    }

    case 'EXECUTE_SINGLE_NODE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_SINGLE_NODE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      if (!p.workflow || typeof p.nodeId !== 'string' || !p.nodeId.trim()) {
        return { valid: false, error: 'EXECUTE_SINGLE_NODE requires workflow and nodeId' };
      }
      return {
        valid: true,
        data: {
          workflow: p.workflow,
          nodeId: p.nodeId.trim(),
          initialVariables:
            p.initialVariables && typeof p.initialVariables === 'object' ? p.initialVariables : undefined,
        },
      };
    }

    case 'UPDATE_DEBUG_VARIABLE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'UPDATE_DEBUG_VARIABLE requires name and value' };
      }
      const p = payload as Record<string, unknown>;
      if (typeof p.name !== 'string' || !p.name.trim()) {
        return { valid: false, error: 'UPDATE_DEBUG_VARIABLE requires a valid variable name' };
      }
      return { valid: true, data: { name: p.name.trim(), value: p.value } };
    }

    case 'SYNC_BREAKPOINTS': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'SYNC_BREAKPOINTS requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      if (typeof p.workflowId !== 'string' || !Array.isArray(p.breakpoints)) {
        return { valid: false, error: 'SYNC_BREAKPOINTS requires workflowId and breakpoints array' };
      }
      return { valid: true, data: payload };
    }

    case 'DELETE_EXECUTION_HISTORY':
    case 'DISCARD_INTERRUPTED_EXECUTION': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: `${type} requires an executionId` };
      }
      const executionId = (payload as { executionId?: unknown }).executionId;
      if (typeof executionId !== 'string' || !executionId.trim()) {
        return { valid: false, error: `${type} requires a valid executionId` };
      }
      return { valid: true, data: { executionId: executionId.trim() } };
    }

    case 'CLEAR_EXECUTION_HISTORY':
    case 'UPDATE_RETENTION_SETTINGS': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: `${type} payload must be an object` };
      }
      return { valid: true, data: payload };
    }

    case 'RESUME_INTERRUPTED_EXECUTION': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'RESUME_INTERRUPTED_EXECUTION requires workflow' };
      }
      const p = payload as Record<string, unknown>;
      if (!p.workflow || typeof p.workflow !== 'object') {
        return { valid: false, error: 'RESUME_INTERRUPTED_EXECUTION requires a valid workflow' };
      }
      return { valid: true, data: payload };
    }

    case 'STOP_WORKFLOW_EXECUTION':
    case 'GET_EXECUTION_STATE': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: `${type} payload must be an object` };
      }
      return { valid: true, data: payload };
    }

    case 'EXECUTION_STATE_UPDATED': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTION_STATE_UPDATED requires a snapshot object' };
      }
      const snap = (payload as { snapshot?: unknown }).snapshot;
      if (!snap || typeof snap !== 'object') {
        return { valid: false, error: 'EXECUTION_STATE_UPDATED missing snapshot' };
      }
      return { valid: true, data: payload };
    }

    case 'EXECUTE_CLICK': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_CLICK requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_CLICK');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          clickType: p.clickType === 'double' || p.clickType === 'right' ? p.clickType : 'single',
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          delayBeforeMs: typeof p.delayBeforeMs === 'number' ? Math.min(Math.max(p.delayBeforeMs, 0), 10000) : 0,
        },
      };
    }

    case 'EXECUTE_TYPE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_TYPE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_TYPE');
      if (!selCheck.valid) return selCheck;
      if (typeof p.text !== 'string') {
        return { valid: false, error: 'EXECUTE_TYPE text must be a string' };
      }
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          text: p.text,
          clearExisting: p.clearExisting !== false,
          typingDelayMs: typeof p.typingDelayMs === 'number' ? Math.min(Math.max(p.typingDelayMs, 0), 1000) : 0,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
        },
      };
    }

    case 'EXECUTE_GET_TEXT': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_GET_TEXT requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_GET_TEXT');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          extractAttribute: typeof p.extractAttribute === 'string' && p.extractAttribute.trim() ? p.extractAttribute.trim() : 'innerText',
          trimWhitespace: p.trimWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
        },
      };
    }

    case 'EXECUTE_GET_ATTRIBUTE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_GET_ATTRIBUTE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_GET_ATTRIBUTE');
      if (!selCheck.valid) return selCheck;
      if (typeof p.attributeName !== 'string' || !p.attributeName.trim()) {
        return { valid: false, error: 'EXECUTE_GET_ATTRIBUTE requires a non-empty attributeName' };
      }
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          attributeName: p.attributeName.trim(),
          trimWhitespace: p.trimWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
        },
      };
    }

    case 'EXECUTE_GET_INPUT_VALUE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_GET_INPUT_VALUE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_GET_INPUT_VALUE');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          trimWhitespace: p.trimWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
        },
      };
    }

    case 'EXECUTE_GET_ELEMENT_COUNT': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_GET_ELEMENT_COUNT requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_GET_ELEMENT_COUNT');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
        },
      };
    }

    case 'EXECUTE_GET_ELEMENTS_DATA': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_GET_ELEMENTS_DATA requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_GET_ELEMENTS_DATA');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          maxItems: typeof p.maxItems === 'number' ? Math.min(Math.max(Math.floor(p.maxItems), 1), 1000) : 500,
        },
      };
    }

    case 'WAIT_FOR_ELEMENT': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'WAIT_FOR_ELEMENT requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'WAIT_FOR_ELEMENT');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
        },
      };
    }

    case 'RUN_WORKFLOW_BY_ID': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'RUN_WORKFLOW_BY_ID requires a payload object' };
      }
      const p = payload as { workflowId?: unknown; mode?: unknown };
      if (typeof p.workflowId !== 'string' || !p.workflowId.trim() || p.workflowId.length > 128) {
        return { valid: false, error: 'RUN_WORKFLOW_BY_ID requires a valid workflowId string' };
      }
      const mode = p.mode === 'debug' ? 'debug' : 'normal';
      return { valid: true, data: { workflowId: p.workflowId.trim(), mode } };
    }

    case 'CREATE_WORKFLOW_FROM_PAGE':
    case 'SAVE_PAGE_URL_WORKFLOW': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: `${type} requires a payload object` };
      }
      const p = payload as { url?: unknown; title?: unknown; openInEditor?: unknown };
      if (typeof p.url !== 'string' || !p.url.trim()) {
        return { valid: false, error: `${type} requires a valid url` };
      }
      if (isRestrictedBrowserUrl(p.url) || !isAllowedNavigationUrl(p.url)) {
        return { valid: false, error: 'Restricted or unsupported browser URL cannot be automated.' };
      }
      return {
        valid: true,
        data: {
          url: p.url.trim(),
          title: typeof p.title === 'string' ? p.title.slice(0, 200) : undefined,
          openInEditor: type === 'CREATE_WORKFLOW_FROM_PAGE' ? p.openInEditor !== false : undefined,
        },
      };
    }

    case 'EXECUTE_EXTRACT_TEXT': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_TEXT requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_TEXT');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          mode: p.mode === 'textContent' ? 'textContent' : 'innerText',
          trimWhitespace: p.trimWhitespace !== false,
          normalizeWhitespace: p.normalizeWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'EXECUTE_EXTRACT_MULTIPLE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_MULTIPLE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_MULTIPLE');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          mode: p.mode === 'textContent' ? 'textContent' : 'innerText',
          maxElements: typeof p.maxElements === 'number' ? Math.min(Math.max(Math.floor(p.maxElements), 1), 500) : 50,
          trimWhitespace: p.trimWhitespace !== false,
          normalizeWhitespace: p.normalizeWhitespace !== false,
          waitForElement: Boolean(p.waitForElement),
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: Boolean(p.required),
        },
      };
    }

    case 'EXECUTE_EXTRACT_LINK': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_LINK requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_LINK');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          includeText: p.includeText !== false,
          includeUrl: p.includeUrl !== false,
          includeHref: p.includeHref !== false,
          trimWhitespace: p.trimWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'EXECUTE_EXTRACT_IMAGE_URL': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_IMAGE_URL requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_IMAGE_URL');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          includeSrc: p.includeSrc !== false,
          includeRawSrc: p.includeRawSrc !== false,
          includeAlt: p.includeAlt !== false,
          includeTitle: Boolean(p.includeTitle),
          lazyAttribute:
            typeof p.lazyAttribute === 'string' && p.lazyAttribute.trim()
              ? p.lazyAttribute.trim().slice(0, 128)
              : '',
          multiple: Boolean(p.multiple),
          maxElements: typeof p.maxElements === 'number' ? Math.min(Math.max(Math.floor(p.maxElements), 1), 500) : 50,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'EXECUTE_EXTRACT_ATTRIBUTE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_ATTRIBUTE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_ATTRIBUTE');
      if (!selCheck.valid) return selCheck;
      if (typeof p.attributeName !== 'string' || !p.attributeName.trim()) {
        return { valid: false, error: 'EXECUTE_EXTRACT_ATTRIBUTE requires a non-empty attributeName' };
      }
      const attrName = p.attributeName.trim();
      if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(attrName) || attrName.length > 128) {
        return { valid: false, error: `Invalid HTML attribute name: "${attrName}"` };
      }
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          attributeName: attrName,
          multiple: Boolean(p.multiple),
          maxElements: typeof p.maxElements === 'number' ? Math.min(Math.max(Math.floor(p.maxElements), 1), 500) : 50,
          trimWhitespace: p.trimWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'EXECUTE_EXTRACT_ELEMENT_INFO': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_ELEMENT_INFO requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_ELEMENT_INFO');
      if (!selCheck.valid) return selCheck;
      const rawAttrs = Array.isArray(p.attributeNames)
        ? p.attributeNames
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .map((item) => item.trim())
            .slice(0, 25)
        : undefined;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          includeTagName: p.includeTagName !== false,
          includeText: p.includeText !== false,
          includeId: p.includeId !== false,
          includeClasses: p.includeClasses !== false,
          includeAttributes: p.includeAttributes !== false,
          attributeNames: rawAttrs,
          includeUrl: p.includeUrl !== false,
          trimWhitespace: p.trimWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs: typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'TEST_EXTRACTION_SELECTOR': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'TEST_EXTRACTION_SELECTOR requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'TEST_EXTRACTION_SELECTOR');
      if (!selCheck.valid) return selCheck;
      const tabId = p.tabId;
      if (tabId !== undefined && (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0)) {
        return { valid: false, error: 'TEST_EXTRACTION_SELECTOR tabId must be a valid integer' };
      }
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          tabId: typeof tabId === 'number' ? tabId : undefined,
        },
      };
    }

    case 'EXECUTE_EXTRACT_HTML_TABLE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_HTML_TABLE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_HTML_TABLE');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          hasHeaders: p.hasHeaders !== false,
          headerRowIndex:
            typeof p.headerRowIndex === 'number'
              ? Math.min(Math.max(Math.floor(p.headerRowIndex), 0), 50)
              : 0,
          includeFooter: Boolean(p.includeFooter),
          outputFormat:
            p.outputFormat === 'objects' || p.outputFormat === 'arrays'
              ? p.outputFormat
              : 'structured',
          maxRows:
            typeof p.maxRows === 'number'
              ? Math.min(Math.max(Math.floor(p.maxRows), 1), 500)
              : 200,
          trimWhitespace: p.trimWhitespace !== false,
          normalizeWhitespace: p.normalizeWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs:
            typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'EXECUTE_EXTRACT_TABLE_ROWS': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_TABLE_ROWS requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_TABLE_ROWS');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          hasHeaders: p.hasHeaders !== false,
          headerRowIndex:
            typeof p.headerRowIndex === 'number'
              ? Math.min(Math.max(Math.floor(p.headerRowIndex), 0), 50)
              : 0,
          startRow:
            typeof p.startRow === 'number'
              ? Math.min(Math.max(Math.floor(p.startRow), 0), 500)
              : 0,
          maxRows:
            typeof p.maxRows === 'number'
              ? Math.min(Math.max(Math.floor(p.maxRows), 1), 500)
              : 100,
          rowFormat: p.rowFormat === 'arrays' ? 'arrays' : 'objects',
          trimWhitespace: p.trimWhitespace !== false,
          normalizeWhitespace: p.normalizeWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs:
            typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'EXECUTE_EXTRACT_TABLE_COLUMNS': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_TABLE_COLUMNS requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_EXTRACT_TABLE_COLUMNS');
      if (!selCheck.valid) return selCheck;
      const cols = Array.isArray(p.columnNames)
        ? p.columnNames
            .filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
            .map((c) => c.trim())
            .slice(0, 50)
        : [];
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          columnNames: cols,
          hasHeaders: p.hasHeaders !== false,
          headerRowIndex:
            typeof p.headerRowIndex === 'number'
              ? Math.min(Math.max(Math.floor(p.headerRowIndex), 0), 50)
              : 0,
          maxRows:
            typeof p.maxRows === 'number'
              ? Math.min(Math.max(Math.floor(p.maxRows), 1), 500)
              : 200,
          outputMode: p.outputMode === 'single_array' ? 'single_array' : 'map',
          trimWhitespace: p.trimWhitespace !== false,
          normalizeWhitespace: p.normalizeWhitespace !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs:
            typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: p.required !== false,
        },
      };
    }

    case 'EXECUTE_EXTRACT_JSON_LD': {
      if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
        return { valid: false, error: 'EXECUTE_EXTRACT_JSON_LD payload must be an object' };
      }
      const p = ((payload as Record<string, unknown>) || {});
      const selectedFields = Array.isArray(p.selectedFields)
        ? p.selectedFields
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim())
            .slice(0, 50)
        : [];
      return {
        valid: true,
        data: {
          schemaType: typeof p.schemaType === 'string' ? p.schemaType.trim().slice(0, 128) : '',
          index:
            typeof p.index === 'number' ? Math.min(Math.max(Math.floor(p.index), 0), 100) : 0,
          extractAll: Boolean(p.extractAll),
          jsonPath: typeof p.jsonPath === 'string' ? p.jsonPath.trim().slice(0, 256) : '',
          selectedFields,
          flattenGraph: p.flattenGraph !== false,
          maxOutputBytes:
            typeof p.maxOutputBytes === 'number'
              ? Math.min(Math.max(Math.floor(p.maxOutputBytes), 1024), 524288)
              : 262144,
          required: Boolean(p.required),
        },
      };
    }

    case 'EXECUTE_EXTRACT_MICRODATA': {
      if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
        return { valid: false, error: 'EXECUTE_EXTRACT_MICRODATA payload must be an object' };
      }
      const p = ((payload as Record<string, unknown>) || {});
      return {
        valid: true,
        data: {
          itemTypeFilter:
            typeof p.itemTypeFilter === 'string' ? p.itemTypeFilter.trim().slice(0, 256) : '',
          rootSelector:
            typeof p.rootSelector === 'string' ? p.rootSelector.trim().slice(0, 500) : '',
          multiple: p.multiple !== false,
          maxItems:
            typeof p.maxItems === 'number'
              ? Math.min(Math.max(Math.floor(p.maxItems), 1), 500)
              : 50,
          includeAttributes: p.includeAttributes !== false,
          trimWhitespace: p.trimWhitespace !== false,
          required: Boolean(p.required),
        },
      };
    }

    case 'EXECUTE_EXTRACT_OPEN_GRAPH': {
      if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
        return { valid: false, error: 'EXECUTE_EXTRACT_OPEN_GRAPH payload must be an object' };
      }
      const p = ((payload as Record<string, unknown>) || {});
      const properties = Array.isArray(p.properties)
        ? p.properties
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 128))
            .slice(0, 50)
        : [];
      return {
        valid: true,
        data: {
          properties,
          resolveUrls: p.resolveUrls !== false,
          stripPrefix: Boolean(p.stripPrefix),
          required: Boolean(p.required),
        },
      };
    }

    case 'EXECUTE_EXTRACT_META_TAGS': {
      if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
        return { valid: false, error: 'EXECUTE_EXTRACT_META_TAGS payload must be an object' };
      }
      const p = ((payload as Record<string, unknown>) || {});
      const filterNames = Array.isArray(p.filterNames)
        ? p.filterNames
            .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
            .map((s) => s.trim().slice(0, 128))
            .slice(0, 50)
        : [];
      return {
        valid: true,
        data: {
          filterNames,
          includeStandard: p.includeStandard !== false,
          includeProperty: p.includeProperty !== false,
          includeHttpEquiv: Boolean(p.includeHttpEquiv),
          preserveMultiple: p.preserveMultiple !== false,
          required: Boolean(p.required),
        },
      };
    }

    case 'EXECUTE_EXTRACT_REPEATING_RECORDS': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_EXTRACT_REPEATING_RECORDS requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.containerSelector, 'EXECUTE_EXTRACT_REPEATING_RECORDS');
      if (!selCheck.valid) return selCheck;
      if (!Array.isArray(p.fields) || p.fields.length === 0) {
        return { valid: false, error: 'EXECUTE_EXTRACT_REPEATING_RECORDS requires at least one field mapping' };
      }
      const fields = p.fields.slice(0, 40).map((raw, idx) => {
        const f = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
        return {
          id: typeof f.id === 'string' ? f.id : `field_${idx}`,
          fieldName: typeof f.fieldName === 'string' ? f.fieldName.trim().slice(0, 128) : '',
          selector: typeof f.selector === 'string' ? f.selector.trim().slice(0, 500) : '',
          selectorType: f.selectorType === 'xpath' ? 'xpath' : 'css',
          extractionType:
            f.extractionType === 'text' ||
            f.extractionType === 'innerText' ||
            f.extractionType === 'attribute' ||
            f.extractionType === 'link_url' ||
            f.extractionType === 'image_url'
              ? f.extractionType
              : 'innerText',
          attributeName:
            typeof f.attributeName === 'string' ? f.attributeName.trim().slice(0, 128) : undefined,
          required: Boolean(f.required),
          trimWhitespace: f.trimWhitespace !== false,
          normalizeWhitespace: f.normalizeWhitespace !== false,
          defaultValue:
            typeof f.defaultValue === 'string' ? f.defaultValue.slice(0, 500) : undefined,
        };
      });
      return {
        valid: true,
        data: {
          containerSelector: selCheck.data,
          containerSelectorType: p.containerSelectorType === 'xpath' ? 'xpath' : 'css',
          fields,
          maxRecords:
            typeof p.maxRecords === 'number'
              ? Math.min(Math.max(Math.floor(p.maxRecords), 1), 500)
              : 50,
          skipEmptyRecords: p.skipEmptyRecords !== false,
          waitForElement: p.waitForElement !== false,
          timeoutMs:
            typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 5000,
          required: Boolean(p.required),
        },
      };
    }

    case 'PREVIEW_STRUCTURED_EXTRACTION': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'PREVIEW_STRUCTURED_EXTRACTION requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const allowedNodeTypes = new Set([
        'extract_html_table',
        'extract_table_rows',
        'extract_table_columns',
        'extract_json_ld',
        'extract_microdata',
        'extract_open_graph',
        'extract_meta_tags',
        'extract_repeating_records',
      ]);
      if (typeof p.nodeType !== 'string' || !allowedNodeTypes.has(p.nodeType)) {
        return { valid: false, error: 'Invalid structured extraction nodeType for preview' };
      }
      if (!p.config || typeof p.config !== 'object' || Array.isArray(p.config)) {
        return { valid: false, error: 'PREVIEW_STRUCTURED_EXTRACTION requires a config object' };
      }
      const tabId = p.tabId;
      if (tabId !== undefined && (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0)) {
        return { valid: false, error: 'PREVIEW_STRUCTURED_EXTRACTION tabId must be a valid integer' };
      }
      return {
        valid: true,
        data: {
          nodeType: p.nodeType,
          config: p.config,
          tabId: typeof tabId === 'number' ? tabId : undefined,
        },
      };
    }

    case 'EXECUTE_DETECT_PAGINATION':
    case 'PREVIEW_PAGINATION_DETECTION': {
      if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
        return { valid: false, error: `${type} payload must be an object` };
      }
      const p = ((payload as Record<string, unknown>) || {});
      if (p.tabId !== undefined && (typeof p.tabId !== 'number' || !Number.isInteger(p.tabId) || p.tabId < 0)) {
        return { valid: false, error: `${type} tabId must be a valid integer` };
      }
      return {
        valid: true,
        data: {
          nextSelectorHint:
            typeof p.nextSelectorHint === 'string' ? p.nextSelectorHint.trim().slice(0, 1000) : undefined,
          containerSelectorHint:
            typeof p.containerSelectorHint === 'string'
              ? p.containerSelectorHint.trim().slice(0, 1000)
              : undefined,
          ...(typeof p.tabId === 'number' ? { tabId: p.tabId } : {}),
        },
      };
    }

    case 'EXECUTE_CLICK_NEXT_PAGE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_CLICK_NEXT_PAGE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const selCheck = validateSelectorField(p.selector, 'EXECUTE_CLICK_NEXT_PAGE');
      if (!selCheck.valid) return selCheck;
      return {
        valid: true,
        data: {
          selector: selCheck.data,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          textMatch: typeof p.textMatch === 'string' ? p.textMatch.trim().slice(0, 200) : undefined,
          waitBeforeClickMs:
            typeof p.waitBeforeClickMs === 'number'
              ? Math.min(Math.max(p.waitBeforeClickMs, 0), 30000)
              : 150,
          waitForChange: p.waitForChange !== false,
          waitCondition:
            typeof p.waitCondition === 'string' ? p.waitCondition : 'dom_content_changed',
          waitSelector:
            typeof p.waitSelector === 'string' ? p.waitSelector.trim().slice(0, 1000) : undefined,
          timeoutMs:
            typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 10000,
          failIfMissing: p.failIfMissing !== false,
          failIfDisabled: p.failIfDisabled !== false,
          preventDuplicateClick: p.preventDuplicateClick !== false,
        },
      };
    }

    case 'EXECUTE_RESOLVE_NEXT_PAGE_URL': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_RESOLVE_NEXT_PAGE_URL requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const sourceMode =
        p.sourceMode === 'selector_href' || p.sourceMode === 'url_pattern'
          ? p.sourceMode
          : 'auto_detect';
      if (sourceMode === 'selector_href') {
        const selCheck = validateSelectorField(p.selector, 'EXECUTE_RESOLVE_NEXT_PAGE_URL');
        if (!selCheck.valid) return selCheck;
      }
      if (sourceMode === 'url_pattern') {
        if (typeof p.urlPattern !== 'string' || !p.urlPattern.trim()) {
          return { valid: false, error: 'EXECUTE_RESOLVE_NEXT_PAGE_URL requires a urlPattern' };
        }
        const trimmedPattern = p.urlPattern.trim().toLowerCase();
        if (FORBIDDEN_URL_PROTOCOLS.some((proto) => trimmedPattern.startsWith(proto))) {
          return { valid: false, error: 'Unsafe URL protocol in urlPattern is not allowed' };
        }
      }
      const visitedUrls = Array.isArray(p.visitedUrls)
        ? p.visitedUrls.filter((u): u is string => typeof u === 'string').slice(0, 1000)
        : [];
      return {
        valid: true,
        data: {
          sourceMode,
          selector: typeof p.selector === 'string' ? p.selector.trim().slice(0, 1000) : undefined,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          urlPattern: typeof p.urlPattern === 'string' ? p.urlPattern.trim().slice(0, 2048) : undefined,
          pageNumber: typeof p.pageNumber === 'number' ? Math.max(0, Math.floor(p.pageNumber)) : 1,
          visitedUrls,
          stopOnRepeatedUrl: p.stopOnRepeatedUrl !== false,
          failIfMissing: p.failIfMissing !== false,
        },
      };
    }

    case 'EXECUTE_WAIT_FOR_PAGE_CHANGE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'EXECUTE_WAIT_FOR_PAGE_CHANGE requires a payload object' };
      }
      const p = payload as Record<string, unknown>;
      const validConditions = new Set([
        'url_changed',
        'title_changed',
        'element_appeared',
        'element_disappeared',
        'element_text_changed',
        'dom_content_changed',
        'selector_available',
      ]);
      const condition =
        typeof p.condition === 'string' && validConditions.has(p.condition)
          ? p.condition
          : 'dom_content_changed';
      const needsSelector = new Set([
        'element_appeared',
        'element_disappeared',
        'element_text_changed',
        'selector_available',
      ]).has(condition);
      if (needsSelector) {
        const selCheck = validateSelectorField(p.selector, 'EXECUTE_WAIT_FOR_PAGE_CHANGE');
        if (!selCheck.valid) return selCheck;
      }
      return {
        valid: true,
        data: {
          condition,
          selector: typeof p.selector === 'string' ? p.selector.trim().slice(0, 1000) : undefined,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          previousValue: typeof p.previousValue === 'string' ? p.previousValue.slice(0, 2000) : undefined,
          baselineUrl: typeof p.baselineUrl === 'string' ? p.baselineUrl.slice(0, 2048) : undefined,
          baselineTitle: typeof p.baselineTitle === 'string' ? p.baselineTitle.slice(0, 500) : undefined,
          baselineDomFingerprint:
            typeof p.baselineDomFingerprint === 'string'
              ? p.baselineDomFingerprint.slice(0, 500)
              : undefined,
          baselineElementText:
            typeof p.baselineElementText === 'string' ? p.baselineElementText.slice(0, 1000) : undefined,
          timeoutMs:
            typeof p.timeoutMs === 'number' ? Math.min(Math.max(p.timeoutMs, 100), 60000) : 10000,
          pollIntervalMs:
            typeof p.pollIntervalMs === 'number'
              ? Math.min(Math.max(p.pollIntervalMs, 25), 2000)
              : 150,
        },
      };
    }

    case 'EXECUTE_INFINITE_SCROLL_STEP': {
      const p = (payload && typeof payload === 'object' && !Array.isArray(payload)
        ? payload
        : {}) as Record<string, unknown>;
      const scrollMode =
        p.scrollMode === 'distance' || p.scrollMode === 'container' ? p.scrollMode : 'bottom';
      if (scrollMode === 'container') {
        const selCheck = validateSelectorField(
          p.scrollContainerSelector,
          'EXECUTE_INFINITE_SCROLL_STEP'
        );
        if (!selCheck.valid) return selCheck;
      }
      return {
        valid: true,
        data: {
          scrollMode,
          scrollDistancePx:
            typeof p.scrollDistancePx === 'number'
              ? Math.min(Math.max(Math.floor(p.scrollDistancePx), 50), 25000)
              : 1200,
          scrollContainerSelector:
            typeof p.scrollContainerSelector === 'string'
              ? p.scrollContainerSelector.trim().slice(0, 1000)
              : undefined,
          selectorType: p.selectorType === 'xpath' ? 'xpath' : 'css',
          itemsSelector:
            typeof p.itemsSelector === 'string' ? p.itemsSelector.trim().slice(0, 1000) : undefined,
          stopSelector:
            typeof p.stopSelector === 'string' ? p.stopSelector.trim().slice(0, 1000) : undefined,
          waitAfterScrollMs:
            typeof p.waitAfterScrollMs === 'number'
              ? Math.min(Math.max(p.waitAfterScrollMs, 0), 30000)
              : 500,
        },
      };
    }

    case 'PAUSE_DOWNLOAD_QUEUE':
    case 'RESUME_DOWNLOAD_QUEUE': {
      return { valid: true, data: undefined };
    }

    case 'GET_DOWNLOADS_STATE': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'GET_DOWNLOADS_STATE payload must be an object' };
      }
      const p = payload as Record<string, unknown>;
      return {
        valid: true,
        data: {
          state:
            p.state === 'in_progress' ||
            p.state === 'completed' ||
            p.state === 'failed' ||
            p.state === 'cancelled'
              ? p.state
              : 'all',
          limit: typeof p.limit === 'number' ? Math.min(Math.max(Math.floor(p.limit), 1), 250) : 100,
          includeBrowserHistory: Boolean(p.includeBrowserHistory),
        },
      };
    }

    case 'CANCEL_DOWNLOAD': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'CANCEL_DOWNLOAD requires downloadId' };
      }
      const id = (payload as { downloadId?: unknown }).downloadId;
      if (
        (typeof id !== 'string' || !id.trim()) &&
        (typeof id !== 'number' || !Number.isInteger(id) || id < 0)
      ) {
        return { valid: false, error: 'CANCEL_DOWNLOAD requires a valid string or numeric downloadId' };
      }
      return { valid: true, data: { downloadId: typeof id === 'string' ? id.trim() : id } };
    }

    case 'RETRY_DOWNLOAD': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'RETRY_DOWNLOAD requires downloadId' };
      }
      const id = (payload as { downloadId?: unknown }).downloadId;
      if (typeof id !== 'string' || !id.trim()) {
        return { valid: false, error: 'RETRY_DOWNLOAD requires a valid string downloadId' };
      }
      return { valid: true, data: { downloadId: id.trim() } };
    }

    case 'CLEAR_DOWNLOAD_HISTORY': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'CLEAR_DOWNLOAD_HISTORY payload must be an object' };
      }
      const p = payload as Record<string, unknown>;
      return {
        valid: true,
        data: {
          downloadId:
            typeof p.downloadId === 'string' || typeof p.downloadId === 'number'
              ? p.downloadId
              : undefined,
          status:
            p.status === 'completed' || p.status === 'failed' || p.status === 'cancelled'
              ? p.status
              : undefined,
          eraseBrowserHistory: Boolean(p.eraseBrowserHistory),
        },
      };
    }

    case 'DOWNLOAD_STATE_UPDATED': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'DOWNLOAD_STATE_UPDATED requires a queue snapshot' };
      }
      const q = (payload as { queue?: unknown }).queue;
      if (!q || typeof q !== 'object') {
        return { valid: false, error: 'DOWNLOAD_STATE_UPDATED missing queue snapshot' };
      }
      return { valid: true, data: payload };
    }

    case 'GET_DOWNLOAD_CAPABILITIES': {
      return { valid: true, data: undefined };
    }

    case 'SHOW_DOWNLOAD_LOCATION': {
      if (payload === undefined || payload === null) {
        return { valid: true, data: {} };
      }
      if (typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'SHOW_DOWNLOAD_LOCATION payload must be an object' };
      }
      const p = payload as { downloadId?: unknown; openDefaultFolder?: unknown };
      if (
        p.downloadId !== undefined &&
        (typeof p.downloadId !== 'string' || !p.downloadId.trim()) &&
        (typeof p.downloadId !== 'number' || !Number.isInteger(p.downloadId) || p.downloadId < 0)
      ) {
        return { valid: false, error: 'SHOW_DOWNLOAD_LOCATION downloadId must be a valid string or non-negative integer' };
      }
      return {
        valid: true,
        data: {
          downloadId: typeof p.downloadId === 'string' ? p.downloadId.trim() : p.downloadId,
          openDefaultFolder: Boolean(p.openDefaultFolder),
        },
      };
    }

    case 'OPEN_DOWNLOAD_ITEM': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'OPEN_DOWNLOAD_ITEM requires a payload object' };
      }
      const id = (payload as { downloadId?: unknown }).downloadId;
      if (
        (typeof id !== 'string' || !id.trim()) &&
        (typeof id !== 'number' || !Number.isInteger(id) || id < 0)
      ) {
        return { valid: false, error: 'OPEN_DOWNLOAD_ITEM requires a valid string or numeric downloadId' };
      }
      return { valid: true, data: { downloadId: typeof id === 'string' ? id.trim() : id } };
    }

    case 'REMOVE_DOWNLOAD_FILE': {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
        return { valid: false, error: 'REMOVE_DOWNLOAD_FILE requires a payload object' };
      }
      const p = payload as { downloadId?: unknown; confirmed?: unknown };
      if (
        (typeof p.downloadId !== 'string' || !p.downloadId.trim()) &&
        (typeof p.downloadId !== 'number' || !Number.isInteger(p.downloadId) || p.downloadId < 0)
      ) {
        return { valid: false, error: 'REMOVE_DOWNLOAD_FILE requires a valid string or numeric downloadId' };
      }
      if (p.confirmed !== true) {
        return { valid: false, error: 'REMOVE_DOWNLOAD_FILE requires explicit user confirmation (confirmed: true).' };
      }
      return {
        valid: true,
        data: {
          downloadId: typeof p.downloadId === 'string' ? p.downloadId.trim() : p.downloadId,
          confirmed: true,
        },
      };
    }

    default:
      return { valid: false, error: `Unhandled message type: ${String(type)}` };
  }
}

export function validateIncomingMessage(
  msg: unknown
): ValidationCheckResult<QuickFlowMessageEnvelope> {
  if (!isValidMessageEnvelope(msg)) {
    return {
      valid: false,
      error: 'Invalid QuickFlow message envelope (missing channel, version, or valid type).',
    };
  }

  const payloadCheck = validateMessagePayload(msg.type, msg.payload);
  if (!payloadCheck.valid) {
    return {
      valid: false,
      error: payloadCheck.error || 'Invalid message payload.',
    };
  }

  return {
    valid: true,
    data: {
      ...msg,
      payload: payloadCheck.data as any,
    },
  };
}
