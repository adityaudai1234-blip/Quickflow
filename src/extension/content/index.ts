import { browserAdapter } from '../../core/browser/adapter';
import {
  isRestrictedBrowserUrl,
  validateIncomingMessage,
} from '../../core/browser/messaging/messageValidation';
import { IContentBridgeCapabilities } from '../../core/browser/types';

const INIT_FLAG = '__quickflowContentScriptInitialized';

/**
 * Prepared Phase 5 DOM bridge contract — execution methods are intentionally unimplemented in Phase 4.
 */
export const phase5BridgeContract: IContentBridgeCapabilities = {
  async detectElement() {
    throw new Error('DOM element detection is reserved for Phase 5.');
  },
  async interactElement() {
    throw new Error('DOM interaction is reserved for Phase 5.');
  },
  async extractText() {
    throw new Error('Text extraction is reserved for Phase 5.');
  },
  async waitForElement() {
    throw new Error('Element waiting is reserved for Phase 5.');
  },
};

function initQuickFlowContentScript(): void {
  if (typeof globalThis === 'undefined' || typeof location === 'undefined') {
    return;
  }

  // Safety guard: never attach to restricted internal browser or store pages
  if (isRestrictedBrowserUrl(location.href)) {
    return;
  }

  // Idempotency guard against duplicate listener registration during reinjection or SPA navigation
  const globalRecord = globalThis as Record<string, unknown>;
  if (globalRecord[INIT_FLAG] === true) {
    return;
  }
  globalRecord[INIT_FLAG] = true;

  // Register safe, strictly validated message listener isolated from webpage JS context
  browserAdapter.runtime.onMessage((rawMessage) => {
    const check = validateIncomingMessage(rawMessage);
    if (!check.valid || !check.data) {
      return {
        ok: false,
        error: {
          code: 'INVALID_MESSAGE',
          message: check.error || 'Rejected invalid message in content script.',
        },
      };
    }

    const msg = check.data;

    switch (msg.type) {
      case 'CONTENT_PING':
        return {
          ok: true,
          requestId: msg.requestId,
          data: {
            alive: true,
            readyState: typeof document !== 'undefined' ? document.readyState : 'unknown',
            url: location.href,
            restricted: false,
            phase: 4,
          },
        };

      case 'CONTENT_PAGE_METADATA':
        return {
          ok: true,
          requestId: msg.requestId,
          data: {
            title: typeof document !== 'undefined' ? document.title : '',
            url: location.href,
            readyState: typeof document !== 'undefined' ? document.readyState : 'unknown',
            frameCount: typeof window !== 'undefined' && window.frames ? window.frames.length : 0,
          },
        };

      default:
        return {
          ok: false,
          requestId: msg.requestId,
          error: {
            code: 'INVALID_MESSAGE',
            message: `Content script does not support message type "${msg.type}" in Phase 4.`,
          },
        };
    }
  });
}

initQuickFlowContentScript();
