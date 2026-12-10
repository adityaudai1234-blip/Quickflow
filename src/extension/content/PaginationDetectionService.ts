import {
  clampTimeoutMs,
  queryAll,
  queryFirst,
  resolveSafeUrl,
  validateSelectorSyntax,
} from './DOMExtractionService';

export interface PaginationDetectionOptions {
  nextSelectorHint?: string;
  containerSelectorHint?: string;
}

export interface PaginationDetectionResult {
  hasPagination: boolean;
  hasNextPage: boolean;
  currentPage: number | null;
  nextPageUrl: string | null;
  nextButtonSelector: string | null;
  nextButtonText: string | null;
  paginationType:
    | 'next_button'
    | 'numbered_links'
    | 'load_more'
    | 'url_rel_next'
    | 'none'
    | 'unknown';
  confidence: 'high' | 'medium' | 'low';
  isNextDisabled: boolean;
  warnings: string[];
  url: string;
  totalDetectedPageLinks: number;
}

const NEXT_TEXT_PATTERNS = [
  /^next(\s+page)?$/i,
  /^next\s*[›»→>]$/i,
  /^[›»→>]$/,
  /\bnext\s*page\b/i,
  /\bolder\s*posts?\b/i,
];

const LOAD_MORE_PATTERNS = [
  /\bload\s*more\b/i,
  /\bshow\s*more\b/i,
  /\bsee\s*more\b/i,
  /\bmore\s*results\b/i,
];

function getDocumentUrl(doc: Document): string {
  return (
    (typeof doc.location?.href === 'string' && doc.location.href) ||
    (typeof doc.URL === 'string' && doc.URL) ||
    ''
  );
}

export function isPaginationElementDisabled(el: any): boolean {
  if (!el) return true;
  if (el.disabled === true) return true;
  if (typeof el.getAttribute === 'function') {
    if (el.getAttribute('disabled') !== null) return true;
    const ariaDisabled = el.getAttribute('aria-disabled');
    if (ariaDisabled && ariaDisabled.toLowerCase() === 'true') return true;
    const className = String(el.getAttribute('class') || el.className || '');
    if (/\b(disabled|is-disabled|inactive)\b/i.test(className)) return true;
  } else if (typeof el.className === 'string' && /\b(disabled|is-disabled|inactive)\b/i.test(el.className)) {
    return true;
  }

  const parent = el.parentElement;
  if (parent) {
    const parentClass = String(parent.getAttribute?.('class') || parent.className || '');
    if (/\b(disabled|is-disabled)\b/i.test(parentClass)) return true;
    if (parent.getAttribute?.('aria-disabled') === 'true') return true;
  }

  return false;
}

export function isPaginationElementVisible(el: any): boolean {
  if (!el) return false;
  if (el.isConnected === false) return false;
  if (el.hidden === true) return false;
  if (el.getAttribute?.('aria-hidden') === 'true') return false;

  if (typeof globalThis.getComputedStyle === 'function') {
    try {
      const style = globalThis.getComputedStyle(el);
      if (style && (style.display === 'none' || style.visibility === 'hidden')) {
        return false;
      }
    } catch {
      // Ignore getComputedStyle errors on mock DOM nodes
    }
  }

  if (typeof el.getBoundingClientRect === 'function') {
    try {
      const rect = el.getBoundingClientRect();
      if (rect && rect.width === 0 && rect.height === 0) {
        return false;
      }
    } catch {
      // Ignore
    }
  }

  return true;
}

function getElementLabel(el: any): string {
  const aria = typeof el.getAttribute === 'function' ? el.getAttribute('aria-label') : '';
  const title = typeof el.getAttribute === 'function' ? el.getAttribute('title') : '';
  const text = String(el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  return text || String(aria || title || '').trim();
}

function buildSafeCssSelector(el: any, fallbackSelector?: string): string | null {
  if (!el) return fallbackSelector || null;

  const id = typeof el.getAttribute === 'function' ? el.getAttribute('id') : el.id;
  if (id && /^[A-Za-z_][A-Za-z0-9_-]*$/.test(String(id))) {
    return `#${id}`;
  }

  const rel = typeof el.getAttribute === 'function' ? el.getAttribute('rel') : '';
  const tag = String(el.tagName || 'a').toLowerCase();
  if (rel && rel.toLowerCase() === 'next') {
    return `${tag}[rel="next"]`;
  }

  const dataTestId = typeof el.getAttribute === 'function' ? el.getAttribute('data-testid') : '';
  if (dataTestId && !dataTestId.includes('"')) {
    return `${tag}[data-testid="${dataTestId}"]`;
  }

  const ariaLabel = typeof el.getAttribute === 'function' ? el.getAttribute('aria-label') : '';
  if (ariaLabel && !ariaLabel.includes('"') && ariaLabel.length <= 60) {
    return `${tag}[aria-label="${ariaLabel}"]`;
  }

  const rawClass = typeof el.getAttribute === 'function' ? el.getAttribute('class') : el.className;
  if (typeof rawClass === 'string' && rawClass.trim()) {
    const cleanClasses = rawClass
      .trim()
      .split(/\s+/)
      .filter((c) => /^[A-Za-z_][A-Za-z0-9_-]*$/.test(c) && !/^(active|disabled|hover|focus)$/.test(c))
      .slice(0, 3);
    if (cleanClasses.length > 0) {
      return `${tag}.${cleanClasses.join('.')}`;
    }
  }

  return fallbackSelector || tag;
}

function extractCurrentPageNumber(doc: Document): number | null {
  const selectors = [
    '[aria-current="page"]',
    '.pagination .active',
    '.pagination .current',
    '.pager .active',
    'nav[aria-label*="pag" i] .active',
    '[data-page][aria-current="true"]',
  ];

  for (const sel of selectors) {
    try {
      const el = doc.querySelector(sel);
      if (el) {
        const text = String((el as any).textContent ?? '').trim();
        const parsed = parseInt(text, 10);
        if (Number.isFinite(parsed) && parsed > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignore query failures on mock docs
    }
  }

  // Fallback: inspect URL query param `page=`
  const url = getDocumentUrl(doc);
  if (url) {
    try {
      const parsedUrl = new URL(url, 'https://placeholder.local');
      const pageParam = parsedUrl.searchParams.get('page') || parsedUrl.searchParams.get('p');
      if (pageParam) {
        const n = parseInt(pageParam, 10);
        if (Number.isFinite(n) && n > 0) return n;
      }
    } catch {
      // Ignore
    }
  }

  return null;
}

function safeQuerySelector(doc: Document, selector: string): any | null {
  try {
    return doc.querySelector(selector);
  } catch {
    return null;
  }
}

function safeQuerySelectorAll(doc: Document, selector: string): any[] {
  try {
    return Array.from(doc.querySelectorAll(selector));
  } catch {
    return [];
  }
}

/**
 * Inspects the active document non-destructively to detect pagination controls,
 * next-page URLs, numbered page links, or load-more buttons without mutating or clicking DOM elements.
 */
export function detectPagination(
  doc: Document,
  options: PaginationDetectionOptions = {}
): PaginationDetectionResult {
  const warnings: string[] = [];
  const currentUrl = getDocumentUrl(doc);
  const currentPage = extractCurrentPageNumber(doc);

  // 1. Check explicit user hint selector first
  if (options.nextSelectorHint && options.nextSelectorHint.trim()) {
    try {
      const validSel = validateSelectorSyntax(doc, options.nextSelectorHint, 'css');
      const hintedEl = queryFirst(doc, validSel, 'css');
      if (hintedEl) {
        const disabled = isPaginationElementDisabled(hintedEl);
        const rawHref = hintedEl.getAttribute?.('href') || null;
        const resolvedUrl = rawHref ? resolveSafeUrl(doc, rawHref) || null : null;
        return {
          hasPagination: true,
          hasNextPage: !disabled,
          currentPage,
          nextPageUrl: !disabled ? resolvedUrl : null,
          nextButtonSelector: validSel,
          nextButtonText: getElementLabel(hintedEl) || null,
          paginationType: 'next_button',
          confidence: 'high',
          isNextDisabled: disabled,
          warnings: disabled ? ['Hinted next button is currently disabled.'] : [],
          url: currentUrl,
          totalDetectedPageLinks: 1,
        };
      }
    } catch (err) {
      warnings.push(
        err instanceof Error ? err.message : 'Next selector hint could not be evaluated.'
      );
    }
  }

  // 2. Check <link rel="next"> or <a rel="next">
  const relNextAnchor = safeQuerySelector(doc, 'a[rel="next"]');
  const relNextLink = safeQuerySelector(doc, 'link[rel="next"]');

  if (relNextAnchor) {
    const disabled = isPaginationElementDisabled(relNextAnchor);
    const rawHref = relNextAnchor.getAttribute?.('href') || null;
    const resolvedUrl = rawHref ? resolveSafeUrl(doc, rawHref) || null : null;
    return {
      hasPagination: true,
      hasNextPage: !disabled,
      currentPage,
      nextPageUrl: !disabled ? resolvedUrl : null,
      nextButtonSelector: buildSafeCssSelector(relNextAnchor, 'a[rel="next"]'),
      nextButtonText: getElementLabel(relNextAnchor) || 'Next',
      paginationType: 'url_rel_next',
      confidence: 'high',
      isNextDisabled: disabled,
      warnings: disabled ? ['Detected rel="next" anchor is disabled.'] : [],
      url: currentUrl,
      totalDetectedPageLinks: Math.max(1, safeQuerySelectorAll(doc, '.pagination a, nav a').length),
    };
  }

  if (relNextLink) {
    const rawHref = relNextLink.getAttribute?.('href') || null;
    const resolvedUrl = rawHref ? resolveSafeUrl(doc, rawHref) || null : null;
    if (resolvedUrl) {
      return {
        hasPagination: true,
        hasNextPage: true,
        currentPage,
        nextPageUrl: resolvedUrl,
        nextButtonSelector: null,
        nextButtonText: null,
        paginationType: 'url_rel_next',
        confidence: 'high',
        isNextDisabled: false,
        warnings,
        url: currentUrl,
        totalDetectedPageLinks: Math.max(1, safeQuerySelectorAll(doc, '.pagination a, nav a').length),
      };
    }
  }

  // 3. Check container hints or standard pagination containers
  const containerSelectors = [
    ...(options.containerSelectorHint ? [options.containerSelectorHint] : []),
    'nav[aria-label*="pag" i]',
    '.pagination',
    '.pager',
    '[role="navigation"]',
    '[data-pagination]',
  ];

  const candidateNextSelectors = [
    '.pagination .next a',
    '.pagination a.next',
    '.pagination button.next',
    'a.next',
    'button.next',
    '.pagination-next a',
    '.pagination-next',
    '[data-page="next"]',
    'a[aria-label*="next" i]',
    'button[aria-label*="next" i]',
  ];

  for (const sel of candidateNextSelectors) {
    const el = safeQuerySelector(doc, sel);
    if (!el) continue;
    const disabled = isPaginationElementDisabled(el);
    const rawHref = el.getAttribute?.('href') || null;
    const resolvedUrl = rawHref ? resolveSafeUrl(doc, rawHref) || null : null;
    return {
      hasPagination: true,
      hasNextPage: !disabled,
      currentPage,
      nextPageUrl: !disabled ? resolvedUrl : null,
      nextButtonSelector: buildSafeCssSelector(el, sel),
      nextButtonText: getElementLabel(el) || null,
      paginationType: 'next_button',
      confidence: 'high',
      isNextDisabled: disabled,
      warnings: disabled ? ['Detected next button appears disabled.'] : [],
      url: currentUrl,
      totalDetectedPageLinks: Math.max(1, safeQuerySelectorAll(doc, '.pagination a, nav a').length),
    };
  }

  // 4. Scan interactive buttons/links inside containers or document for "Next" / "Load more"
  const interactiveCandidates: any[] = [];
  for (const cSel of containerSelectors) {
    const containers = safeQuerySelectorAll(doc, cSel);
    for (const c of containers) {
      if (typeof c.querySelectorAll === 'function') {
        interactiveCandidates.push(...Array.from(c.querySelectorAll('a, button')));
      }
    }
  }

  if (interactiveCandidates.length === 0) {
    interactiveCandidates.push(...safeQuerySelectorAll(doc, 'a, button'));
  }

  for (const el of interactiveCandidates) {
    const label = getElementLabel(el);
    if (!label) continue;
    if (NEXT_TEXT_PATTERNS.some((rx) => rx.test(label))) {
      const disabled = isPaginationElementDisabled(el);
      const rawHref = el.getAttribute?.('href') || null;
      const resolvedUrl = rawHref ? resolveSafeUrl(doc, rawHref) || null : null;
      return {
        hasPagination: true,
        hasNextPage: !disabled,
        currentPage,
        nextPageUrl: !disabled ? resolvedUrl : null,
        nextButtonSelector: buildSafeCssSelector(el),
        nextButtonText: label,
        paginationType: 'next_button',
        confidence: 'medium',
        isNextDisabled: disabled,
        warnings: disabled ? ['Matched next link/button is disabled.'] : [],
        url: currentUrl,
        totalDetectedPageLinks: interactiveCandidates.length,
      };
    }
  }

  // Check Load More buttons
  for (const el of safeQuerySelectorAll(doc, 'button, a')) {
    const label = getElementLabel(el);
    if (label && LOAD_MORE_PATTERNS.some((rx) => rx.test(label))) {
      const disabled = isPaginationElementDisabled(el);
      return {
        hasPagination: true,
        hasNextPage: !disabled,
        currentPage,
        nextPageUrl: null,
        nextButtonSelector: buildSafeCssSelector(el),
        nextButtonText: label,
        paginationType: 'load_more',
        confidence: 'medium',
        isNextDisabled: disabled,
        warnings: disabled ? ['Load more control appears disabled.'] : [],
        url: currentUrl,
        totalDetectedPageLinks: 1,
      };
    }
  }

  // 5. Check numbered page links
  const numberedLinks = interactiveCandidates.filter((el) => /^\d+$/.test(getElementLabel(el)));
  if (numberedLinks.length > 0) {
    let nextNumbered: any = null;
    if (currentPage !== null) {
      nextNumbered =
        numberedLinks.find((el) => parseInt(getElementLabel(el), 10) === currentPage + 1) || null;
    }
    const rawHref = nextNumbered?.getAttribute?.('href') || null;
    const resolvedUrl = rawHref ? resolveSafeUrl(doc, rawHref) || null : null;
    if (!nextNumbered) {
      warnings.push(
        currentPage !== null
          ? `Numbered pagination detected (current page ${currentPage}), but page ${currentPage + 1} link was not found.`
          : 'Numbered pagination links detected, but active page number could not be determined.'
      );
    }
    return {
      hasPagination: true,
      hasNextPage: Boolean(nextNumbered && !isPaginationElementDisabled(nextNumbered)),
      currentPage,
      nextPageUrl: resolvedUrl,
      nextButtonSelector: nextNumbered ? buildSafeCssSelector(nextNumbered) : null,
      nextButtonText: nextNumbered ? getElementLabel(nextNumbered) : null,
      paginationType: 'numbered_links',
      confidence: nextNumbered ? 'medium' : 'low',
      isNextDisabled: nextNumbered ? isPaginationElementDisabled(nextNumbered) : false,
      warnings,
      url: currentUrl,
      totalDetectedPageLinks: numberedLinks.length,
    };
  }

  return {
    hasPagination: false,
    hasNextPage: false,
    currentPage,
    nextPageUrl: null,
    nextButtonSelector: null,
    nextButtonText: null,
    paginationType: 'none',
    confidence: 'low',
    isNextDisabled: false,
    warnings: ['No standard pagination controls detected on this page.'],
    url: currentUrl,
    totalDetectedPageLinks: 0,
  };
}

export { clampTimeoutMs, queryAll, queryFirst };
