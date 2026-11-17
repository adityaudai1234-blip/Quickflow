import { detectBrowserEnvironment, GlobalExtensionContext } from './browserDetector';
import { createChromeAdapter } from './chrome/chromeAdapter';
import { createFirefoxAdapter } from './firefox/firefoxAdapter';
import { createPreviewAdapter } from './previewAdapter';
import { IBrowserCompatibilityAdapter } from './types';

/**
 * Creates the active browser compatibility adapter using feature detection and build target.
 * Isolates Chrome MV3 (`chrome.*`) and Firefox WebExtensions (`browser.*`) differences
 * from shared UI and workflow storage layers.
 */
export function createBrowserAdapter(
  customGlobal?: GlobalExtensionContext
): IBrowserCompatibilityAdapter {
  const detected = detectBrowserEnvironment(customGlobal);

  if (!detected.isExtensionContext) {
    return createPreviewAdapter();
  }

  const g = customGlobal ?? (globalThis as unknown as GlobalExtensionContext);

  if (detected.platform === 'firefox-webext') {
    return createFirefoxAdapter(g.browser ?? g.chrome);
  }

  return createChromeAdapter(g.chrome ?? g.browser);
}

export const browserAdapter = createBrowserAdapter();
