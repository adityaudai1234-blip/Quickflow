import { browserAdapter } from '../../core/browser/adapter';
import { createMessageEnvelope } from '../../core/browser/messaging/messageClient';
import { WorkflowEngine } from '../../core/execution/WorkflowEngine';
import { workflowStorage } from '../../core/storage/adapter';
import {
  CONTEXT_MENU_OPEN_ID,
  EXTENSION_STATE_STORAGE_KEY,
  PersistedBackgroundState,
  createBackgroundMessageHandler,
  openEditorTab,
} from './messageHandlers';

const stateStorage = browserAdapter.storage.session ?? browserAdapter.storage.local;
const workflowEngine = new WorkflowEngine(browserAdapter);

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

async function ensureContextMenu(): Promise<void> {
  try {
    await browserAdapter.contextMenus.removeAll();
    await browserAdapter.contextMenus.create({
      id: CONTEXT_MENU_OPEN_ID,
      title: 'Open with QuickFlow',
      contexts: ['page', 'selection', 'action'],
    });
    await updatePersistedState({ contextMenuRegistered: true });
  } catch (err) {
    await updatePersistedState({ contextMenuRegistered: false });
    console.warn('QuickFlow: contextMenus setup skipped:', err);
  }
}

async function initializeBackgroundInfrastructure(): Promise<void> {
  await updatePersistedState({ initializedAt: Date.now() });
  await ensureContextMenu();
  await workflowEngine.recoverInterruptedExecution();

  // Ensure initial sample workflow exists if storage is fresh without overwriting existing data
  try {
    await workflowStorage.listWorkflows();
  } catch (err) {
    console.warn('QuickFlow: storage bootstrap skipped:', err);
  }
}

// Broadcast live workflow execution updates to any open QuickFlow editor/popup pages
workflowEngine.subscribe((snapshot) => {
  const envelope = createMessageEnvelope('EXECUTION_STATE_UPDATED', { snapshot });
  void browserAdapter.runtime.sendMessage(envelope).catch(() => {
    // Ignore when no QuickFlow UI view is currently open to receive updates
  });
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

// 2. Register lifecycle install/update handler
browserAdapter.runtime.onInstalled?.(() => {
  void initializeBackgroundInfrastructure();
});

// 3. Register Context Menu click handler
browserAdapter.contextMenus.onClicked((info) => {
  if (info.menuItemId === CONTEXT_MENU_OPEN_ID) {
    void openEditorTab(browserAdapter);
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

// 5. Track minimal active tab ID state across MV3 worker restarts (no sensitive page content stored)
browserAdapter.tabs.onActivated?.((activeInfo) => {
  void updatePersistedState({ lastActiveTabId: activeInfo.tabId });
});

// Ensure context menu & state are initialized on startup as well
void initializeBackgroundInfrastructure();
