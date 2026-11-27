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
  'EXECUTE_CLICK',
  'EXECUTE_TYPE',
  'EXECUTE_GET_TEXT',
  'EXECUTE_GET_ATTRIBUTE',
  'EXECUTE_GET_INPUT_VALUE',
  'EXECUTE_GET_ELEMENT_COUNT',
  'EXECUTE_GET_ELEMENTS_DATA',
  'WAIT_FOR_ELEMENT',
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
    case 'CLEAR_EXECUTION_LOGS': {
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
      if (view !== undefined && !['canvas', 'workflows', 'settings', 'logs', 'running'].includes(String(view))) {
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
      const wf = (payload as { workflow?: unknown }).workflow as Record<string, unknown> | undefined;
      if (!wf || typeof wf !== 'object' || typeof wf.id !== 'string' || !Array.isArray(wf.nodes) || !Array.isArray(wf.edges)) {
        return { valid: false, error: 'Invalid workflow structure provided for execution' };
      }
      return { valid: true, data: { workflow: wf } };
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
