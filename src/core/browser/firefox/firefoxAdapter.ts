import {
  BrowserAdapterError,
  BrowserCommandInfo,
  BrowserInfo,
  ContextMenuCreateOptions,
  ExtensionManifestSummary,
  IBrowserCommands,
  IBrowserCompatibilityAdapter,
  IBrowserContextMenus,
  IBrowserRuntime,
  IBrowserScripting,
  NormalizedTab,
  RuntimeMessageSender,
} from '../types';
import { FirefoxPermissionsAdapter } from './firefoxPermissions';
import { FirefoxStorageArea } from './firefoxStorage';
import { FirefoxTabsAdapter } from './firefoxTabs';
import { FirefoxDownloadsAdapter } from './firefoxDownloads';

export function createFirefoxAdapter(customBrowserNs?: any): IBrowserCompatibilityAdapter {
  const browserNs = customBrowserNs ?? (globalThis as any).browser ?? (globalThis as any).chrome;

  const storageLocal = new FirefoxStorageArea(browserNs, 'local');
  const storageSync = browserNs?.storage?.sync ? new FirefoxStorageArea(browserNs, 'sync') : undefined;
  const storageSession = browserNs?.storage?.session
    ? new FirefoxStorageArea(browserNs, 'session')
    : undefined;

  const tabs = new FirefoxTabsAdapter(browserNs);
  const permissions = new FirefoxPermissionsAdapter(browserNs);
  const downloads = new FirefoxDownloadsAdapter(browserNs);

  const scripting: IBrowserScripting = {
    async executeScript<T = unknown>(injection: {
      target: { tabId: number; allFrames?: boolean };
      func?: (...args: unknown[]) => T;
      files?: string[];
      args?: unknown[];
    }) {
      if (!browserNs?.scripting?.executeScript) {
        throw new BrowserAdapterError(
          'API_UNAVAILABLE',
          'browser.scripting API is unavailable. Grant optional "scripting" permission.',
          'firefox-webext'
        );
      }
      try {
        const results = await browserNs.scripting.executeScript(injection);
        return (results as Array<{ result: T }>) || [];
      } catch (err) {
        throw new BrowserAdapterError(
          'PERMISSION_DENIED',
          err instanceof Error ? err.message : 'Firefox script injection failed',
          'firefox-webext',
          err
        );
      }
    },
  };

  const contextMenuApi = browserNs?.contextMenus ?? browserNs?.menus;

  const contextMenus: IBrowserContextMenus = {
    async create(options: ContextMenuCreateOptions): Promise<void> {
      if (!contextMenuApi?.create) {
        throw new BrowserAdapterError(
          'API_UNAVAILABLE',
          'browser.contextMenus / browser.menus API is unavailable.',
          'firefox-webext'
        );
      }
      // Firefox contextMenus.create returns the menu item ID and uses a callback for lastError
      return new Promise<void>((resolve, reject) => {
        try {
          const cleanOptions: Record<string, unknown> = {
            id: options.id,
            title: options.title,
          };
          if (options.parentId) cleanOptions.parentId = options.parentId;
          if (options.type) cleanOptions.type = options.type;
          if (typeof options.enabled === 'boolean') cleanOptions.enabled = options.enabled;
          if (options.contexts) cleanOptions.contexts = options.contexts;

          contextMenuApi.create(cleanOptions, () => {
            const err = browserNs?.runtime?.lastError;
            if (err && !String(err.message || '').includes('duplicate')) {
              reject(new BrowserAdapterError('UNKNOWN_ERROR', err.message || 'Context menu error', 'firefox-webext', err));
              return;
            }
            resolve();
          });
        } catch (e) {
          reject(
            new BrowserAdapterError(
              'UNKNOWN_ERROR',
              e instanceof Error ? e.message : String(e),
              'firefox-webext',
              e
            )
          );
        }
      });
    },

    async removeAll(): Promise<void> {
      if (!contextMenuApi?.removeAll) return;
      await contextMenuApi.removeAll();
    },

    onClicked(
      callback: (
        info: { menuItemId: string | number; pageUrl?: string; selectionText?: string },
        tab?: NormalizedTab
      ) => void
    ): () => void {
      if (!contextMenuApi?.onClicked?.addListener) return () => {};
      const listener = (info: any, tab: any) => {
        const normTab: NormalizedTab | undefined = tab
          ? {
              id: typeof tab.id === 'number' ? tab.id : null,
              windowId: typeof tab.windowId === 'number' ? tab.windowId : null,
              index: typeof tab.index === 'number' ? tab.index : -1,
              url: tab.url || '',
              title: tab.title || '',
              active: Boolean(tab.active),
              pinned: Boolean(tab.pinned),
              status: 'unknown',
              accessible: Boolean(tab.url),
            }
          : undefined;
        callback(
          {
            menuItemId: info?.menuItemId,
            pageUrl: info?.pageUrl,
            selectionText: info?.selectionText,
          },
          normTab
        );
      };
      contextMenuApi.onClicked.addListener(listener);
      return () => contextMenuApi.onClicked.removeListener(listener);
    },
  };

  const commands: IBrowserCommands = {
    async getAll(): Promise<BrowserCommandInfo[]> {
      if (!browserNs?.commands?.getAll) return [];
      try {
        const cmds = await browserNs.commands.getAll();
        return Array.isArray(cmds)
          ? cmds.map((c: any) => ({
              name: c.name || '',
              description: c.description || '',
              shortcut: c.shortcut || 'Not assigned',
            }))
          : [];
      } catch {
        return [];
      }
    },

    onCommand(callback: (command: string, tab?: NormalizedTab) => void): () => void {
      if (!browserNs?.commands?.onCommand?.addListener) return () => {};
      const listener = (cmd: string, tab: any) => {
        callback(cmd, tab ? {
          id: typeof tab.id === 'number' ? tab.id : null,
          windowId: typeof tab.windowId === 'number' ? tab.windowId : null,
          index: typeof tab.index === 'number' ? tab.index : -1,
          url: tab.url || '',
          title: tab.title || '',
          active: Boolean(tab.active),
          pinned: Boolean(tab.pinned),
          status: 'unknown',
          accessible: Boolean(tab.url),
        } : undefined);
      };
      browserNs.commands.onCommand.addListener(listener);
      return () => browserNs.commands.onCommand.removeListener(listener);
    },
  };

  const runtime: IBrowserRuntime = {
    get id() {
      return typeof browserNs?.runtime?.id === 'string' ? browserNs.runtime.id : null;
    },

    getURL(path: string): string {
      const clean = path.replace(/^\/+/, '');
      if (typeof browserNs?.runtime?.getURL === 'function') {
        return browserNs.runtime.getURL(clean);
      }
      return clean;
    },

    getManifest() {
      if (typeof browserNs?.runtime?.getManifest === 'function') {
        return browserNs.runtime.getManifest();
      }
      return null;
    },

    async sendMessage<TResponse = unknown>(message: unknown): Promise<TResponse> {
      if (!browserNs?.runtime?.sendMessage) {
        throw new BrowserAdapterError(
          'API_UNAVAILABLE',
          'browser.runtime.sendMessage unavailable',
          'firefox-webext'
        );
      }
      try {
        return await browserNs.runtime.sendMessage(message);
      } catch (err) {
        throw new BrowserAdapterError(
          'RECEIVER_UNAVAILABLE',
          err instanceof Error ? err.message : 'Firefox runtime receiver unavailable',
          'firefox-webext',
          err
        );
      }
    },

    onMessage(
      handler: (message: unknown, sender: RuntimeMessageSender) => Promise<unknown> | unknown | void
    ): () => void {
      if (!browserNs?.runtime?.onMessage?.addListener) return () => {};
      // In Firefox WebExtensions, returning a Promise directly from onMessage resolves the sender's Promise
      const listener = (message: unknown, sender: any) => {
        const normalizedSender: RuntimeMessageSender = {
          id: sender?.id,
          url: sender?.url,
          frameId: sender?.frameId,
          tab: sender?.tab
            ? {
                id: typeof sender.tab.id === 'number' ? sender.tab.id : null,
                windowId: typeof sender.tab.windowId === 'number' ? sender.tab.windowId : null,
                index: typeof sender.tab.index === 'number' ? sender.tab.index : -1,
                url: sender.tab.url || '',
                title: sender.tab.title || '',
                active: Boolean(sender.tab.active),
                pinned: Boolean(sender.tab.pinned),
                status: 'unknown',
                accessible: Boolean(sender.tab.url),
              }
            : undefined,
        };

        try {
          const result = handler(message, normalizedSender);
          if (result === undefined) return undefined;
          if (result && typeof (result as Promise<unknown>).then === 'function') {
            return (result as Promise<unknown>).catch((err) => ({
              ok: false,
              error: {
                code: err instanceof BrowserAdapterError ? err.code : 'UNKNOWN_ERROR',
                message: err instanceof Error ? err.message : 'Message handler error',
              },
            }));
          }
          return Promise.resolve(result);
        } catch (err) {
          return Promise.resolve({
            ok: false,
            error: {
              code: err instanceof BrowserAdapterError ? err.code : 'UNKNOWN_ERROR',
              message: err instanceof Error ? err.message : 'Message handler failed',
            },
          });
        }
      };

      browserNs.runtime.onMessage.addListener(listener);
      return () => browserNs.runtime.onMessage.removeListener(listener);
    },

    onInstalled(handler: (details: { reason: string; previousVersion?: string }) => void): () => void {
      if (!browserNs?.runtime?.onInstalled?.addListener) return () => {};
      browserNs.runtime.onInstalled.addListener(handler);
      return () => browserNs.runtime.onInstalled.removeListener(handler);
    },

    onStartup(handler: () => void): () => void {
      if (!browserNs?.runtime?.onStartup?.addListener) return () => {};
      browserNs.runtime.onStartup.addListener(handler);
      return () => browserNs.runtime.onStartup.removeListener(handler);
    },

    async openOptionsPage(): Promise<void> {
      if (typeof browserNs?.runtime?.openOptionsPage === 'function') {
        await browserNs.runtime.openOptionsPage();
      }
    },
  };

  const notifications = {
    async show(opts: { id?: string; title: string; message: string }): Promise<boolean> {
      if (!browserNs?.notifications?.create) return false;
      try {
        await browserNs.notifications.create(opts.id || `quickflow-${Date.now()}`, {
          type: 'basic',
          iconUrl: runtime.getURL('icons/icon-48.png'),
          title: opts.title,
          message: opts.message,
        });
        return true;
      } catch {
        return false;
      }
    },
  };

  return {
    platform: 'firefox-webext',
    target: 'firefox',
    isExtensionContext: Boolean(browserNs?.runtime?.id),
    storage: {
      local: storageLocal,
      sync: storageSync,
      session: storageSession,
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
      const manifest = runtime.getManifest();
      const version = typeof manifest?.version === 'string' ? manifest.version : '1.0.0';
      return {
        name: 'Mozilla Firefox',
        platform: 'firefox-webext',
        target: 'firefox',
        vendor: 'Mozilla',
        isExtensionContext: Boolean(browserNs?.runtime?.id),
        extensionId: runtime.id,
        version,
        manifestVersion: 3,
        backgroundType: 'scripts',
        detectionSource: 'browser-namespace',
        features: {
          supportsBrowserNamespace: Boolean(browserNs?.runtime?.id),
          supportsChromeNamespace: Boolean((globalThis as any).chrome?.runtime?.id),
          storage: Boolean(browserNs?.storage?.local),
          tabs: Boolean(browserNs?.tabs),
          scripting: Boolean(browserNs?.scripting),
          permissions: Boolean(browserNs?.permissions),
          contextMenus: Boolean(contextMenuApi),
          commands: Boolean(browserNs?.commands),
          alarms: Boolean(browserNs?.alarms),
          notifications: Boolean(browserNs?.notifications),
          downloads: Boolean(browserNs?.downloads),
        },
      };
    },

    getManifestSummary(): ExtensionManifestSummary {
      const manifest = runtime.getManifest();
      return {
        manifestVersion: Number(manifest?.manifest_version) || 3,
        targetBrowser: 'firefox',
        permissions: Array.isArray(manifest?.permissions)
          ? (manifest.permissions as string[])
          : ['storage', 'activeTab', 'contextMenus'],
        optionalPermissions: Array.isArray(manifest?.optional_permissions)
          ? (manifest.optional_permissions as string[])
          : ['tabs', 'scripting', 'notifications', 'downloads'],
        optionalHostPermissions: Array.isArray(manifest?.optional_host_permissions)
          ? (manifest.optional_host_permissions as string[])
          : ['https://*/*', 'http://*/*'],
        backgroundType: 'scripts',
        hasDeclarativeNetRequest: false,
        hasScriptingApi: Boolean(browserNs?.scripting),
      };
    },
  };
}
