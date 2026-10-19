/**
 * QuickFlow - Browser Compatibility Layer Types
 * Architecture for cross-browser support (Google Chrome Manifest V3 & Mozilla Firefox WebExtensions)
 */

export type BrowserTarget = 'chrome' | 'firefox' | 'universal';

export type BrowserPlatform = 'chrome-mv3' | 'firefox-webext' | 'browser-preview';

export interface ExtensionManifestSummary {
  manifestVersion: number;
  targetBrowser: BrowserTarget;
  permissions: string[];
  backgroundType: 'service_worker' | 'scripts' | 'none';
  hasDeclarativeNetRequest: boolean;
  hasScriptingApi: boolean;
}

export interface IBrowserStorageArea {
  get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  clear(): Promise<void>;
}

export interface IBrowserTabs {
  create(createProperties: { url?: string; active?: boolean }): Promise<{ id?: number; url?: string }>;
  query(queryInfo: { active?: boolean; currentWindow?: boolean }): Promise<Array<{ id?: number; url?: string; title?: string }>>;
  update(tabId: number, updateProperties: { url?: string; active?: boolean }): Promise<{ id?: number; url?: string }>;
  remove(tabIds: number | number[]): Promise<void>;
}

export interface IBrowserScripting {
  executeScript<T = unknown>(injection: {
    target: { tabId: number; allFrames?: boolean };
    func?: (...args: unknown[]) => T;
    args?: unknown[];
  }): Promise<Array<{ result: T }>>;
}

export interface IBrowserPermissions {
  contains(permissions: { permissions?: string[]; origins?: string[] }): Promise<boolean>;
  request(permissions: { permissions?: string[]; origins?: string[] }): Promise<boolean>;
}

/**
 * Universal browser compatibility adapter interface.
 * Abstracts Chrome's `chrome.*` and Firefox's `browser.*` APIs.
 */
export interface IBrowserCompatibilityAdapter {
  platform: BrowserPlatform;
  target: BrowserTarget;
  isExtensionContext: boolean;
  storage: {
    local: IBrowserStorageArea;
    sync?: IBrowserStorageArea;
  };
  tabs?: IBrowserTabs;
  scripting?: IBrowserScripting;
  permissions?: IBrowserPermissions;
  getManifestSummary(): ExtensionManifestSummary;
}
