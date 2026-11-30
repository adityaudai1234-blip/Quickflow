import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createChromeAdapter } from '../core/browser/chrome/chromeAdapter';
import { createFirefoxAdapter } from '../core/browser/firefox/firefoxAdapter';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { EXECUTION_SNAPSHOT_STORAGE_KEY, WorkflowEngine } from '../core/execution/WorkflowEngine';
import { ExecutionSnapshot } from '../core/execution/types';

function createChromeNs() {
  const store: Record<string, unknown> = {};
  const sessionStore: Record<string, unknown> = {};
  const granted = new Set(['storage', 'activeTab', 'contextMenus']);
  const queryCalls: unknown[] = [];
  const startupListeners: Array<() => void> = [];
  const notificationCalls: Array<{ id: string; options: any }> = [];

  const chromeNs: any = {
    runtime: {
      id: 'chrome-ext-parity',
      lastError: undefined,
      getURL: (p: string) => `chrome-extension://chrome-ext-parity/${p}`,
      getManifest: () => ({
        manifest_version: 3,
        version: '1.0.0',
        permissions: ['storage', 'activeTab', 'contextMenus'],
        optional_permissions: ['tabs', 'scripting', 'alarms', 'notifications'],
        optional_host_permissions: ['https://*/*', 'http://*/*'],
      }),
      onInstalled: { addListener: () => {}, removeListener: () => {} },
      onStartup: {
        addListener: (fn: () => void) => startupListeners.push(fn),
        removeListener: () => {},
      },
      onMessage: { addListener: () => {}, removeListener: () => {} },
    },
    storage: {
      local: {
        get: (keys: any, cb: any) => cb(keys === null ? { ...store } : { [keys]: store[keys] }),
        set: (items: Record<string, unknown>, cb: any) => {
          Object.assign(store, items);
          cb();
        },
        remove: (k: string, cb: any) => {
          delete store[k];
          cb();
        },
        clear: (cb: any) => cb(),
      },
      session: {
        get: (keys: string | string[] | null, cb: any) => {
          if (keys === null) return cb({ ...sessionStore });
          const list = Array.isArray(keys) ? keys : [keys];
          const out: Record<string, unknown> = {};
          list.forEach((k) => {
            if (k in sessionStore) out[k] = sessionStore[k];
          });
          cb(out);
        },
        set: (items: Record<string, unknown>, cb: any) => {
          Object.assign(sessionStore, items);
          cb();
        },
        remove: (k: string, cb: any) => {
          delete sessionStore[k];
          cb();
        },
        clear: (cb: any) => cb(),
      },
    },
    tabs: {
      query: (q: unknown, cb: (tabs: any[]) => void) => {
        queryCalls.push(q);
        cb([{ id: 101, windowId: 1, index: 0, url: 'https://example.com', title: 'Ex', active: true, status: 'complete' }]);
      },
    },
    permissions: {
      getAll: (cb: any) => cb({ permissions: Array.from(granted), origins: [] }),
      contains: (req: any, cb: any) => cb((req.permissions || []).every((p: string) => granted.has(p))),
      request: (req: any, cb: any) => {
        (req.permissions || []).forEach((p: string) => granted.add(p));
        cb(true);
      },
      remove: (req: any, cb: any) => {
        (req.permissions || []).forEach((p: string) => granted.delete(p));
        cb(true);
      },
    },
    notifications: {
      create: (id: string, options: any, cb: () => void) => {
        notificationCalls.push({ id, options });
        cb();
      },
    },
  };

  return { chromeNs, queryCalls, startupListeners, notificationCalls, sessionStore };
}

function createFirefoxNs() {
  const store: Record<string, unknown> = {};
  const granted = new Set(['storage', 'activeTab', 'contextMenus']);
  const queryCalls: unknown[] = [];
  const startupListeners: Array<() => void> = [];
  const notificationCalls: Array<{ id: string; options: any }> = [];

  const browserNs: any = {
    runtime: {
      id: 'quickflow@automation.dev',
      getURL: (p: string) => `moz-extension://uuid-parity/${p}`,
      getManifest: () => ({
        manifest_version: 3,
        version: '1.0.0',
        permissions: ['storage', 'activeTab', 'contextMenus'],
        optional_permissions: ['tabs', 'scripting', 'alarms', 'notifications'],
        optional_host_permissions: ['https://*/*', 'http://*/*'],
      }),
      onInstalled: { addListener: () => {}, removeListener: () => {} },
      onStartup: {
        addListener: (fn: () => void) => startupListeners.push(fn),
        removeListener: () => {},
      },
      onMessage: { addListener: () => {}, removeListener: () => {} },
    },
    storage: {
      local: {
        get: async (keys: any) => (keys === null ? { ...store } : { [keys]: store[keys] }),
        set: async (items: Record<string, unknown>) => {
          Object.assign(store, items);
        },
        remove: async (k: string) => {
          delete store[k];
        },
        clear: async () => {},
      },
    },
    tabs: {
      query: async (q: unknown) => {
        queryCalls.push(q);
        return [{ id: 202, windowId: 1, index: 0, url: 'https://mozilla.org', title: 'Moz', active: true, status: 'complete' }];
      },
    },
    permissions: {
      getAll: async () => ({ permissions: Array.from(granted), origins: [] }),
      contains: async (req: any) => (req.permissions || []).every((p: string) => granted.has(p)),
      request: async (req: any) => {
        (req.permissions || []).forEach((p: string) => granted.add(p));
        return true;
      },
      remove: async (req: any) => {
        (req.permissions || []).forEach((p: string) => granted.delete(p));
        return true;
      },
    },
    notifications: {
      create: async (id: string, options: any) => {
        notificationCalls.push({ id, options });
        return id;
      },
    },
  };

  return { browserNs, queryCalls, startupListeners, notificationCalls };
}

describe('Phase 9 - Cross-Browser Parity, Notifications & MV3 Recovery', () => {
  it('uses browser-appropriate active-tab queries and valid icon-48.png notification URLs on Chrome & Firefox', async () => {
    const chromeMock = createChromeNs();
    const firefoxMock = createFirefoxNs();

    const chromeAdapter = createChromeAdapter(chromeMock.chromeNs);
    const firefoxAdapter = createFirefoxAdapter(firefoxMock.browserNs);

    await chromeAdapter.tabs.getActiveTab();
    await firefoxAdapter.tabs.getActiveTab();

    expect(chromeMock.queryCalls[0]).toEqual({ active: true, lastFocusedWindow: true });
    expect(firefoxMock.queryCalls[0]).toEqual({ active: true, currentWindow: true });

    const chromeNotified = await chromeAdapter.notifications?.show({ title: 'Done', message: 'OK' });
    const firefoxNotified = await firefoxAdapter.notifications?.show({ title: 'Done', message: 'OK' });

    expect(chromeNotified).toBe(true);
    expect(firefoxNotified).toBe(true);
    expect(chromeMock.notificationCalls[0].options.iconUrl).toBe(
      'chrome-extension://chrome-ext-parity/icons/icon-48.png'
    );
    expect(firefoxMock.notificationCalls[0].options.iconUrl).toBe(
      'moz-extension://uuid-parity/icons/icon-48.png'
    );

    expect(chromeAdapter.getBrowserInfo().features.notifications).toBe(true);
    expect(firefoxAdapter.getBrowserInfo().features.notifications).toBe(true);
    expect(createPreviewAdapter().getBrowserInfo().features.notifications).toBe(false);
  });

  it('registers runtime.onStartup hooks cleanly for MV3 worker wakeups', () => {
    const chromeMock = createChromeNs();
    const firefoxMock = createFirefoxNs();

    const chromeAdapter = createChromeAdapter(chromeMock.chromeNs);
    const firefoxAdapter = createFirefoxAdapter(firefoxMock.browserNs);

    let chromeStarted = 0;
    let firefoxStarted = 0;
    chromeAdapter.runtime.onStartup?.(() => chromeStarted++);
    firefoxAdapter.runtime.onStartup?.(() => firefoxStarted++);

    chromeMock.startupListeners.forEach((fn) => fn());
    firefoxMock.startupListeners.forEach((fn) => fn());

    expect(chromeStarted).toBe(1);
    expect(firefoxStarted).toBe(1);
  });

  it('marks interrupted MV3 background execution as failed without auto-replaying side effects', async () => {
    const chromeMock = createChromeNs();
    const chromeAdapter = createChromeAdapter(chromeMock.chromeNs);

    const interruptedSnapshot: ExecutionSnapshot = {
      workflowId: 'wf_interrupted',
      workflowName: 'Checkout Test',
      executionId: 'exec_stale_1',
      status: 'running',
      currentNodeId: 'n_click',
      currentNodeName: 'Click Submit',
      currentTabId: 101,
      createdTabIds: [101],
      startedAt: Date.now() - 5000,
      completedAt: null,
      error: null,
      logs: [],
      nodeStates: {
        n_start: 'completed',
        n_click: 'running',
        n_end: 'pending',
      },
      nodeResults: {},
      currentStepIndex: 1,
      totalExecutableNodes: 3,
      lastUpdatedAt: Date.now() - 3000,
    };

    chromeMock.sessionStore[EXECUTION_SNAPSHOT_STORAGE_KEY] = interruptedSnapshot;

    const engine = new WorkflowEngine(chromeAdapter);
    const recovered = await engine.recoverInterruptedExecution();

    expect(recovered).not.toBeNull();
    expect(recovered?.status).toBe('failed');
    expect(recovered?.nodeStates.n_start).toBe('completed');
    expect(recovered?.nodeStates.n_click).toBe('failed');
    expect(recovered?.nodeStates.n_end).toBe('skipped');
    expect(recovered?.error?.recoverable).toBe(false);
    expect(engine.isRunning()).toBe(false);
  });

  it('verifies Chrome and Firefox manifests declare matching v1.0.0 release metadata & optional permissions', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf-8'));
    const chromeManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'extension/chrome/manifest.json'), 'utf-8')
    );
    const firefoxManifest = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'extension/firefox/manifest.json'), 'utf-8')
    );

    expect(pkg.version).toBe('1.0.0');
    expect(chromeManifest.version).toBe(pkg.version);
    expect(firefoxManifest.version).toBe(pkg.version);
    expect(chromeManifest.optional_permissions).toContain('notifications');
    expect(firefoxManifest.optional_permissions).toContain('notifications');
    expect(chromeManifest.optional_permissions).toEqual(firefoxManifest.optional_permissions);
    expect(chromeManifest.permissions).toEqual(firefoxManifest.permissions);
  });
});
