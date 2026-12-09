import {
  AutomationDomResultData,
  ExecuteExtractMicrodataPayload,
} from '../../core/browser/messaging/messageTypes';
import { ContentActionError } from './domActions';
import {
  assertNotAborted,
  clampMaxElements,
  processExtractedText,
  queryFirst,
  readElementText,
  resolveSafeUrl,
  validateSelectorSyntax,
} from './DOMExtractionService';

const MAX_MICRODATA_DEPTH = 16;
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function getParentElement(el: Element | null): HTMLElement | null {
  if (!el) return null;
  return ((el as unknown as { parentElement?: Element | null }).parentElement as HTMLElement | null) || null;
}

function hasAttribute(el: Element, attr: string): boolean {
  if (typeof el.hasAttribute === 'function') {
    return el.hasAttribute(attr);
  }
  return el.getAttribute?.(attr) !== null && el.getAttribute?.(attr) !== undefined;
}

function findNearestItemScope(el: Element, boundary: Element | Document): HTMLElement | null {
  let curr = getParentElement(el);
  while (curr && curr !== boundary) {
    if (hasAttribute(curr, 'itemscope')) {
      return curr;
    }
    curr = getParentElement(curr);
  }
  return null;
}

function readMicrodataPropValue(
  doc: Document,
  el: HTMLElement,
  options: { includeAttributes: boolean; trimWhitespace: boolean }
): string {
  const tag = String(el.tagName || '').toUpperCase();
  if (options.includeAttributes) {
    if (tag === 'META') {
      const c = el.getAttribute('content') ?? '';
      return options.trimWhitespace ? c.trim() : c;
    }
    if (tag === 'A' || tag === 'AREA' || tag === 'LINK') {
      return resolveSafeUrl(doc, el.getAttribute('href'));
    }
    if (tag === 'IMG' || tag === 'AUDIO' || tag === 'EMBED' || tag === 'IFRAME' || tag === 'SOURCE' || tag === 'TRACK' || tag === 'VIDEO') {
      return resolveSafeUrl(doc, el.getAttribute('src'));
    }
    if (tag === 'OBJECT') {
      return resolveSafeUrl(doc, el.getAttribute('data'));
    }
    if (tag === 'TIME') {
      const dt = el.getAttribute('datetime');
      if (dt !== null) return options.trimWhitespace ? dt.trim() : dt;
    }
    if (tag === 'DATA' || tag === 'METER') {
      const val = el.getAttribute('value');
      if (val !== null) return options.trimWhitespace ? val.trim() : val;
    }
  }

  return processExtractedText(readElementText(el, 'innerText'), {
    trimWhitespace: options.trimWhitespace,
    normalizeWhitespace: true,
  });
}

function parseMicrodataItem(
  doc: Document,
  scopeEl: HTMLElement,
  options: { includeAttributes: boolean; trimWhitespace: boolean },
  depth = 0
): Record<string, unknown> {
  if (depth > MAX_MICRODATA_DEPTH) {
    return { _truncated: true };
  }

  const rawType = (scopeEl.getAttribute('itemtype') || '').trim();
  const typeTokens = rawType ? rawType.split(/\s+/).filter(Boolean) : [];
  const itemIdRaw = scopeEl.getAttribute('itemid');

  const properties: Record<string, unknown> = {};
  const propElements = Array.from(scopeEl.querySelectorAll('[itemprop]')) as HTMLElement[];

  for (const propEl of propElements) {
    // Only capture properties whose direct owning itemscope is this scopeEl
    const owner = findNearestItemScope(propEl, scopeEl.parentElement || doc);
    if (owner !== scopeEl) {
      continue;
    }

    const propAttr = (propEl.getAttribute('itemprop') || '').trim();
    if (!propAttr) continue;

    const value: unknown = hasAttribute(propEl, 'itemscope')
      ? parseMicrodataItem(doc, propEl, options, depth + 1)
      : readMicrodataPropValue(doc, propEl, options);

    const names = propAttr.split(/\s+/).filter(Boolean);
    for (const name of names) {
      if (RESERVED_KEYS.has(name)) continue;
      if (!Object.prototype.hasOwnProperty.call(properties, name)) {
        properties[name] = value;
      } else {
        const existing = properties[name];
        if (Array.isArray(existing)) {
          existing.push(value);
        } else {
          properties[name] = [existing, value];
        }
      }
    }
  }

  const result: Record<string, unknown> = {};
  if (typeTokens.length === 1) {
    result.type = typeTokens[0];
  } else if (typeTokens.length > 1) {
    result.type = typeTokens;
  } else {
    result.type = null;
  }

  if (itemIdRaw !== null && itemIdRaw.trim()) {
    result.id = resolveSafeUrl(doc, itemIdRaw) || itemIdRaw.trim();
  }

  result.properties = properties;
  return result;
}

export class MicrodataExtractionService {
  static async extractMicrodata(
    doc: Document,
    payload: ExecuteExtractMicrodataPayload = {},
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    assertNotAborted(signal);

    const rootSelector = (payload.rootSelector || '').trim();
    let searchRoot: Document | HTMLElement = doc;
    if (rootSelector) {
      const validSel = validateSelectorSyntax(doc, rootSelector, 'css');
      const foundRoot = queryFirst(doc, validSel, 'css');
      if (!foundRoot) {
        if (payload.required) {
          throw new ContentActionError(
            'ELEMENT_NOT_FOUND',
            `Microdata root selector "${rootSelector}" did not match any element.`
          );
        }
        return {
          action: 'extract_microdata',
          selector: rootSelector,
          found: false,
          matchCount: 0,
          count: 0,
          warnings: [`Root selector "${rootSelector}" matched no elements.`],
          extractedValue: payload.multiple !== false ? [] : null,
          textPreview: '0 items',
        };
      }
      searchRoot = foundRoot;
    }

    const allScopes = Array.from(searchRoot.querySelectorAll('[itemscope]')) as HTMLElement[];
    // Keep only top-level itemscopes within searchRoot
    const topLevelScopes = allScopes.filter((el) => findNearestItemScope(el, searchRoot) === null);

    const parsedItems = topLevelScopes.map((el) =>
      parseMicrodataItem(doc, el, {
        includeAttributes: payload.includeAttributes !== false,
        trimWhitespace: payload.trimWhitespace !== false,
      })
    );

    const filter = (payload.itemTypeFilter || '').trim().toLowerCase();
    const filtered = filter
      ? parsedItems.filter((item) => {
          const t = item.type;
          if (!t) return false;
          const list = Array.isArray(t) ? t : [t];
          return list.some((entry) => String(entry).toLowerCase().includes(filter));
        })
      : parsedItems;

    if (filtered.length === 0) {
      if (payload.required) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          filter
            ? `No Microdata items matching itemtype "${payload.itemTypeFilter}" found.`
            : 'No Microdata items found on page.'
        );
      }
      return {
        action: 'extract_microdata',
        selector: rootSelector || '[itemscope]',
        found: false,
        matchCount: 0,
        count: 0,
        warnings: [],
        extractedValue: payload.multiple !== false ? [] : null,
        textPreview: '0 microdata items',
      };
    }

    const multiple = payload.multiple !== false;
    const maxItems = clampMaxElements(payload.maxItems ?? 50);
    const extractedValue = multiple ? filtered.slice(0, maxItems) : filtered[0];

    return {
      action: 'extract_microdata',
      selector: rootSelector || '[itemscope]',
      found: true,
      matchCount: filtered.length,
      count: Array.isArray(extractedValue) ? extractedValue.length : 1,
      warnings: [],
      extractedValue,
      textPreview: JSON.stringify(extractedValue).slice(0, 140),
    };
  }
}
