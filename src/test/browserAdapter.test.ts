import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { detectBrowserEnvironment } from '../core/browser/browserDetector';
import { createBrowserAdapter } from '../core/browser/browserAdapter';
import { createChromeAdapter } from '../core/browser/chrome/chromeAdapter';
import { createFirefoxAdapter } from '../core/browser/firefox/firefoxAdapter';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { BrowserAdapterError } from '../core/browser/types';

function createMockChromeNamespace(options: { lastError?: string; grantedPermissions?: string[] } = {}) {
  const store: Record<string, unknown> = {};
  const granted = new Set(options.grantedPermissions ?? ['storage', 'activeTab', 'contextMenus']);

  const mockChrome: any = {
    runtime: {
      id: 'chrome-ext-id-123',
      lastError: undefined as { message: string } | undefined,
      getURL: (p: string) => `chrome-extension://chrome-ext-id-123/${p}`,
      getManifest: () => ({
        manifest_version: 3,
        version: '1.0.0',
        permissions: ['storage', 'activeTab', 'contextMenus'],
        optional_permissions: ['tabs', 'scripting', 'alarms'],
        optional_host_permissions: ['https://*/*', 'http://*/*'],
      }),
      sendMessage: (msg: unknown, cb: (res: unknown) => void) => {
        if (options.lastError) {
          mockChrome.runtime.lastError = { message: options.lastError };
          cb(undefined);
          mockChrome.runtime.lastError = undefined;
          return;
        }
        cb({ ok: true, data: msg });
      },
      onMessage: {
        addListener: () => {},
        removeListener: () => {},
      },
    },
    storage: {
      local: {
        get: (keys: string | string[] | null, cb: (res: Record<string, unknown>) => void) => {
          if (options.lastError) {
            mockChrome.runtime.lastError = { message: options.lastError };
            cb({});
            mockChrome.runtime.lastError = undefined;
            return;
          }
          if (keys === null) {
            cb({ ...store });
            return;
          }
          const list = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, unknown> = {};
          list.forEach((k) => {
            if (k in store) out[k] = store[k];
          });
          cb(out);
        },
        set: (items: Record<string, unknown>, cb: () => void) => {
          if (options.lastError) {
            mockChrome.runtime.lastError = { message: options.lastError };
            cb();
            mockChrome.runtime.lastError = undefined;
            return;
          }
          Object.assign(store, items);
          cb();
        },
        remove: (keys: string | string[], cb: () => void) => {
          const list = Array.isArray(keys) ? keys : [keys];
          list.forEach((k) => delete store[k]);
          cb();
        },
        clear: (cb: () => void) => {
          Object.keys(store).forEach((k) => delete store[k]);
          cb();
        },
      },
    },
    tabs: {
      query: (_q: unknown, cb: (tabs: any[]) => void) => {
        cb([
          {
            id: 42,
            windowId: 1,
            index: 0,
            url: 'https://example.com/dashboard',
            title: 'Example Dashboard',
            active: true,
            pinned: false,
            status: 'complete',
          },
        ]);
      },
      create: (opts: { url?: string; active?: boolean }, cb: (tab: any) => void) => {
        cb({
          id: 99,
          windowId: 1,
          index: 1,
          url: opts.url || 'about:blank',
          title: 'New Tab',
          active: opts.active ?? true,
          pinned: false,
          status: 'loading',
        });
      },
      update: (id: number, props: { url?: string; active?: boolean }, cb: (tab: any) => void) => {
        cb({
          id,
          windowId: 1,
          index: 0,
          url: props.url || 'https://example.com',
          title: 'Updated Tab',
          active: props.active ?? true,
          pinned: false,
          status: 'loading',
        });
      },
      get: (id: number, cb: (tab: any) => void) => {
        cb({
          id,
          windowId: 1,
          index: 0,
          url: 'https://example.com',
          title: 'Tab Info',
          active: true,
          pinned: false,
          status: 'complete',
        });
      },
      remove: (_ids: number | number[], cb: () => void) => cb(),
    },
    permissions: {
      getAll: (cb: (res: { permissions: string[]; origins: string[] }) => void) => {
        cb({ permissions: Array.from(granted), origins: [] });
      },
      contains: (req: { permissions?: string[] }, cb: (res: boolean) => void) => {
        const ok = (req.permissions || []).every((p) => granted.has(p));
        cb(ok);
      },
      request: (req: { permissions?: string[] }, cb: (res: boolean) => void) => {
        if (options.lastError) {
          mockChrome.runtime.lastError = { message: options.lastError };
          cb(false);
          mockChrome.runtime.lastError = undefined;
          return;
        }
        (req.permissions || []).forEach((p) => granted.add(p));
        cb(true);
      },
      remove: (req: { permissions?: string[] }, cb: (res: boolean) => void) => {
        (req.permissions || []).forEach((p) => granted.delete(p));
        cb(true);
      },
    },
  };

  return mockChrome;
}

function createMockFirefoxNamespace() {
  const store: Record<string, unknown> = {};
  const granted = new Set(['storage', 'activeTab', 'contextMenus']);

  return {
    runtime: {
      id: 'quickflow@automation.dev',
      getBrowserInfo: async () => ({ name: 'Firefox', vendor: 'Mozilla', version: '130.0' }),
      getURL: (p: string) => `moz-extension://uuid-123/${p}`,
      getManifest: () => ({
        manifest_version: 3,
        version: '1.0.0',
        permissions: ['storage', 'activeTab', 'contextMenus'],
        optional_permissions: ['tabs', 'scripting', 'alarms'],
        optional_host_permissions: ['https://*/*', 'http://*/*'],
      }),
      sendMessage: async (msg: unknown) => ({ ok: true, data: msg }),
      onMessage: { addListener: () => {}, removeListener: () => {} },
    },
    storage: {
      local: {
        get: async (keys: string | string[] | null) => {
          if (keys === null) return { ...store };
          const list = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, unknown> = {};
          list.forEach((k) => {
            if (k in store) out[k] = store[k];
          });
          return out;
        },
        set: async (items: Record<string, unknown>) => {
          Object.assign(store, items);
        },
        remove: async (keys: string | string[]) => {
          const list = Array.isArray(keys) ? keys : [keys];
          list.forEach((k) => delete store[k]);
        },
        clear: async () => {
          Object.keys(store).forEach((k) => delete store[k]);
        },
      },
    },
    tabs: {
      query: async () => [
        {
          id: 7,
          windowId: 1,
          index: 0,
          url: 'https://mozilla.org',
          title: 'Mozilla',
          active: true,
          pinned: false,
          status: 'complete',
        },
      ],
      create: async (opts: { url?: string; active?: boolean }) => ({
        id: 8,
        windowId: 1,
        index: 1,
        url: opts.url || 'about:blank',
        title: 'Firefox Tab',
        active: opts.active ?? true,
        pinned: false,
        status: 'loading',
      }),
      update: async (id: number, props: { url?: string; active?: boolean }) => ({
        id,
        windowId: 1,
        index: 0,
        url: props.url || 'https://mozilla.org',
        title: 'Mozilla Updated',
        active: props.active ?? true,
        pinned: false,
        status: 'complete',
      }),
      get: async (id: number) => ({
        id,
        windowId: 1,
        index: 0,
        url: 'https://mozilla.org',
        title: 'Mozilla',
        active: true,
        pinned: false,
        status: 'complete',
      }),
      remove: async () => {},
    },
    permissions: {
      getAll: async () => ({ permissions: Array.from(granted), origins: [] }),
      contains: async (req: { permissions?: string[] }) =>
        (req.permissions || []).every((p) => granted.has(p)),
      request: async (req: { permissions?: string[] }) => {
        (req.permissions || []).forEach((p) => granted.add(p));
        return true;
      },
      remove: async (req: { permissions?: string[] }) => {
        (req.permissions || []).forEach((p) => granted.delete(p));
        return true;
      },
    },
    menus: {
      create: (_opts: unknown, cb?: () => void) => cb?.(),
      removeAll: async () => {},
      onClicked: { addListener: () => {}, removeListener: () => {} },
    },
  };
}

describe('QuickFlow - Cross-Browser Environment Detection & Adapters (Phase 4)', () => {
  it('detects web preview fallback when neither chrome nor browser extension namespace exists', () => {
    const detected = detectBrowserEnvironment({});
    expect(detected.platform).toBe('browser-preview');
    expect(detected.isExtensionContext).toBe(false);
    expect(detected.preferredNamespace).toBe('none');
  });

  it('detects Chrome MV3 extension environment via feature detection', () => {
    const chromeNs = createMockChromeNamespace();
    const detected = detectBrowserEnvironment({ chrome: chromeNs });
    expect(detected.platform).toBe('chrome-mv3');
    expect(detected.target).toBe('chrome');
    expect(detected.isExtensionContext).toBe(true);
    expect(detected.preferredNamespace).toBe('chrome');

    const adapter = createBrowserAdapter({ chrome: chromeNs });
    expect(adapter.platform).toBe('chrome-mv3');
    expect(adapter.getBrowserInfo().backgroundType).toBe('service_worker');
  });

  it('detects Firefox WebExtensions environment preferring standard browser.* APIs', () => {
    const firefoxNs = createMockFirefoxNamespace();
    const detected = detectBrowserEnvironment({ browser: firefoxNs });
    expect(detected.platform).toBe('firefox-webext');
    expect(detected.target).toBe('firefox');
    expect(detected.isExtensionContext).toBe(true);
    expect(detected.preferredNamespace).toBe('browser');

    const adapter = createBrowserAdapter({ browser: firefoxNs });
    expect(adapter.platform).toBe('firefox-webext');
    expect(adapter.getBrowserInfo().backgroundType).toBe('scripts');
  });

  it('normalizes Chrome storage operations and maps quota errors cleanly', async () => {
    const chromeNs = createMockChromeNamespace();
    const adapter = createChromeAdapter(chromeNs);

    await adapter.storage.local.set({ wf_1: { name: 'Alpha' } });
    const fetched = await adapter.storage.local.get<{ name: string }>('wf_1');
    expect(fetched.wf_1?.name).toBe('Alpha');

    const quotaChrome = createMockChromeNamespace({ lastError: 'QUOTA_BYTES quota exceeded' });
    const quotaAdapter = createChromeAdapter(quotaChrome);
    await expect(quotaAdapter.storage.local.set({ huge: 'data' })).rejects.toMatchObject({
      name: 'BrowserAdapterError',
      code: 'QUOTA_EXCEEDED',
    });
  });

  it('normalizes tabs, validates URLs, and rejects missing tab IDs across Chrome & Firefox', async () => {
    const chromeAdapter = createChromeAdapter(createMockChromeNamespace());
    const firefoxAdapter = createFirefoxAdapter(createMockFirefoxNamespace());

    for (const adapter of [chromeAdapter, firefoxAdapter]) {
      const active = await adapter.tabs.getActiveTab();
      expect(active).not.toBeNull();
      expect(active?.accessible).toBe(true);

      const created = await adapter.tabs.createTab({ url: 'https://quickflow.dev', active: true });
      expect(created.id).toBeTypeOf('number');

      await expect(adapter.tabs.createTab({ url: 'javascript:alert(1)' })).rejects.toMatchObject({
        code: 'INVALID_URL',
      });

      await expect(adapter.tabs.getTabInfo(-5)).rejects.toMatchObject({
        code: 'TAB_NOT_FOUND',
      });

      await expect(adapter.tabs.navigateTab(1, 'data:text/html,xss')).rejects.toMatchObject({
        code: 'INVALID_URL',
      });
    }
  });

  it('manages required vs optional permissions cleanly in Chrome and Firefox adapters', async () => {
    const chromeAdapter = createChromeAdapter(createMockChromeNamespace());
    const initial = await chromeAdapter.permissions.getPermissionStatus();
    expect(initial.allRequiredGranted).toBe(true);
    expect(initial.optional.find((p) => p.name === 'tabs')?.granted).toBe(false);

    const granted = await chromeAdapter.permissions.request({ permissions: ['tabs'] });
    expect(granted).toBe(true);

    const after = await chromeAdapter.permissions.getPermissionStatus();
    expect(after.optional.find((p) => p.name === 'tabs')?.granted).toBe(true);

    const firefoxAdapter = createFirefoxAdapter(createMockFirefoxNamespace());
    expect(await firefoxAdapter.permissions.contains({ permissions: ['storage'] })).toBe(true);
    expect(await firefoxAdapter.permissions.request({ permissions: ['scripting'] })).toBe(true);
    expect(await firefoxAdapter.permissions.contains({ permissions: ['scripting'] })).toBe(true);
  });

  it('prevents fake extension automation in Web Preview mode by raising API_UNAVAILABLE', async () => {
    const preview = createPreviewAdapter();
    expect(preview.isExtensionContext).toBe(false);

    await expect(preview.tabs.getActiveTab()).rejects.toBeInstanceOf(BrowserAdapterError);
    await expect(preview.tabs.getActiveTab()).rejects.toMatchObject({ code: 'API_UNAVAILABLE' });
    await expect(preview.permissions.request({ permissions: ['tabs'] })).rejects.toMatchObject({
      code: 'API_UNAVAILABLE',
    });
    await expect(preview.runtime.sendMessage({ type: 'PING' })).rejects.toMatchObject({
      code: 'API_UNAVAILABLE',
    });
  });

  it('ensures shared React components and features never directly reference chrome.* or browser.*', () => {
    const dirsToScan = [
      path.resolve(process.cwd(), 'src/components'),
      path.resolve(process.cwd(), 'src/features'),
      path.resolve(process.cwd(), 'src/state'),
    ];

    const violations: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) {
          const content = fs.readFileSync(full, 'utf-8');
          if (/\b(chrome|browser)\.(storage|tabs|runtime|permissions|scripting|contextMenus|commands)\b/.test(content)) {
            violations.push(full);
          }
        }
      }
    };

    dirsToScan.forEach(walk);
    expect(violations).toEqual([]);
  });
});
