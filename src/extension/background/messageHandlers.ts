import { IBrowserCompatibilityAdapter, BrowserAdapterError } from '../../core/browser/types';
import {
  QuickFlowMessageEnvelope,
  QuickFlowResponse,
  WorkflowSummaryItem,
} from '../../core/browser/messaging/messageTypes';
import {
  isRestrictedBrowserUrl,
  validateIncomingMessage,
} from '../../core/browser/messaging/messageValidation';
import { ContentScriptBridge, ExecutionActionError } from '../../core/execution/ContentScriptBridge';
import { WorkflowEngine } from '../../core/execution/WorkflowEngine';
import { WorkflowStorageAdapter } from '../../core/storage/adapter';
import { SCHEMA_VERSION, Workflow } from '../../core/workflow/schema';
import { validateWorkflow } from '../../core/workflow/validation';
import { DownloadManager } from '../../services/downloads/DownloadManager';

export const CONTEXT_MENU_OPEN_ID = 'quickflow-open-editor';
export const CONTEXT_MENU_DASHBOARD_ID = 'quickflow-open-dashboard';
export const CONTEXT_MENU_TEMPLATES_ID = 'quickflow-open-templates';
export const CONTEXT_MENU_CREATE_FOR_PAGE_ID = 'quickflow-create-for-page';
export const CONTEXT_MENU_SAVE_URL_ID = 'quickflow-save-page-url';
export const CONTEXT_MENU_RUN_PARENT_ID = 'quickflow-run-workflow-parent';
export const CONTEXT_MENU_RUN_PREFIX = 'quickflow-run-wf:';
export const EXTENSION_STATE_STORAGE_KEY = 'quickflow:ext:runtime_state';

export interface PersistedBackgroundState {
  initializedAt: number;
  contextMenuRegistered: boolean;
  lastActiveTabId: number | null;
  lastUpdatedAt: number;
}

export interface BackgroundRouterDeps {
  adapter: IBrowserCompatibilityAdapter;
  storage: WorkflowStorageAdapter;
  getPersistedState: () => Promise<PersistedBackgroundState>;
  engine?: WorkflowEngine;
  downloadManager?: DownloadManager;
}

export function successResponse<T>(data: T, requestId?: string): QuickFlowResponse<T> {
  return { ok: true, data, requestId };
}

export function errorResponse(
  code: string,
  message: string,
  requestId?: string
): QuickFlowResponse<never> {
  return {
    ok: false,
    error: { code, message },
    requestId,
  };
}

/**
 * Opens or focuses the QuickFlow Full Editor tab in Chrome or Firefox.
 */
export async function openEditorTab(
  adapter: IBrowserCompatibilityAdapter,
  options: { workflowId?: string; view?: string } = {}
): Promise<{ opened: boolean; tabId: number | null; url: string }> {
  const params = new URLSearchParams();
  if (options.workflowId) params.set('workflowId', options.workflowId);
  if (options.view) params.set('view', options.view);

  const query = params.toString();
  const baseUrl = adapter.runtime.getURL('index.html');
  const targetUrl = query ? `${baseUrl}?${query}` : baseUrl;

  try {
    const existingTabs = await adapter.tabs.listTabs({});
    const matchingTab = existingTabs.find(
      (t) => t.id !== null && typeof t.url === 'string' && t.url.startsWith(baseUrl)
    );

    if (matchingTab && matchingTab.id !== null) {
      await adapter.tabs.activateTab(matchingTab.id);
      if (matchingTab.url !== targetUrl) {
        await adapter.tabs.navigateTab(matchingTab.id, targetUrl);
      }
      return { opened: true, tabId: matchingTab.id, url: targetUrl };
    }
  } catch {
    // `tabs` optional permission might not be granted; creating a new extension tab still works
  }

  const created = await adapter.tabs.createTab({ url: targetUrl, active: true });
  return { opened: true, tabId: created.id, url: targetUrl };
}

export function buildWorkflowFromPageUrl(
  url: string,
  pageTitle?: string,
  mode: 'navigate' | 'new_tab' = 'navigate'
): Workflow {
  const now = Date.now();
  let hostname = 'Page';
  try {
    hostname = new URL(url).hostname || 'Page';
  } catch {
    hostname = 'Page';
  }
  const cleanTitle = (pageTitle || '').trim();
  const baseName = cleanTitle ? cleanTitle.slice(0, 48) : hostname;
  const workflowId = `wf_page_${now}_${Math.random().toString(36).slice(2, 7)}`;

  const actionNodeId = mode === 'new_tab' ? 'node_new_tab_1' : 'node_navigate_1';
  const actionNode =
    mode === 'new_tab'
      ? {
          id: actionNodeId,
          type: 'quickflowNode' as const,
          position: { x: 360, y: 180 },
          data: {
            label: `Open ${hostname}`,
            description: `Open saved page URL: ${url}`,
            nodeType: 'new_tab' as const,
            category: 'browser' as const,
            config: {
              url,
              active: true,
              inBackground: false,
            },
          },
        }
      : {
          id: actionNodeId,
          type: 'quickflowNode' as const,
          position: { x: 360, y: 180 },
          data: {
            label: `Navigate to ${hostname}`,
            description: `Navigate active tab to ${url}`,
            nodeType: 'navigate' as const,
            category: 'browser' as const,
            config: {
              url,
              waitForLoad: true,
              timeoutMs: 15000,
            },
          },
        };

  return {
    id: workflowId,
    name: mode === 'new_tab' ? `Open: ${baseName}` : `Automate: ${baseName}`,
    description: `Created from browser page (${url})`,
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: 'universal',
      author: 'QuickFlow User',
      tags: ['page-capture'],
    },
    nodes: [
      {
        id: 'node_trigger_1',
        type: 'quickflowNode',
        position: { x: 80, y: 180 },
        data: {
          label: 'Manual Trigger',
          description: 'Start workflow manually',
          nodeType: 'trigger',
          category: 'trigger',
          config: { triggerType: 'manual' },
        },
      },
      actionNode,
      {
        id: 'node_end_1',
        type: 'quickflowNode',
        position: { x: 640, y: 180 },
        data: {
          label: 'Finish Workflow',
          description: 'Complete workflow execution',
          nodeType: 'end',
          category: 'flow',
          config: { outputMessage: 'Completed page workflow' },
        },
      },
    ],
    edges: [
      { id: 'edge_1', source: 'node_trigger_1', target: actionNodeId, type: 'smoothstep' },
      { id: 'edge_2', source: actionNodeId, target: 'node_end_1', type: 'smoothstep' },
    ],
  };
}

async function resolveAccessiblePreviewTabId(
  adapter: IBrowserCompatibilityAdapter,
  explicitTabId?: number
): Promise<number | null> {
  if (typeof explicitTabId === 'number') {
    return explicitTabId;
  }
  const active = await adapter.tabs.getActiveTab();
  if (active && active.id !== null && !isRestrictedBrowserUrl(active.url || '')) {
    return active.id;
  }
  try {
    const tabs = await adapter.tabs.listTabs({});
    const webTab = tabs.find(
      (t) =>
        t.id !== null &&
        typeof t.url === 'string' &&
        /^https?:\/\//i.test(t.url) &&
        !isRestrictedBrowserUrl(t.url)
    );
    if (webTab && webTab.id !== null) {
      return webTab.id;
    }
  } catch {
    // ignore if tabs listing permission is not granted
  }
  return null;
}

/**
 * Creates a validated, modular runtime message handler for Chrome MV3 Service Worker
 * and Firefox WebExtensions background scripts.
 */
export function createBackgroundMessageHandler(deps: BackgroundRouterDeps) {
  const { adapter, storage, getPersistedState } = deps;
  const engine = deps.engine ?? new WorkflowEngine(adapter, deps.downloadManager);
  const downloads = deps.downloadManager ?? engine.downloads;

  return async function handleBackgroundMessage(
    rawMessage: unknown
  ): Promise<QuickFlowResponse<unknown>> {
    const validation = validateIncomingMessage(rawMessage);
    if (!validation.valid || !validation.data) {
      return errorResponse(
        'INVALID_MESSAGE',
        validation.error || 'Malformed QuickFlow message.'
      );
    }

    const msg: QuickFlowMessageEnvelope = validation.data;
    const reqId = msg.requestId;

    try {
      switch (msg.type) {
        case 'GET_EXTENSION_STATUS': {
          const info = adapter.getBrowserInfo();
          const state = await getPersistedState();
          const stats = await storage.getStorageStats();
          return successResponse(
            {
              ready: true,
              phase: 4,
              platform: adapter.platform,
              target: adapter.target,
              version: info.version,
              isExtensionContext: adapter.isExtensionContext,
              initializedAt: state.initializedAt,
              contextMenuRegistered: state.contextMenuRegistered,
              lastActiveTabId: state.lastActiveTabId,
              storageBackend: stats.backendName,
            },
            reqId
          );
        }

        case 'GET_BROWSER_INFO': {
          return successResponse(adapter.getBrowserInfo(), reqId);
        }

        case 'GET_WORKFLOWS': {
          const allWorkflows = await storage.listWorkflows();
          const limit = (msg.payload as { limit?: number } | undefined)?.limit;
          const sliced = typeof limit === 'number' ? allWorkflows.slice(0, limit) : allWorkflows;

          const summaries: WorkflowSummaryItem[] = sliced.map((wf) => ({
            id: wf.id,
            name: wf.name,
            description: wf.description || '',
            nodeCount: wf.nodes.length,
            updatedAt: wf.updatedAt,
            targetBrowser: wf.metadata?.targetBrowser || 'universal',
            isFavorite: Boolean(wf.isFavorite),
            executionCount: wf.executionCount ?? 0,
            lastExecutedAt: wf.lastExecutedAt,
            lastExecutionStatus: wf.lastExecutionStatus,
            tags: wf.metadata?.tags ?? [],
          }));

          return successResponse(
            {
              workflows: summaries,
              fullWorkflows: sliced,
              totalCount: allWorkflows.length,
            },
            reqId
          );
        }

        case 'OPEN_EDITOR': {
          const view = (msg.payload as { view?: string } | undefined)?.view;
          const result = await openEditorTab(adapter, { view });
          return successResponse(result, reqId);
        }

        case 'OPEN_WORKFLOW': {
          const workflowId = (msg.payload as { workflowId: string }).workflowId;
          const wf = await storage.getWorkflow(workflowId);
          if (!wf) {
            return errorResponse('UNKNOWN_ERROR', `Workflow "${workflowId}" was not found.`, reqId);
          }
          await storage.setActiveWorkflowId(workflowId);
          const opened = await openEditorTab(adapter, { workflowId });
          return successResponse(
            {
              opened: opened.opened,
              tabId: opened.tabId,
              workflowId,
            },
            reqId
          );
        }

        case 'GET_ACTIVE_TAB': {
          const activeTab = await adapter.tabs.getActiveTab();
          return successResponse({ tab: activeTab }, reqId);
        }

        case 'GET_TAB_INFORMATION': {
          const tabId = (msg.payload as { tabId: number }).tabId;
          const tab = await adapter.tabs.getTabInfo(tabId);
          return successResponse({ tab }, reqId);
        }

        case 'PERMISSION_STATUS': {
          const status = await adapter.permissions.getPermissionStatus();
          return successResponse(status, reqId);
        }

        case 'REQUEST_PERMISSIONS': {
          const payload = msg.payload as { permissions?: string[]; origins?: string[] };
          const granted = await adapter.permissions.request({
            permissions: payload.permissions,
            origins: payload.origins,
          });
          const status = await adapter.permissions.getPermissionStatus();
          return successResponse({ granted, status }, reqId);
        }

        case 'CONTENT_PING': {
          const explicitTabId = (msg.payload as { tabId?: number } | undefined)?.tabId;
          const targetTab =
            typeof explicitTabId === 'number'
              ? await adapter.tabs.getTabInfo(explicitTabId)
              : await adapter.tabs.getActiveTab();

          if (!targetTab || targetTab.id === null) {
            return errorResponse('TAB_NOT_FOUND', 'No active tab available to ping.', reqId);
          }

          if (isRestrictedBrowserUrl(targetTab.url)) {
            return successResponse(
              {
                alive: false,
                readyState: 'restricted',
                url: targetTab.url,
                restricted: true,
                phase: 4,
              },
              reqId
            );
          }

          const res = await adapter.tabs.sendMessage<QuickFlowResponse<any>>(targetTab.id, {
            channel: 'quickflow',
            version: 1,
            type: 'CONTENT_PING',
            timestamp: Date.now(),
          });

          if (res && res.ok) {
            return successResponse(res.data, reqId);
          }

          return errorResponse(
            res?.error?.code || 'RECEIVER_UNAVAILABLE',
            res?.error?.message || 'Content script is not attached to this tab.',
            reqId
          );
        }

        case 'START_WORKFLOW_EXECUTION': {
          const payload = msg.payload as {
            workflow: Workflow;
            mode?: 'normal' | 'debug' | 'step_over' | 'step_into' | 'step_out';
            skipBreakpointsOnce?: boolean;
            pauseOnEntry?: boolean;
          };
          const result = await engine.startExecution(payload.workflow, {
            mode: payload.mode,
            skipBreakpointsOnce: payload.skipBreakpointsOnce,
            pauseOnEntry: payload.pauseOnEntry,
          });
          if (!result.accepted && result.error?.code === 'EXECUTION_ALREADY_RUNNING') {
            return errorResponse(result.error.code, result.error.message, reqId);
          }
          return successResponse(
            {
              accepted: result.accepted,
              executionId: result.executionId,
              status: result.status,
              snapshot: result.snapshot,
            },
            reqId
          );
        }

        case 'STOP_WORKFLOW_EXECUTION': {
          const payload = (msg.payload || {}) as { executionId?: string };
          const stopResult = await engine.stopExecution(payload.executionId);
          return successResponse(stopResult, reqId);
        }

        case 'GET_EXECUTION_STATE': {
          const snapshot = await engine.getSnapshot();
          return successResponse({ snapshot }, reqId);
        }

        case 'CLEAR_EXECUTION_LOGS': {
          await engine.clearLogs();
          return successResponse({ cleared: true }, reqId);
        }

        case 'PAUSE_WORKFLOW_EXECUTION': {
          const res = engine.pauseExecution();
          return successResponse(res, reqId);
        }

        case 'RESUME_WORKFLOW_EXECUTION': {
          const payload = (msg.payload || {}) as {
            mode?: 'normal' | 'debug' | 'step_over' | 'step_into' | 'step_out';
          };
          const res = engine.resumeExecution(payload.mode || 'debug');
          return successResponse(res, reqId);
        }

        case 'STEP_EXECUTION': {
          const payload = msg.payload as {
            stepType: 'step_over' | 'step_into' | 'step_out';
          };
          const res =
            payload.stepType === 'step_into'
              ? engine.stepInto()
              : payload.stepType === 'step_out'
              ? engine.stepOut()
              : engine.stepOver();
          return successResponse(res, reqId);
        }

        case 'RETRY_FAILED_NODE': {
          const payload = msg.payload as {
            workflow: Workflow;
            failedSnapshot: import('../../core/execution/types').ExecutionSnapshot;
            nodeId: string;
            confirmed?: boolean;
          };
          const res = await engine.retryFailedNode(
            payload.workflow,
            payload.failedSnapshot,
            payload.nodeId,
            Boolean(payload.confirmed)
          );
          return successResponse(
            {
              accepted: res.accepted,
              executionId: res.executionId,
              status: res.status,
              snapshot: res.snapshot,
              errorMessage: res.error?.message,
            },
            reqId
          );
        }

        case 'EXECUTE_SINGLE_NODE': {
          const payload = msg.payload as {
            workflow: Workflow;
            nodeId: string;
            initialVariables?: Record<string, unknown>;
          };
          const res = await engine.executeSingleNode(payload.workflow, payload.nodeId, {
            initialVariables: payload.initialVariables,
          });
          return successResponse(
            {
              accepted: res.accepted,
              executionId: res.executionId,
              status: res.status,
              snapshot: res.snapshot,
            },
            reqId
          );
        }

        case 'UPDATE_DEBUG_VARIABLE': {
          const payload = msg.payload as { name: string; value: unknown };
          const entry = engine.updateDebugVariable(payload.name, payload.value);
          return successResponse({ updated: true, entry }, reqId);
        }

        case 'SYNC_BREAKPOINTS': {
          const payload = msg.payload as {
            workflowId: string;
            breakpoints: Array<{ nodeId: string; enabled: boolean; createdAt: number; label?: string }>;
          };
          await engine.breakpoints.clearWorkflowBreakpoints(payload.workflowId);
          for (const bp of payload.breakpoints) {
            const added = await engine.breakpoints.addBreakpoint(
              payload.workflowId,
              bp.nodeId,
              bp.label
            );
            if (!bp.enabled && added) {
              await engine.breakpoints.setBreakpointEnabled(
                payload.workflowId,
                bp.nodeId,
                false
              );
            }
          }
          return successResponse({ synced: true }, reqId);
        }

        case 'GET_EXECUTION_HISTORY': {
          const records = await engine.getHistory();
          return successResponse({ records }, reqId);
        }

        case 'DELETE_EXECUTION_HISTORY': {
          const payload = msg.payload as { executionId: string };
          const deleted = await engine.history.deleteRecord(payload.executionId);
          return successResponse({ deleted }, reqId);
        }

        case 'CLEAR_EXECUTION_HISTORY': {
          const payload = (msg.payload || {}) as { keepCount?: number };
          const removed = await engine.history.clearOldRecords(payload.keepCount ?? 0);
          return successResponse({ removed }, reqId);
        }

        case 'CHECK_EXECUTION_RECOVERY': {
          const detection = await engine.detectRecoveryState((id) =>
            storage.getWorkflow(id)
          );
          return successResponse(detection, reqId);
        }

        case 'RESUME_INTERRUPTED_EXECUTION': {
          const payload = msg.payload as { workflow: Workflow; executionId?: string };
          const snap = await engine.snapshots.getLatestSnapshot(payload.executionId);
          if (!snap) {
            return errorResponse('RECOVERY_UNSAFE', 'Interrupted snapshot could not be found.', reqId);
          }
          const res = await engine.resumeFromSnapshot(payload.workflow, snap);
          return successResponse(
            {
              accepted: res.accepted,
              executionId: res.executionId,
              status: res.status,
              snapshot: res.snapshot,
            },
            reqId
          );
        }

        case 'DISCARD_INTERRUPTED_EXECUTION': {
          const payload = msg.payload as { executionId: string };
          await engine.discardInterruptedSnapshot(payload.executionId);
          return successResponse({ discarded: true }, reqId);
        }

        case 'UPDATE_RETENTION_SETTINGS': {
          const payload = msg.payload as Partial<
            import('../../core/execution/types').RetentionSettings
          >;
          const updated = await engine.updateRetentionSettings(payload);
          return successResponse(updated, reqId);
        }

        case 'RUN_WORKFLOW_BY_ID': {
          const payload = msg.payload as { workflowId: string; mode?: 'normal' | 'debug' };
          const wf = await storage.getWorkflow(payload.workflowId);
          if (!wf) {
            return errorResponse('UNKNOWN_ERROR', `Workflow "${payload.workflowId}" was not found.`, reqId);
          }
          const validationRes = validateWorkflow(wf);
          if (!validationRes.isValid) {
            const firstErr = validationRes.errors[0]?.message || 'Workflow contains validation errors.';
            return errorResponse('INVALID_WORKFLOW', firstErr, reqId);
          }
          const result = await engine.startExecution(wf, {
            mode: payload.mode === 'debug' ? 'debug' : 'normal',
          });
          if (!result.accepted && result.error?.code) {
            return errorResponse(result.error.code, result.error.message, reqId);
          }
          return successResponse(
            {
              accepted: result.accepted,
              executionId: result.executionId,
              status: result.status,
              snapshot: result.snapshot,
              workflowId: wf.id,
            },
            reqId
          );
        }

        case 'CREATE_WORKFLOW_FROM_PAGE': {
          const payload = msg.payload as { url: string; title?: string; openInEditor?: boolean };
          const newWf = buildWorkflowFromPageUrl(payload.url, payload.title, 'navigate');
          await storage.saveWorkflow(newWf);
          await storage.setActiveWorkflowId(newWf.id);
          let tabId: number | null = null;
          if (payload.openInEditor !== false) {
            const opened = await openEditorTab(adapter, { workflowId: newWf.id });
            tabId = opened.tabId;
          }
          return successResponse(
            {
              created: true,
              workflowId: newWf.id,
              name: newWf.name,
              tabId,
            },
            reqId
          );
        }

        case 'SAVE_PAGE_URL_WORKFLOW': {
          const payload = msg.payload as { url: string; title?: string };
          const newWf = buildWorkflowFromPageUrl(payload.url, payload.title, 'new_tab');
          await storage.saveWorkflow(newWf);
          return successResponse(
            {
              saved: true,
              workflowId: newWf.id,
              name: newWf.name,
            },
            reqId
          );
        }

        case 'TEST_EXTRACTION_SELECTOR': {
          const payload = msg.payload as {
            selector: string;
            selectorType?: 'css' | 'xpath';
            tabId?: number;
          };
          const targetTabId = await resolveAccessiblePreviewTabId(adapter, payload.tabId);
          if (targetTabId === null) {
            return errorResponse(
              'RESTRICTED_PAGE',
              'No accessible webpage tab is active. Open or focus a normal http:// or https:// tab to test this selector.',
              reqId
            );
          }

          const bridge = new ContentScriptBridge(adapter);
          const result = await bridge.testExtractionSelector(targetTabId, {
            selector: payload.selector,
            selectorType: payload.selectorType,
          });
          return successResponse(result, reqId);
        }

        case 'PREVIEW_STRUCTURED_EXTRACTION': {
          const payload = msg.payload as import('../../core/browser/messaging/messageTypes').PreviewStructuredExtractionPayload;
          const targetTabId = await resolveAccessiblePreviewTabId(adapter, payload.tabId);
          if (targetTabId === null) {
            return errorResponse(
              'RESTRICTED_PAGE',
              'No accessible webpage tab is active. Open or focus a normal http:// or https:// tab to preview structured extraction.',
              reqId
            );
          }

          const bridge = new ContentScriptBridge(adapter);
          const result = await bridge.previewStructuredExtraction(targetTabId, {
            nodeType: payload.nodeType,
            config: payload.config,
          });
          return successResponse(result, reqId);
        }

        case 'PREVIEW_PAGINATION_DETECTION': {
          const payload = (msg.payload || {}) as import('../../core/browser/messaging/messageTypes').PreviewPaginationDetectionPayload;
          const targetTabId = await resolveAccessiblePreviewTabId(adapter, payload.tabId);
          if (targetTabId === null) {
            return errorResponse(
              'RESTRICTED_PAGE',
              'No accessible webpage tab is active. Open or focus a normal http:// or https:// tab to inspect pagination controls.',
              reqId
            );
          }

          const bridge = new ContentScriptBridge(adapter);
          const result = await bridge.detectPagination(targetTabId, {
            nextSelectorHint: payload.nextSelectorHint,
            containerSelectorHint: payload.containerSelectorHint,
          });
          return successResponse(result, reqId);
        }

        case 'GET_DOWNLOADS_STATE': {
          await downloads.init();
          const payload = (msg.payload || {}) as {
            state?: 'all' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
            limit?: number;
            includeBrowserHistory?: boolean;
          };
          const filtered = await downloads.listRecentDownloads({
            state: payload.state || 'all',
            limit: payload.limit ?? 100,
            includeBrowserHistory: Boolean(payload.includeBrowserHistory),
          });
          const queue = downloads.getQueueSnapshot();
          const permissionGranted = await downloads.hasDownloadsPermission();
          const capabilities = downloads.getAdapterCapabilities();
          return successResponse(
            {
              queue: {
                ...queue,
                downloads: payload.state && payload.state !== 'all' ? filtered : queue.downloads,
              },
              permissionGranted,
              capabilities,
            },
            reqId
          );
        }

        case 'CANCEL_DOWNLOAD': {
          const payload = msg.payload as { downloadId: string | number };
          const result = await downloads.cancelDownload(payload.downloadId);
          return successResponse(result, reqId);
        }

        case 'RETRY_DOWNLOAD': {
          const payload = msg.payload as { downloadId: string };
          const retried = await downloads.retryDownload(payload.downloadId);
          return successResponse({ retried: true, download: retried }, reqId);
        }

        case 'PAUSE_DOWNLOAD_QUEUE': {
          await downloads.init();
          downloads.queue.pauseQueue();
          return successResponse({ isPaused: true }, reqId);
        }

        case 'RESUME_DOWNLOAD_QUEUE': {
          await downloads.init();
          downloads.queue.resumeQueue();
          return successResponse({ isPaused: false }, reqId);
        }

        case 'CLEAR_DOWNLOAD_HISTORY': {
          const payload = (msg.payload || {}) as {
            downloadId?: string | number;
            status?: 'completed' | 'failed' | 'cancelled';
            eraseBrowserHistory?: boolean;
          };
          const cleared = await downloads.deleteDownloadHistory(payload);
          return successResponse(cleared, reqId);
        }

        case 'GET_DOWNLOAD_CAPABILITIES': {
          const permissionGranted = await downloads.hasDownloadsPermission();
          const capabilities = downloads.getAdapterCapabilities();
          return successResponse({ capabilities, permissionGranted }, reqId);
        }

        case 'SHOW_DOWNLOAD_LOCATION': {
          const payload = (msg.payload || {}) as {
            downloadId?: string | number;
            openDefaultFolder?: boolean;
          };
          const targetId = payload.openDefaultFolder ? undefined : payload.downloadId;
          const result = await downloads.showDownloadLocation(targetId);
          return successResponse(result, reqId);
        }

        case 'OPEN_DOWNLOAD_ITEM': {
          const payload = msg.payload as { downloadId: string | number };
          const result = await downloads.openDownloadItem(payload.downloadId);
          return successResponse(result, reqId);
        }

        case 'REMOVE_DOWNLOAD_FILE': {
          const payload = msg.payload as { downloadId: string | number; confirmed: boolean };
          if (!payload.confirmed) {
            return errorResponse(
              'CONFIRMATION_REQUIRED',
              'Explicit user confirmation is required before removing a downloaded file from disk.',
              reqId
            );
          }
          const result = await downloads.removeDownloadedFile(payload.downloadId);
          return successResponse(result, reqId);
        }

        default:
          return errorResponse('INVALID_MESSAGE', `Unsupported message type: ${msg.type}`, reqId);
      }
    } catch (err) {
      if (err instanceof ExecutionActionError) {
        return errorResponse(err.code, err.message, reqId);
      }
      if (err instanceof BrowserAdapterError) {
        return errorResponse(err.code, err.message, reqId);
      }
      return errorResponse(
        'UNKNOWN_ERROR',
        err instanceof Error ? err.message : 'Background error occurred.',
        reqId
      );
    }
  };
}
