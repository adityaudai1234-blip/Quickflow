const ALLOWED_HTTP_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Validates that a URL uses an allowed web protocol (`http:` or `https:`),
 * blocking `javascript:`, `data:`, `vbscript:`, `file:`, and malformed schemes.
 */
export function isSafeHttpUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  // Reject control characters / whitespace obfuscation before scheme
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(trimmed)) return false;

  try {
    const parsed = new URL(trimmed);
    return ALLOWED_HTTP_PROTOCOLS.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Sanitizes an external URL, returning the normalized string only if it uses
 * `http:` or `https:`, or `null` otherwise.
 */
export function sanitizeHttpUrl(rawUrl: unknown): string | null {
  if (!isSafeHttpUrl(rawUrl)) return null;
  return String(rawUrl).trim();
}

/**
 * Converts unknown values safely to inert plain text.
 */
export function sanitizeTextContent(value: unknown): string {
  if (value === null || value === undefined) return '';
  return String(value);
}

/**
 * Safely updates an element's visible text using `textContent` (never `innerHTML`).
 */
export function setElementTextSafely(element: Element, value: unknown): void {
  element.textContent = sanitizeTextContent(value);
}

/**
 * Safely clears all child nodes from an element without `innerHTML = ""`.
 */
export function clearElementSafely(element: Element): void {
  if (typeof element.replaceChildren === 'function') {
    element.replaceChildren();
    return;
  }
  element.textContent = '';
}
