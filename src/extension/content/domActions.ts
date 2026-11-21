import {
  AutomationDomResultData,
  ExecuteClickPayload,
  ExecuteGetTextPayload,
  ExecuteTypePayload,
  WaitForElementPayload,
} from '../../core/browser/messaging/messageTypes';
import { ExecutionErrorCode } from '../../core/execution/types';

export class ContentActionError extends Error {
  public readonly code: ExecutionErrorCode;
  public readonly details?: string;

  constructor(code: ExecutionErrorCode, message: string, details?: string) {
    super(message);
    this.name = 'ContentActionError';
    this.code = code;
    this.details = details;
  }
}

function querySingleElement(
  doc: Document,
  selector: string,
  selectorType: 'css' | 'xpath' = 'css'
): HTMLElement | null {
  const trimmed = selector.trim();
  if (!trimmed) {
    throw new ContentActionError('INVALID_SELECTOR', 'Selector cannot be empty.');
  }

  if (selectorType === 'xpath') {
    try {
      const res = doc.evaluate(
        trimmed,
        doc,
        null,
        9, // XPathResult.FIRST_ORDERED_NODE_TYPE
        null
      );
      return (res.singleNodeValue as HTMLElement) || null;
    } catch (err) {
      throw new ContentActionError(
        'INVALID_SELECTOR',
        `Invalid XPath selector: "${trimmed}"`,
        err instanceof Error ? err.message : undefined
      );
    }
  }

  try {
    return doc.querySelector(trimmed) as HTMLElement | null;
  } catch (err) {
    throw new ContentActionError(
      'INVALID_SELECTOR',
      `Invalid CSS selector: "${trimmed}"`,
      err instanceof Error ? err.message : undefined
    );
  }
}

export async function waitForDomElement(
  doc: Document,
  selector: string,
  options: { waitForElement?: boolean; timeoutMs?: number; selectorType?: 'css' | 'xpath' } = {}
): Promise<HTMLElement> {
  const selectorType = options.selectorType || 'css';
  const immediate = querySingleElement(doc, selector, selectorType);
  if (immediate) return immediate;

  if (options.waitForElement === false) {
    throw new ContentActionError(
      'ELEMENT_NOT_FOUND',
      `Element matching selector "${selector}" was not found on the page.`
    );
  }

  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 5000, 100), 60000);
  const startTime = Date.now();

  return new Promise<HTMLElement>((resolve, reject) => {
    let finished = false;
    let observer: MutationObserver | null = null;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      finished = true;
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
    };

    const checkNow = () => {
      if (finished) return;
      try {
        const found = querySingleElement(doc, selector, selectorType);
        if (found) {
          cleanup();
          resolve(found);
        }
      } catch (err) {
        cleanup();
        reject(err);
      }
    };

    if (typeof MutationObserver !== 'undefined' && doc.documentElement) {
      observer = new MutationObserver(() => checkNow());
      observer.observe(doc.documentElement, {
        childList: true,
        subtree: true,
        attributes: true,
      });
    }

    intervalId = setInterval(checkNow, 100);

    timeoutId = setTimeout(() => {
      if (finished) return;
      cleanup();
      const elapsed = Date.now() - startTime;
      reject(
        new ContentActionError(
          'ELEMENT_NOT_FOUND',
          `Timed out after ${elapsed}ms waiting for element "${selector}".`
        )
      );
    }, timeoutMs);
  });
}

function assertElementInteractable(el: any, selector: string): void {
  if (el.isConnected === false) {
    throw new ContentActionError(
      'ELEMENT_NOT_INTERACTABLE',
      `Element "${selector}" is detached from the document.`
    );
  }

  if (el.disabled === true || el.getAttribute?.('aria-disabled') === 'true') {
    throw new ContentActionError(
      'ELEMENT_NOT_INTERACTABLE',
      `Element "${selector}" is disabled and cannot be interacted with.`
    );
  }

  if (el.tagName?.toUpperCase() === 'INPUT' && String(el.type || '').toLowerCase() === 'hidden') {
    throw new ContentActionError(
      'ELEMENT_NOT_INTERACTABLE',
      `Element "${selector}" is a hidden input field.`
    );
  }

  if (typeof globalThis.getComputedStyle === 'function') {
    try {
      const style = globalThis.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') {
        throw new ContentActionError(
          'ELEMENT_NOT_INTERACTABLE',
          `Element "${selector}" is not visible on the page (display/visibility hidden).`
        );
      }
    } catch (err) {
      if (err instanceof ContentActionError) throw err;
    }
  }

  if (typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    if (rect && rect.width === 0 && rect.height === 0) {
      throw new ContentActionError(
        'ELEMENT_NOT_INTERACTABLE',
        `Element "${selector}" has zero dimensions and is not interactable.`
      );
    }
  }
}

function scrollIntoViewIfPossible(el: any): void {
  if (typeof el.scrollIntoView === 'function') {
    try {
      el.scrollIntoView({ behavior: 'auto', block: 'center', inline: 'center' });
    } catch {
      el.scrollIntoView();
    }
  }
}

export async function performWaitForElement(
  doc: Document,
  payload: WaitForElementPayload
): Promise<AutomationDomResultData> {
  const el = await waitForDomElement(doc, payload.selector, {
    waitForElement: true,
    timeoutMs: payload.timeoutMs ?? 5000,
  });

  return {
    action: 'wait_for_element',
    selector: payload.selector,
    tagName: el.tagName?.toLowerCase() || 'element',
    found: true,
  };
}

export async function performClickAction(
  doc: Document,
  payload: ExecuteClickPayload
): Promise<AutomationDomResultData> {
  const el = await waitForDomElement(doc, payload.selector, {
    waitForElement: payload.waitForElement !== false,
    timeoutMs: payload.timeoutMs ?? 5000,
    selectorType: payload.selectorType || 'css',
  });

  assertElementInteractable(el, payload.selector);

  if (payload.delayBeforeMs && payload.delayBeforeMs > 0) {
    await new Promise((r) => setTimeout(r, Math.min(payload.delayBeforeMs!, 10000)));
  }

  scrollIntoViewIfPossible(el);
  if (typeof el.focus === 'function') {
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  }

  const clickType = payload.clickType || 'single';

  if (clickType === 'double') {
    const Evt = typeof MouseEvent !== 'undefined' ? MouseEvent : Event;
    el.dispatchEvent(new Evt('dblclick', { bubbles: true, cancelable: true }));
  } else if (clickType === 'right') {
    const Evt = typeof MouseEvent !== 'undefined' ? MouseEvent : Event;
    el.dispatchEvent(new Evt('contextmenu', { bubbles: true, cancelable: true }));
  } else if (typeof el.click === 'function') {
    el.click();
  } else {
    const Evt = typeof MouseEvent !== 'undefined' ? MouseEvent : Event;
    el.dispatchEvent(new Evt('click', { bubbles: true, cancelable: true }));
  }

  const rawText = (el.innerText || el.textContent || '').trim();
  return {
    action: 'click',
    selector: payload.selector,
    tagName: el.tagName?.toLowerCase() || 'element',
    textPreview: rawText.slice(0, 80),
  };
}

function setElementValueReactSafe(el: any, value: string): void {
  const tag = (el.tagName || '').toUpperCase();

  if (tag === 'INPUT' && typeof HTMLInputElement !== 'undefined') {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    if (descriptor?.set) {
      descriptor.set.call(el, value);
      return;
    }
  }

  if (tag === 'TEXTAREA' && typeof HTMLTextAreaElement !== 'undefined') {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
    if (descriptor?.set) {
      descriptor.set.call(el, value);
      return;
    }
  }

  if (el.isContentEditable === true || el.getAttribute?.('contenteditable') === 'true') {
    el.textContent = value;
    return;
  }

  el.value = value;
}

export async function performTypeAction(
  doc: Document,
  payload: ExecuteTypePayload
): Promise<AutomationDomResultData> {
  const el = (await waitForDomElement(doc, payload.selector, {
    waitForElement: payload.waitForElement !== false,
    timeoutMs: payload.timeoutMs ?? 5000,
    selectorType: payload.selectorType || 'css',
  })) as any;

  assertElementInteractable(el, payload.selector);

  const tag = (el.tagName || '').toUpperCase();
  const isContentEditable =
    el.isContentEditable === true || el.getAttribute?.('contenteditable') === 'true';

  if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !isContentEditable) {
    throw new ContentActionError(
      'ELEMENT_NOT_INTERACTABLE',
      `Element "${payload.selector}" (<${tag.toLowerCase() || 'unknown'}>) is not a supported text input control.`
    );
  }

  if (tag === 'INPUT') {
    const inputType = String(el.type || 'text').toLowerCase();
    if (['file', 'hidden', 'checkbox', 'radio', 'submit', 'button', 'reset'].includes(inputType)) {
      throw new ContentActionError(
        'ELEMENT_NOT_INTERACTABLE',
        `Input type "${inputType}" on "${payload.selector}" does not accept typed text.`
      );
    }
  }

  if (el.readOnly === true || el.getAttribute?.('readonly') !== null && el.getAttribute?.('readonly') !== undefined) {
    throw new ContentActionError(
      'ELEMENT_NOT_INTERACTABLE',
      `Element "${payload.selector}" is read-only.`
    );
  }

  scrollIntoViewIfPossible(el);
  if (typeof el.focus === 'function') {
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
  }

  const currentVal = isContentEditable
    ? String(el.textContent || '')
    : String(el.value || '');

  const baseValue = payload.clearExisting !== false ? '' : currentVal;
  const finalValue = `${baseValue}${payload.text}`;

  const Evt = typeof Event !== 'undefined' ? Event : null;

  if (payload.clearExisting !== false && currentVal.length > 0) {
    setElementValueReactSafe(el, '');
    if (Evt) {
      el.dispatchEvent(new Evt('input', { bubbles: true }));
    }
  }

  setElementValueReactSafe(el, finalValue);

  if (Evt) {
    el.dispatchEvent(new Evt('input', { bubbles: true }));
    el.dispatchEvent(new Evt('change', { bubbles: true }));
  }

  return {
    action: 'type',
    selector: payload.selector,
    tagName: tag.toLowerCase(),
    length: payload.text.length,
  };
}

export async function performGetTextAction(
  doc: Document,
  payload: ExecuteGetTextPayload
): Promise<AutomationDomResultData> {
  const el = (await waitForDomElement(doc, payload.selector, {
    waitForElement: payload.waitForElement !== false,
    timeoutMs: payload.timeoutMs ?? 5000,
    selectorType: payload.selectorType || 'css',
  })) as any;

  const tag = (el.tagName || '').toUpperCase();
  const attr = payload.extractAttribute || 'innerText';

  // Privacy guard: never extract password input values
  if (tag === 'INPUT' && String(el.type || '').toLowerCase() === 'password' && attr === 'value') {
    throw new ContentActionError(
      'PERMISSION_DENIED',
      'Extracting values from password inputs is blocked for user privacy.'
    );
  }

  let extracted = '';
  if (attr === 'innerText') {
    extracted = typeof el.innerText === 'string' && el.innerText.length > 0
      ? el.innerText
      : String(el.textContent ?? '');
  } else if (attr === 'textContent') {
    extracted = String(el.textContent ?? '');
  } else if (attr === 'value') {
    extracted = String(el.value ?? '');
  } else {
    extracted = String(el.getAttribute?.(attr) ?? '');
  }

  if (payload.trimWhitespace !== false) {
    extracted = extracted.trim();
  }

  return {
    action: 'get_text',
    selector: payload.selector,
    tagName: tag.toLowerCase() || 'element',
    value: extracted,
    length: extracted.length,
  };
}
