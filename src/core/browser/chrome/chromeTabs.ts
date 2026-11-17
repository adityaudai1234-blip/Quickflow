import {
  BrowserAdapterError,
  CreateTabOptions,
  IBrowserTabs,
  NormalizedTab,
  TabQueryOptions,
} from '../types';
import { isAllowedNavigationUrl, isRestrictedBrowserUrl } from '../messaging/messageValidation';

function normalizeChromeTab(tab: any): NormalizedTab {
  const url = typeof tab?.url === 'string' ? tab.url : typeof tab?.pendingUrl === 'string' ? tab.pendingUrl : '';
  const statusRaw = tab?.status;
  const status: NormalizedTab['status'] =
    statusRaw === 'loading' || statusRaw === 'complete' || statusRaw === 'unloaded'
      ? statusRaw
      : 'unknown';

  return {
    id: typeof tab?.id === 'number' && tab.id >= 0 ? tab.id : null,
    windowId: typeof tab?.windowId === 'number' ? tab.windowId : null,
    index: typeof tab?.index === 'number' ? tab.index : -1,
    url,
    title: typeof tab?.title === 'string' ? tab.title : '',
    active: Boolean(tab?.active),
    pinned: Boolean(tab?.pinned),
    status,
    favIconUrl: typeof tab?.favIconUrl === 'string' ? tab.favIconUrl : undefined,
    incognito: Boolean(tab?.incognito),
    accessible: url.length > 0 && !isRestrictedBrowserUrl(url),
  };
}

function invokeChromeTabs<T>(
  chromeNs: any,
  call: (cb: (result: T) => void) => Promise<T> | void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const maybePromise = call((result: T) => {
        const err = chromeNs?.runtime?.lastError;
        if (err) {
          const msg = err.message || 'Chrome tabs API error';
          const lower = msg.toLowerCase();
          const code = lower.includes('no tab') || lower.includes('not found')
            ? 'TAB_NOT_FOUND'
            : lower.includes('permission')
            ? 'PERMISSION_DENIED'
            : 'UNKNOWN_ERROR';
          reject(new BrowserAdapterError(code, msg, 'chrome-mv3', err));
          return;
        }
        resolve(result);
      });

      if (maybePromise && typeof (maybePromise as Promise<T>).then === 'function') {
        (maybePromise as Promise<T>).then(resolve).catch((e) => {
          const msg = e instanceof Error ? e.message : String(e);
          reject(new BrowserAdapterError('UNKNOWN_ERROR', msg, 'chrome-mv3', e));
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      reject(new BrowserAdapterError('UNKNOWN_ERROR', msg, 'chrome-mv3', e));
    }
  });
}

export class ChromeTabsAdapter implements IBrowserTabs {
  constructor(private readonly chromeNs: any) {}

  private ensureTabsApi(): any {
    const tabs = this.chromeNs?.tabs;
    if (!tabs) {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'chrome.tabs API is unavailable. Check extension permissions.',
        'chrome-mv3'
      );
    }
    return tabs;
  }

  private assertValidTabId(tabId: number): void {
    if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0) {
      throw new BrowserAdapterError(
        'TAB_NOT_FOUND',
        `Invalid or missing tab ID: ${String(tabId)}`,
        'chrome-mv3'
      );
    }
  }

  async getActiveTab(): Promise<NormalizedTab | null> {
    const tabs = this.ensureTabsApi();
    const list = await invokeChromeTabs<any[]>(this.chromeNs, (cb) =>
      tabs.query({ active: true, lastFocusedWindow: true }, cb)
    );
    if (!Array.isArray(list) || list.length === 0) {
      return null;
    }
    return normalizeChromeTab(list[0]);
  }

  async listTabs(queryInfo: TabQueryOptions = {}): Promise<NormalizedTab[]> {
    const tabs = this.ensureTabsApi();
    const list = await invokeChromeTabs<any[]>(this.chromeNs, (cb) =>
      tabs.query(queryInfo, cb)
    );
    return Array.isArray(list) ? list.map(normalizeChromeTab) : [];
  }

  async createTab(options: CreateTabOptions = {}): Promise<NormalizedTab> {
    const tabs = this.ensureTabsApi();
    if (options.url !== undefined && !isAllowedNavigationUrl(options.url)) {
      // Allow internal extension page URLs specifically if targeting this extension
      const extPrefix = this.chromeNs?.runtime?.getURL?.('') || '';
      if (!extPrefix || !options.url.startsWith(extPrefix)) {
        throw new BrowserAdapterError(
          'INVALID_URL',
          `Refused to open invalid or unsafe URL: ${options.url}`,
          'chrome-mv3'
        );
      }
    }

    const created = await invokeChromeTabs<any>(this.chromeNs, (cb) =>
      tabs.create(options, cb)
    );
    return normalizeChromeTab(created);
  }

  async navigateTab(tabId: number, url: string): Promise<NormalizedTab> {
    this.assertValidTabId(tabId);
    const extPrefix = this.chromeNs?.runtime?.getURL?.('') || '';
    if (!isAllowedNavigationUrl(url) && !(extPrefix && url.startsWith(extPrefix))) {
      throw new BrowserAdapterError(
        'INVALID_URL',
        `Refused to navigate tab to invalid or restricted URL: ${url}`,
        'chrome-mv3'
      );
    }

    const tabs = this.ensureTabsApi();
    const updated = await invokeChromeTabs<any>(this.chromeNs, (cb) =>
      tabs.update(tabId, { url }, cb)
    );
    return normalizeChromeTab(updated);
  }

  async activateTab(tabId: number): Promise<NormalizedTab> {
    this.assertValidTabId(tabId);
    const tabs = this.ensureTabsApi();
    const updated = await invokeChromeTabs<any>(this.chromeNs, (cb) =>
      tabs.update(tabId, { active: true }, cb)
    );
    return normalizeChromeTab(updated);
  }

  async closeTab(tabIds: number | number[]): Promise<void> {
    const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
    ids.forEach((id) => this.assertValidTabId(id));
    const tabs = this.ensureTabsApi();
    await invokeChromeTabs<void>(this.chromeNs, (cb) => tabs.remove(tabIds, cb));
  }

  async getTabInfo(tabId: number): Promise<NormalizedTab> {
    this.assertValidTabId(tabId);
    const tabs = this.ensureTabsApi();
    const tab = await invokeChromeTabs<any>(this.chromeNs, (cb) => tabs.get(tabId, cb));
    if (!tab) {
      throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab ${tabId} was not found.`, 'chrome-mv3');
    }
    return normalizeChromeTab(tab);
  }

  async sendMessage<TResponse = unknown>(tabId: number, message: unknown): Promise<TResponse> {
    this.assertValidTabId(tabId);
    const tabs = this.ensureTabsApi();
    return new Promise<TResponse>((resolve, reject) => {
      try {
        const maybePromise = tabs.sendMessage(tabId, message, (response: TResponse) => {
          const err = this.chromeNs?.runtime?.lastError;
          if (err) {
            reject(
              new BrowserAdapterError(
                'RECEIVER_UNAVAILABLE',
                err.message || `No receiver in tab ${tabId}`,
                'chrome-mv3',
                err
              )
            );
            return;
          }
          resolve(response);
        });

        if (maybePromise && typeof (maybePromise as Promise<TResponse>).then === 'function') {
          (maybePromise as Promise<TResponse>).then(resolve).catch((e) => {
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
  }

  onActivated(callback: (activeInfo: { tabId: number; windowId: number }) => void): () => void {
    const tabs = this.chromeNs?.tabs;
    if (!tabs?.onActivated?.addListener) return () => {};
    tabs.onActivated.addListener(callback);
    return () => tabs.onActivated.removeListener(callback);
  }

  onUpdated(
    callback: (tabId: number, changeInfo: { status?: string; url?: string }, tab: NormalizedTab) => void
  ): () => void {
    const tabs = this.chromeNs?.tabs;
    if (!tabs?.onUpdated?.addListener) return () => {};
    const wrapped = (tabId: number, changeInfo: any, tab: any) => {
      callback(tabId, changeInfo || {}, normalizeChromeTab(tab));
    };
    tabs.onUpdated.addListener(wrapped);
    return () => tabs.onUpdated.removeListener(wrapped);
  }

  // Backward compatible aliases
  async create(createProperties: { url?: string; active?: boolean }) {
    const tab = await this.createTab(createProperties);
    return { id: tab.id ?? undefined, url: tab.url };
  }

  async query(queryInfo: { active?: boolean; currentWindow?: boolean }) {
    const list = await this.listTabs(queryInfo);
    return list.map((t) => ({ id: t.id ?? undefined, url: t.url, title: t.title }));
  }

  async update(tabId: number, updateProperties: { url?: string; active?: boolean }) {
    const tabs = this.ensureTabsApi();
    if (updateProperties.url !== undefined) {
      const updated = await this.navigateTab(tabId, updateProperties.url);
      return { id: updated.id ?? undefined, url: updated.url };
    }
    const updated = await invokeChromeTabs<any>(this.chromeNs, (cb) =>
      tabs.update(tabId, updateProperties, cb)
    );
    const norm = normalizeChromeTab(updated);
    return { id: norm.id ?? undefined, url: norm.url };
  }

  async remove(tabIds: number | number[]) {
    return this.closeTab(tabIds);
  }
}
