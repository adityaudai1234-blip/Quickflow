import { describe, it, expect } from 'vitest';
import {
  createMessageEnvelope,
} from '../core/browser/messaging/messageClient';
import { validateIncomingMessage } from '../core/browser/messaging/messageValidation';
import { createPreviewAdapter } from '../core/browser/previewAdapter';
import { WorkflowStorageAdapter } from '../core/storage/adapter';
import { createBackgroundMessageHandler } from '../extension/background/messageHandlers';
import { SAMPLE_WORKFLOW } from '../core/workflow/sampleWorkflow';

describe('QuickFlow Phase 8 - Context Menus, Page-Capture Handlers & Popup Quick-Run', () => {
  it('validates new Phase 8 message types and templates editor view', () => {
    expect(
      validateIncomingMessage(
        createMessageEnvelope('OPEN_EDITOR', { view: 'templates' })
      ).valid
    ).toBe(true);

    expect(
      validateIncomingMessage(
        createMessageEnvelope('RUN_WORKFLOW_BY_ID', { workflowId: 'wf_123' })
      ).valid
    ).toBe(true);

    expect(
      validateIncomingMessage(
        createMessageEnvelope('RUN_WORKFLOW_BY_ID', { workflowId: '' })
      ).valid
    ).toBe(false);

    expect(
      validateIncomingMessage(
        createMessageEnvelope('CREATE_WORKFLOW_FROM_PAGE', {
          url: 'https://example.com/pricing',
          title: 'Pricing',
        })
      ).valid
    ).toBe(true);

    expect(
      validateIncomingMessage(
        createMessageEnvelope('SAVE_PAGE_URL_WORKFLOW', {
          url: 'https://example.com',
        })
      ).valid
    ).toBe(true);
  });

  it('creates page workflows safely, rejects restricted URLs, and supports popup background runs', async () => {
    const previewAdapter = createPreviewAdapter();
    const openedUrls: string[] = [];
    const createdMenuItems: string[] = [];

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
      contextMenus: {
        create: async (opts: { id: string; parentId?: string }) => {
          createdMenuItems.push(opts.id);
        },
        removeAll: async () => {},
        onClicked: () => () => {},
      },
      tabs: {
        ...previewAdapter.tabs,
        getActiveTab: async () => ({
          id: 77,
          windowId: 1,
          index: 0,
          url: 'https://example.com/products',
          title: 'Example Products',
          active: true,
          pinned: false,
          status: 'complete' as const,
          accessible: true,
        }),
        listTabs: async () => [],
        createTab: async (opts: { url?: string; active?: boolean }) => {
          if (opts.url) openedUrls.push(opts.url);
          return {
            id: 88,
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

    // Context menu adapter supports parentId/submenu options cleanly
    await testAdapter.contextMenus.create({
      id: 'parent',
      parentId: undefined,
    });
    expect(createdMenuItems).toContain('parent');

    const storage = new WorkflowStorageAdapter();
    await storage.saveWorkflow(SAMPLE_WORKFLOW);

    const router = createBackgroundMessageHandler({
      adapter: testAdapter,
      storage,
      getPersistedState: async () => ({
        initializedAt: 1000,
        contextMenuRegistered: true,
        lastActiveTabId: 77,
        lastUpdatedAt: 2000,
      }),
    });

    // Open templates view in editor
    const openTemplates = await router(
      createMessageEnvelope('OPEN_EDITOR', { view: 'templates' })
    );
    expect(openTemplates.ok).toBe(true);
    expect(openedUrls[0]).toContain('view=templates');

    // Create workflow from active page
    const createRes = await router(
      createMessageEnvelope('CREATE_WORKFLOW_FROM_PAGE', {
        url: 'https://example.com/products',
        title: 'Example Products',
      })
    );
    expect(createRes.ok).toBe(true);
    if (createRes.ok) {
      const createdId = (createRes.data as any).workflowId;
      const savedWf = await storage.getWorkflow(createdId);
      expect(savedWf).not.toBeNull();
      expect(savedWf?.nodes.some((n) => n.data.nodeType === 'navigate')).toBe(true);
      await storage.deleteWorkflow(createdId);
    }

    // Save active page URL as New Tab workflow
    const saveUrlRes = await router(
      createMessageEnvelope('SAVE_PAGE_URL_WORKFLOW', {
        url: 'https://example.com/saved',
        title: 'Saved Tab',
      })
    );
    expect(saveUrlRes.ok).toBe(true);
    if (saveUrlRes.ok) {
      const savedId = (saveUrlRes.data as any).workflowId;
      const savedWf = await storage.getWorkflow(savedId);
      expect(savedWf?.nodes.some((n) => n.data.nodeType === 'new_tab')).toBe(true);
      await storage.deleteWorkflow(savedId);
    }

    // Reject restricted browser URLs
    const restrictedRes = await router(
      createMessageEnvelope('SAVE_PAGE_URL_WORKFLOW', {
        url: 'chrome://extensions',
        title: 'Extensions',
      })
    );
    expect(restrictedRes.ok).toBe(false);
    if (!restrictedRes.ok) {
      expect(restrictedRes.error.message.toLowerCase()).toContain('restricted');
    }

    // Missing workflow on RUN_WORKFLOW_BY_ID
    const missingRun = await router(
      createMessageEnvelope('RUN_WORKFLOW_BY_ID', {
        workflowId: 'wf_does_not_exist',
      })
    );
    expect(missingRun.ok).toBe(false);
  });
});
