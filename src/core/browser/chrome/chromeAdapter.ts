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
import { ChromePermissionsAdapter } from './chromePermissions';
import { ChromeStorageArea } from './chromeStorage';
import { ChromeTabsAdapter } from './chromeTabs';
import { ChromeDownloadsAdapter } from './chromeDownloads';

export function createChromeAdapter(customChromeNs?: any): IBrowserCompatibilityAdapter {
  const chromeNs = customChromeNs ?? (globalThis as any).chrome;

  const storageLocal = new ChromeStorageArea(chromeNs, 'local');
  const storageSync = chromeNs?.storage?.sync ? new ChromeStorageArea(chromeNs, 'sync') : undefined;
  const storageSession = chromeNs?.storage?.session
    ? new ChromeStorageArea(chromeNs, 'session')
    : undefined;

  const tabs = new ChromeTabsAdapter(chromeNs);
  const permissions = new ChromePermissionsAdapter(chromeNs);
  const downloads = new ChromeDownloadsAdapter(chromeNs);

  const scripting: IBrowserScripting = {
    async executeScript<T = unknown>(injection: {
      target: { tabId: number; allFrames?: boolean };
      func?: (...args: unknown[]) => T;
      files?: string[];
      args?: unknown[];
    }) {
      if (!chromeNs?.scripting?.executeScript) {
        throw new BrowserAdapterError(
          'API_UNAVAILABLE',
          'chrome.scripting API is unavailable. Grant optional "scripting" permission.',
          'chrome-mv3'
        );
      }
      return new Promise<Array<{ result: T }>>((resolve, reject) => {
        try {
          const maybePromise = chromeNs.scripting.executeScript(
            injection,
            (results: Array<{ result: T }>) => {
              const err = chromeNs?.runtime?.lastError;
              if (err) {
                reject(
                  new BrowserAdapterError(
                    'PERMISSION_DENIED',
                    err.message || 'Script injection failed',
                    'chrome-mv3',
                    err
                  )
                );
                return;
              }
              resolve(results || []);
            }
          );
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve).catch((e: unknown) => {
              reject(
                new BrowserAdapterError(
                  'PERMISSION_DENIED',
                  e instanceof Error ? e.message : String(e),
                  'chrome-mv3',
                  e
                )
              );
            });
          }
        } catch (e) {
          reject(
            new BrowserAdapterError(
              'UNKNOWN_ERROR',
              e instanceof Error ? e.message : String(e),
              'chrome-mv3',
              e
            )
          );
        }
      });
    },
  };

  const contextMenus: IBrowserContextMenus = {
    async create(options: ContextMenuCreateOptions): Promise<void> {
      if (!chromeNs?.contextMenus?.create) {
        throw new BrowserAdapterError(
          'API_UNAVAILABLE',
          'chrome.contextMenus API is unavailable.',
          'chrome-mv3'
        );
      }
      return new Promise<void>((resolve, reject) => {
        const cleanOptions: Record<string, unknown> = {
          id: options.id,
          title: options.title,
        };
        if (options.parentId) cleanOptions.parentId = options.parentId;
        if (options.type) cleanOptions.type = options.type;
        if (typeof options.enabled === 'boolean') cleanOptions.enabled = options.enabled;
        if (options.contexts) cleanOptions.contexts = options.contexts;

        chromeNs.contextMenus.create(cleanOptions, () => {
          const err = chromeNs?.runtime?.lastError;
          if (err && !String(err.message || '').includes('duplicate id')) {
            reject(new BrowserAdapterError('UNKNOWN_ERROR', err.message || 'Context menu error', 'chrome-mv3', err));
            return;
          }
          resolve();
        });
      });
    },

    async removeAll(): Promise<void> {
      if (!chromeNs?.contextMenus?.removeAll) return;
      return new Promise<void>((resolve) => {
        chromeNs.contextMenus.removeAll(() => resolve());
      });
    },

    onClicked(
      callback: (
        info: { menuItemId: string | number; pageUrl?: string; selectionText?: string },
        tab?: NormalizedTab
      ) => void
    ): () => void {
      if (!chromeNs?.contextMenus?.onClicked?.addListener) return () => {};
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
      chromeNs.contextMenus.onClicked.addListener(listener);
      return () => chromeNs.contextMenus.onClicked.removeListener(listener);
    },
  };

  const commands: IBrowserCommands = {
    async getAll(): Promise<BrowserCommandInfo[]> {
      if (!chromeNs?.commands?.getAll) return [];
      return new Promise<BrowserCommandInfo[]>((resolve) => {
        const maybePromise = chromeNs.commands.getAll((cmds: any[]) => {
          resolve(
            Array.isArray(cmds)
              ? cmds.map((c) => ({
                  name: c.name || '',
                  description: c.description || '',
                  shortcut: c.shortcut || 'Not assigned',
                }))
              : []
          );
        });
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise
            .then((cmds: any[]) =>
              resolve(
                Array.isArray(cmds)
                  ? cmds.map((c) => ({
                      name: c.name || '',
                      description: c.description || '',
                      shortcut: c.shortcut || 'Not assigned',
                    }))
                  : []
              )
            )
            .catch(() => resolve([]));
        }
      });
    },

    onCommand(callback: (command: string, tab?: NormalizedTab) => void): () => void {
      if (!chromeNs?.commands?.onCommand?.addListener) return () => {};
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
      chromeNs.commands.onCommand.addListener(listener);
      return () => chromeNs.commands.onCommand.removeListener(listener);
    },
  };

  const runtime: IBrowserRuntime = {
    get id() {
      return typeof chromeNs?.runtime?.id === 'string' ? chromeNs.runtime.id : null;
    },

    getURL(path: string): string {
      const clean = path.replace(/^\/+/, '');
      if (typeof chromeNs?.runtime?.getURL === 'function') {
        return chromeNs.runtime.getURL(clean);
      }
      return clean;
    },

    getManifest() {
      if (typeof chromeNs?.runtime?.getManifest === 'function') {
        return chromeNs.runtime.getManifest();
      }
      return null;
    },

    async sendMessage<TResponse = unknown>(message: unknown): Promise<TResponse> {
      if (!chromeNs?.runtime?.sendMessage) {
        throw new BrowserAdapterError('API_UNAVAILABLE', 'chrome.runtime.sendMessage unavailable', 'chrome-mv3');
      }
      return new Promise<TResponse>((resolve, reject) => {
        try {
          const maybePromise = chromeNs.runtime.sendMessage(message, (response: TResponse) => {
            const err = chromeNs?.runtime?.lastError;
            if (err) {
              reject(
                new BrowserAdapterError(
                  'RECEIVER_UNAVAILABLE',
                  err.message || 'Extension receiver unavailable',
                  'chrome-mv3',
                  err
                )
              );
              return;
            }
            resolve(response);
          });
          if (maybePromise && typeof maybePromise.then === 'function') {
            maybePromise.then(resolve).catch((e: unknown) => {
              reject(
                new BrowserAdapterError(
                  'RECEIVER_UNAVAILABLE',
                  e instanceof Error ? e.message : String(e),
                  'chrome-mv3',
                  e
                )
              );
            });
          }
        } catch (e) {
          reject(
            new BrowserAdapterError(
              'RECEIVER_UNAVAILABLE',
              e instanceof Error ? e.message : String(e),
              'chrome-mv3',
              e
            )
          );
        }
      });
    },

    onMessage(
      handler: (message: unknown, sender: RuntimeMessageSender) => Promise<unknown> | unknown | void
    ): () => void {
      if (!chromeNs?.runtime?.onMessage?.addListener) return () => {};
      const listener = (message: unknown, sender: any, sendResponse: (res: unknown) => void) => {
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
          if (result === undefined) return false;
          if (result && typeof (result as Promise<unknown>).then === 'function') {
            (result as Promise<unknown>)
              .then((val) => sendResponse(val))
              .catch((err) => {
                sendResponse({
                  ok: false,
                  error: {
                    code: err instanceof BrowserAdapterError ? err.code : 'UNKNOWN_ERROR',
                    message: err instanceof Error ? err.message : 'Message handler error',
                  },
                });
              });
            return true; // Keep Chrome MV3 message channel open for async response
          }
          sendResponse(result);
          return false;
        } catch (err) {
          sendResponse({
            ok: false,
            error: {
              code: err instanceof BrowserAdapterError ? err.code : 'UNKNOWN_ERROR',
              message: err instanceof Error ? err.message : 'Message handler failed',
            },
          });
          return false;
        }
      };

      chromeNs.runtime.onMessage.addListener(listener);
      return () => chromeNs.runtime.onMessage.removeListener(listener);
    },

    onInstalled(handler: (details: { reason: string; previousVersion?: string }) => void): () => void {
      if (!chromeNs?.runtime?.onInstalled?.addListener) return () => {};
      chromeNs.runtime.onInstalled.addListener(handler);
      return () => chromeNs.runtime.onInstalled.removeListener(handler);
    },

    onStartup(handler: () => void): () => void {
      if (!chromeNs?.runtime?.onStartup?.addListener) return () => {};
      chromeNs.runtime.onStartup.addListener(handler);
      return () => chromeNs.runtime.onStartup.removeListener(handler);
    },

    async openOptionsPage(): Promise<void> {
      if (typeof chromeNs?.runtime?.openOptionsPage === 'function') {
        await chromeNs.runtime.openOptionsPage();
      }
    },
  };

  const notifications = {
    async show(opts: { id?: string; title: string; message: string }): Promise<boolean> {
      if (!chromeNs?.notifications?.create) return false;
      return new Promise<boolean>((resolve) => {
        try {
          chromeNs.notifications.create(
            opts.id || `quickflow-${Date.now()}`,
            {
              type: 'basic',
              iconUrl: runtime.getURL('icons/icon-48.png'),
              title: opts.title,
              message: opts.message,
            },
            () => {
              resolve(!chromeNs?.runtime?.lastError);
            }
          );
        } catch {
          resolve(false);
        }
      });
    },
  };

  return {
    platform: 'chrome-mv3',
    target: 'chrome',
    isExtensionContext: Boolean(chromeNs?.runtime?.id),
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
        name: 'Google Chrome',
        platform: 'chrome-mv3',
        target: 'chrome',
        vendor: 'Google',
        isExtensionContext: Boolean(chromeNs?.runtime?.id),
        extensionId: runtime.id,
        version,
        manifestVersion: 3,
        backgroundType: 'service_worker',
        detectionSource: 'chrome-namespace',
        features: {
          supportsBrowserNamespace: Boolean((globalThis as any).browser?.runtime?.id),
          supportsChromeNamespace: Boolean(chromeNs?.runtime?.id),
          storage: Boolean(chromeNs?.storage?.local),
          tabs: Boolean(chromeNs?.tabs),
          scripting: Boolean(chromeNs?.scripting),
          permissions: Boolean(chromeNs?.permissions),
          contextMenus: Boolean(chromeNs?.contextMenus),
          commands: Boolean(chromeNs?.commands),
          alarms: Boolean(chromeNs?.alarms),
          notifications: Boolean(chromeNs?.notifications),
          downloads: Boolean(chromeNs?.downloads),
        },
      };
    },

    getManifestSummary(): ExtensionManifestSummary {
      const manifest = runtime.getManifest();
      return {
        manifestVersion: Number(manifest?.manifest_version) || 3,
        targetBrowser: 'chrome',
        permissions: Array.isArray(manifest?.permissions)
          ? (manifest.permissions as string[])
          : ['storage', 'activeTab', 'contextMenus'],
        optionalPermissions: Array.isArray(manifest?.optional_permissions)
          ? (manifest.optional_permissions as string[])
          : ['tabs', 'scripting', 'notifications', 'downloads'],
        optionalHostPermissions: Array.isArray(manifest?.optional_host_permissions)
          ? (manifest.optional_host_permissions as string[])
          : ['https://*/*', 'http://*/*'],
        backgroundType: 'service_worker',
        hasDeclarativeNetRequest: false,
        hasScriptingApi: Boolean(chromeNs?.scripting),
      };
    },
  };
}
