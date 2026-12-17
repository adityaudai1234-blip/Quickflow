import { clearElementSafely, sanitizeTextContent } from './safeDom';

interface D3SelectionLike {
  each(callback: (this: Element, d: unknown, i: number, group: unknown[]) => void): unknown;
  node(): Element | null;
}

function setTextEmpty(this: Element): void {
  clearElementSafely(this);
}

function setTextConstant(value: unknown) {
  const safeText = sanitizeTextContent(value);
  return function setSafeText(this: Element): void {
    this.textContent = safeText;
  };
}

function setTextFunction(valueFn: (...args: unknown[]) => unknown) {
  return function setSafeTextFromFn(this: Element, ...args: unknown[]): void {
    const result = valueFn.apply(this, args);
    if (result === null || result === undefined) {
      clearElementSafely(this);
      return;
    }
    this.textContent = sanitizeTextContent(result);
  };
}

/**
 * Safe replacement for `d3-selection/src/selection/html.js` that eliminates
 * `this.innerHTML` assignments flagged by Mozilla Add-ons validation while
 * preserving Selection.prototype.html API compatibility without executing markup.
 */
export default function safeD3SelectionHtml(this: D3SelectionLike, value?: unknown): unknown {
  if (arguments.length > 0) {
    return this.each(
      value == null
        ? setTextEmpty
        : typeof value === 'function'
          ? setTextFunction(value as (...args: unknown[]) => unknown)
          : setTextConstant(value)
    );
  }
  const node = this.node();
  return node ? (node.textContent ?? '') : '';
}
