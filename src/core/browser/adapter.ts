import {
  BrowserPlatform,
  BrowserTarget,
  ExtensionManifestSummary,
  IBrowserCompatibilityAdapter,
  IBrowserStorageArea,
} from './types';

/**
 * Storage adapter backed by localStorage for standard web preview / dev environment,
 * with memory fallback for test environments (Vitest/Node),
 * matching the async signature of browser.storage.local
 */
class LocalStorageFallback implements IBrowserStorageArea {
  private prefix = 'quickflow:ext:';
  private memoryStore = new Map<string, string>();

  private hasLocalStorage(): boolean {
    return typeof window !== 'undefined' && typeof localStorage !== 'undefined';
  }

  async get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>> {
    const result: Record<string, T> = {};

    if (this.hasLocalStorage()) {
      if (keys === null) {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(this.prefix)) {
            const raw = localStorage.getItem(key);
            const cleanKey = key.slice(this.prefix.length);
            try {
              result[cleanKey] = raw ? JSON.parse(raw) : null;
            } catch {
              result[cleanKey] = (raw as unknown) as T;
            }
          }
        }
        return result;
      }

      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const k of keyList) {
        const raw = localStorage.getItem(`${this.prefix}${k}`);
        if (raw !== null) {
          try {
            result[k] = JSON.parse(raw);
          } catch {
            result[k] = (raw as unknown) as T;
          }
        }
      }
      return result;
    }

    // In-memory fallback (e.g. Node / Vitest environment)
    if (keys === null) {
      for (const [key, raw] of this.memoryStore.entries()) {
        if (key.startsWith(this.prefix)) {
          const cleanKey = key.slice(this.prefix.length);
          try {
            result[cleanKey] = raw ? JSON.parse(raw) : null;
          } catch {
            result[cleanKey] = (raw as unknown) as T;
          }
        }
      }
      return result;
    }

    const keyList = Array.isArray(keys) ? keys : [keys];
    for (const k of keyList) {
      const raw = this.memoryStore.get(`${this.prefix}${k}`);
      if (raw !== undefined) {
        try {
          result[k] = JSON.parse(raw);
        } catch {
          result[k] = (raw as unknown) as T;
        }
      }
    }
    return result;
  }

  async set(items: Record<string, unknown>): Promise<void> {
    const hasLS = this.hasLocalStorage();
    for (const [key, value] of Object.entries(items)) {
      const serialized = JSON.stringify(value);
      if (hasLS) {
        localStorage.setItem(`${this.prefix}${key}`, serialized);
      } else {
        this.memoryStore.set(`${this.prefix}${key}`, serialized);
      }
    }
  }

  async remove(keys: string | string[]): Promise<void> {
    const keyList = Array.isArray(keys) ? keys : [keys];
    const hasLS = this.hasLocalStorage();
    for (const k of keyList) {
      if (hasLS) {
        localStorage.removeItem(`${this.prefix}${k}`);
      } else {
        this.memoryStore.delete(`${this.prefix}${k}`);
      }
    }
  }

  async clear(): Promise<void> {
    if (this.hasLocalStorage()) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith(this.prefix)) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
    } else {
      this.memoryStore.clear();
    }
  }
}

/**
 * Detect runtime context and return the appropriate compatibility adapter.
 */
export function createBrowserAdapter(): IBrowserCompatibilityAdapter {
  const isChromeExt =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { chrome?: { runtime?: { id?: string } } }).chrome?.runtime?.id === 'string';

  const isFirefoxExt =
    typeof window !== 'undefined' &&
    typeof (window as unknown as { browser?: { runtime?: { id?: string } } }).browser?.runtime?.id === 'string';

  let platform: BrowserPlatform = 'browser-preview';
  let target: BrowserTarget = 'universal';

  if (isChromeExt) {
    platform = 'chrome-mv3';
    target = 'chrome';
  } else if (isFirefoxExt) {
    platform = 'firefox-webext';
    target = 'firefox';
  }

  return {
    platform,
    target,
    isExtensionContext: isChromeExt || isFirefoxExt,
    storage: {
      local: new LocalStorageFallback(),
    },
    getManifestSummary(): ExtensionManifestSummary {
      return {
        manifestVersion: 3,
        targetBrowser: target,
        permissions: ['activeTab', 'storage', 'scripting', 'tabs', 'alarms'],
        backgroundType: target === 'firefox' ? 'scripts' : 'service_worker',
        hasDeclarativeNetRequest: true,
        hasScriptingApi: true,
      };
    },
  };
}

export const browserAdapter = createBrowserAdapter();
