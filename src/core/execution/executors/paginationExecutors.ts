import {
  DuplicateDetectionService,
  parseFieldList,
} from '../../extraction/DuplicateDetectionService';
import {
  ResultCombineError,
  ResultCombinerService,
} from '../../extraction/ResultCombinerService';
import {
  ClickNextPageConfig,
  CombineExtractedResultsConfig,
  DetectPaginationConfig,
  ExtractAcrossPagesConfig,
  NavigateNextPageConfig,
  RemoveDuplicateRecordsConfig,
  WaitForPageChangeConfig,
} from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import {
  NodeActionResult,
  NodeExecutorContext,
  NodeExecutorFn,
  PaginationState,
  PaginationStopReason,
} from '../types';
import {
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicString,
} from '../variables';

function resolveTemplate(raw: unknown, ctx: NodeExecutorContext): string {
  const str = typeof raw === 'string' ? raw : '';
  if (!str) return '';
  if (!ctx.variableManager || !hasDynamicReferences(str)) return str;
  return resolveDynamicString(str, ctx.variableManager);
}

const PAGE_NUMBER_TOKEN_SENTINEL = '__QUICKFLOW_PAGENUMBER_PLACEHOLDER__';

export function resolveUrlPatternTemplate(
  raw: unknown,
  variableManager?: NodeExecutorContext['variableManager']
): string {
  const str = typeof raw === 'string' ? raw : '';
  if (!str) return '';
  const masked = str.replace(/\{\{\s*pageNumber\s*\}\}/gi, PAGE_NUMBER_TOKEN_SENTINEL);
  const resolved =
    variableManager && hasDynamicReferences(masked)
      ? resolveDynamicString(masked, variableManager)
      : masked;
  return resolved.replaceAll(PAGE_NUMBER_TOKEN_SENTINEL, '{{pageNumber}}');
}

function setVariableIfValid(
  ctx: NodeExecutorContext,
  name: string | undefined,
  value: unknown,
  type?: 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null'
): void {
  const trimmed = (name || '').trim();
  if (!trimmed || !isValidVariableName(trimmed)) return;
  if (ctx.variableManager) {
    ctx.variableManager.setVariable(trimmed, value, {
      type,
      sourceNodeId: ctx.node.id,
    });
    ctx.context.variables = ctx.variableManager.toRecord();
    ctx.context.variableEntries = ctx.variableManager.toEntryRecord();
  } else {
    ctx.context.variables[trimmed] = value;
  }
}

export function clonePaginationState(state: PaginationState): PaginationState {
  return {
    ...state,
    visitedUrls: [...state.visitedUrls],
    completedPages: [...state.completedPages],
  };
}

export function syncPaginationContextAndVariables(
  ctx: NodeExecutorContext,
  state: PaginationState,
  extras?: {
    pageResults?: unknown[];
    allRecords?: unknown[];
    uniqueRecords?: unknown[];
  }
): void {
  const cloned = clonePaginationState(state);
  ctx.context.paginationState = cloned;
  setVariableIfValid(ctx, 'paginationState', cloned, 'object');
  setVariableIfValid(ctx, 'currentPage', cloned.currentPage, 'number');
  setVariableIfValid(ctx, 'totalPagesProcessed', cloned.processedPages, 'number');
  setVariableIfValid(ctx, 'totalRecords', cloned.extractedRecords, 'number');
  if (extras?.pageResults !== undefined) {
    setVariableIfValid(ctx, 'pageResults', extras.pageResults, 'array');
  }
  if (extras?.allRecords !== undefined) {
    setVariableIfValid(ctx, 'allRecords', extras.allRecords, 'array');
  }
  if (extras?.uniqueRecords !== undefined) {
    setVariableIfValid(ctx, 'uniqueRecords', extras.uniqueRecords, 'array');
  }
}

function attachPageMetadataToItems(
  items: unknown[],
  pageNumber: number,
  sourceUrl: string,
  includePageMetadata: boolean
): unknown[] {
  if (!includePageMetadata) return items;
  return items.map((item) => {
    if (item && typeof item === 'object' && !Array.isArray(item)) {
      const copy: Record<string, unknown> = { ...(item as Record<string, unknown>) };
      if (!('pageNumber' in copy)) copy.pageNumber = pageNumber;
      if (!('sourceUrl' in copy)) copy.sourceUrl = sourceUrl;
      return copy;
    }
    return item;
  });
}

function stableRecordSignature(item: unknown): string {
  try {
    return JSON.stringify(item);
  } catch {
    return String(item);
  }
}

export function createDetectPaginationExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as Partial<DetectPaginationConfig>;
    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    const nextSelectorHint = resolveTemplate(cfg.nextSelectorHint, ctx).trim() || undefined;
    const containerSelectorHint =
      resolveTemplate(cfg.containerSelectorHint, ctx).trim() || undefined;

    const detected = await actions.contentBridge.detectPagination(
      tabId,
      { nextSelectorHint, containerSelectorHint },
      ctx.signal
    );

    if (cfg.required && !detected.hasPagination) {
      throw new ExecutionActionError(
        'ELEMENT_NOT_FOUND',
        'Pagination controls were required but none were detected on the active page.'
      );
    }

    const varName = (cfg.variableName || 'paginationInfo').trim() || 'paginationInfo';
    setVariableIfValid(ctx, varName, detected, 'object');
    ctx.context.lastActionOutput = detected;

    ctx.log(
      detected.hasPagination ? 'info' : 'warning',
      detected.hasPagination
        ? `Detected pagination (${detected.paginationType}, hasNext=${detected.hasNextPage}, page=${detected.currentPage ?? '?'})`
        : 'No pagination controls detected on the current page.',
      undefined,
      'pagination',
      {
        paginationType: detected.paginationType,
        hasNextPage: detected.hasNextPage,
        currentPage: detected.currentPage,
        isNextDisabled: detected.isNextDisabled,
        confidence: detected.confidence,
      }
    );

    return {
      ok: true,
      summary: detected.hasPagination
        ? `Detected ${detected.paginationType}${detected.hasNextPage ? ' (next ready)' : ' (no next)'}`
        : 'No pagination detected',
      data: {
        hasPagination: detected.hasPagination,
        hasNextPage: detected.hasNextPage,
        paginationType: detected.paginationType,
        currentPage: detected.currentPage,
        nextButtonSelector: detected.nextButtonSelector,
        nextPageUrl: detected.nextPageUrl,
        variableName: varName,
      },
      signal: { type: 'NEXT' },
    };
  };
}

export function createClickNextPageExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as Partial<ClickNextPageConfig>;
    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    const selector = resolveTemplate(cfg.selector, ctx).trim();
    if (!selector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Next page selector cannot be empty.');
    }

    const waitSelector = resolveTemplate(cfg.waitSelector, ctx).trim() || undefined;
    const textMatch = resolveTemplate(cfg.textMatch, ctx).trim() || undefined;

    if (ctx.context.paginationState) {
      ctx.context.paginationState.navigationAttempts += 1;
      ctx.context.paginationState.lastCheckpointPhase = 'navigating_next';
    }

    const result = await actions.contentBridge.clickNextPage(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        textMatch,
        waitBeforeClickMs: cfg.waitBeforeClickMs ?? 150,
        waitForChange: cfg.waitForChange !== false,
        waitCondition: cfg.waitCondition || 'dom_content_changed',
        waitSelector,
        timeoutMs: cfg.timeoutMs ?? 10000,
        failIfMissing: cfg.failIfMissing !== false,
        failIfDisabled: cfg.failIfDisabled !== false,
        preventDuplicateClick: cfg.preventDuplicateClick !== false,
      },
      ctx.signal
    );

    if (cfg.variableName) {
      setVariableIfValid(ctx, cfg.variableName, result, 'object');
    }
    ctx.context.lastActionOutput = result;

    if (ctx.context.paginationState) {
      if (result.currentUrl && !ctx.context.paginationState.visitedUrls.includes(result.currentUrl)) {
        ctx.context.paginationState.visitedUrls.push(result.currentUrl);
      }
      ctx.context.paginationState.lastCheckpointPhase = 'page_completed';
      ctx.context.paginationState.lastCompletedPageUrl = result.currentUrl;
      syncPaginationContextAndVariables(ctx, ctx.context.paginationState);
    }

    ctx.log(
      result.clicked ? 'success' : 'warning',
      result.clicked
        ? `Clicked next page button "${selector}" (${result.changed ? 'page updated' : 'click dispatched'})`
        : `Next page button not clicked (${result.reason || 'unavailable'})`,
      undefined,
      'pagination',
      {
        clicked: result.clicked,
        reason: result.reason,
        previousUrl: result.previousUrl,
        currentUrl: result.currentUrl,
        changed: result.changed,
      }
    );

    return {
      ok: true,
      summary: result.clicked
        ? `Clicked next page (${result.durationMs}ms)`
        : `Next unavailable (${result.reason || 'stopped'})`,
      data: result as unknown as Record<string, unknown>,
      signal: { type: 'NEXT' },
    };
  };
}

export function createNavigateNextPageExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as Partial<NavigateNextPageConfig>;
    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    const selector = resolveTemplate(cfg.selector, ctx).trim() || undefined;
    const urlPattern = resolveUrlPatternTemplate(cfg.urlPattern, ctx.variableManager).trim() || undefined;
    const rawPageNumber =
      cfg.pageNumber !== undefined && cfg.pageNumber !== ''
        ? resolveTemplate(String(cfg.pageNumber), ctx)
        : String((ctx.context.paginationState?.currentPage ?? 0) + 1);
    const parsedPage = Math.max(1, parseInt(rawPageNumber, 10) || 1);
    const visitedUrls = ctx.context.paginationState?.visitedUrls || [];

    const resolved = await actions.contentBridge.resolveNextPageUrl(
      tabId,
      {
        sourceMode: cfg.sourceMode || 'auto_detect',
        selector,
        selectorType: cfg.selectorType || 'css',
        urlPattern,
        pageNumber: parsedPage,
        visitedUrls,
        stopOnRepeatedUrl: cfg.stopOnRepeatedUrl !== false,
        failIfMissing: cfg.failIfMissing !== false,
      },
      ctx.signal
    );

    if (resolved.repeated && cfg.stopOnRepeatedUrl !== false) {
      if (cfg.failIfMissing !== false) {
        throw new ExecutionActionError(
          'REPEATED_URL_DETECTED',
          `Next page URL "${resolved.nextUrl}" was already visited or matches the current URL.`
        );
      }
      const resObj = { navigated: false, repeated: true, url: resolved.nextUrl };
      if (cfg.variableName) setVariableIfValid(ctx, cfg.variableName, resObj, 'object');
      ctx.context.lastActionOutput = resObj;
      return {
        ok: true,
        summary: 'Stopped: repeated next URL detected',
        data: resObj,
        signal: { type: 'NEXT' },
      };
    }

    if (!resolved.found || !resolved.nextUrl) {
      if (cfg.failIfMissing !== false) {
        throw new ExecutionActionError(
          'NEXT_URL_MISSING',
          'Could not resolve a valid next page URL.'
        );
      }
      const resObj = { navigated: false, found: false, reason: resolved.reason || 'missing' };
      if (cfg.variableName) setVariableIfValid(ctx, cfg.variableName, resObj, 'object');
      ctx.context.lastActionOutput = resObj;
      return {
        ok: true,
        summary: 'No next page URL found',
        data: resObj,
        signal: { type: 'NEXT' },
      };
    }

    if (ctx.context.paginationState) {
      ctx.context.paginationState.navigationAttempts += 1;
      ctx.context.paginationState.lastCheckpointPhase = 'navigating_next';
    }

    const navTab = await actions.navigateTab(
      tabId,
      resolved.nextUrl,
      cfg.waitForLoad !== false,
      cfg.timeoutMs ?? 15000,
      ctx.signal
    );

    const outObj = {
      navigated: true,
      url: navTab.url || resolved.nextUrl,
      title: navTab.title,
      pageNumber: parsedPage,
    };
    if (cfg.variableName) {
      setVariableIfValid(ctx, cfg.variableName, outObj, 'object');
    }
    ctx.context.lastActionOutput = outObj;

    if (ctx.context.paginationState) {
      const landedUrl = outObj.url;
      if (landedUrl && !ctx.context.paginationState.visitedUrls.includes(landedUrl)) {
        ctx.context.paginationState.visitedUrls.push(landedUrl);
      }
      ctx.context.paginationState.lastCheckpointPhase = 'page_completed';
      ctx.context.paginationState.lastCompletedPageUrl = landedUrl;
      syncPaginationContextAndVariables(ctx, ctx.context.paginationState);
    }

    ctx.log('success', `Navigated to next page: ${outObj.url}`, undefined, 'pagination', {
      url: outObj.url,
      pageNumber: parsedPage,
    });

    return {
      ok: true,
      summary: `Navigated to ${outObj.url}`,
      data: outObj,
      signal: { type: 'NEXT' },
    };
  };
}

export function createWaitForPageChangeExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as Partial<WaitForPageChangeConfig>;
    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    const selector = resolveTemplate(cfg.selector, ctx).trim() || undefined;
    const previousValue = resolveTemplate(cfg.previousValue, ctx) || undefined;

    const res = await actions.contentBridge.waitForPageChange(
      tabId,
      {
        condition: cfg.condition || 'dom_content_changed',
        selector,
        selectorType: cfg.selectorType || 'css',
        previousValue,
        timeoutMs: cfg.timeoutMs ?? 10000,
        pollIntervalMs: cfg.pollIntervalMs ?? 200,
      },
      ctx.signal
    );

    if (cfg.variableName) {
      setVariableIfValid(ctx, cfg.variableName, res, 'object');
    }
    ctx.context.lastActionOutput = res;

    ctx.log('info', `Page change detected (${res.condition} in ${res.elapsedMs}ms)`, undefined, 'pagination', {
      condition: res.condition,
      elapsedMs: res.elapsedMs,
      url: res.url,
    });

    return {
      ok: true,
      summary: `${res.condition} (${res.elapsedMs}ms)`,
      data: res as unknown as Record<string, unknown>,
      signal: { type: 'NEXT' },
    };
  };
}

export function createExtractAcrossPagesExecutor(actions: BrowserActionService): NodeExecutorFn {
  return async (ctx): Promise<NodeActionResult> => {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractAcrossPagesConfig>;
    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    const maxPages = Math.min(Math.max(Math.floor(cfg.maxPages ?? 5), 1), 1000);
    const maxRecords = Math.min(Math.max(Math.floor(cfg.maxRecords ?? 500), 1), 10000);
    const maxDurationMs = Math.max(cfg.maxDurationMs ?? 120000, 1000);
    const delayMs = Math.min(Math.max(cfg.delayBetweenPagesMs ?? 500, 0), 30000);
    const startPage = Math.max(1, Math.floor(cfg.startPage ?? 1));
    const method = cfg.paginationMethod || 'next_button';
    const target = cfg.extractionTarget || 'repeating_records';
    const includeMetadata = cfg.includePageMetadata !== false;
    const stopOnNoNewContent = cfg.stopOnNoNewContent !== false;
    const stopOnRepeatedUrl = cfg.stopOnRepeatedUrl !== false;
    const stopOnSelector = resolveTemplate(cfg.stopOnSelector, ctx).trim();
    const containerSelector = resolveTemplate(cfg.containerSelector, ctx).trim();
    const nextButtonSelector = resolveTemplate(cfg.nextButtonSelector, ctx).trim();
    const nextUrlSelector = resolveTemplate(cfg.nextUrlSelector, ctx).trim();
    const urlPattern = resolveUrlPatternTemplate(cfg.urlPattern, ctx.variableManager).trim();
    const waitSelector = resolveTemplate(cfg.waitSelector, ctx).trim() || undefined;
    const scrollContainerSelector = resolveTemplate(cfg.scrollContainerSelector, ctx).trim() || undefined;
    const itemsSelector = resolveTemplate(cfg.itemsSelector, ctx).trim() || containerSelector || undefined;

    const existingCompleted = new Set(ctx.context.paginationState?.completedPages || []);
    const initialTab = await actions.contentBridge.getTabMeta(tabId);
    const startUrl = initialTab.url || '';

    const state: PaginationState = {
      loopNodeId: ctx.node.id,
      currentPage: startPage,
      processedPages: existingCompleted.size,
      extractedRecords: 0,
      navigationAttempts: 0,
      visitedUrls: startUrl ? [startUrl] : [],
      completedPages: Array.from(existingCompleted),
      lastCheckpointPhase: 'page_completed',
      lastCompletedPageUrl: startUrl,
      stopReason: 'active',
      isRunning: true,
      method,
      duplicatesRemoved: 0,
    };

    const pageResults: Array<{
      pageNumber: number;
      sourceUrl: string;
      recordCount: number;
      records: unknown[];
    }> = [];
    let flatRecords: unknown[] = [];
    const seenScrollSignatures = new Set<string>();
    let previousPageFingerprint = '';
    const startedAt = Date.now();

    const extractCurrentPageItems = async (): Promise<unknown[]> => {
      if (target === 'html_table') {
        const res = await actions.contentBridge.executeExtractHtmlTable(
          tabId,
          {
            selector: containerSelector,
            selectorType: cfg.selectorType || 'css',
            hasHeaders: cfg.hasHeaders !== false,
            outputFormat: 'objects',
            maxRows: maxRecords,
            trimWhitespace: true,
            normalizeWhitespace: true,
            waitForElement: true,
            timeoutMs: cfg.timeoutMs ?? 5000,
            required: false,
          },
          ctx.signal
        );
        const val = res.extractedValue;
        if (Array.isArray(val)) return val;
        if (val && typeof val === 'object' && Array.isArray((val as any).rows)) {
          return (val as any).rows;
        }
        return [];
      }

      if (target === 'json_ld') {
        const res = await actions.contentBridge.executeExtractJsonLd(
          tabId,
          {
            schemaType: resolveTemplate(cfg.schemaType, ctx).trim() || undefined,
            extractAll: true,
            required: false,
          },
          ctx.signal
        );
        const val = res.extractedValue;
        return Array.isArray(val) ? val : val ? [val] : [];
      }

      if (target === 'microdata') {
        const res = await actions.contentBridge.executeExtractMicrodata(
          tabId,
          {
            itemTypeFilter: resolveTemplate(cfg.schemaType, ctx).trim() || undefined,
            rootSelector: containerSelector || undefined,
            multiple: true,
            maxItems: maxRecords,
            required: false,
          },
          ctx.signal
        );
        const val = res.extractedValue;
        return Array.isArray(val) ? val : val ? [val] : [];
      }

      if (target === 'multiple_elements') {
        const res = await actions.contentBridge.executeExtractMultiple(
          tabId,
          {
            selector: containerSelector,
            selectorType: cfg.selectorType || 'css',
            mode: cfg.extractMode || 'innerText',
            maxElements: maxRecords,
            trimWhitespace: true,
            normalizeWhitespace: true,
            waitForElement: true,
            timeoutMs: cfg.timeoutMs ?? 5000,
            required: false,
          },
          ctx.signal
        );
        return Array.isArray(res.extractedValue) ? res.extractedValue : [];
      }

      if (target === 'text') {
        const res = await actions.contentBridge.executeExtractText(
          tabId,
          {
            selector: containerSelector,
            selectorType: cfg.selectorType || 'css',
            mode: cfg.extractMode || 'innerText',
            trimWhitespace: true,
            normalizeWhitespace: true,
            waitForElement: true,
            timeoutMs: cfg.timeoutMs ?? 5000,
            required: false,
          },
          ctx.signal
        );
        const text = String(res.extractedValue || '').trim();
        return text ? [{ text }] : [];
      }

      // repeating_records default
      const fields = (cfg.fields || []).map((f) => ({
        ...f,
        selector: resolveTemplate(f.selector, ctx),
      }));
      const res = await actions.contentBridge.executeExtractRepeatingRecords(
        tabId,
        {
          containerSelector,
          containerSelectorType: cfg.selectorType || 'css',
          fields,
          maxRecords,
          skipEmptyRecords: true,
          waitForElement: true,
          timeoutMs: cfg.timeoutMs ?? 5000,
          required: false,
        },
        ctx.signal
      );
      return Array.isArray(res.extractedValue) ? res.extractedValue : [];
    };

    const stopSelectorMatchedOnPage = async (): Promise<boolean> => {
      if (!stopOnSelector) return false;
      try {
        const check = await actions.contentBridge.executeGetElementCount(
          tabId,
          { selector: stopOnSelector, selectorType: cfg.selectorType || 'css' },
          ctx.signal
        );
        return (check.count ?? 0) > 0;
      } catch {
        return false;
      }
    };

    let stopReason: PaginationStopReason = 'completed';

    for (let pageOffset = 0; pageOffset < maxPages; pageOffset++) {
      if (ctx.signal.aborted) {
        stopReason = 'cancelled';
        throw new ExecutionActionError('EXECUTION_CANCELLED', 'Multi-page extraction cancelled.');
      }

      if (Date.now() - startedAt > maxDurationMs) {
        stopReason = 'max_duration_reached';
        break;
      }

      const pageNumber = startPage + pageOffset;
      state.currentPage = pageNumber;

      // URL pattern page 1 navigation if starting from an empty/different page or explicit step > 0
      if (pageOffset === 0 && method === 'url_pattern' && urlPattern) {
        const tabMetaNow = await actions.contentBridge.getTabMeta(tabId);
        const firstResolved = await actions.contentBridge.resolveNextPageUrl(
          tabId,
          {
            sourceMode: 'url_pattern',
            urlPattern,
            pageNumber,
            visitedUrls: [],
            stopOnRepeatedUrl: false,
            failIfMissing: true,
          },
          ctx.signal
        );
        if (firstResolved.nextUrl && tabMetaNow.url !== firstResolved.nextUrl) {
          state.navigationAttempts += 1;
          state.lastCheckpointPhase = 'navigating_next';
          await actions.navigateTab(
            tabId,
            firstResolved.nextUrl,
            true,
            cfg.timeoutMs ?? 15000,
            ctx.signal
          );
          if (!state.visitedUrls.includes(firstResolved.nextUrl)) {
            state.visitedUrls.push(firstResolved.nextUrl);
          }
        }
      }

      const tabMeta = await actions.contentBridge.getTabMeta(tabId);
      const pageUrl = tabMeta.url || '';

      let rawPageItems = await extractCurrentPageItems();

      if (method === 'infinite_scroll') {
        const freshItems: unknown[] = [];
        for (const item of rawPageItems) {
          const sig = stableRecordSignature(item);
          if (!seenScrollSignatures.has(sig)) {
            seenScrollSignatures.add(sig);
            freshItems.push(item);
          }
        }
        rawPageItems = freshItems;
      } else {
        const pageFingerprint = stableRecordSignature(rawPageItems);
        if (
          pageOffset > 0 &&
          stopOnNoNewContent &&
          (rawPageItems.length === 0 || pageFingerprint === previousPageFingerprint)
        ) {
          stopReason = 'no_new_content';
          break;
        }
        previousPageFingerprint = pageFingerprint;
      }

      const remainingCapacity = Math.max(0, maxRecords - flatRecords.length);
      const boundedRawItems = rawPageItems.slice(0, remainingCapacity);
      const annotatedItems = attachPageMetadataToItems(
        boundedRawItems,
        pageNumber,
        pageUrl,
        includeMetadata
      );

      pageResults.push({
        pageNumber,
        sourceUrl: pageUrl,
        recordCount: annotatedItems.length,
        records: annotatedItems,
      });
      flatRecords.push(...annotatedItems);

      if (!state.completedPages.includes(pageNumber)) {
        state.completedPages.push(pageNumber);
      }
      state.processedPages = state.completedPages.length;
      state.extractedRecords = flatRecords.length;
      state.lastCheckpointPhase = 'page_completed';
      state.lastCompletedPageUrl = pageUrl;
      state.stopReason = 'active';
      syncPaginationContextAndVariables(ctx, state, {
        pageResults,
        allRecords: flatRecords,
      });

      ctx.log(
        'info',
        `Extracted page ${pageNumber}: ${annotatedItems.length} record(s) (total: ${flatRecords.length})`,
        undefined,
        'pagination',
        {
          pageNumber,
          pageRecordCount: annotatedItems.length,
          totalRecords: flatRecords.length,
          url: pageUrl,
        }
      );

      if (flatRecords.length >= maxRecords) {
        stopReason = 'max_records_reached';
        break;
      }

      if (pageOffset + 1 >= maxPages) {
        stopReason = 'max_pages_reached';
        break;
      }

      if (await stopSelectorMatchedOnPage()) {
        stopReason = 'stop_selector_matched';
        break;
      }

      if (delayMs > 0) {
        await actions.waitDelay(delayMs, ctx.signal);
      }

      // Advance to next page / scroll step
      state.navigationAttempts += 1;
      state.lastCheckpointPhase = 'navigating_next';

      if (method === 'infinite_scroll') {
        const scrollRes = await actions.contentBridge.infiniteScrollStep(
          tabId,
          {
            scrollMode: cfg.scrollMode || 'bottom',
            scrollDistancePx: cfg.scrollDistancePx ?? 1200,
            scrollContainerSelector,
            selectorType: cfg.selectorType || 'css',
            itemsSelector,
            stopSelector: stopOnSelector || undefined,
            waitAfterScrollMs: Math.max(delayMs, 300),
          },
          ctx.signal
        );
        state.lastCheckpointPhase = 'page_completed';
        if (!scrollRes.newContentDetected) {
          stopReason = scrollRes.stopSelectorMatched
            ? 'stop_selector_matched'
            : stopOnNoNewContent
            ? 'no_new_content'
            : 'completed';
          if (scrollRes.stopSelectorMatched || stopOnNoNewContent) {
            break;
          }
        }
      } else if (method === 'next_button') {
        const clickRes = await actions.contentBridge.clickNextPage(
          tabId,
          {
            selector: nextButtonSelector || 'a[rel="next"], button.next',
            selectorType: cfg.selectorType || 'css',
            waitBeforeClickMs: 50,
            waitForChange: cfg.waitCondition !== 'none',
            waitCondition:
              cfg.waitCondition && cfg.waitCondition !== 'none'
                ? cfg.waitCondition
                : 'dom_content_changed',
            waitSelector,
            timeoutMs: cfg.timeoutMs ?? 10000,
            failIfMissing: false,
            failIfDisabled: false,
            preventDuplicateClick: true,
          },
          ctx.signal
        );
        if (!clickRes.clicked) {
          state.lastCheckpointPhase = 'page_completed';
          stopReason = clickRes.reason === 'disabled' ? 'next_disabled' : 'no_next_page';
          break;
        }
        if (clickRes.currentUrl && stopOnRepeatedUrl && clickRes.currentUrl !== pageUrl) {
          if (state.visitedUrls.includes(clickRes.currentUrl)) {
            state.lastCheckpointPhase = 'page_completed';
            stopReason = 'repeated_url';
            break;
          }
          state.visitedUrls.push(clickRes.currentUrl);
        }
        state.lastCheckpointPhase = 'page_completed';
      } else {
        // next_url or url_pattern
        const resolveRes = await actions.contentBridge.resolveNextPageUrl(
          tabId,
          {
            sourceMode:
              method === 'url_pattern'
                ? 'url_pattern'
                : nextUrlSelector
                ? 'selector_href'
                : 'auto_detect',
            selector: nextUrlSelector || undefined,
            selectorType: cfg.selectorType || 'css',
            urlPattern: urlPattern || undefined,
            pageNumber: pageNumber + 1,
            visitedUrls: state.visitedUrls,
            stopOnRepeatedUrl,
            failIfMissing: false,
          },
          ctx.signal
        );

        if (resolveRes.repeated && stopOnRepeatedUrl) {
          state.lastCheckpointPhase = 'page_completed';
          stopReason = 'repeated_url';
          break;
        }

        if (!resolveRes.found || !resolveRes.nextUrl) {
          state.lastCheckpointPhase = 'page_completed';
          stopReason = resolveRes.reason === 'disabled' ? 'next_disabled' : 'no_next_page';
          break;
        }

        const landed = await actions.navigateTab(
          tabId,
          resolveRes.nextUrl,
          true,
          cfg.timeoutMs ?? 15000,
          ctx.signal
        );
        const landedUrl = landed.url || resolveRes.nextUrl;
        if (!state.visitedUrls.includes(landedUrl)) {
          state.visitedUrls.push(landedUrl);
        }
        state.lastCheckpointPhase = 'page_completed';
      }
    }

    if (cfg.deduplicate && flatRecords.length > 0) {
      const dedupeRes = DuplicateDetectionService.deduplicate(flatRecords, {
        strategy: cfg.dedupeStrategy || 'exact',
        keyFields: parseFieldList(cfg.dedupeFields),
        conflictResolution: cfg.conflictResolution || 'keep_first',
      });
      flatRecords = dedupeRes.uniqueRecords;
      state.duplicatesRemoved = dedupeRes.stats.duplicateCount;
      state.extractedRecords = flatRecords.length;
    }

    state.isRunning = false;
    state.stopReason = stopReason;
    state.lastCheckpointPhase = 'page_completed';

    const outVar = (cfg.variableName || 'allRecords').trim() || 'allRecords';
    const pageResultsVar = (cfg.pageResultsVariableName || 'pageResults').trim() || 'pageResults';
    const finalOutput = cfg.outputMode === 'grouped_by_page' ? pageResults : flatRecords;

    setVariableIfValid(ctx, outVar, finalOutput, 'array');
    if (pageResultsVar !== outVar) {
      setVariableIfValid(ctx, pageResultsVar, pageResults, 'array');
    }
    syncPaginationContextAndVariables(ctx, state, {
      pageResults,
      allRecords: flatRecords,
      uniqueRecords: cfg.deduplicate ? flatRecords : undefined,
    });
    ctx.context.lastActionOutput = finalOutput;

    ctx.log(
      'success',
      `Multi-page extraction finished: ${state.processedPages} page(s), ${flatRecords.length} record(s) (stop: ${stopReason})`,
      undefined,
      'pagination',
      {
        processedPages: state.processedPages,
        totalRecords: flatRecords.length,
        duplicatesRemoved: state.duplicatesRemoved || 0,
        stopReason,
        outputMode: cfg.outputMode || 'combined',
      }
    );

    return {
      ok: true,
      summary: `${flatRecords.length} record(s) across ${state.processedPages} page(s) (${stopReason})`,
      data: {
        processedPages: state.processedPages,
        totalRecords: flatRecords.length,
        duplicatesRemoved: state.duplicatesRemoved || 0,
        stopReason,
        variableName: outVar,
        pageResultsVariableName: pageResultsVar,
      },
      signal: { type: 'NEXT' },
    };
  };
}

export const executeCombineExtractedResultsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<CombineExtractedResultsConfig>;
  const rawSources = Array.isArray(cfg.sourceVariables)
    ? cfg.sourceVariables
    : typeof cfg.sourceVariables === 'string'
    ? cfg.sourceVariables
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  if (rawSources.length === 0) {
    throw new ExecutionActionError(
      'MISSING_VARIABLE',
      'Combine Extracted Results requires at least one source variable.'
    );
  }

  const inputs: unknown[] = [];
  for (const srcName of rawSources) {
    const cleanName = srcName.trim().replace(/^\{\{\s*|\s*\}\}$/g, '');
    if (!ctx.variableManager) {
      if (!(cleanName in ctx.context.variables)) {
        throw new ExecutionActionError(
          'MISSING_VARIABLE',
          `Source variable "${cleanName}" was not found.`
        );
      }
      inputs.push(ctx.context.variables[cleanName]);
      continue;
    }

    const resolved = ctx.variableManager.resolvePath(cleanName);
    if (!resolved.found) {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        `Source variable "${cleanName}" was not found.`
      );
    }
    inputs.push(resolved.value);
  }

  try {
    const result = ResultCombinerService.combine(inputs, {
      combineMode: cfg.combineMode || 'append_arrays',
      mergeKey: cfg.mergeKey,
      preservePageMetadata: cfg.preservePageMetadata !== false,
      deduplicate: Boolean(cfg.deduplicate),
      dedupeStrategy: cfg.dedupeStrategy || 'exact',
      dedupeFields: cfg.dedupeFields,
      conflictResolution: cfg.conflictResolution || 'keep_first',
    });

    const outVar = (cfg.variableName || 'combinedResults').trim() || 'combinedResults';
    setVariableIfValid(ctx, outVar, result.combined, 'array');
    setVariableIfValid(ctx, 'allRecords', result.combined, 'array');
    setVariableIfValid(ctx, 'totalRecords', result.combined.length, 'number');
    ctx.context.lastActionOutput = result.combined;

    if (ctx.context.paginationState) {
      ctx.context.paginationState.extractedRecords = result.combined.length;
      if (result.stats.duplicatesRemoved > 0) {
        ctx.context.paginationState.duplicatesRemoved =
          (ctx.context.paginationState.duplicatesRemoved || 0) + result.stats.duplicatesRemoved;
      }
      setVariableIfValid(ctx, 'paginationState', clonePaginationState(ctx.context.paginationState), 'object');
    }

    ctx.log(
      'success',
      `Combined ${result.stats.inputGroupsCount} source(s) into ${result.stats.outputCount} record(s)`,
      undefined,
      'pagination',
      result.stats
    );

    return {
      ok: true,
      summary: `Combined → ${result.stats.outputCount} record(s)`,
      data: {
        ...result.stats,
        variableName: outVar,
      },
      signal: { type: 'NEXT' },
    };
  } catch (err) {
    if (err instanceof ResultCombineError) {
      throw new ExecutionActionError('INVALID_STRUCTURE', err.message);
    }
    throw err;
  }
};

export const executeRemoveDuplicateRecordsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<RemoveDuplicateRecordsConfig>;
  const srcName = (cfg.sourceVariable || '').trim().replace(/^\{\{\s*|\s*\}\}$/g, '');
  if (!srcName) {
    throw new ExecutionActionError(
      'MISSING_VARIABLE',
      'Remove Duplicate Records requires a source variable name.'
    );
  }

  let rawValue: unknown;
  if (ctx.variableManager) {
    const resolved = ctx.variableManager.resolvePath(srcName);
    if (!resolved.found) {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        `Source variable "${srcName}" does not exist.`
      );
    }
    rawValue = resolved.value;
  } else {
    if (!(srcName in ctx.context.variables)) {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        `Source variable "${srcName}" does not exist.`
      );
    }
    rawValue = ctx.context.variables[srcName];
  }

  if (!Array.isArray(rawValue)) {
    throw new ExecutionActionError(
      'INVALID_STRUCTURE',
      `Source variable "${srcName}" must be an array to remove duplicates.`
    );
  }

  const dedupeResult = DuplicateDetectionService.deduplicate(rawValue, {
    strategy: cfg.strategy || 'exact',
    keyFields: cfg.keyFields,
    idField: cfg.idField,
    urlField: cfg.urlField,
    caseSensitive: Boolean(cfg.caseSensitive),
    trimWhitespace: cfg.trimWhitespace !== false,
    normalizeUrls: cfg.normalizeUrls !== false,
    ignoreEmptyKeys: Boolean(cfg.ignoreEmptyKeys),
    conflictResolution: cfg.conflictResolution || 'keep_first',
  });

  const outVar = (cfg.variableName || 'uniqueRecords').trim() || 'uniqueRecords';
  setVariableIfValid(ctx, outVar, dedupeResult.uniqueRecords, 'array');
  if (outVar !== 'uniqueRecords') {
    setVariableIfValid(ctx, 'uniqueRecords', dedupeResult.uniqueRecords, 'array');
  }
  setVariableIfValid(ctx, 'totalRecords', dedupeResult.uniqueRecords.length, 'number');
  ctx.context.lastActionOutput = dedupeResult.uniqueRecords;

  if (ctx.context.paginationState) {
    ctx.context.paginationState.duplicatesRemoved =
      (ctx.context.paginationState.duplicatesRemoved || 0) + dedupeResult.stats.duplicateCount;
    ctx.context.paginationState.extractedRecords = dedupeResult.uniqueRecords.length;
    setVariableIfValid(ctx, 'paginationState', clonePaginationState(ctx.context.paginationState), 'object');
  }

  ctx.log(
    'info',
    `Deduplicated "${srcName}" (${dedupeResult.stats.strategy}): ${dedupeResult.stats.totalInput} → ${dedupeResult.stats.uniqueCount} (removed ${dedupeResult.stats.duplicateCount})`,
    undefined,
    'pagination',
    dedupeResult.stats as unknown as Record<string, unknown>
  );

  return {
    ok: true,
    summary: `${dedupeResult.stats.uniqueCount} unique (removed ${dedupeResult.stats.duplicateCount})`,
    data: {
      ...dedupeResult.stats,
      variableName: outVar,
    },
    signal: { type: 'NEXT' },
  };
};
