import { PageChangeConditionType } from '../../core/workflow/schema';
import { ContentActionError } from './domActions';
import {
  assertNotAborted,
  clampTimeoutMs,
  queryAll,
  resolveSafeUrl,
  validateSelectorSyntax,
} from './DOMExtractionService';
import {
  captureDomFingerprint,
  waitForPageChange,
} from './PageChangeWaitService';
import {
  detectPagination,
  isPaginationElementDisabled,
  isPaginationElementVisible,
} from './PaginationDetectionService';

export interface ClickNextPagePayload {
  selector: string;
  selectorType?: 'css' | 'xpath';
  textMatch?: string;
  waitBeforeClickMs?: number;
  waitForChange?: boolean;
  waitCondition?: PageChangeConditionType;
  waitSelector?: string;
  timeoutMs?: number;
  failIfMissing?: boolean;
  failIfDisabled?: boolean;
  preventDuplicateClick?: boolean;
}

export interface ClickNextPageResult {
  action: 'click_next_page';
  clicked: boolean;
  reason?: 'missing' | 'disabled' | 'duplicate_guard';
  selector: string;
  previousUrl: string;
  currentUrl: string;
  changed: boolean;
  durationMs: number;
}

export interface ResolveNextPageUrlPayload {
  sourceMode: 'auto_detect' | 'selector_href' | 'url_pattern';
  selector?: string;
  selectorType?: 'css' | 'xpath';
  urlPattern?: string;
  pageNumber?: number;
  visitedUrls?: string[];
  stopOnRepeatedUrl?: boolean;
  failIfMissing?: boolean;
}

export interface ResolveNextPageUrlResult {
  action: 'resolve_next_page_url';
  found: boolean;
  nextUrl: string | null;
  currentUrl: string;
  repeated: boolean;
  reason?: string;
}

export interface InfiniteScrollStepPayload {
  scrollMode?: 'bottom' | 'distance' | 'container';
  scrollDistancePx?: number;
  scrollContainerSelector?: string;
  selectorType?: 'css' | 'xpath';
  itemsSelector?: string;
  stopSelector?: string;
  waitAfterScrollMs?: number;
}

export interface InfiniteScrollStepResult {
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

const activeClickGuards = new WeakSet<object>();

function getDocUrl(doc: Document): string {
  return (
    (typeof doc.location?.href === 'string' && doc.location.href) ||
    (typeof doc.URL === 'string' && doc.URL) ||
    ''
  );
}

async function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) {
    assertNotAborted(signal);
    return;
  }
  assertNotAborted(signal);

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timerId);
      reject(new ContentActionError('EXECUTION_CANCELLED', 'Pagination action cancelled.'));
    };

    const timerId = setTimeout(() => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }
  });
}

export async function performClickNextPage(
  doc: Document,
  payload: ClickNextPagePayload,
  signal?: AbortSignal
): Promise<ClickNextPageResult> {
  assertNotAborted(signal);
  const startedAt = Date.now();
  const selectorType = payload.selectorType || 'css';
  const selector = validateSelectorSyntax(doc, payload.selector, selectorType);
  const previousUrl = getDocUrl(doc);

  const candidates = queryAll(doc, selector, selectorType);
  const textMatch = (payload.textMatch || '').trim().toLowerCase();
  const matched = textMatch
    ? candidates.find((el) => {
        const text = String(el.innerText ?? el.textContent ?? el.getAttribute?.('aria-label') ?? '')
          .trim()
          .toLowerCase();
        return text.includes(textMatch);
      }) || null
    : candidates[0] || null;

  if (!matched) {
    if (payload.failIfMissing !== false) {
      throw new ContentActionError(
        'NEXT_BUTTON_NOT_FOUND',
        `Next page button matching "${selector}" was not found.`
      );
    }
    return {
      action: 'click_next_page',
      clicked: false,
      reason: 'missing',
      selector,
      previousUrl,
      currentUrl: previousUrl,
      changed: false,
      durationMs: Date.now() - startedAt,
    };
  }

  if (isPaginationElementDisabled(matched)) {
    if (payload.failIfDisabled !== false) {
      throw new ContentActionError(
        'NEXT_BUTTON_DISABLED',
        `Next page button "${selector}" is disabled.`
      );
    }
    return {
      action: 'click_next_page',
      clicked: false,
      reason: 'disabled',
      selector,
      previousUrl,
      currentUrl: previousUrl,
      changed: false,
      durationMs: Date.now() - startedAt,
    };
  }

  if (!isPaginationElementVisible(matched)) {
    throw new ContentActionError(
      'ELEMENT_NOT_INTERACTABLE',
      `Next page button "${selector}" is not visible on the page.`
    );
  }

  if (payload.preventDuplicateClick !== false && activeClickGuards.has(matched)) {
    return {
      action: 'click_next_page',
      clicked: false,
      reason: 'duplicate_guard',
      selector,
      previousUrl,
      currentUrl: previousUrl,
      changed: false,
      durationMs: Date.now() - startedAt,
    };
  }

  activeClickGuards.add(matched);
  try {
    const waitBeforeMs = Math.min(Math.max(payload.waitBeforeClickMs ?? 0, 0), 30000);
    await abortableDelay(waitBeforeMs, signal);

    // Capture baselines strictly BEFORE triggering click!
    const baselineTitle = String(doc.title || '');
    const waitSelector = payload.waitSelector?.trim() || undefined;
    const baselineDom = captureDomFingerprint(doc, waitSelector, selectorType);

    if (typeof (matched as any).scrollIntoView === 'function') {
      try {
        (matched as any).scrollIntoView({ behavior: 'auto', block: 'center', inline: 'center' });
      } catch {
        (matched as any).scrollIntoView();
      }
    }

    if (typeof (matched as any).click === 'function') {
      (matched as any).click();
    } else if (typeof (matched as any).dispatchEvent === 'function' && typeof Event !== 'undefined') {
      (matched as any).dispatchEvent(new Event('click', { bubbles: true, cancelable: true }));
    } else {
      throw new ContentActionError(
        'ELEMENT_NOT_INTERACTABLE',
        `Next page element "${selector}" cannot receive click events.`
      );
    }

    let changed = false;
    if (payload.waitForChange !== false) {
      const waitRes = await waitForPageChange(
        doc,
        {
          condition: payload.waitCondition || 'dom_content_changed',
          selector: waitSelector,
          selectorType,
          baselineUrl: previousUrl,
          baselineTitle,
          baselineDomFingerprint: baselineDom,
          timeoutMs: clampTimeoutMs(payload.timeoutMs ?? 10000),
        },
        signal
      );
      changed = waitRes.changed;
    }

    return {
      action: 'click_next_page',
      clicked: true,
      selector,
      previousUrl,
      currentUrl: getDocUrl(doc),
      changed,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    activeClickGuards.delete(matched);
  }
}

export function performResolveNextPageUrl(
  doc: Document,
  payload: ResolveNextPageUrlPayload
): ResolveNextPageUrlResult {
  const currentUrl = getDocUrl(doc);
  const visitedSet = new Set(payload.visitedUrls || []);
  let resolvedUrl: string | null = null;
  let disabled = false;

  if (payload.sourceMode === 'url_pattern') {
    const rawPattern = (payload.urlPattern || '').trim();
    if (!rawPattern) {
      throw new ContentActionError('INVALID_URL', 'URL pattern cannot be empty.');
    }
    const pageNum = Number.isFinite(payload.pageNumber) ? Number(payload.pageNumber) : 1;
    const expanded = rawPattern.replace(/\{\{\s*pageNumber\s*\}\}/gi, String(pageNum));
    if (/^(javascript|data|vbscript|file):/i.test(expanded.trim())) {
      throw new ContentActionError('INVALID_URL', `Unsafe URL scheme blocked: "${expanded}".`);
    }
    const safe = resolveSafeUrl(doc, expanded);
    if (!safe || !/^https?:\/\//i.test(safe)) {
      throw new ContentActionError(
        'INVALID_URL',
        `Resolved URL "${expanded}" is not a valid http:// or https:// URL.`
      );
    }
    resolvedUrl = safe;
  } else if (payload.sourceMode === 'selector_href') {
    const selectorType = payload.selectorType || 'css';
    const selector = validateSelectorSyntax(doc, payload.selector || '', selectorType);
    const matches = queryAll(doc, selector, selectorType);
    const el = matches[0] || null;

    if (!el) {
      if (payload.failIfMissing !== false) {
        throw new ContentActionError(
          'NEXT_URL_MISSING',
          `Next page link matching "${selector}" was not found.`
        );
      }
      return {
        action: 'resolve_next_page_url',
        found: false,
        nextUrl: null,
        currentUrl,
        repeated: false,
        reason: 'missing',
      };
    }

    if (isPaginationElementDisabled(el)) {
      disabled = true;
    } else {
      const rawHref =
        el.getAttribute?.('href') || el.getAttribute?.('data-href') || (el as any).href || null;
      if (rawHref && /^(javascript|data|vbscript|file):/i.test(String(rawHref).trim())) {
        throw new ContentActionError('INVALID_URL', `Unsafe href URL scheme blocked: "${rawHref}".`);
      }
      const safe = rawHref ? resolveSafeUrl(doc, String(rawHref)) : '';
      resolvedUrl = safe && /^https?:\/\//i.test(safe) ? safe : null;
    }
  } else {
    const detected = detectPagination(doc, {
      nextSelectorHint: payload.selector,
    });
    disabled = detected.isNextDisabled;
    resolvedUrl = detected.nextPageUrl;
  }

  if (disabled || !resolvedUrl) {
    if (payload.failIfMissing !== false) {
      throw new ContentActionError(
        disabled ? 'NEXT_BUTTON_DISABLED' : 'NEXT_URL_MISSING',
        disabled ? 'Next page link is disabled.' : 'No valid next page URL could be found.'
      );
    }
    return {
      action: 'resolve_next_page_url',
      found: false,
      nextUrl: null,
      currentUrl,
      repeated: false,
      reason: disabled ? 'disabled' : 'missing',
    };
  }

  const repeated = Boolean(
    resolvedUrl === currentUrl || (visitedSet.size > 0 && visitedSet.has(resolvedUrl))
  );
  if (repeated && payload.stopOnRepeatedUrl !== false) {
    return {
      action: 'resolve_next_page_url',
      found: false,
      nextUrl: resolvedUrl,
      currentUrl,
      repeated: true,
      reason: 'repeated_url',
    };
  }

  return {
    action: 'resolve_next_page_url',
    found: true,
    nextUrl: resolvedUrl,
    currentUrl,
    repeated,
  };
}

function measureScrollHeight(doc: Document, container: any | null): number {
  if (container && typeof container.scrollHeight === 'number') {
    return container.scrollHeight;
  }
  const deHeight = doc.documentElement?.scrollHeight;
  const bodyHeight = doc.body?.scrollHeight;
  return Math.max(Number(deHeight) || 0, Number(bodyHeight) || 0);
}

export async function performInfiniteScrollStep(
  doc: Document,
  payload: InfiniteScrollStepPayload,
  signal?: AbortSignal
): Promise<InfiniteScrollStepResult> {
  assertNotAborted(signal);
  const selectorType = payload.selectorType || 'css';
  const scrollMode = payload.scrollMode || 'bottom';
  const stopSelector = (payload.stopSelector || '').trim();
  const itemsSelector = (payload.itemsSelector || '').trim();

  let container: any = null;
  if (scrollMode === 'container' && payload.scrollContainerSelector?.trim()) {
    const validContainerSel = validateSelectorSyntax(
      doc,
      payload.scrollContainerSelector,
      selectorType
    );
    container = queryAll(doc, validContainerSel, selectorType)[0] || null;
    if (!container) {
      throw new ContentActionError(
        'ELEMENT_NOT_FOUND',
        `Scroll container "${validContainerSel}" was not found.`
      );
    }
  }

  if (stopSelector) {
    validateSelectorSyntax(doc, stopSelector, selectorType);
    const existingStop = queryAll(doc, stopSelector, selectorType)[0];
    if (existingStop && isPaginationElementVisible(existingStop)) {
      const currentCount = itemsSelector ? queryAll(doc, itemsSelector, selectorType).length : 0;
      const currentHeight = measureScrollHeight(doc, container);
      return {
        action: 'infinite_scroll_step',
        scrolled: false,
        previousCount: currentCount,
        newCount: currentCount,
        addedCount: 0,
        previousHeight: currentHeight,
        newHeight: currentHeight,
        newContentDetected: false,
        stopSelectorMatched: true,
      };
    }
  }

  const previousCount = itemsSelector
    ? queryAll(doc, validateSelectorSyntax(doc, itemsSelector, selectorType), selectorType).length
    : 0;
  const previousHeight = measureScrollHeight(doc, container);
  const previousDomFp = captureDomFingerprint(doc, itemsSelector || undefined, selectorType);

  const distance = Math.min(Math.max(payload.scrollDistancePx ?? 1200, 50), 25000);

  if (container) {
    const currentTop = Number(container.scrollTop) || 0;
    const targetTop =
      payload.scrollDistancePx !== undefined
        ? currentTop + distance
        : Number(container.scrollHeight) || currentTop + distance;
    container.scrollTop = targetTop;
    if (typeof container.dispatchEvent === 'function' && typeof Event !== 'undefined') {
      container.dispatchEvent(new Event('scroll', { bubbles: true }));
    }
  } else {
    const win = (doc.defaultView || (typeof window !== 'undefined' ? window : null)) as any;
    if (scrollMode === 'distance') {
      if (win && typeof win.scrollBy === 'function') {
        win.scrollBy(0, distance);
      } else if (doc.documentElement) {
        (doc.documentElement as any).scrollTop =
          (Number((doc.documentElement as any).scrollTop) || 0) + distance;
      }
    } else {
      const bottomY = Math.max(previousHeight, 2000);
      if (win && typeof win.scrollTo === 'function') {
        win.scrollTo(0, bottomY);
      } else if (doc.documentElement) {
        (doc.documentElement as any).scrollTop = bottomY;
      }
    }
    if (win && typeof win.dispatchEvent === 'function' && typeof Event !== 'undefined') {
      win.dispatchEvent(new Event('scroll'));
    }
  }

  const waitMs = Math.min(Math.max(payload.waitAfterScrollMs ?? 500, 0), 30000);
  await abortableDelay(waitMs, signal);

  const newCount = itemsSelector ? queryAll(doc, itemsSelector, selectorType).length : 0;
  const newHeight = measureScrollHeight(doc, container);
  const newDomFp = captureDomFingerprint(doc, itemsSelector || undefined, selectorType);
  const stopAfter = stopSelector
    ? Boolean(
        (() => {
          const found = queryAll(doc, stopSelector, selectorType)[0];
          return found && isPaginationElementVisible(found);
        })()
      )
    : false;

  const newContentDetected = itemsSelector
    ? newCount > previousCount || newDomFp !== previousDomFp
    : newHeight > previousHeight || newDomFp !== previousDomFp;

  return {
    action: 'infinite_scroll_step',
    scrolled: true,
    previousCount,
    newCount,
    addedCount: Math.max(0, newCount - previousCount),
    previousHeight,
    newHeight,
    newContentDetected,
    stopSelectorMatched: stopAfter,
  };
}
