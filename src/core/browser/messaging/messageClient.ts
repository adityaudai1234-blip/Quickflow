import { browserAdapter } from '../adapter';
import { BrowserAdapterError } from '../types';
import {
  MessagePayloadMap,
  MessageResponseMap,
  QuickFlowMessageEnvelope,
  QuickFlowMessageType,
  QuickFlowResponse,
} from './messageTypes';

function createRequestId(): string {
  return `qf_msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createMessageEnvelope<K extends QuickFlowMessageType>(
  type: K,
  payload?: MessagePayloadMap[K]
): QuickFlowMessageEnvelope<K> {
  return {
    channel: 'quickflow',
    version: 1,
    type,
    payload,
    requestId: createRequestId(),
    timestamp: Date.now(),
  };
}

export function normalizeMessageResponse<T>(
  rawResponse: unknown,
  fallbackRequestId?: string
): QuickFlowResponse<T> {
  if (!rawResponse || typeof rawResponse !== 'object') {
    return {
      ok: false,
      error: {
        code: 'INVALID_MESSAGE',
        message: 'Empty or non-object response received from background context.',
      },
      requestId: fallbackRequestId,
    };
  }

  const candidate = rawResponse as Partial<QuickFlowResponse<T>>;
  if (candidate.ok === true && 'data' in candidate) {
    return {
      ok: true,
      data: candidate.data as T,
      requestId: candidate.requestId || fallbackRequestId,
    };
  }

  if (candidate.ok === false && candidate.error) {
    return {
      ok: false,
      error: {
        code: candidate.error.code || 'UNKNOWN_ERROR',
        message: candidate.error.message || 'Message execution failed.',
      },
      requestId: candidate.requestId || fallbackRequestId,
    };
  }

  return {
    ok: false,
    error: {
      code: 'INVALID_MESSAGE',
      message: 'Malformed QuickFlow response structure.',
    },
    requestId: fallbackRequestId,
  };
}

/**
 * Send a strongly typed runtime message to the extension background context.
 */
export async function sendRuntimeMessage<K extends QuickFlowMessageType>(
  type: K,
  payload?: MessagePayloadMap[K],
  timeoutMs = 5000
): Promise<QuickFlowResponse<MessageResponseMap[K]>> {
  const envelope = createMessageEnvelope(type, payload);

  if (!browserAdapter.isExtensionContext) {
    return {
      ok: false,
      error: {
        code: 'API_UNAVAILABLE',
        message: 'Runtime messaging is only active inside a Chrome or Firefox extension environment.',
      },
      requestId: envelope.requestId,
    };
  }

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(
          new BrowserAdapterError(
            'TIMEOUT',
            `Timed out waiting for response to ${type}`,
            browserAdapter.platform
          )
        );
      }, timeoutMs);
    });

    const rawResponse = await Promise.race([
      browserAdapter.runtime.sendMessage(envelope),
      timeoutPromise,
    ]);

    return normalizeMessageResponse<MessageResponseMap[K]>(rawResponse, envelope.requestId);
  } catch (err) {
    const code = err instanceof BrowserAdapterError ? err.code : 'RECEIVER_UNAVAILABLE';
    const message = err instanceof Error ? err.message : 'Unable to reach extension background context.';
    return {
      ok: false,
      error: { code, message },
      requestId: envelope.requestId,
    };
  }
}

/**
 * Send a strongly typed message to a content script in a specific browser tab.
 */
export async function sendTabMessage<K extends QuickFlowMessageType>(
  tabId: number,
  type: K,
  payload?: MessagePayloadMap[K],
  timeoutMs = 4000
): Promise<QuickFlowResponse<MessageResponseMap[K]>> {
  const envelope = createMessageEnvelope(type, payload);

  if (!browserAdapter.isExtensionContext) {
    return {
      ok: false,
      error: {
        code: 'API_UNAVAILABLE',
        message: 'Tab messaging is only available inside a Chrome or Firefox extension environment.',
      },
      requestId: envelope.requestId,
    };
  }

  try {
    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => {
        reject(
          new BrowserAdapterError(
            'TIMEOUT',
            `Timed out waiting for tab ${tabId} response to ${type}`,
            browserAdapter.platform
          )
        );
      }, timeoutMs);
    });

    const rawResponse = await Promise.race([
      browserAdapter.tabs.sendMessage(tabId, envelope),
      timeoutPromise,
    ]);

    return normalizeMessageResponse<MessageResponseMap[K]>(rawResponse, envelope.requestId);
  } catch (err) {
    const code = err instanceof BrowserAdapterError ? err.code : 'RECEIVER_UNAVAILABLE';
    const message = err instanceof Error ? err.message : `Tab ${tabId} receiver unavailable.`;
    return {
      ok: false,
      error: { code, message },
      requestId: envelope.requestId,
    };
  }
}
