import { browserAdapter } from '../../core/browser/adapter';
import { createMessageEnvelope } from '../../core/browser/messaging/messageClient';
import {
  isAllowedNavigationUrl,
  isRestrictedBrowserUrl,
} from '../../core/browser/messaging/messageValidation';
import { WorkflowEngine } from '../../core/execution/WorkflowEngine';
import { preferencesManager } from '../../core/settings/preferences';
import { workflowStorage } from '../../core/storage/adapter';
import { validateWorkflow } from '../../core/workflow/validation';
import {
  CONTEXT_MENU_CREATE_FOR_PAGE_ID,
  CONTEXT_MENU_DASHBOARD_ID,
  CONTEXT_MENU_OPEN_ID,
  CONTEXT_MENU_RUN_PARENT_ID,
  CONTEXT_MENU_RUN_PREFIX,
  CONTEXT_MENU_SAVE_URL_ID,
  CONTEXT_MENU_TEMPLATES_ID,
  EXTENSION_STATE_STORAGE_KEY,
  PersistedBackgroundState,
  buildWorkflowFromPageUrl,
  createBackgroundMessageHandler,
  openEditorTab,
} from './messageHandlers';

const stateStorage = browserAdapter.storage.session ?? browserAdapter.storage.local;
const workflowEngine = new WorkflowEngine(browserAdapter);
const recordedExecutionIds = new Set<string>();

async function getPersistedState(): Promise<PersistedBackgroundState> {
  try {
    const res = await stateStorage.get<PersistedBackgroundState>(EXTENSION_STATE_STORAGE_KEY);
    if (res[EXTENSION_STATE_STORAGE_KEY]) {
      return res[EXTENSION_STATE_STORAGE_KEY];
    }
  } catch {
    // Fallback below
  }

  return {
    initializedAt: Date.now(),
    contextMenuRegistered: false,
    lastActiveTabId: null,
    lastUpdatedAt: Date.now(),
  };
}

async function updatePersistedState(patch: Partial<PersistedBackgroundState>): Promise<void> {
  try {
    const current = await getPersistedState();
    await stateStorage.set({
      [EXTENSION_STATE_STORAGE_KEY]: {
        ...current,
        ...patch,
        lastUpdatedAt: Date.now(),
      },
    });
  } catch {
    // Non-fatal in case storage is unavailable during shutdown
  }
}

export async function ensureContextMenus(): Promise<void> {
  try {
    await browserAdapter.contextMenus.removeAll();
    await browserAdapter.contextMenus.create({
      id: CONTEXT_MENU_OPEN_ID,
      title: 'Open with QuickFlow',
      contexts: ['page', 'selection', 'action'],
    });
    await browserAdapter.contextMenus.create({
      id: CONTEXT_MENU_DASHBOARD_ID,
      title: 'Open Workflow Dashboard',
      contexts: ['page', 'action'],
    });
    await browserAdapter.contextMenus.create({
      id: CONTEXT_MENU_TEMPLATES_ID,
      title: 'Open Templates',
      contexts: ['page', 'action'],
    });
    await browserAdapter.contextMenus.create({
      id: CONTEXT_MENU_CREATE_FOR_PAGE_ID,
      title: 'Create Workflow for Current Page',
      contexts: ['page'],
    });
    await browserAdapter.contextMenus.create({
      id: CONTEXT_MENU_SAVE_URL_ID,
      title: 'Save Current Page URL',
      contexts: ['page'],
    });
    await browserAdapter.contextMenus.create({
      id: CONTEXT_MENU_RUN_PARENT_ID,
      title: 'Run Workflow',
      contexts: ['page', 'action'],
    });

    const workflows = await workflowStorage.listWorkflows();
    const prioritized = [...workflows]
      .sort((a, b) => {
        if (Boolean(a.isFavorite) !== Boolean(b.isFavorite)) {
          return a.isFavorite ? -1 : 1;
        }
        return (b.lastExecutedAt ?? b.updatedAt) - (a.lastExecutedAt ?? a.updatedAt);
      })
      .slice(0, 5);

    if (prioritized.length === 0) {
      await browserAdapter.contextMenus.create({
        id: `${CONTEXT_MENU_RUN_PREFIX}empty`,
        parentId: CONTEXT_MENU_RUN_PARENT_ID,
        title: 'No saved workflows',
        enabled: false,
        contexts: ['page', 'action'],
      });
    } else {
      for (const wf of prioritized) {
        const prefix = wf.isFavorite ? '★ ' : '';
        await browserAdapter.contextMenus.create({
          id: `${CONTEXT_MENU_RUN_PREFIX}${wf.id}`,
          parentId: CONTEXT_MENU_RUN_PARENT_ID,
          title: `${prefix}${wf.name}`.slice(0, 64),
          contexts: ['page', 'action'],
        });
      }
    }

    await updatePersistedState({ contextMenuRegistered: true });
  } catch (err) {
    await updatePersistedState({ contextMenuRegistered: false });
    console.warn('QuickFlow: contextMenus setup skipped:', err);
  }
}

async function notifySafely(title: string, message: string): Promise<void> {
  try {
    const prefs = await preferencesManager.load();
    if (!prefs.notifications.browserNotificationsEnabled) return;
    await browserAdapter.notifications?.show({ title, message });
  } catch {
    // Non-fatal
  }
}

async function initializeBackgroundInfrastructure(): Promise<void> {
  await updatePersistedState({ initializedAt: Date.now() });
  await ensureContextMenus();
  await workflowEngine.recoverInterruptedExecution();

  try {
    await workflowStorage.listWorkflows();
  } catch (err) {
    console.warn('QuickFlow: storage bootstrap skipped:', err);
  }
}

// Broadcast live workflow execution updates and record completion metrics
workflowEngine.subscribe((snapshot) => {
  const envelope = createMessageEnvelope('EXECUTION_STATE_UPDATED', { snapshot });
  void browserAdapter.runtime.sendMessage(envelope).catch(() => {
    // Ignore when no QuickFlow UI view is currently open
  });

  if (
    (snapshot.status === 'completed' ||
      snapshot.status === 'failed' ||
      snapshot.status === 'cancelled') &&
    !recordedExecutionIds.has(snapshot.executionId)
  ) {
    if (recordedExecutionIds.size >= 500) {
      const oldest = recordedExecutionIds.values().next().value;
      if (oldest) recordedExecutionIds.delete(oldest);
    }
    recordedExecutionIds.add(snapshot.executionId);
    void workflowStorage
      .recordWorkflowExecution(snapshot.workflowId, snapshot.status, snapshot.completedAt ?? Date.now())
      .then(() => ensureContextMenus())
      .catch(() => {});

    void preferencesManager.load().then((prefs) => {
      if (!prefs.notifications.browserNotificationsEnabled) return;
      if (snapshot.status === 'completed' && prefs.notifications.notifyOnSuccess) {
        void browserAdapter.notifications?.show({
          title: 'QuickFlow Completed',
          message: `"${snapshot.workflowName}" finished successfully.`,
        });
      } else if (snapshot.status === 'failed' && prefs.notifications.notifyOnFailure) {
        void browserAdapter.notifications?.show({
          title: 'QuickFlow Failed',
          message: `"${snapshot.workflowName}" encountered an error during execution.`,
        });
      }
    });
  }
});

// 1. Register runtime message listener at top level (required for MV3 Service Worker wakeup)
const handleMessage = createBackgroundMessageHandler({
  adapter: browserAdapter,
  storage: workflowStorage,
  getPersistedState,
  engine: workflowEngine,
});

browserAdapter.runtime.onMessage((message) => {
  return handleMessage(message);
});

// 2. Register lifecycle install/update & browser startup handlers
browserAdapter.runtime.onInstalled?.(() => {
  void initializeBackgroundInfrastructure();
});

browserAdapter.runtime.onStartup?.(() => {
  void initializeBackgroundInfrastructure();
});

// 3. Register Context Menu click handler
browserAdapter.contextMenus.onClicked((info, tab) => {
  const menuId = String(info.menuItemId || '');
  const pageUrl = tab?.url || info.pageUrl || '';

  if (menuId === CONTEXT_MENU_OPEN_ID) {
    void openEditorTab(browserAdapter);
    return;
  }

  if (menuId === CONTEXT_MENU_DASHBOARD_ID) {
    void openEditorTab(browserAdapter, { view: 'workflows' });
    return;
  }

  if (menuId === CONTEXT_MENU_TEMPLATES_ID) {
    void openEditorTab(browserAdapter, { view: 'templates' });
    return;
  }

  if (menuId === CONTEXT_MENU_CREATE_FOR_PAGE_ID || menuId === CONTEXT_MENU_SAVE_URL_ID) {
    if (isRestrictedBrowserUrl(pageUrl) || !isAllowedNavigationUrl(pageUrl)) {
      void notifySafely(
        'QuickFlow Restricted Page',
        'Cannot create page automation for internal browser or restricted pages.'
      );
      return;
    }
    const mode = menuId === CONTEXT_MENU_SAVE_URL_ID ? 'new_tab' : 'navigate';
    const wf = buildWorkflowFromPageUrl(pageUrl, tab?.title, mode);
    void workflowStorage
      .saveWorkflow(wf)
      .then(async () => {
        await ensureContextMenus();
        if (menuId === CONTEXT_MENU_CREATE_FOR_PAGE_ID) {
          await workflowStorage.setActiveWorkflowId(wf.id);
          await openEditorTab(browserAdapter, { workflowId: wf.id });
        } else {
          await notifySafely('Page URL Saved', `Saved "${wf.name}" to your workflows.`);
        }
      })
      .catch(() => {});
    return;
  }

  if (menuId.startsWith(CONTEXT_MENU_RUN_PREFIX)) {
    const workflowId = menuId.slice(CONTEXT_MENU_RUN_PREFIX.length);
    if (!workflowId || workflowId === 'empty') return;
    void (async () => {
      const wf = await workflowStorage.getWorkflow(workflowId);
      if (!wf) {
        await notifySafely('QuickFlow Run Failed', 'Selected workflow could not be found.');
        return;
      }
      const validation = validateWorkflow(wf);
      if (!validation.isValid) {
        await notifySafely(
          'QuickFlow Validation Error',
          validation.errors[0]?.message || 'Workflow has validation errors.'
        );
        return;
      }
      const result = await workflowEngine.startExecution(wf, { mode: 'normal' });
      if (!result.accepted) {
        await notifySafely(
          'QuickFlow Run Rejected',
          result.error?.message || 'Unable to start workflow execution.'
        );
      }
    })();
  }
});

// 4. Register Keyboard Command shortcuts
browserAdapter.commands.onCommand((command) => {
  if (command === 'open-quickflow-editor') {
    void openEditorTab(browserAdapter, { view: 'canvas' });
  } else if (command === 'open-workflow-dashboard') {
    void openEditorTab(browserAdapter, { view: 'workflows' });
  }
});

// 5. Track minimal active tab ID state across MV3 worker restarts
browserAdapter.tabs.onActivated?.((activeInfo) => {
  void updatePersistedState({ lastActiveTabId: activeInfo.tabId });
});

// Ensure context menu & state are initialized on startup as well
void initializeBackgroundInfrastructure();
