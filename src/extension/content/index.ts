import { browserAdapter } from '../../core/browser/adapter';
import {
  ExecuteClickPayload,
  ExecuteExtractAttributePayload,
  ExecuteExtractElementInfoPayload,
  ExecuteExtractImageUrlPayload,
  ExecuteExtractLinkPayload,
  ExecuteExtractMultiplePayload,
  ExecuteExtractTextPayload,
  ExecuteGetAttributePayload,
  ExecuteGetElementCountPayload,
  ExecuteGetElementsDataPayload,
  ExecuteGetInputValuePayload,
  ExecuteGetTextPayload,
  ExecuteTypePayload,
  TestExtractionSelectorPayload,
  WaitForElementPayload,
} from '../../core/browser/messaging/messageTypes';
import {
  isRestrictedBrowserUrl,
  validateIncomingMessage,
} from '../../core/browser/messaging/messageValidation';
import { IContentBridgeCapabilities } from '../../core/browser/types';
import {
  ContentActionError,
  performClickAction,
  performGetAttributeAction,
  performGetElementCountAction,
  performGetElementsDataAction,
  performGetInputValueAction,
  performGetTextAction,
  performTypeAction,
  performWaitForElement,
} from './domActions';
import { DOMExtractionService } from './DOMExtractionService';

const INIT_FLAG = '__quickflowContentScriptInitialized';

/**
 * Typed content capability descriptor connected to real DOM actions in Phase 5.
 */
export const contentBridgeCapabilities: IContentBridgeCapabilities = {
  async detectElement(selector, selectorType) {
    if (typeof document === 'undefined') return { found: false, count: 0 };
    if (selectorType === 'css') {
      const matches = document.querySelectorAll(selector);
      return { found: matches.length > 0, count: matches.length };
    }
    const res = document.evaluate(selector, document, null, 7, null);
    return { found: res.snapshotLength > 0, count: res.snapshotLength };
  },
  async interactElement(selector, action, value) {
    if (typeof document === 'undefined') return { performed: false };
    if (action === 'click') {
      await performClickAction(document, { selector });
      return { performed: true };
    }
    if (action === 'type') {
      await performTypeAction(document, { selector, text: value || '' });
      return { performed: true };
    }
    return { performed: false };
  },
  async extractText(selector, attribute) {
    if (typeof document === 'undefined') return { value: null };
    const res = await performGetTextAction(document, {
      selector,
      extractAttribute: attribute || 'innerText',
    });
    return { value: res.value ?? null };
  },
  async waitForElement(selector, timeoutMs) {
    if (typeof document === 'undefined') return { found: false };
    const res = await performWaitForElement(document, { selector, timeoutMs });
    return { found: Boolean(res.found) };
  },
};

function mapContentError(err: unknown, requestId?: string) {
  if (err instanceof ContentActionError) {
    return {
      ok: false,
      requestId,
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    };
  }
  return {
    ok: false,
    requestId,
    error: {
      code: 'BROWSER_API_FAILURE',
      message: err instanceof Error ? err.message : 'Unexpected DOM interaction error.',
    },
  };
}

function initQuickFlowContentScript(): void {
  if (typeof globalThis === 'undefined' || typeof location === 'undefined' || typeof document === 'undefined') {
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
  browserAdapter.runtime.onMessage(async (rawMessage) => {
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

    try {
      switch (msg.type) {
        case 'CONTENT_PING':
          return {
            ok: true,
            requestId: msg.requestId,
            data: {
              alive: true,
              readyState: document.readyState,
              url: location.href,
              restricted: false,
              phase: 5,
            },
          };

        case 'CONTENT_PAGE_METADATA':
          return {
            ok: true,
            requestId: msg.requestId,
            data: {
              title: document.title,
              url: location.href,
              readyState: document.readyState,
              frameCount: typeof window !== 'undefined' && window.frames ? window.frames.length : 0,
            },
          };

        case 'EXECUTE_CLICK': {
          const data = await performClickAction(document, msg.payload as ExecuteClickPayload);
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_TYPE': {
          const data = await performTypeAction(document, msg.payload as ExecuteTypePayload);
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_GET_TEXT': {
          const data = await performGetTextAction(document, msg.payload as ExecuteGetTextPayload);
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_GET_ATTRIBUTE': {
          const data = await performGetAttributeAction(
            document,
            msg.payload as ExecuteGetAttributePayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_GET_INPUT_VALUE': {
          const data = await performGetInputValueAction(
            document,
            msg.payload as ExecuteGetInputValuePayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_GET_ELEMENT_COUNT': {
          const data = await performGetElementCountAction(
            document,
            msg.payload as ExecuteGetElementCountPayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_GET_ELEMENTS_DATA': {
          const data = await performGetElementsDataAction(
            document,
            msg.payload as ExecuteGetElementsDataPayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'WAIT_FOR_ELEMENT': {
          const data = await performWaitForElement(document, msg.payload as WaitForElementPayload);
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_EXTRACT_TEXT': {
          const data = await DOMExtractionService.extractText(
            document,
            msg.payload as ExecuteExtractTextPayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_EXTRACT_MULTIPLE': {
          const data = await DOMExtractionService.extractMultiple(
            document,
            msg.payload as ExecuteExtractMultiplePayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_EXTRACT_LINK': {
          const data = await DOMExtractionService.extractLink(
            document,
            msg.payload as ExecuteExtractLinkPayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_EXTRACT_IMAGE_URL': {
          const data = await DOMExtractionService.extractImageUrl(
            document,
            msg.payload as ExecuteExtractImageUrlPayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_EXTRACT_ATTRIBUTE': {
          const data = await DOMExtractionService.extractAttribute(
            document,
            msg.payload as ExecuteExtractAttributePayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'EXECUTE_EXTRACT_ELEMENT_INFO': {
          const data = await DOMExtractionService.extractElementInfo(
            document,
            msg.payload as ExecuteExtractElementInfoPayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        case 'TEST_EXTRACTION_SELECTOR': {
          const data = DOMExtractionService.testSelector(
            document,
            msg.payload as TestExtractionSelectorPayload
          );
          return { ok: true, requestId: msg.requestId, data };
        }

        default:
          return {
            ok: false,
            requestId: msg.requestId,
            error: {
              code: 'INVALID_MESSAGE',
              message: `Content script does not handle message type "${msg.type}".`,
            },
          };
      }
    } catch (err) {
      return mapContentError(err, msg.requestId);
    }
  });
}

initQuickFlowContentScript();
