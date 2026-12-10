import { PageChangeConditionType } from '../../core/workflow/schema';
import { ContentActionError } from './domActions';
import {
  assertNotAborted,
  clampTimeoutMs,
  queryFirst,
  validateSelectorSyntax,
} from './DOMExtractionService';
import {
  isPaginationElementDisabled,
  isPaginationElementVisible,
} from './PaginationDetectionService';

export interface WaitForPageChangePayload {
  condition: PageChangeConditionType;
  selector?: string;
  selectorType?: 'css' | 'xpath';
  previousValue?: string;
  baselineUrl?: string;
  baselineTitle?: string;
  baselineDomFingerprint?: string;
  baselineElementText?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
}

export interface WaitForPageChangeResult {
  action: 'wait_for_page_change';
  condition: PageChangeConditionType;
  changed: boolean;
  elapsedMs: number;
  url: string;
  title: string;
  details: string;
}

function getDocUrl(doc: Document): string {
  return (
    (typeof doc.location?.href === 'string' && doc.location.href) ||
    (typeof doc.URL === 'string' && doc.URL) ||
    ''
  );
}

export function captureDomFingerprint(
  doc: Document,
  selector?: string,
  selectorType: 'css' | 'xpath' = 'css'
): string {
  let root: any = doc.body || doc.documentElement;
  if (selector && selector.trim()) {
    try {
      const target = queryFirst(doc, selector.trim(), selectorType);
      if (target) root = target;
    } catch {
      // Fallback to body
    }
  }
  if (!root) return 'empty';
  const text = String(root.textContent ?? '').replace(/\s+/g, ' ').trim();
  const childCount =
    typeof root.children?.length === 'number'
      ? root.children.length
      : typeof root.querySelectorAll === 'function'
      ? root.querySelectorAll('*').length
      : 0;
  return `${childCount}:${text.length}:${text.slice(0, 120)}:${text.slice(-120)}`;
}

/**
 * Waits for URL, title, DOM mutation, or selector transitions using MutationObserver
 * with polling fallback and guaranteed observer/timer/abort listener cleanup.
 */
export async function waitForPageChange(
  doc: Document,
  payload: WaitForPageChangePayload,
  signal?: AbortSignal
): Promise<WaitForPageChangeResult> {
  assertNotAborted(signal);

  const condition: PageChangeConditionType = payload.condition || 'dom_content_changed';
  const selectorType = payload.selectorType || 'css';
  const timeoutMs = clampTimeoutMs(payload.timeoutMs ?? 10000);
  const pollIntervalMs = Math.min(Math.max(payload.pollIntervalMs ?? 150, 25), 2000);

  let validatedSelector = '';
  if (payload.selector && payload.selector.trim()) {
    validatedSelector = validateSelectorSyntax(doc, payload.selector, selectorType);
  }

  const selectorRequired = new Set<PageChangeConditionType>([
    'element_appeared',
    'element_disappeared',
    'element_text_changed',
    'selector_available',
  ]);
  if (selectorRequired.has(condition) && !validatedSelector) {
    throw new ContentActionError(
      'INVALID_SELECTOR',
      `Selector is required for wait condition "${condition}".`
    );
  }

  const baselineUrl = payload.baselineUrl ?? payload.previousValue ?? getDocUrl(doc);
  const baselineTitle = payload.baselineTitle ?? payload.previousValue ?? String(doc.title || '');
  const baselineDom =
    payload.baselineDomFingerprint ?? captureDomFingerprint(doc, validatedSelector || undefined, selectorType);
  const baselineText = (() => {
    if (payload.baselineElementText !== undefined) return payload.baselineElementText;
    if (payload.previousValue !== undefined && condition === 'element_text_changed') {
      return payload.previousValue;
    }
    if (!validatedSelector) return '';
    const el = queryFirst(doc, validatedSelector, selectorType);
    return el ? String(el.innerText ?? el.textContent ?? '').trim() : '';
  })();

  const evaluateCondition = (): { met: boolean; details: string } => {
    assertNotAborted(signal);
    const currentUrl = getDocUrl(doc);
    const currentTitle = String(doc.title || '');

    switch (condition) {
      case 'url_changed': {
        if (currentUrl !== baselineUrl) {
          return { met: true, details: `URL changed from "${baselineUrl}" to "${currentUrl}".` };
        }
        return { met: false, details: 'URL unchanged' };
      }

      case 'title_changed': {
        if (currentTitle !== baselineTitle) {
          return {
            met: true,
            details: `Title changed from "${baselineTitle}" to "${currentTitle}".`,
          };
        }
        return { met: false, details: 'Title unchanged' };
      }

      case 'element_appeared': {
        const el = queryFirst(doc, validatedSelector, selectorType);
        if (el && isPaginationElementVisible(el)) {
          return { met: true, details: `Element "${validatedSelector}" appeared.` };
        }
        return { met: false, details: 'Element not yet visible' };
      }

      case 'element_disappeared': {
        const el = queryFirst(doc, validatedSelector, selectorType);
        if (!el || !isPaginationElementVisible(el)) {
          return { met: true, details: `Element "${validatedSelector}" disappeared.` };
        }
        return { met: false, details: 'Element still present' };
      }

      case 'element_text_changed': {
        const el = queryFirst(doc, validatedSelector, selectorType);
        const currentText = el ? String(el.innerText ?? el.textContent ?? '').trim() : '';
        if (el && currentText !== baselineText) {
          return {
            met: true,
            details: `Text of "${validatedSelector}" changed.`,
          };
        }
        return { met: false, details: 'Element text unchanged' };
      }

      case 'selector_available': {
        const el = queryFirst(doc, validatedSelector, selectorType);
        if (el && isPaginationElementVisible(el) && !isPaginationElementDisabled(el)) {
          return {
            met: true,
            details: `Selector "${validatedSelector}" is available and enabled.`,
          };
        }
        return { met: false, details: 'Selector not available yet' };
      }

      case 'dom_content_changed':
      default: {
        const currentFp = captureDomFingerprint(doc, validatedSelector || undefined, selectorType);
        if (currentFp !== baselineDom) {
          return { met: true, details: 'DOM content updated.' };
        }
        return { met: false, details: 'DOM content unchanged' };
      }
    }
  };

  const startedAt = Date.now();
  const initialCheck = evaluateCondition();
  if (initialCheck.met) {
    return {
      action: 'wait_for_page_change',
      condition,
      changed: true,
      elapsedMs: 0,
      url: getDocUrl(doc),
      title: String(doc.title || ''),
      details: initialCheck.details,
    };
  }

  return new Promise<WaitForPageChangeResult>((resolve, reject) => {
    let settled = false;
    let observer: MutationObserver | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      settled = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
    };

    const onAbort = () => {
      if (settled) return;
      cleanup();
      reject(new ContentActionError('EXECUTION_CANCELLED', 'Page change wait cancelled by user.'));
    };

    const check = () => {
      if (settled) return;
      try {
        const outcome = evaluateCondition();
        if (outcome.met) {
          cleanup();
          resolve({
            action: 'wait_for_page_change',
            condition,
            changed: true,
            elapsedMs: Date.now() - startedAt,
            url: getDocUrl(doc),
            title: String(doc.title || ''),
            details: outcome.details,
          });
        }
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    if (typeof MutationObserver !== 'undefined' && doc.documentElement) {
      try {
        observer = new MutationObserver(() => check());
        observer.observe(doc.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          characterData: true,
        });
      } catch {
        // Fallback solely to polling if MutationObserver target isn't real Node
      }
    }

    intervalId = setInterval(check, pollIntervalMs);

    timeoutId = setTimeout(() => {
      if (settled) return;
      cleanup();
      reject(
        new ContentActionError(
          'PAGE_CHANGE_TIMEOUT',
          `Timed out after ${timeoutMs}ms waiting for "${condition}"${validatedSelector ? ` (${validatedSelector})` : ''}.`
        )
      );
    }, timeoutMs);
  });
}
