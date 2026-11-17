import { BrowserPlatform, BrowserTarget } from './types';

declare const __QUICKFLOW_TARGET__: string | undefined;

export interface DetectedBrowserEnvironment {
  platform: BrowserPlatform;
  target: BrowserTarget;
  isExtensionContext: boolean;
  extensionId: string | null;
  hasBrowserNamespace: boolean;
  hasChromeNamespace: boolean;
  preferredNamespace: 'browser' | 'chrome' | 'none';
  detectionSource: 'build-target' | 'browser-namespace' | 'chrome-namespace' | 'fallback';
}

export interface GlobalExtensionContext {
  browser?: {
    runtime?: {
      id?: string;
      getBrowserInfo?: () => Promise<{ name?: string; vendor?: string; version?: string }>;
      getManifest?: () => Record<string, unknown>;
      getURL?: (path: string) => string;
      sendMessage?: (...args: unknown[]) => Promise<unknown>;
      onMessage?: {
        addListener: (cb: (...args: unknown[]) => unknown) => void;
        removeListener: (cb: (...args: unknown[]) => unknown) => void;
      };
      onInstalled?: {
        addListener: (cb: (details: { reason: string; previousVersion?: string }) => void) => void;
        removeListener: (cb: (details: { reason: string; previousVersion?: string }) => void) => void;
      };
      openOptionsPage?: () => Promise<void>;
    };
    storage?: Record<string, any>;
    tabs?: Record<string, any>;
    scripting?: Record<string, any>;
    permissions?: Record<string, any>;
    contextMenus?: Record<string, any>;
    menus?: Record<string, any>;
    commands?: Record<string, any>;
  };
  chrome?: {
    runtime?: {
      id?: string;
      lastError?: { message?: string };
      getManifest?: () => Record<string, unknown>;
      getURL?: (path: string) => string;
      sendMessage?: (...args: unknown[]) => unknown;
      onMessage?: {
        addListener: (cb: (...args: unknown[]) => unknown) => void;
        removeListener: (cb: (...args: unknown[]) => unknown) => void;
      };
      onInstalled?: {
        addListener: (cb: (details: { reason: string; previousVersion?: string }) => void) => void;
        removeListener: (cb: (details: { reason: string; previousVersion?: string }) => void) => void;
      };
      openOptionsPage?: (cb?: () => void) => Promise<void> | void;
    };
    storage?: Record<string, any>;
    tabs?: Record<string, any>;
    scripting?: Record<string, any>;
    permissions?: Record<string, any>;
    contextMenus?: Record<string, any>;
    commands?: Record<string, any>;
  };
}

export function getBuildTargetHint(): 'chrome' | 'firefox' | 'web' | null {
  try {
    if (typeof __QUICKFLOW_TARGET__ === 'string') {
      if (__QUICKFLOW_TARGET__ === 'chrome' || __QUICKFLOW_TARGET__ === 'firefox' || __QUICKFLOW_TARGET__ === 'web') {
        return __QUICKFLOW_TARGET__;
      }
    }
  } catch {
    // Undefined in non-Vite test environments
  }
  return null;
}

/**
 * Detects the active browser extension environment using build-time target configuration
 * and runtime WebExtensions API feature detection (not fragile user-agent sniffing).
 */
export function detectBrowserEnvironment(
  customGlobal?: GlobalExtensionContext
): DetectedBrowserEnvironment {
  const g = (customGlobal ?? (globalThis as unknown as GlobalExtensionContext)) || {};

  const browserId =
    typeof g.browser?.runtime?.id === 'string' && g.browser.runtime.id.length > 0
      ? g.browser.runtime.id
      : null;

  const chromeId =
    typeof g.chrome?.runtime?.id === 'string' && g.chrome.runtime.id.length > 0
      ? g.chrome.runtime.id
      : null;

  const hasBrowserNamespace = Boolean(browserId);
  const hasChromeNamespace = Boolean(chromeId);
  const isExtensionContext = hasBrowserNamespace || hasChromeNamespace;

  if (!isExtensionContext) {
    return {
      platform: 'browser-preview',
      target: 'universal',
      isExtensionContext: false,
      extensionId: null,
      hasBrowserNamespace: false,
      hasChromeNamespace: false,
      preferredNamespace: 'none',
      detectionSource: 'fallback',
    };
  }

  const buildHint = getBuildTargetHint();

  // Feature detection: Firefox natively exposes browser.runtime.getBrowserInfo or browser.* without chrome.app
  const hasFirefoxFeature =
    hasBrowserNamespace &&
    (typeof g.browser?.runtime?.getBrowserInfo === 'function' ||
      typeof g.browser?.menus !== 'undefined' ||
      !hasChromeNamespace);

  // Explicit build target takes priority when running in matching extension context
  if (buildHint === 'firefox' && (hasBrowserNamespace || hasChromeNamespace)) {
    return {
      platform: 'firefox-webext',
      target: 'firefox',
      isExtensionContext: true,
      extensionId: browserId || chromeId,
      hasBrowserNamespace,
      hasChromeNamespace,
      preferredNamespace: hasBrowserNamespace ? 'browser' : 'chrome',
      detectionSource: 'build-target',
    };
  }

  if (buildHint === 'chrome' && (hasChromeNamespace || hasBrowserNamespace)) {
    return {
      platform: 'chrome-mv3',
      target: 'chrome',
      isExtensionContext: true,
      extensionId: chromeId || browserId,
      hasBrowserNamespace,
      hasChromeNamespace,
      preferredNamespace: hasChromeNamespace ? 'chrome' : 'browser',
      detectionSource: 'build-target',
    };
  }

  // Runtime feature detection preferring standard WebExtensions `browser.*` for Firefox
  if (hasFirefoxFeature) {
    return {
      platform: 'firefox-webext',
      target: 'firefox',
      isExtensionContext: true,
      extensionId: browserId,
      hasBrowserNamespace,
      hasChromeNamespace,
      preferredNamespace: 'browser',
      detectionSource: 'browser-namespace',
    };
  }

  if (hasChromeNamespace) {
    return {
      platform: 'chrome-mv3',
      target: 'chrome',
      isExtensionContext: true,
      extensionId: chromeId,
      hasBrowserNamespace,
      hasChromeNamespace,
      preferredNamespace: 'chrome',
      detectionSource: 'chrome-namespace',
    };
  }

  // Generic browser.* extension namespace fallback
  return {
    platform: 'firefox-webext',
    target: 'firefox',
    isExtensionContext: true,
    extensionId: browserId,
    hasBrowserNamespace,
    hasChromeNamespace,
    preferredNamespace: 'browser',
    detectionSource: 'browser-namespace',
  };
}
