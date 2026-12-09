import {
  AutomationDomResultData,
  ExecuteExtractRepeatingRecordsPayload,
} from '../../core/browser/messaging/messageTypes';
import { RepeatingRecordFieldConfig } from '../../core/workflow/schema';
import { ContentActionError } from './domActions';
import {
  assertNotAborted,
  clampMaxElements,
  processExtractedText,
  readElementText,
  resolveSafeUrl,
  safeReadAttribute,
  validateAttributeName,
  waitForMatchedElements,
} from './DOMExtractionService';

const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function queryInsideContainer(
  doc: Document,
  container: HTMLElement,
  selector: string,
  selectorType: 'css' | 'xpath' = 'css'
): HTMLElement | null {
  const trimmed = (selector || '').trim();
  if (!trimmed || trimmed === '.' || trimmed === ':scope') {
    return container;
  }

  if (selectorType === 'xpath') {
    try {
      const res = doc.evaluate(trimmed, container, null, 9, null);
      return (res.singleNodeValue as HTMLElement) || null;
    } catch (err) {
      throw new ContentActionError(
        'INVALID_SELECTOR',
        `Invalid XPath field selector: "${trimmed}"`,
        err instanceof Error ? err.message : undefined
      );
    }
  }

  try {
    return container.querySelector(trimmed) as HTMLElement | null;
  } catch (err) {
    throw new ContentActionError(
      'INVALID_SELECTOR',
      `Invalid CSS field selector: "${trimmed}"`,
      err instanceof Error ? err.message : undefined
    );
  }
}

function extractFieldFromElement(
  doc: Document,
  targetEl: HTMLElement,
  field: RepeatingRecordFieldConfig
): string | null {
  const trimWhitespace = field.trimWhitespace !== false;
  const normalizeWhitespace = field.normalizeWhitespace !== false;

  switch (field.extractionType) {
    case 'text':
      return processExtractedText(readElementText(targetEl, 'textContent'), {
        trimWhitespace,
        normalizeWhitespace,
      });

    case 'innerText':
      return processExtractedText(readElementText(targetEl, 'innerText'), {
        trimWhitespace,
        normalizeWhitespace,
      });

    case 'attribute': {
      const attrName = validateAttributeName(field.attributeName || '');
      const raw = safeReadAttribute(targetEl, attrName, field.selector);
      if (raw === null) return null;
      return processExtractedText(raw, { trimWhitespace, normalizeWhitespace: false });
    }

    case 'link_url': {
      const href = targetEl.getAttribute('href');
      const resolved = resolveSafeUrl(doc, href);
      return resolved || null;
    }

    case 'image_url': {
      const lazy = targetEl.getAttribute('data-src');
      const raw = lazy && lazy.trim() ? lazy : targetEl.getAttribute('src');
      const resolved = resolveSafeUrl(doc, raw);
      return resolved || null;
    }

    default:
      return processExtractedText(readElementText(targetEl, 'innerText'), {
        trimWhitespace,
        normalizeWhitespace,
      });
  }
}

function isEmptyFieldValue(val: string | null): boolean {
  return val === null || val === '';
}

export class StructuredRecordExtractionService {
  static async extractRepeatingRecords(
    doc: Document,
    payload: ExecuteExtractRepeatingRecordsPayload,
    signal?: AbortSignal
  ): Promise<AutomationDomResultData> {
    const selectorType = payload.containerSelectorType || 'css';
    const containers = await waitForMatchedElements(doc, payload.containerSelector, selectorType, {
      waitForElement: payload.waitForElement !== false,
      timeoutMs: payload.timeoutMs,
      signal,
    });
    assertNotAborted(signal);

    const fields = Array.isArray(payload.fields)
      ? payload.fields.filter((f) => f && typeof f.fieldName === 'string' && f.fieldName.trim())
      : [];

    if (fields.length === 0) {
      throw new ContentActionError(
        'INVALID_STRUCTURE',
        'Extract Repeating Records requires at least one configured field mapping.'
      );
    }

    // Pre-validate attribute names before scanning containers
    for (const field of fields) {
      if (field.extractionType === 'attribute') {
        validateAttributeName(field.attributeName || '');
      }
      if (RESERVED_KEYS.has(field.fieldName.trim())) {
        throw new ContentActionError(
          'INVALID_STRUCTURE',
          `Reserved field name "${field.fieldName}" is not allowed.`
        );
      }
    }

    if (containers.length === 0) {
      if (payload.required) {
        throw new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `No container elements matched "${payload.containerSelector}" for Extract Repeating Records.`
        );
      }
      return {
        action: 'extract_repeating_records',
        selector: payload.containerSelector,
        found: false,
        matchCount: 0,
        count: 0,
        headers: fields.map((f) => f.fieldName.trim()),
        warnings: [],
        extractedValue: [],
        textPreview: '0 records',
      };
    }

    const maxRecords = clampMaxElements(payload.maxRecords ?? 50);
    const skipEmpty = payload.skipEmptyRecords !== false;
    const boundedContainers = containers.slice(0, maxRecords);
    const warnings: string[] = [];
    const missingOptionalCounts: Record<string, number> = {};
    const records: Record<string, unknown>[] = [];
    let skippedEmptyCount = 0;

    if (containers.length > maxRecords) {
      warnings.push(
        `Matched ${containers.length} containers; truncated to maxRecords (${maxRecords}).`
      );
    }

    for (let idx = 0; idx < boundedContainers.length; idx++) {
      assertNotAborted(signal);
      const container = boundedContainers[idx];
      const record: Record<string, unknown> = {};
      let hasAnyNonEmptyValue = false;

      for (const field of fields) {
        const key = field.fieldName.trim();
        const target = queryInsideContainer(
          doc,
          container,
          field.selector,
          field.selectorType || 'css'
        );

        let extracted: string | null = null;
        if (target) {
          extracted = extractFieldFromElement(doc, target, field);
        }

        if (isEmptyFieldValue(extracted)) {
          if (field.required) {
            throw new ContentActionError(
              'ELEMENT_NOT_FOUND',
              `Required field "${key}" missing or empty in record #${idx + 1} (selector "${field.selector || '.'}").`
            );
          }
          missingOptionalCounts[key] = (missingOptionalCounts[key] || 0) + 1;
          if (field.defaultValue !== undefined) {
            record[key] = field.defaultValue;
          } else {
            record[key] = null;
          }
        } else {
          record[key] = extracted;
          hasAnyNonEmptyValue = true;
        }
      }

      if (skipEmpty && !hasAnyNonEmptyValue) {
        skippedEmptyCount++;
        continue;
      }
      records.push(record);
    }

    if (skippedEmptyCount > 0) {
      warnings.push(`Skipped ${skippedEmptyCount} empty container(s).`);
    }
    for (const [fieldKey, missCount] of Object.entries(missingOptionalCounts)) {
      warnings.push(`Optional field "${fieldKey}" missing in ${missCount} record(s).`);
    }

    if (records.length === 0 && payload.required) {
      throw new ContentActionError(
        'ELEMENT_NOT_FOUND',
        `Matched ${containers.length} container(s), but 0 valid records were extracted.`
      );
    }

    return {
      action: 'extract_repeating_records',
      selector: payload.containerSelector,
      found: records.length > 0,
      matchCount: containers.length,
      count: records.length,
      headers: fields.map((f) => f.fieldName.trim()),
      warnings,
      extractedValue: records,
      textPreview: `${records.length} record(s) extracted`.slice(0, 140),
    };
  }
}
