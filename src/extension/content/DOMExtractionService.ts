import {
  AutomationDomResultData,
  ExecuteExtractAttributePayload,
  ExecuteExtractElementInfoPayload,
  ExecuteExtractImageUrlPayload,
  ExecuteExtractLinkPayload,
  ExecuteExtractMultiplePayload,
  ExecuteExtractTextPayload,
  TestExtractionSelectorPayload,
  TestExtractionSelectorResult,
} from '../../core/browser/messaging/messageTypes';
import { ContentActionError } from './domActions';

export const MAX_EXTRACTED_ELEMENTS = 500;
export const DEFAULT_MAX_ELEMENTS = 50;
export const MAX_EXTRACTED_STRING_LENGTH = 50000;
export const MIN_WAIT_TIMEOUT_MS = 100;
export const MAX_WAIT_TIMEOUT_MS = 60000;
export const DEFAULT_WAIT_TIMEOUT_MS = 5000;
export const HTML_ATTRIBUTE_NAME_REGEX = /^[A-Za-z_:][A-Za-z0-9_.:-]*$/;
const UNSAFE_URL_SCHEME_REGEX = /^(javascript|vbscript|data):/i;

export function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new ContentActionError('EXECUTION_CANCELLED', 'Extraction cancelled by user.');
  }
}

export function validateSelectorSyntax(
  doc: Document,
  selector: string,
  selectorType: 'css' | 'xpath' = 'css'
): string {
  const trimmed = typeof selector === 'string' ? selector.trim() : '';
  if (!trimmed) {
    throw new ContentActionError('INVALID_SELECTOR', 'Selector cannot be empty.');
  }
  if (trimmed.length > 1000) {
    throw new ContentActionError(
      'INVALID_SELECTOR',
      'Selector exceeds maximum allowed length (1000 characters).'
    );
  }

  if (selectorType === 'xpath') {
    try {
      doc.evaluate(trimmed, doc, null, 7, null);
    } catch (err) {
      throw new ContentActionError(
        'INVALID_SELECTOR',
        `Invalid XPath selector: "${trimmed}"`,
        err instanceof Error ? err.message : undefined
      );
    }
    return trimmed;
  }

  try {
    doc.querySelector(trimmed);
  } catch (err) {
    throw new ContentActionError(
      'INVALID_SELECTOR',
      `Invalid CSS selector: "${trimmed}"`,
      err instanceof Error ? err.message : undefined
    );
  }
  return trimmed;
}

export function validateAttributeName(rawName: string): string {
  const trimmed = typeof rawName === 'string' ? rawName.trim() : '';
  if (!trimmed || trimmed.length > 128 || !HTML_ATTRIBUTE_NAME_REGEX.test(trimmed)) {
    throw new ContentActionError(
      'INVALID_ATTRIBUTE',
      `Invalid HTML attribute name: "${rawName}". Use standard, data-*, or aria-* attribute names.`
    );
  }
  return trimmed;
}

export function queryFirst(
  doc: Document,
  selector: string,
  selectorType: 'css' | 'xpath' = 'css'
): HTMLElement | null {
  if (selectorType === 'xpath') {
    const res = doc.evaluate(selector, doc, null, 9, null);
    return (res.singleNodeValue as HTMLElement) || null;
  }
  return doc.querySelector(selector) as HTMLElement | null;
}

export function queryAll(
  doc: Document,
  selector: string,
  selectorType: 'css' | 'xpath' = 'css'
): HTMLElement[] {
  if (selectorType === 'xpath') {
    const snap = doc.evaluate(selector, doc, null, 7, null);
    const out: HTMLElement[] = [];
    for (let i = 0; i < snap.snapshotLength; i++) {
      const node = snap.snapshotItem(i);
      if (node) out.push(node as HTMLElement);
    }
    return out;
  }
  return Array.from(doc.querySelectorAll(selector)) as HTMLElement[];
}

export function clampTimeoutMs(timeoutMs?: number): number {
  const num = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) ? timeoutMs : DEFAULT_WAIT_TIMEOUT_MS;
  return Math.min(Math.max(num, MIN_WAIT_TIMEOUT_MS), MAX_WAIT_TIMEOUT_MS);
}

export function clampMaxElements(maxElements?: number): number {
  const num =
    typeof maxElements === 'number' && Number.isFinite(maxElements)
      ? Math.floor(maxElements)
      : DEFAULT_MAX_ELEMENTS;
  return Math.min(Math.max(num, 1), MAX_EXTRACTED_ELEMENTS);
}

export function processExtractedText(
  raw: string,
  options: { trimWhitespace?: boolean; normalizeWhitespace?: boolean } = {}
): string {
  let result = typeof raw === 'string' ? raw : '';
  if (options.normalizeWhitespace) {
    result = result.replace(/\s+/g, ' ');
  }
  if (options.trimWhitespace !== false) {
    result = result.trim();
  }
  if (result.length > MAX_EXTRACTED_STRING_LENGTH) {
    result = result.slice(0, MAX_EXTRACTED_STRING_LENGTH);
  }
  return result;
}

export function readElementText(
  el: HTMLElement,
  mode: 'textContent' | 'innerText' = 'innerText'
): string {
  if (mode === 'textContent') {
    return el.textContent ?? '';
  }
  return el.innerText ?? el.textContent ?? '';
}

/**
 * Safely resolves a relative or absolute href/src URL against document.baseURI without
 * permitting executable or unsafe schemes (javascript:, vbscript:, data:).
 */
export function resolveSafeUrl(doc: Document, rawValue: string | null): string {
  if (!rawValue) return '';
  const trimmed = rawValue.trim();
  if (!trimmed) return '';
  if (UNSAFE_URL_SCHEME_REGEX.test(trimmed)) {
    return '';
  }

  const baseUri =
    (typeof doc.baseURI === 'string' && doc.baseURI && doc.baseURI !== 'about:blank'
      ? doc.baseURI
      : undefined) ||
    (typeof doc.location?.href === 'string' && doc.location.href && doc.location.href !== 'about:blank'
      ? doc.location.href
      : undefined) ||
    'https://localhost/';

  try {
    const resolved = new URL(trimmed, baseUri);
    const protocol = resolved.protocol.toLowerCase();
    if (protocol === 'javascript:' || protocol === 'vbscript:' || protocol === 'data:') {
      return '';
    }
    return resolved.href;
  } catch {
    return '';
  }
}

export async function waitForMatchedElements(
  doc: Document,
  selector: string,
  selectorType: 'css' | 'xpath',
  options: { waitForElement?: boolean; timeoutMs?: number; signal?: AbortSignal }
): Promise<HTMLElement[]> {
  assertNotAborted(options.signal);
  const validSelector = validateSelectorSyntax(doc, selector, selectorType);
  const immediate = queryAll(doc, validSelector, selectorType);
  if (immediate.length > 0 || !options.waitForElement) {
    return immediate;
  }

  const timeoutMs = clampTimeoutMs(options.timeoutMs);
  const signal = options.signal;

  return new Promise<HTMLElement[]>((resolve, reject) => {
    let settled = false;
    let observer: MutationObserver | null = null;
    let fallbackInterval: ReturnType<typeof setInterval> | null = null;
    let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      settled = true;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (fallbackInterval !== null) {
        clearInterval(fallbackInterval);
        fallbackInterval = null;
      }
      if (timeoutTimer !== null) {
        clearTimeout(timeoutTimer);
        timeoutTimer = null;
      }
      signal?.removeEventListener('abort', onAbort);
    };

    const onAbort = () => {
      if (settled) return;
      cleanup();
      reject(new ContentActionError('EXECUTION_CANCELLED', 'Extraction cancelled while waiting for element.'));
    };

    const checkNow = () => {
      if (settled) return;
      try {
        const matches = queryAll(doc, validSelector, selectorType);
        if (matches.length > 0) {
          cleanup();
          resolve(matches);
        }
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    signal?.addEventListener('abort', onAbort);

    if (typeof MutationObserver !== 'undefined' && doc.documentElement) {
      observer = new MutationObserver(() => checkNow());
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    } else {
      // Lightweight fallback only when MutationObserver or documentElement is unavailable
      fallbackInterval = setInterval(checkNow, 50);
    }

    timeoutTimer = setTimeout(() => {
      if (settled) return;
      cleanup();
      resolve([]);
    }, timeoutMs);
  });
}

function assertNotPasswordValueRead(el: HTMLElement, attributeName: string, selector: string): void {
  if (
    attributeName.toLowerCase() === 'value' &&
    el.tagName?.toUpperCase() === 'INPUT' &&
    String((el as HTMLInputElement).type || '').toLowerCase() === 'password'
  ) {
    throw new ContentActionError(
      'PERMISSION_DENIED',
      `Extracting password input value ("${selector}") is blocked for security.`
    );
  }
}

export function safeReadAttribute(el: HTMLElement, attributeName: string, selector: string): string | null {
  assertNotPasswordValueRead(el, attributeName, selector);
  return el.getAttribute(attributeName);
}

export class DOMExtractionService {
  static async extractText(
    doc: Document,
    payload: ExecuteExtractTextPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const el = matches[0] || null;
    if (!el) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `No element matched selector "${payload.selector}" for Extract Text.`
        );
      }
      return {
        action: 'extract_text',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        extractedValue: '',
        value: '',
        textPreview: '',
      };
    }

    const raw = readElementText(el, payload.mode === 'textContent' ? 'textContent' : 'innerText');
    const text = processExtractedText(raw, {
      trimWhitespace: payload.trimWhitespace !== false,
      normalizeWhitespace: payload.normalizeWhitespace !== false,
    });

    return {
      action: 'extract_text',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      tagName: el.tagName?.toLowerCase(),
      extractedValue: text,
      value: text,
      textPreview: text.slice(0, 120),
    };
  }

  static async extractMultiple(
    doc: Document,
    payload: ExecuteExtractMultiplePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: Boolean(payload.waitForElement),
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    if (matches.length === 0) {
      if (payload.required) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `No elements matched selector "${payload.selector}" for Extract Multiple Elements.`
        );
      }
      return {
        action: 'extract_multiple',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        count: 0,
        extractedValue: [],
        textPreview: '0 items',
      };
    }

    const maxElements = clampMaxElements(payload.maxElements);
    const bounded = matches.slice(0, maxElements);
    const mode = payload.mode === 'textContent' ? 'textContent' : 'innerText';
    const values = bounded.map((el) =>
      processExtractedText(readElementText(el, mode), {
        trimWhitespace: payload.trimWhitespace !== false,
        normalizeWhitespace: payload.normalizeWhitespace !== false,
      })
    );

    return {
      action: 'extract_multiple',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      count: values.length,
      extractedValue: values,
      textPreview: values.slice(0, 3).join(', ').slice(0, 120),
    };
  }

  static async extractLink(
    doc: Document,
    payload: ExecuteExtractLinkPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const el = matches[0] || null;
    if (!el) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `No link element matched selector "${payload.selector}" for Extract Link.`
        );
      }
      return {
        action: 'extract_link',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        extractedValue: null,
        textPreview: '',
      };
    }

    const rawHref = el.getAttribute('href');
    const linkObj: Record<string, string | null> = {};

    if (payload.includeText !== false) {
      linkObj.text = processExtractedText(readElementText(el, 'innerText'), {
        trimWhitespace: payload.trimWhitespace !== false,
        normalizeWhitespace: true,
      });
    }
    if (payload.includeHref !== false) {
      linkObj.href = rawHref !== null ? rawHref.slice(0, MAX_EXTRACTED_STRING_LENGTH) : null;
    }
    if (payload.includeUrl !== false) {
      const resolved = resolveSafeUrl(doc, rawHref);
      linkObj.url = resolved || null;
    }

    return {
      action: 'extract_link',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      tagName: el.tagName?.toLowerCase(),
      extractedValue: linkObj,
      value: String(linkObj.url ?? linkObj.href ?? linkObj.text ?? ''),
      textPreview: String(linkObj.url || linkObj.text || linkObj.href || '').slice(0, 120),
    };
  }

  static async extractImageUrl(
    doc: Document,
    payload: ExecuteExtractImageUrlPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const lazyAttr = payload.lazyAttribute?.trim()
      ? validateAttributeName(payload.lazyAttribute.trim())
      : '';

    const extractSingleImage = (el: HTMLElement): Record<string, string | null> => {
      const lazyRaw = lazyAttr ? safeReadAttribute(el, lazyAttr, payload.selector) : null;
      const srcAttr = el.getAttribute('src');
      const chosenRaw = (lazyRaw && lazyRaw.trim()) ? lazyRaw : (srcAttr ?? null);
      const resolved = resolveSafeUrl(doc, chosenRaw);

      const entry: Record<string, string | null> = {};
      if (payload.includeSrc !== false) {
        entry.src = resolved || null;
      }
      if (payload.includeRawSrc !== false) {
        entry.rawSrc = chosenRaw !== null ? chosenRaw.slice(0, MAX_EXTRACTED_STRING_LENGTH) : null;
      }
      if (payload.includeAlt !== false) {
        const alt = el.getAttribute('alt');
        entry.alt = alt !== null ? processExtractedText(alt, { trimWhitespace: true }) : null;
      }
      if (payload.includeTitle) {
        const title = el.getAttribute('title');
        entry.title = title !== null ? processExtractedText(title, { trimWhitespace: true }) : null;
      }
      return entry;
    };

    if (matches.length === 0) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `No image element matched selector "${payload.selector}" for Extract Image URL.`
        );
      }
      return {
        action: 'extract_image_url',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        count: 0,
        extractedValue: payload.multiple ? [] : null,
        textPreview: '',
      };
    }

    if (payload.multiple) {
      const maxElements = clampMaxElements(payload.maxElements);
      const list = matches.slice(0, maxElements).map(extractSingleImage);
      return {
        action: 'extract_image_url',
        selector: payload.selector,
        found: true,
        matchCount: matches.length,
        count: list.length,
        extractedValue: list,
        textPreview: list
          .slice(0, 2)
          .map((item) => item.src || item.rawSrc || '')
          .filter(Boolean)
          .join(', ')
          .slice(0, 120),
      };
    }

    const single = extractSingleImage(matches[0]);
    return {
      action: 'extract_image_url',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      count: 1,
      tagName: matches[0].tagName?.toLowerCase(),
      extractedValue: single,
      value: String(single.src ?? single.rawSrc ?? ''),
      textPreview: String(single.src || single.rawSrc || single.alt || '').slice(0, 120),
    };
  }

  static async extractAttribute(
    doc: Document,
    payload: ExecuteExtractAttributePayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const attrName = validateAttributeName(payload.attributeName);
    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    if (matches.length === 0) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `No element matched selector "${payload.selector}" for Extract Attribute (@${attrName}).`
        );
      }
      return {
        action: 'extract_attribute',
        selector: payload.selector,
        attributeName: attrName,
        found: false,
        matchCount: 0,
        count: 0,
        extractedValue: payload.multiple ? [] : null,
        textPreview: '',
      };
    }

    const readNormalizedAttr = (el: HTMLElement): string | null => {
      const raw = safeReadAttribute(el, attrName, payload.selector);
      if (raw === null) return null;
      return processExtractedText(raw, {
        trimWhitespace: payload.trimWhitespace !== false,
        normalizeWhitespace: false,
      });
    };

    if (payload.multiple) {
      const maxElements = clampMaxElements(payload.maxElements);
      const values = matches.slice(0, maxElements).map(readNormalizedAttr);
      return {
        action: 'extract_attribute',
        selector: payload.selector,
        attributeName: attrName,
        found: true,
        matchCount: matches.length,
        count: values.length,
        extractedValue: values,
        textPreview: values.slice(0, 3).join(', ').slice(0, 120),
      };
    }

    const val = readNormalizedAttr(matches[0]);
    return {
      action: 'extract_attribute',
      selector: payload.selector,
      attributeName: attrName,
      found: true,
      matchCount: matches.length,
      count: 1,
      tagName: matches[0].tagName?.toLowerCase(),
      extractedValue: val,
      value: val ?? '',
      textPreview: val !== null ? val.slice(0, 120) : 'null',
    };
  }

  static async extractElementInfo(
    doc: Document,
    payload: ExecuteExtractElementInfoPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const requestedAttrs = Array.isArray(payload.attributeNames)
      ? payload.attributeNames.map((name) => validateAttributeName(name)).slice(0, 25)
      : undefined;

    const selectorType = payload.selectorType || 'css';
    const matches = await waitForMatchedElements(doc, payload.selector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const el = matches[0] || null;
    if (!el) {
      if (payload.required !== false) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `No element matched selector "${payload.selector}" for Extract Element Information.`
        );
      }
      return {
        action: 'extract_element_info',
        selector: payload.selector,
        found: false,
        matchCount: 0,
        extractedValue: null,
        textPreview: '',
      };
    }

    const info: Record<string, unknown> = {};

    if (payload.includeTagName !== false) {
      info.tagName = (el.tagName || '').toLowerCase();
    }
    if (payload.includeText !== false) {
      info.text = processExtractedText(readElementText(el, 'innerText'), {
        trimWhitespace: payload.trimWhitespace !== false,
        normalizeWhitespace: true,
      });
    }
    if (payload.includeId !== false) {
      info.id = typeof el.id === 'string' ? el.id : '';
    }
    if (payload.includeClasses !== false) {
      info.classes = el.classList ? Array.from(el.classList) : [];
    }
    if (payload.includeAttributes !== false) {
      const attrs: Record<string, string> = {};
      if (requestedAttrs && requestedAttrs.length > 0) {
        for (const attr of requestedAttrs) {
          const v = safeReadAttribute(el, attr, payload.selector);
          if (v !== null) {
            attrs[attr] = v.slice(0, 2000);
          }
        }
      } else if (el.attributes) {
        const limit = Math.min(el.attributes.length, 25);
        for (let i = 0; i < limit; i++) {
          const item = el.attributes[i];
          if (!item) continue;
          if (
            item.name.toLowerCase() === 'value' &&
            el.tagName?.toUpperCase() === 'INPUT' &&
            String((el as HTMLInputElement).type || '').toLowerCase() === 'password'
          ) {
            attrs[item.name] = '••••••••';
          } else {
            attrs[item.name] = String(item.value || '').slice(0, 2000);
          }
        }
      }
      info.attributes = attrs;
    }
    if (payload.includeUrl !== false) {
      const urlCandidate = el.getAttribute('href') || el.getAttribute('src');
      info.url = urlCandidate ? resolveSafeUrl(doc, urlCandidate) || null : null;
    }

    return {
      action: 'extract_element_info',
      selector: payload.selector,
      found: true,
      matchCount: matches.length,
      tagName: (el.tagName || '').toLowerCase(),
      extractedValue: info,
      textPreview: `${String(info.tagName || el.tagName?.toLowerCase() || 'el')}${
        info.id ? `#${info.id}` : ''
      }: ${String(info.text || '').slice(0, 80)}`.trim(),
    };
  }

  static testSelector(
    doc: Document,
    payload: TestExtractionSelectorPayload
  ): TestExtractionSelectorResult {
    const selectorType = payload.selectorType || 'css';
    const validSelector = validateSelectorSyntax(doc, payload.selector, selectorType);
    const matches = queryAll(doc, validSelector, selectorType);
    const first = matches[0] || queryFirst(doc, validSelector, selectorType);

    if (!first) {
      return {
        found: false,
        selector: validSelector,
        matchCount: 0,
        url: typeof doc.location?.href === 'string' ? doc.location.href : undefined,
      };
    }

    const preview = processExtractedText(readElementText(first, 'innerText'), {
      trimWhitespace: true,
      normalizeWhitespace: true,
    }).slice(0, 140);

    return {
      found: true,
      selector: validSelector,
      matchCount: matches.length,
      tagName: first.tagName?.toLowerCase(),
      samplePreview: preview || first.getAttribute('href') || first.getAttribute('src') || undefined,
      url: typeof doc.location?.href === 'string' ? doc.location.href : undefined,
    };
  }
}
