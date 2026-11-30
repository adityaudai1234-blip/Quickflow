import { describe, it, expect, vi } from 'vitest';
import { createChromeAdapter } from '../core/browser/chrome/chromeAdapter';
import { createFirefoxAdapter } from '../core/browser/firefox/firefoxAdapter';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import {
  EXECUTION_CHECKPOINT_STORAGE_KEY,
  EXECUTION_SNAPSHOT_STORAGE_KEY,
  WorkflowEngine,
} from '../core/execution/WorkflowEngine';
import { RecoveryManager } from '../core/execution/RecoveryManager';
import { ExecutionSnapshotManager } from '../core/execution/ExecutionSnapshotManager';
import { ExecutionSnapshot } from '../core/execution/types';

function createChromeNsWithExtras() {
  const store: Record<string, unknown> = {};
  const startupListeners: Array<() => void> = [];
  const notifCalls: Array<{ id: string; options: any }> = [];
  const granted = new Set(['storage', 'activeTab', 'contextMenus']);

  return {
    startupListeners,
    notifCalls,
    ns: {
      runtime: {
        id: 'chrome-ext-parity',
        getURL: (p: string) => `chrome-extension://chrome-ext-parity/${p}`,
        getManifest: () => ({
          manifest_version: 3,
          version: '1.0.0',
          permissions: ['storage', 'activeTab', 'contextMenus'],
          optional_permissions: ['tabs', 'scripting', 'alarms', 'notifications'],
          optional_host_permissions: ['https://*/*', 'http://*/*'],
        }),
        onInstalled: { addListener: vi.fn(), removeListener: vi.fn() },
        onStartup: {
          addListener: (fn: () => void) => startupListeners.push(fn),
          removeListener: (fn: () => void) => {
            const idx = startupListeners.indexOf(fn);
            if (idx >= 0) startupListeners.splice(idx, 1);
          },
        },
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: {
        local: {
          get: (keys: any, cb: (r: any) => void) => {
            if (keys === null) return cb({ ...store });
            const list = Array.isArray(keys) ? keys : [keys];
            const out: Record<string, unknown> = {};
            list.forEach((k) => {
              if (k in store) out[k] = store[k];
            });
            cb(out);
          },
          set: (items: Record<string, unknown>, cb: () => void) => {
            Object.assign(store, items);
            cb();
          },
          remove: (keys: any, cb: () => void) => {
            (Array.isArray(keys) ? keys : [keys]).forEach((k) => delete store[k]);
            cb();
          },
          clear: (cb: () => void) => {
            Object.keys(store).forEach((k) => delete store[k]);
            cb();
          },
        },
      },
      tabs: {
        query: (q: any, cb: (tabs: any[]) => void) => {
          // Verify Chrome queries lastFocusedWindow in getActiveTab
          expect(q.lastFocusedWindow).toBe(true);
          cb([{ id: 101, windowId: 1, index: 0, url: 'https://chrome.dev', title: 'Chrome', active: true }]);
        },
      },
      permissions: {
        getAll: (cb: (res: any) => void) => cb({ permissions: Array.from(granted), origins: [] }),
        contains: (req: any, cb: (ok: boolean) => void) =>
          cb((req.permissions || []).every((p: string) => granted.has(p))),
        request: (req: any, cb: (ok: boolean) => void) => {
          (req.permissions || []).forEach((p: string) => granted.add(p));
          cb(true);
        },
        remove: (req: any, cb: (ok: boolean) => void) => {
          (req.permissions || []).forEach((p: string) => granted.delete(p));
          cb(true);
        },
      },
      notifications: {
        create: (id: string, options: any, cb: () => void) => {
          notifCalls.push({ id, options });
          cb();
        },
      },
    },
  };
}

function createFirefoxNsWithExtras() {
  const store: Record<string, unknown> = {};
  const startupListeners: Array<() => void> = [];
  const notifCalls: Array<{ id: string; options: any }> = [];
  const granted = new Set(['storage', 'activeTab', 'contextMenus']);

  return {
    startupListeners,
    notifCalls,
    ns: {
      runtime: {
        id: 'quickflow@automation.dev',
        getURL: (p: string) => `moz-extension://ff-uuid/${p}`,
        getManifest: () => ({
          manifest_version: 3,
          version: '1.0.0',
          permissions: ['storage', 'activeTab', 'contextMenus'],
          optional_permissions: ['tabs', 'scripting', 'alarms', 'notifications'],
          optional_host_permissions: ['https://*/*', 'http://*/*'],
        }),
        onInstalled: { addListener: vi.fn(), removeListener: vi.fn() },
        onStartup: {
          addListener: (fn: () => void) => startupListeners.push(fn),
          removeListener: (fn: () => void) => {
            const idx = startupListeners.indexOf(fn);
            if (idx >= 0) startupListeners.splice(idx, 1);
          },
        },
        onMessage: { addListener: vi.fn(), removeListener: vi.fn() },
      },
      storage: {
        local: {
          get: async (keys: any) => {
            if (keys === null) return { ...store };
            const list = Array.isArray(keys) ? keys : [keys];
            const out: Record<string, unknown> = {};
            list.forEach((k) => {
              if (k in store) out[k] = store[k];
            });
            return out;
          },
          set: async (items: Record<string, unknown>) => Object.assign(store, items),
          remove: async (keys: any) => {
            (Array.isArray(keys) ? keys : [keys]).forEach((k) => delete store[k]);
          },
          clear: async () => Object.keys(store).forEach((k) => delete store[k]),
        },
      },
      tabs: {
        query: async (q: any) => {
          // Verify Firefox queries currentWindow in getActiveTab
          expect(q.currentWindow).toBe(true);
          return [{ id: 202, windowId: 2, index: 0, url: 'https://mozilla.org', title: 'Firefox', active: true }];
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
          notifCalls.push({ id, options });
          return id;
        },
      },
    },
  };
}

describe('QuickFlow Phase 9 — Cross-Browser Parity, Notifications & MV3 Recovery', () => {
  it('maintains parity between Chrome MV3 and Firefox WebExtensions adapters including notifications and onStartup', async () => {
    const chromeMock = createChromeNsWithExtras();
    const firefoxMock = createFirefoxNsWithExtras();

    const chromeAdapter = createChromeAdapter(chromeMock.ns);
    const firefoxAdapter = createFirefoxAdapter(firefoxMock.ns);

    // Feature parity check
    expect(chromeAdapter.getBrowserInfo().features.notifications).toBe(true);
    expect(firefoxAdapter.getBrowserInfo().features.notifications).toBe(true);
    expect(chromeAdapter.getManifestSummary().optionalPermissions).toContain('notifications');
    expect(firefoxAdapter.getManifestSummary().optionalPermissions).toContain('notifications');

    // Active tab platform-specific query flags verified inside mock query functions
    const chromeTab = await chromeAdapter.tabs.getActiveTab();
    const firefoxTab = await firefoxAdapter.tabs.getActiveTab();
    expect(chromeTab?.id).toBe(101);
    expect(firefoxTab?.id).toBe(202);

    // Notifications use verified icons/icon-48.png asset path
    expect(await chromeAdapter.notifications?.show({ title: 'Done', message: 'OK' })).toBe(true);
    expect(await firefoxAdapter.notifications?.show({ title: 'Done', message: 'OK' })).toBe(true);
    expect(chromeMock.notifCalls[0].options.iconUrl).toContain('icons/icon-48.png');
    expect(firefoxMock.notifCalls[0].options.iconUrl).toContain('icons/icon-48.png');

    // Optional notifications permission request works on both browsers
    expect(await chromeAdapter.permissions.request({ permissions: ['notifications'] })).toBe(true);
    expect(await firefoxAdapter.permissions.request({ permissions: ['notifications'] })).toBe(true);
    expect(await chromeAdapter.permissions.contains({ permissions: ['notifications'] })).toBe(true);
    expect(await firefoxAdapter.permissions.contains({ permissions: ['notifications'] })).toBe(true);

    // onStartup registration & cleanup
    const chromeStartupSpy = vi.fn();
    const unsubChrome = chromeAdapter.runtime.onStartup?.(chromeStartupSpy);
    chromeMock.startupListeners.forEach((fn) => fn());
    expect(chromeStartupSpy).toHaveBeenCalledTimes(1);
    unsubChrome?.();
    expect(chromeMock.startupListeners.length).toBe(0);

    const ffStartupSpy = vi.fn();
    const unsubFf = firefoxAdapter.runtime.onStartup?.(ffStartupSpy);
    firefoxMock.startupListeners.forEach((fn) => fn());
    expect(ffStartupSpy).toHaveBeenCalledTimes(1);
    unsubFf?.();
    expect(firefoxMock.startupListeners.length).toBe(0);
  });

  it('recovers interrupted MV3 service-worker execution safely without auto-replaying actions', async () => {
    const adapter = createPreviewAdapter();
    const interruptedSnapshot: ExecutionSnapshot = {
      workflowId: 'wf_sw_restart',
      workflowName: 'Interrupted Flow',
      executionId: 'exec_interrupted_1',
      status: 'running',
      currentNodeId: 'click_btn',
      currentNodeName: 'Click Submit',
      currentTabId: 44,
      createdTabIds: [44],
      startedAt: 1000,
      completedAt: null,
      error: null,
      logs: [],
      nodeStates: {
        trigger_1: 'completed',
        click_btn: 'running',
        end_1: 'pending',
      },
      nodeResults: {},
      currentStepIndex: 1,
      totalExecutableNodes: 3,
      lastUpdatedAt: 1500,
    };

    await adapter.storage.local.set({
      [EXECUTION_SNAPSHOT_STORAGE_KEY]: interruptedSnapshot,
      [EXECUTION_CHECKPOINT_STORAGE_KEY]: {
        executionId: 'exec_interrupted_1',
        workflowId: 'wf_sw_restart',
        workflowName: 'Interrupted Flow',
        status: 'running',
        currentNodeId: 'click_btn',
        completedNodeIds: ['trigger_1'],
        currentTabId: 44,
        createdTabIds: [44],
        startedAt: 1000,
        updatedAt: 1500,
      },
    });

    const engine = new WorkflowEngine(adapter);
    const recovered = await engine.recoverInterruptedExecution();

    expect(recovered).not.toBeNull();
    expect(recovered?.status).toBe('failed');
    expect(recovered?.nodeStates.click_btn).toBe('failed');
    expect(recovered?.nodeStates.end_1).toBe('skipped');
    expect(recovered?.error?.message).toMatch(/interrupted/i);

    // History records the interrupted run cleanly
    const history = await engine.getHistory();
    expect(history.some((r) => r.executionId === 'exec_interrupted_1' && r.status === 'failed')).toBe(true);
  });

  it('blocks automatic resume on snapshots with pending ambiguous browser actions', async () => {
    const adapter = createPreviewAdapter();
    const snapMgr = new ExecutionSnapshotManager(adapter.storage.local, 5);
    await snapMgr.saveSnapshot({
      schemaVersion: '1.0.0',
      snapshotId: 'snap_ambig',
      executionId: 'exec_ambig',
      workflowId: 'wf_ambig',
      workflowName: 'Ambiguous Click',
      workflowUpdatedAt: 1000,
      nodeCount: 2,
      savedAt: 2000,
      status: 'paused',
      currentNodeId: 'n2',
      nextNodeId: 'n2',
      lastCompletedNodeId: 'n1',
      completedNodeIds: ['n1'],
      currentTabId: 10,
      createdTabIds: [],
      startedAt: 1000,
      currentStepIndex: 1,
      totalExecutableNodes: 2,
      variables: {},
      variableEntries: {},
      loopStack: [],
      branchDecisions: {},
      executedEdgeIds: [],
      skippedEdgeIds: [],
      nodeStates: { n1: 'completed', n2: 'running' },
      nodeRecords: {},
      pendingAmbiguousAction: true,
      pendingActionReason: 'Click interaction interrupted mid-flight.',
    });

    const recovery = new RecoveryManager({
      adapter,
      snapshotManager: snapMgr,
      getWorkflowById: async () => ({
        id: 'wf_ambig',
        name: 'Ambiguous Click',
        description: '',
        schemaVersion: '1.0.0',
        folderId: null,
        tags: [],
        createdAt: 1000,
        updatedAt: 1000,
        metadata: { schemaVersion: '1.0.0', targetBrowser: 'universal', author: 'Test', tags: [] },
        nodes: [
          {
            id: 'n1',
            type: 'quickflowNode',
            position: { x: 0, y: 0 },
            data: { nodeType: 'trigger', label: 'Start', description: '', category: 'trigger', config: {} },
          },
          {
            id: 'n2',
            type: 'quickflowNode',
            position: { x: 100, y: 0 },
            data: {
              nodeType: 'click_element',
              label: 'Click',
              description: '',
              category: 'actions',
              config: { selector: '#btn' },
            },
          },
        ],
        edges: [{ id: 'e1', source: 'n1', target: 'n2' }],
        viewport: { x: 0, y: 0, zoom: 1 },
      }),
    });

    const detection = await recovery.detectInterruptedExecution();
    expect(detection.hasInterruptedRun).toBe(true);
    expect(detection.canResumeSafely).toBe(false);
    expect(detection.hasAmbiguousAction).toBe(true);
    expect(detection.recommendedAction).toBe('restart');
  });
});
