import {
  BrowserAdapterError,
  CreateTabOptions,
  IBrowserTabs,
  NormalizedTab,
  TabQueryOptions,
} from '../types';
import { isAllowedNavigationUrl, isRestrictedBrowserUrl } from '../messaging/messageValidation';

function normalizeFirefoxTab(tab: any): NormalizedTab {
  const url = typeof tab?.url === 'string' ? tab.url : '';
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

export class FirefoxTabsAdapter implements IBrowserTabs {
  constructor(private readonly browserNs: any) {}

  private ensureTabsApi(): any {
    const tabs = this.browserNs?.tabs;
    if (!tabs) {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'browser.tabs API is unavailable. Check extension permissions.',
        'firefox-webext'
      );
    }
    return tabs;
  }

  private assertValidTabId(tabId: number): void {
    if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId < 0) {
      throw new BrowserAdapterError(
        'TAB_NOT_FOUND',
        `Invalid or missing tab ID: ${String(tabId)}`,
        'firefox-webext'
      );
    }
  }

  private normalizeTabError(err: unknown): BrowserAdapterError {
    const msg = err instanceof Error ? err.message : String(err || 'Firefox tabs API error');
    const lower = msg.toLowerCase();
    const code =
      lower.includes('invalid tab id') || lower.includes('no tab') || lower.includes('not found')
        ? 'TAB_NOT_FOUND'
        : lower.includes('permission')
        ? 'PERMISSION_DENIED'
        : 'UNKNOWN_ERROR';
    return new BrowserAdapterError(code, msg, 'firefox-webext', err);
  }

  async getActiveTab(): Promise<NormalizedTab | null> {
    const tabs = this.ensureTabsApi();
    try {
      const list = await tabs.query({ active: true, currentWindow: true });
      if (!Array.isArray(list) || list.length === 0) return null;
      return normalizeFirefoxTab(list[0]);
    } catch (err) {
      throw this.normalizeTabError(err);
    }
  }

  async listTabs(queryInfo: TabQueryOptions = {}): Promise<NormalizedTab[]> {
    const tabs = this.ensureTabsApi();
    try {
      const list = await tabs.query(queryInfo);
      return Array.isArray(list) ? list.map(normalizeFirefoxTab) : [];
    } catch (err) {
      throw this.normalizeTabError(err);
    }
  }

  async createTab(options: CreateTabOptions = {}): Promise<NormalizedTab> {
    const tabs = this.ensureTabsApi();
    if (options.url !== undefined && !isAllowedNavigationUrl(options.url)) {
      const extPrefix = this.browserNs?.runtime?.getURL?.('') || '';
      if (!extPrefix || !options.url.startsWith(extPrefix)) {
        throw new BrowserAdapterError(
          'INVALID_URL',
          `Refused to open invalid or unsafe URL: ${options.url}`,
          'firefox-webext'
        );
      }
    }

    try {
      const created = await tabs.create(options);
      return normalizeFirefoxTab(created);
    } catch (err) {
      throw this.normalizeTabError(err);
    }
  }

  async navigateTab(tabId: number, url: string): Promise<NormalizedTab> {
    this.assertValidTabId(tabId);
    const extPrefix = this.browserNs?.runtime?.getURL?.('') || '';
    if (!isAllowedNavigationUrl(url) && !(extPrefix && url.startsWith(extPrefix))) {
      throw new BrowserAdapterError(
        'INVALID_URL',
        `Refused to navigate tab to invalid or restricted URL: ${url}`,
        'firefox-webext'
      );
    }

    const tabs = this.ensureTabsApi();
    try {
      const updated = await tabs.update(tabId, { url });
      return normalizeFirefoxTab(updated);
    } catch (err) {
      throw this.normalizeTabError(err);
    }
  }

  async activateTab(tabId: number): Promise<NormalizedTab> {
    this.assertValidTabId(tabId);
    const tabs = this.ensureTabsApi();
    try {
      const updated = await tabs.update(tabId, { active: true });
      return normalizeFirefoxTab(updated);
    } catch (err) {
      throw this.normalizeTabError(err);
    }
  }

  async closeTab(tabIds: number | number[]): Promise<void> {
    const ids = Array.isArray(tabIds) ? tabIds : [tabIds];
    ids.forEach((id) => this.assertValidTabId(id));
    const tabs = this.ensureTabsApi();
    try {
      await tabs.remove(tabIds);
    } catch (err) {
      throw this.normalizeTabError(err);
    }
  }

  async getTabInfo(tabId: number): Promise<NormalizedTab> {
    this.assertValidTabId(tabId);
    const tabs = this.ensureTabsApi();
    try {
      const tab = await tabs.get(tabId);
      if (!tab) {
        throw new BrowserAdapterError('TAB_NOT_FOUND', `Tab ${tabId} was not found.`, 'firefox-webext');
      }
      return normalizeFirefoxTab(tab);
    } catch (err) {
      if (err instanceof BrowserAdapterError) throw err;
      throw this.normalizeTabError(err);
    }
  }

  async sendMessage<TResponse = unknown>(tabId: number, message: unknown): Promise<TResponse> {
    this.assertValidTabId(tabId);
    const tabs = this.ensureTabsApi();
    try {
      return await tabs.sendMessage(tabId, message);
    } catch (err) {
      throw new BrowserAdapterError(
        'RECEIVER_UNAVAILABLE',
        err instanceof Error ? err.message : `No receiver in tab ${tabId}`,
        'firefox-webext',
        err
      );
    }
  }

  onActivated(callback: (activeInfo: { tabId: number; windowId: number }) => void): () => void {
    const tabs = this.browserNs?.tabs;
    if (!tabs?.onActivated?.addListener) return () => {};
    tabs.onActivated.addListener(callback);
    return () => tabs.onActivated.removeListener(callback);
  }

  onUpdated(
    callback: (tabId: number, changeInfo: { status?: string; url?: string }, tab: NormalizedTab) => void
  ): () => void {
    const tabs = this.browserNs?.tabs;
    if (!tabs?.onUpdated?.addListener) return () => {};
    const wrapped = (tabId: number, changeInfo: any, tab: any) => {
      callback(tabId, changeInfo || {}, normalizeFirefoxTab(tab));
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
    const updated = await tabs.update(tabId, updateProperties);
    const norm = normalizeFirefoxTab(updated);
    return { id: norm.id ?? undefined, url: norm.url };
  }

  async remove(tabIds: number | number[]) {
    return this.closeTab(tabIds);
  }
}
