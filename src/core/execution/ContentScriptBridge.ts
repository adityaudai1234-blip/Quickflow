import {
  createMessageEnvelope,
  normalizeMessageResponse,
} from '../browser/messaging/messageClient';
import {
  AutomationDomResultData,
  ExecuteClickPayload,
  ExecuteGetAttributePayload,
  ExecuteGetElementCountPayload,
  ExecuteGetElementsDataPayload,
  ExecuteGetInputValuePayload,
  ExecuteGetTextPayload,
  ExecuteTypePayload,
  WaitForElementPayload,
} from '../browser/messaging/messageTypes';
import { isRestrictedBrowserUrl } from '../browser/messaging/messageValidation';
import { BrowserAdapterError, IBrowserCompatibilityAdapter } from '../browser/types';
import { ExecutionErrorCode } from './types';

export class ExecutionActionError extends Error {
  public readonly code: ExecutionErrorCode;
  public readonly recoverable: boolean;
  public readonly details?: string;

  constructor(
    code: ExecutionErrorCode,
    message: string,
    recoverable = false,
    details?: string
  ) {
    super(message);
    this.name = 'ExecutionActionError';
    this.code = code;
    this.recoverable = recoverable;
    this.details = details;
  }
}

export class ContentScriptBridge {
  constructor(private readonly adapter: IBrowserCompatibilityAdapter) {}

  private async ensureNotAborted(signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      throw new ExecutionActionError(
        'EXECUTION_CANCELLED',
        'Workflow execution was cancelled.',
        false
      );
    }
  }

  private async sendAutomationCommand<
    K extends
      | 'EXECUTE_CLICK'
      | 'EXECUTE_TYPE'
      | 'EXECUTE_GET_TEXT'
      | 'EXECUTE_GET_ATTRIBUTE'
      | 'EXECUTE_GET_INPUT_VALUE'
      | 'EXECUTE_GET_ELEMENT_COUNT'
      | 'EXECUTE_GET_ELEMENTS_DATA'
      | 'WAIT_FOR_ELEMENT'
  >(
    tabId: number,
    type: K,
    payload:
      | ExecuteClickPayload
      | ExecuteTypePayload
      | ExecuteGetTextPayload
      | ExecuteGetAttributePayload
      | ExecuteGetInputValuePayload
      | ExecuteGetElementCountPayload
      | ExecuteGetElementsDataPayload
      | WaitForElementPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    await this.ensureNotAborted(signal);

    // Verify tab exists and check for restricted URLs before messaging/injecting
    let tabInfo;
    try {
      tabInfo = await this.adapter.tabs.getTabInfo(tabId);
    } catch (err) {
      if (err instanceof BrowserAdapterError && err.code === 'TAB_NOT_FOUND') {
        throw new ExecutionActionError(
          'TAB_CLOSED',
          `Target browser tab #${tabId} is closed or no longer exists.`,
          false,
          err.message
        );
      }
      throw new ExecutionActionError(
        'BROWSER_API_FAILURE',
        err instanceof Error ? err.message : `Unable to inspect tab #${tabId}.`,
        false
      );
    }

    if (tabInfo.url && isRestrictedBrowserUrl(tabInfo.url)) {
      throw new ExecutionActionError(
        'RESTRICTED_PAGE',
        `Cannot automate restricted browser page (${tabInfo.url}).`,
        false
      );
    }

    const envelope = createMessageEnvelope(type, payload as any);

    const trySend = async (): Promise<unknown> => {
      return this.adapter.tabs.sendMessage(tabId, envelope);
    };

    let rawResponse: unknown;
    try {
      rawResponse = await trySend();
    } catch (firstErr) {
      const isMissingReceiver =
        firstErr instanceof BrowserAdapterError &&
        firstErr.code === 'RECEIVER_UNAVAILABLE';

      if (!isMissingReceiver) {
        if (firstErr instanceof BrowserAdapterError && firstErr.code === 'TAB_NOT_FOUND') {
          throw new ExecutionActionError('TAB_CLOSED', `Tab #${tabId} closed during action.`);
        }
        throw new ExecutionActionError(
          'CONTENT_SCRIPT_UNAVAILABLE',
          firstErr instanceof Error ? firstErr.message : 'Unable to reach content script.',
          false
        );
      }

      // Attempt programmatic content script injection if permitted
      try {
        await this.adapter.scripting.executeScript({
          target: { tabId },
          files: ['content/content.js'],
        });
      } catch (injectErr) {
        const msg = injectErr instanceof Error ? injectErr.message : String(injectErr);
        const lower = msg.toLowerCase();
        if (lower.includes('permission') || lower.includes('access') || lower.includes('host')) {
          throw new ExecutionActionError(
            'PERMISSION_DENIED',
            'Missing optional "scripting" or host permission to access this webpage. Grant permissions in Settings.',
            false,
            msg
          );
        }
        if (lower.includes('no tab') || lower.includes('cannot access')) {
          throw new ExecutionActionError(
            'CONTENT_SCRIPT_UNAVAILABLE',
            `Cannot inject content script into tab #${tabId}: ${msg}`,
            false,
            msg
          );
        }
        throw new ExecutionActionError(
          'CONTENT_SCRIPT_UNAVAILABLE',
          `Content script injection failed for tab #${tabId}: ${msg}`,
          false,
          msg
        );
      }

      await this.ensureNotAborted(signal);

      // Retry message once content script is attached
      try {
        rawResponse = await trySend();
      } catch (retryErr) {
        throw new ExecutionActionError(
          'CONTENT_SCRIPT_UNAVAILABLE',
          retryErr instanceof Error
            ? `Content script did not respond after injection: ${retryErr.message}`
            : 'Content script unavailable after injection.',
          false
        );
      }
    }

    await this.ensureNotAborted(signal);

    const normalized = normalizeMessageResponse<AutomationDomResultData>(
      rawResponse,
      envelope.requestId
    );

    if (!normalized.ok) {
      const code = (normalized.error.code as ExecutionErrorCode) || 'BROWSER_API_FAILURE';
      throw new ExecutionActionError(
        code,
        normalized.error.message || 'DOM action failed.',
        false
      );
    }

    return normalized.data;
  }

  async executeClick(
    tabId: number,
    payload: ExecuteClickPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_CLICK', payload, signal);
  }

  async executeType(
    tabId: number,
    payload: ExecuteTypePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_TYPE', payload, signal);
  }

  async executeGetText(
    tabId: number,
    payload: ExecuteGetTextPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_GET_TEXT', payload, signal);
  }

  async executeGetAttribute(
    tabId: number,
    payload: ExecuteGetAttributePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_GET_ATTRIBUTE', payload, signal);
  }

  async executeGetInputValue(
    tabId: number,
    payload: ExecuteGetInputValuePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_GET_INPUT_VALUE', payload, signal);
  }

  async executeGetElementCount(
    tabId: number,
    payload: ExecuteGetElementCountPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_GET_ELEMENT_COUNT', payload, signal);
  }

  async executeGetElementsData(
    tabId: number,
    payload: ExecuteGetElementsDataPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_GET_ELEMENTS_DATA', payload, signal);
  }

  async waitForElement(
    tabId: number,
    payload: WaitForElementPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'WAIT_FOR_ELEMENT', payload, signal);
  }
}
