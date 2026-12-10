import {
  createMessageEnvelope,
  normalizeMessageResponse,
} from '../browser/messaging/messageClient';
import {
  AutomationDomResultData,
  ClickNextPageResultData,
  ExecuteClickNextPagePayload,
  ExecuteClickPayload,
  ExecuteDetectPaginationPayload,
  ExecuteExtractAttributePayload,
  ExecuteExtractElementInfoPayload,
  ExecuteExtractHtmlTablePayload,
  ExecuteExtractImageUrlPayload,
  ExecuteExtractJsonLdPayload,
  ExecuteExtractLinkPayload,
  ExecuteExtractMetaTagsPayload,
  ExecuteExtractMicrodataPayload,
  ExecuteExtractMultiplePayload,
  ExecuteExtractOpenGraphPayload,
  ExecuteExtractRepeatingRecordsPayload,
  ExecuteExtractTableColumnsPayload,
  ExecuteExtractTableRowsPayload,
  ExecuteExtractTextPayload,
  ExecuteGetAttributePayload,
  ExecuteGetElementCountPayload,
  ExecuteGetElementsDataPayload,
  ExecuteGetInputValuePayload,
  ExecuteGetTextPayload,
  ExecuteInfiniteScrollStepPayload,
  ExecuteResolveNextPageUrlPayload,
  ExecuteTypePayload,
  ExecuteWaitForPageChangePayload,
  InfiniteScrollStepResultData,
  PaginationDetectionResultData,
  PreviewStructuredExtractionPayload,
  PreviewStructuredExtractionResult,
  QuickFlowMessageType,
  ResolveNextPageUrlResultData,
  TestExtractionSelectorPayload,
  TestExtractionSelectorResult,
  WaitForElementPayload,
  WaitForPageChangeResultData,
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

  private async sendAutomationCommand<TResponse = AutomationDomResultData>(
    tabId: number,
    type: QuickFlowMessageType,
    payload: unknown,
    signal?: AbortSignal
  ): Promise<TResponse> {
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

    const runWithAbort = <T>(promise: Promise<T>): Promise<T> => {
      if (!signal) return promise;
      if (signal.aborted) {
        return Promise.reject(
          new ExecutionActionError('EXECUTION_CANCELLED', 'Workflow execution was cancelled.', false)
        );
      }
      return new Promise<T>((resolve, reject) => {
        const onAbort = () => {
          reject(
            new ExecutionActionError('EXECUTION_CANCELLED', 'Workflow execution was cancelled.', false)
          );
        };
        signal.addEventListener('abort', onAbort, { once: true });
        promise.then(
          (val) => {
            signal.removeEventListener('abort', onAbort);
            resolve(val);
          },
          (err) => {
            signal.removeEventListener('abort', onAbort);
            reject(err);
          }
        );
      });
    };

    const trySend = async (): Promise<unknown> => {
      return runWithAbort(this.adapter.tabs.sendMessage(tabId, envelope));
    };

    let rawResponse: unknown;
    try {
      rawResponse = await trySend();
    } catch (firstErr) {
      if (firstErr instanceof ExecutionActionError) {
        throw firstErr;
      }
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

    const normalized = normalizeMessageResponse<TResponse>(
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

  async executeExtractText(
    tabId: number,
    payload: ExecuteExtractTextPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_TEXT', payload, signal);
  }

  async executeExtractMultiple(
    tabId: number,
    payload: ExecuteExtractMultiplePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_MULTIPLE', payload, signal);
  }

  async executeExtractLink(
    tabId: number,
    payload: ExecuteExtractLinkPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_LINK', payload, signal);
  }

  async executeExtractImageUrl(
    tabId: number,
    payload: ExecuteExtractImageUrlPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_IMAGE_URL', payload, signal);
  }

  async executeExtractAttribute(
    tabId: number,
    payload: ExecuteExtractAttributePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_ATTRIBUTE', payload, signal);
  }

  async executeExtractElementInfo(
    tabId: number,
    payload: ExecuteExtractElementInfoPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_ELEMENT_INFO', payload, signal);
  }

  async testExtractionSelector(
    tabId: number,
    payload: TestExtractionSelectorPayload,
    signal?: AbortSignal
  ): Promise<TestExtractionSelectorResult> {
    return this.sendAutomationCommand<TestExtractionSelectorResult>(
      tabId,
      'TEST_EXTRACTION_SELECTOR',
      payload,
      signal
    );
  }

  async executeExtractHtmlTable(
    tabId: number,
    payload: ExecuteExtractHtmlTablePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_HTML_TABLE', payload, signal);
  }

  async executeExtractTableRows(
    tabId: number,
    payload: ExecuteExtractTableRowsPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_TABLE_ROWS', payload, signal);
  }

  async executeExtractTableColumns(
    tabId: number,
    payload: ExecuteExtractTableColumnsPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_TABLE_COLUMNS', payload, signal);
  }

  async executeExtractJsonLd(
    tabId: number,
    payload: ExecuteExtractJsonLdPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_JSON_LD', payload, signal);
  }

  async executeExtractMicrodata(
    tabId: number,
    payload: ExecuteExtractMicrodataPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_MICRODATA', payload, signal);
  }

  async executeExtractOpenGraph(
    tabId: number,
    payload: ExecuteExtractOpenGraphPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_OPEN_GRAPH', payload, signal);
  }

  async executeExtractMetaTags(
    tabId: number,
    payload: ExecuteExtractMetaTagsPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_META_TAGS', payload, signal);
  }

  async executeExtractRepeatingRecords(
    tabId: number,
    payload: ExecuteExtractRepeatingRecordsPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    return this.sendAutomationCommand(tabId, 'EXECUTE_EXTRACT_REPEATING_RECORDS', payload, signal);
  }

  async previewStructuredExtraction(
    tabId: number,
    payload: PreviewStructuredExtractionPayload,
    signal?: AbortSignal
  ): Promise<PreviewStructuredExtractionResult> {
    return this.sendAutomationCommand<PreviewStructuredExtractionResult>(
      tabId,
      'PREVIEW_STRUCTURED_EXTRACTION',
      payload,
      signal
    );
  }

  async detectPagination(
    tabId: number,
    payload: ExecuteDetectPaginationPayload = {},
    signal?: AbortSignal
  ): Promise<PaginationDetectionResultData> {
    return this.sendAutomationCommand<PaginationDetectionResultData>(
      tabId,
      'EXECUTE_DETECT_PAGINATION',
      payload,
      signal
    );
  }

  async clickNextPage(
    tabId: number,
    payload: ExecuteClickNextPagePayload,
    signal?: AbortSignal
  ): Promise<ClickNextPageResultData> {
    return this.sendAutomationCommand<ClickNextPageResultData>(
      tabId,
      'EXECUTE_CLICK_NEXT_PAGE',
      payload,
      signal
    );
  }

  async resolveNextPageUrl(
    tabId: number,
    payload: ExecuteResolveNextPageUrlPayload,
    signal?: AbortSignal
  ): Promise<ResolveNextPageUrlResultData> {
    return this.sendAutomationCommand<ResolveNextPageUrlResultData>(
      tabId,
      'EXECUTE_RESOLVE_NEXT_PAGE_URL',
      payload,
      signal
    );
  }

  async waitForPageChange(
    tabId: number,
    payload: ExecuteWaitForPageChangePayload,
    signal?: AbortSignal
  ): Promise<WaitForPageChangeResultData> {
    return this.sendAutomationCommand<WaitForPageChangeResultData>(
      tabId,
      'EXECUTE_WAIT_FOR_PAGE_CHANGE',
      payload,
      signal
    );
  }

  async getTabMeta(tabId: number): Promise<{ url: string; title: string }> {
    try {
      const tabInfo = await this.adapter.tabs.getTabInfo(tabId);
      return {
        url: tabInfo.url || '',
        title: tabInfo.title || '',
      };
    } catch {
      return { url: '', title: '' };
    }
  }

  async infiniteScrollStep(
    tabId: number,
    payload: ExecuteInfiniteScrollStepPayload,
    signal?: AbortSignal
  ): Promise<InfiniteScrollStepResultData> {
    return this.sendAutomationCommand<InfiniteScrollStepResultData>(
      tabId,
      'EXECUTE_INFINITE_SCROLL_STEP',
      payload,
      signal
    );
  }
}
