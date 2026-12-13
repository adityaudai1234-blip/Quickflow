import { buildPermissionStatusSummary } from './permissionCatalog';
import {
  BrowserAdapterError,
  BrowserCommandInfo,
  BrowserInfo,
  ExtensionManifestSummary,
  IBrowserCommands,
  IBrowserCompatibilityAdapter,
  IBrowserContextMenus,
  IBrowserDownloads,
  IBrowserPermissions,
  IBrowserRuntime,
  IBrowserScripting,
  IBrowserStorageArea,
  IBrowserTabs,
  PermissionStatusSummary,
} from './types';

/**
 * Storage adapter backed by localStorage for local web preview development,
 * with an in-memory map fallback for Node / Vitest test environments.
 */
class LocalDevelopmentStorage implements IBrowserStorageArea {
  private prefix = 'quickflow:ext:';
  private memoryStore = new Map<string, string>();

  private hasLocalStorage(): boolean {
    return typeof globalThis !== 'undefined' && typeof (globalThis as any).localStorage !== 'undefined';
  }

  async get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>> {
    const result: Record<string, T> = {};

    if (this.hasLocalStorage()) {
      const ls = (globalThis as any).localStorage as Storage;
      if (keys === null) {
        for (let i = 0; i < ls.length; i++) {
          const key = ls.key(i);
          if (key && key.startsWith(this.prefix)) {
            const raw = ls.getItem(key);
            const cleanKey = key.slice(this.prefix.length);
            try {
              result[cleanKey] = raw ? JSON.parse(raw) : null;
            } catch {
              result[cleanKey] = raw as unknown as T;
            }
          }
        }
        return result;
      }

      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const k of keyList) {
        const raw = ls.getItem(`${this.prefix}${k}`);
        if (raw !== null) {
          try {
            result[k] = JSON.parse(raw);
          } catch {
            result[k] = raw as unknown as T;
          }
        }
      }
      return result;
    }

    if (keys === null) {
      for (const [key, raw] of this.memoryStore.entries()) {
        if (key.startsWith(this.prefix)) {
          const cleanKey = key.slice(this.prefix.length);
          try {
            result[cleanKey] = raw ? JSON.parse(raw) : null;
          } catch {
            result[cleanKey] = raw as unknown as T;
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
          result[k] = raw as unknown as T;
        }
      }
    }
    return result;
  }

  async set(items: Record<string, unknown>): Promise<void> {
    const hasLS = this.hasLocalStorage();
    const ls = hasLS ? ((globalThis as any).localStorage as Storage) : null;
    for (const [key, value] of Object.entries(items)) {
      const serialized = JSON.stringify(value);
      if (ls) {
        ls.setItem(`${this.prefix}${key}`, serialized);
      } else {
        this.memoryStore.set(`${this.prefix}${key}`, serialized);
      }
    }
  }

  async remove(keys: string | string[]): Promise<void> {
    const keyList = Array.isArray(keys) ? keys : [keys];
    const ls = this.hasLocalStorage() ? ((globalThis as any).localStorage as Storage) : null;
    for (const k of keyList) {
      if (ls) {
        ls.removeItem(`${this.prefix}${k}`);
      } else {
        this.memoryStore.delete(`${this.prefix}${k}`);
      }
    }
  }

  async clear(): Promise<void> {
    const ls = this.hasLocalStorage() ? ((globalThis as any).localStorage as Storage) : null;
    if (ls) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < ls.length; i++) {
        const key = ls.key(i);
        if (key && key.startsWith(this.prefix)) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((k) => ls.removeItem(k));
    } else {
      this.memoryStore.clear();
    }
  }
}

function unavailableError(apiName: string): BrowserAdapterError {
  return new BrowserAdapterError(
    'API_UNAVAILABLE',
    `${apiName} requires an installed Chrome or Firefox extension runtime.`,
    'browser-preview'
  );
}

export function createPreviewAdapter(): IBrowserCompatibilityAdapter {
  const storageLocal = new LocalDevelopmentStorage();

  const tabs: IBrowserTabs = {
    async getActiveTab() {
      throw unavailableError('tabs.getActiveTab');
    },
    async listTabs() {
      throw unavailableError('tabs.listTabs');
    },
    async createTab() {
      throw unavailableError('tabs.createTab');
    },
    async navigateTab() {
      throw unavailableError('tabs.navigateTab');
    },
    async activateTab() {
      throw unavailableError('tabs.activateTab');
    },
    async closeTab() {
      throw unavailableError('tabs.closeTab');
    },
    async getTabInfo() {
      throw unavailableError('tabs.getTabInfo');
    },
    async sendMessage() {
      throw unavailableError('tabs.sendMessage');
    },
    async create() {
      throw unavailableError('tabs.create');
    },
    async query() {
      throw unavailableError('tabs.query');
    },
    async update() {
      throw unavailableError('tabs.update');
    },
    async remove() {
      throw unavailableError('tabs.remove');
    },
  };

  const scripting: IBrowserScripting = {
    async executeScript() {
      throw unavailableError('scripting.executeScript');
    },
  };

  const permissions: IBrowserPermissions = {
    async contains() {
      return false;
    },
    async request() {
      throw unavailableError('permissions.request');
    },
    async remove() {
      throw unavailableError('permissions.remove');
    },
    async getAll() {
      return { permissions: [], origins: [] };
    },
    async getPermissionStatus(): Promise<PermissionStatusSummary> {
      return buildPermissionStatusSummary([], [], false);
    },
  };

  const contextMenus: IBrowserContextMenus = {
    async create() {
      throw unavailableError('contextMenus.create');
    },
    async removeAll() {
      return;
    },
    onClicked() {
      return () => {};
    },
  };

  const commands: IBrowserCommands = {
    async getAll(): Promise<BrowserCommandInfo[]> {
      return [
        {
          name: '_execute_action',
          description: 'Toggle QuickFlow Popup',
          shortcut: 'Ctrl+Shift+Q / Cmd+Shift+Q',
        },
        {
          name: 'open-quickflow-editor',
          description: 'Open QuickFlow Full Editor',
          shortcut: 'Alt+Shift+Q',
        },
        {
          name: 'open-workflow-dashboard',
          description: 'Open QuickFlow Workflow Dashboard',
          shortcut: 'Alt+Shift+W',
        },
      ];
    },
    onCommand() {
      return () => {};
    },
  };

  const runtime: IBrowserRuntime = {
    id: null,
    getURL(path: string) {
      return path.startsWith('/') ? path : `/${path}`;
    },
    getManifest() {
      return null;
    },
    async sendMessage() {
      throw unavailableError('runtime.sendMessage');
    },
    onMessage() {
      return () => {};
    },
  };

  const notifications = {
    async show(): Promise<boolean> {
      return false;
    },
  };

  const downloads: IBrowserDownloads = {
    async download() {
      throw unavailableError('downloads.download');
    },
    async search() {
      return [];
    },
    async get() {
      return null;
    },
    async cancel() {
      throw unavailableError('downloads.cancel');
    },
    async erase() {
      return [];
    },
    async show() {
      throw unavailableError('downloads.show');
    },
    async showDefaultFolder() {
      throw unavailableError('downloads.showDefaultFolder');
    },
    async open() {
      throw unavailableError('downloads.open');
    },
    async removeFile() {
      throw unavailableError('downloads.removeFile');
    },
    getCapabilities() {
      return {
        show: false,
        showDefaultFolder: false,
        open: false,
        removeFile: false,
        erase: false,
        renameCompletedFile: false,
        platformNote: 'Browser preview mode does not have native WebExtensions downloads API access.',
      };
    },
    onCreated() {
      return () => {};
    },
    onChanged() {
      return () => {};
    },
  };

  return {
    platform: 'browser-preview',
    target: 'universal',
    isExtensionContext: false,
    storage: {
      local: storageLocal,
    },
    tabs,
    scripting,
    permissions,
    contextMenus,
    commands,
    runtime,
    notifications,
    downloads,

    getBrowserInfo(): BrowserInfo {
      return {
        name: 'Web Preview (Development)',
        platform: 'browser-preview',
        target: 'universal',
        vendor: 'Web Preview',
        isExtensionContext: false,
        extensionId: null,
        version: '1.0.0',
        manifestVersion: 3,
        backgroundType: 'none',
        detectionSource: 'fallback',
        features: {
          supportsBrowserNamespace: false,
          supportsChromeNamespace: false,
          storage: true,
          tabs: false,
          scripting: false,
          permissions: false,
          contextMenus: false,
          commands: false,
          alarms: false,
          notifications: false,
          downloads: false,
        },
      };
    },

    getManifestSummary(): ExtensionManifestSummary {
      return {
        manifestVersion: 3,
        targetBrowser: 'universal',
        permissions: ['storage', 'activeTab', 'contextMenus'],
        optionalPermissions: ['tabs', 'scripting', 'notifications', 'downloads'],
        optionalHostPermissions: ['https://*/*', 'http://*/*'],
        backgroundType: 'none',
        hasDeclarativeNetRequest: false,
        hasScriptingApi: false,
      };
    },
  };
}
