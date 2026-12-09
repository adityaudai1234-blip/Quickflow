import {
  AutomationDomResultData,
  ExecuteExtractMetaTagsPayload,
  ExecuteExtractOpenGraphPayload,
} from '../../core/browser/messaging/messageTypes';
import { ContentActionError } from './domActions';
import { assertNotAborted, resolveSafeUrl } from './DOMExtractionService';

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const OG_URL_PROPERTIES = new Set([
  'og:url',
  'og:image',
  'og:image:url',
  'og:image:secure_url',
  'og:video',
  'og:video:url',
  'og:video:secure_url',
  'og:audio',
  'og:audio:url',
  'og:audio:secure_url',
]);

function appendTagValue(
  target: Record<string, string | string[]>,
  key: string,
  value: string,
  preserveMultiple: boolean
): void {
  if (!key || RESERVED_KEYS.has(key)) return;
  if (!Object.prototype.hasOwnProperty.call(target, key) || !preserveMultiple) {
    target[key] = value;
    return;
  }
  const existing = target[key];
  if (Array.isArray(existing)) {
    existing.push(value);
  } else {
    target[key] = [existing, value];
  }
}

export class MetadataExtractionService {
  static async extractOpenGraph(
    doc: Document,
    payload: ExecuteExtractOpenGraphPayload = {},
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    assertNotAborted(signal);

    const metaNodes = Array.from(doc.querySelectorAll('meta')) as HTMLElement[];
    const filterList = Array.isArray(payload.properties)
      ? payload.properties.map((p) => p.trim().toLowerCase()).filter(Boolean)
      : [];
    const filterSet = filterList.length > 0 ? new Set(filterList) : null;

    const ogData: Record<string, string | string[]> = {};
    const warnings: string[] = [];
    let matchCount = 0;

    for (const meta of metaNodes) {
      const prop = (meta.getAttribute?.('property') || meta.getAttribute?.('name') || '').trim();
      if (!prop || !prop.toLowerCase().startsWith('og:')) continue;

      const lowerProp = prop.toLowerCase();
      const shortName = lowerProp.slice(3);
      if (filterSet && !filterSet.has(lowerProp) && !filterSet.has(shortName)) {
        continue;
      }

      const rawContent = meta.getAttribute?.('content');
      if (rawContent === null || rawContent === undefined) continue;
      let val = String(rawContent).trim();

      if (payload.resolveUrls !== false && OG_URL_PROPERTIES.has(lowerProp) && val) {
        const resolved = resolveSafeUrl(doc, val);
        if (!resolved) {
          warnings.push(`Blocked or invalid URL value in "${lowerProp}".`);
          continue;
        }
        val = resolved;
      }

      const outputKey = payload.stripPrefix ? prop.slice(3) : prop;
      appendTagValue(ogData, outputKey, val, true);
      matchCount++;
    }

    if (matchCount === 0) {
      if (payload.required) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          'No matching Open Graph (og:*) metadata tags found on page.'
        );
      }
      return {
        action: 'extract_open_graph',
        selector: 'meta[property^="og:"]',
        found: false,
        matchCount: 0,
        count: 0,
        warnings,
        extractedValue: {},
        textPreview: '0 Open Graph tags',
      };
    }

    return {
      action: 'extract_open_graph',
      selector: 'meta[property^="og:"]',
      found: true,
      matchCount,
      count: Object.keys(ogData).length,
      warnings,
      extractedValue: ogData,
      textPreview: JSON.stringify(ogData).slice(0, 140),
    };
  }

  static async extractMetaTags(
    doc: Document,
    payload: ExecuteExtractMetaTagsPayload = {},
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    assertNotAborted(signal);

    const includeStandard = payload.includeStandard !== false;
    const includeProperty = payload.includeProperty !== false;
    const includeHttpEquiv = Boolean(payload.includeHttpEquiv);
    const preserveMultiple = payload.preserveMultiple !== false;

    const filterList = Array.isArray(payload.filterNames)
      ? payload.filterNames.map((n) => n.trim().toLowerCase()).filter(Boolean)
      : [];
    const filterSet = filterList.length > 0 ? new Set(filterList) : null;

    const metaNodes = Array.from(doc.querySelectorAll('meta')) as HTMLElement[];
    const tags: Record<string, string | string[]> = {};
    let matchCount = 0;

    for (const meta of metaNodes) {
      const nameAttr = (meta.getAttribute?.('name') || '').trim();
      const propAttr = (meta.getAttribute?.('property') || '').trim();
      const httpEquivAttr = (meta.getAttribute?.('http-equiv') || '').trim();

      let key = '';
      if (nameAttr && includeStandard) {
        key = nameAttr;
      } else if (propAttr && includeProperty) {
        key = propAttr;
      } else if (httpEquivAttr && includeHttpEquiv) {
        key = httpEquivAttr;
      }

      if (!key) continue;
      if (filterSet && !filterSet.has(key.toLowerCase())) continue;

      const content = meta.getAttribute?.('content');
      if (content === null || content === undefined) continue;

      appendTagValue(tags, key, String(content).trim(), preserveMultiple);
      matchCount++;
    }

    if (matchCount === 0) {
      if (payload.required) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          'No matching <meta> tags found on page.'
        );
      }
      return {
        action: 'extract_meta_tags',
        selector: 'meta',
        found: false,
        matchCount: 0,
        count: 0,
        warnings: [],
        extractedValue: {},
        textPreview: '0 meta tags',
      };
    }

    return {
      action: 'extract_meta_tags',
      selector: 'meta',
      found: true,
      matchCount,
      count: Object.keys(tags).length,
      warnings: [],
      extractedValue: tags,
      textPreview: JSON.stringify(tags).slice(0, 140),
    };
  }
}
