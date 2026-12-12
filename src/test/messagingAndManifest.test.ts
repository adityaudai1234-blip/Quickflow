import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  isAllowedNavigationUrl,
  isRestrictedBrowserUrl,
  validateIncomingMessage,
} from '../core/browser/messaging/messageValidation';
import {
  createMessageEnvelope,
  normalizeMessageResponse,
} from '../core/browser/messaging/messageClient';
import { createBackgroundMessageHandler } from '../extension/background/messageHandlers';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { WorkflowStorageAdapter } from '../core/storage/adapter';

describe('QuickFlow - Messaging, Background Router & Manifests (Phase 4)', () => {
  it('validates navigation URLs and rejects restricted or dangerous schemes', () => {
    expect(isAllowedNavigationUrl('https://example.com/path?a=1')).toBe(true);
    expect(isAllowedNavigationUrl('http://localhost:3000')).toBe(true);
    expect(isAllowedNavigationUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedNavigationUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isAllowedNavigationUrl('not a url')).toBe(false);

    expect(isRestrictedBrowserUrl('chrome://extensions')).toBe(true);
    expect(isRestrictedBrowserUrl('about:debugging')).toBe(true);
    expect(isRestrictedBrowserUrl('moz-extension://uuid/index.html')).toBe(true);
    expect(isRestrictedBrowserUrl('https://chromewebstore.google.com/detail/foo')).toBe(true);
    expect(isRestrictedBrowserUrl('https://example.com')).toBe(false);
  });

  it('validates message envelopes and rejects malformed or disallowed payloads', () => {
    const valid = createMessageEnvelope('OPEN_WORKFLOW', { workflowId: 'wf_123' });
    expect(validateIncomingMessage(valid).valid).toBe(true);

    // Unknown type
    expect(
      validateIncomingMessage({
        channel: 'quickflow',
        version: 1,
        type: 'EVAL_ARBITRARY_CODE',
        timestamp: Date.now(),
      }).valid
    ).toBe(false);

    // Missing workflowId
    expect(
      validateIncomingMessage({
        channel: 'quickflow',
        version: 1,
        type: 'OPEN_WORKFLOW',
        payload: { workflowId: '' },
        timestamp: Date.now(),
      }).valid
    ).toBe(false);

    // Disallowed permission request
    expect(
      validateIncomingMessage(
        createMessageEnvelope('REQUEST_PERMISSIONS', { permissions: ['debugger'] })
      ).valid
    ).toBe(false);

    // Valid optional permission request
    expect(
      validateIncomingMessage(
        createMessageEnvelope('REQUEST_PERMISSIONS', { permissions: ['tabs'] })
      ).valid
    ).toBe(true);
  });

  it('normalizes malformed runtime responses cleanly', () => {
    const errRes = normalizeMessageResponse(null, 'req_1');
    expect(errRes.ok).toBe(false);
    if (!errRes.ok) {
      expect(errRes.error.code).toBe('INVALID_MESSAGE');
    }

    const okRes = normalizeMessageResponse({ ok: true, data: { ready: true } }, 'req_2');
    expect(okRes.ok).toBe(true);
  });

  it('handles background router operations for popup and editor without executing workflows', async () => {
    const previewAdapter = createPreviewAdapter();
    const openedUrls: string[] = [];

    // Mock tabs & permissions cleanly on top of adapter interface for router test
    const testAdapter = {
      ...previewAdapter,
      isExtensionContext: true,
      platform: 'chrome-mv3' as const,
      target: 'chrome' as const,
      runtime: {
        ...previewAdapter.runtime,
        id: 'test-ext',
        getURL: (p: string) => `chrome-extension://test-ext/${p}`,
      },
      tabs: {
        ...previewAdapter.tabs,
        getActiveTab: async () => ({
          id: 10,
          windowId: 1,
          index: 0,
          url: 'chrome://settings',
          title: 'Settings',
          active: true,
          pinned: false,
          status: 'complete' as const,
          accessible: false,
        }),
        listTabs: async () => [],
        createTab: async (opts: { url?: string; active?: boolean }) => {
          if (opts.url) openedUrls.push(opts.url);
          return {
            id: 55,
            windowId: 1,
            index: 1,
            url: opts.url || '',
            title: 'QuickFlow',
            active: true,
            pinned: false,
            status: 'complete' as const,
            accessible: false,
          };
        },
      },
    };

    const storage = new WorkflowStorageAdapter();
    const workflows = await storage.listWorkflows();
    const firstWfId = workflows[0].id;

    const router = createBackgroundMessageHandler({
      adapter: testAdapter,
      storage,
      getPersistedState: async () => ({
        initializedAt: 1000,
        contextMenuRegistered: true,
        lastActiveTabId: 10,
        lastUpdatedAt: 2000,
      }),
    });

    const statusRes = await router(createMessageEnvelope('GET_EXTENSION_STATUS'));
    expect(statusRes.ok).toBe(true);
    if (statusRes.ok) {
      expect((statusRes.data as any).phase).toBe(4);
      expect((statusRes.data as any).contextMenuRegistered).toBe(true);
    }

    const wfRes = await router(createMessageEnvelope('GET_WORKFLOWS', { limit: 5 }));
    expect(wfRes.ok).toBe(true);
    if (wfRes.ok) {
      expect((wfRes.data as any).workflows.length).toBeGreaterThanOrEqual(1);
    }

    const openRes = await router(createMessageEnvelope('OPEN_WORKFLOW', { workflowId: firstWfId }));
    expect(openRes.ok).toBe(true);
    expect(openedUrls[0]).toContain(`workflowId=${encodeURIComponent(firstWfId)}`);

    // Restricted URL ping must safely report restricted without attempting tab injection
    const pingRes = await router(createMessageEnvelope('CONTENT_PING'));
    expect(pingRes.ok).toBe(true);
    if (pingRes.ok) {
      expect((pingRes.data as any).restricted).toBe(true);
      expect((pingRes.data as any).alive).toBe(false);
    }

    // Invalid message rejection
    const invalidRes = await router({ bad: true });
    expect(invalidRes.ok).toBe(false);
    if (!invalidRes.ok) {
      expect(invalidRes.error.code).toBe('INVALID_MESSAGE');
    }
  });

  it('validates Chrome and Firefox manifest configurations and required icons', () => {
    const chromeManifestPath = path.resolve(process.cwd(), 'extension/chrome/manifest.json');
    const firefoxManifestPath = path.resolve(process.cwd(), 'extension/firefox/manifest.json');

    const chromeManifest = JSON.parse(fs.readFileSync(chromeManifestPath, 'utf-8'));
    const firefoxManifest = JSON.parse(fs.readFileSync(firefoxManifestPath, 'utf-8'));

    // Chrome MV3 validations
    expect(chromeManifest.manifest_version).toBe(3);
    expect(chromeManifest.background?.service_worker).toBe('background/background.js');
    expect(chromeManifest.background?.scripts).toBeUndefined();
    expect(chromeManifest.action?.default_popup).toBe('popup/index.html');
    expect(chromeManifest.permissions).toContain('storage');
    expect(chromeManifest.permissions).toContain('contextMenus');
    expect(chromeManifest.optional_permissions).toEqual(['tabs', 'scripting', 'notifications', 'downloads']);
    expect(chromeManifest.optional_host_permissions).toBeDefined();
    expect(chromeManifest.commands?.['open-quickflow-editor']).toBeDefined();

    // Firefox WebExtensions MV3 validations
    expect(firefoxManifest.manifest_version).toBe(3);
    expect(firefoxManifest.background?.scripts).toEqual(['background/background.js']);
    expect(firefoxManifest.background?.service_worker).toBeUndefined();
    expect(firefoxManifest.browser_specific_settings?.gecko?.id).toBeTruthy();
    expect(firefoxManifest.browser_specific_settings?.gecko?.strict_min_version).toBeTruthy();
    expect(firefoxManifest.optional_permissions).toEqual(['tabs', 'scripting', 'notifications', 'downloads']);
    expect(firefoxManifest.optional_permissions).not.toContain('alarms');
    expect(firefoxManifest.optional_host_permissions).toBeDefined();
    expect(firefoxManifest.action?.default_popup).toBe('popup/index.html');
    expect(firefoxManifest.commands?.['open-workflow-dashboard']).toBeDefined();

    // Icons exist on disk
    for (const size of ['16', '48', '128']) {
      const iconRel = chromeManifest.icons[size];
      expect(fs.existsSync(path.resolve(process.cwd(), 'extension', iconRel))).toBe(true);
    }
  });
});
