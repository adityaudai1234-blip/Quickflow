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
    case 'CONTENT_PAGE_METADATA': {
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
      if (view !== undefined && !['canvas', 'workflows', 'settings', 'logs'].includes(String(view))) {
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
