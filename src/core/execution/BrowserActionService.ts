import { isAllowedNavigationUrl } from '../browser/messaging/messageValidation';
import {
  BrowserAdapterError,
  IBrowserCompatibilityAdapter,
  NormalizedTab,
} from '../browser/types';
import { DownloadManager } from '../../services/downloads/DownloadManager';
import { FileReaderService, filePickerService } from '../../file-operations/reading';
import { FileManagementService } from '../../file-operations/management';
import { ContentScriptBridge, ExecutionActionError } from './ContentScriptBridge';

export class BrowserActionService {
  public readonly contentBridge: ContentScriptBridge;
  public readonly downloads: DownloadManager;
  public readonly fileReader: FileReaderService;
  public readonly fileManagement: FileManagementService;

  constructor(
    private readonly adapter: IBrowserCompatibilityAdapter,
    downloadManager?: DownloadManager,
    fileReader?: FileReaderService,
    fileManagement?: FileManagementService
  ) {
    this.contentBridge = new ContentScriptBridge(adapter);
    this.downloads = downloadManager ?? new DownloadManager(adapter);
    this.fileReader = fileReader ?? new FileReaderService(filePickerService, this.downloads);
    this.fileManagement =
      fileManagement ?? new FileManagementService(this.downloads, adapter);
  }

  private assertNotAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new ExecutionActionError('EXECUTION_CANCELLED', 'Execution cancelled by user.');
    }
  }

  private mapAdapterError(err: unknown, fallbackMessage: string): ExecutionActionError {
    if (err instanceof ExecutionActionError) return err;
    if (err instanceof BrowserAdapterError) {
      if (err.code === 'TAB_NOT_FOUND') {
        return new ExecutionActionError('TAB_CLOSED', err.message, false);
      }
      if (err.code === 'INVALID_URL') {
        return new ExecutionActionError('INVALID_URL', err.message, false);
      }
      if (err.code === 'PERMISSION_DENIED') {
        return new ExecutionActionError('PERMISSION_DENIED', err.message, false);
      }
      if (err.code === 'API_UNAVAILABLE') {
        return new ExecutionActionError('BROWSER_API_FAILURE', err.message, false);
      }
      return new ExecutionActionError('BROWSER_API_FAILURE', err.message, false);
    }
    return new ExecutionActionError(
      'BROWSER_API_FAILURE',
      err instanceof Error ? err.message : fallbackMessage,
      false
    );
  }

  async createNewTab(
    options: { url?: string; active?: boolean },
    signal?: AbortSignal
  ): Promise<NormalizedTab> {
    this.assertNotAborted(signal);

    const rawUrl = typeof options.url === 'string' ? options.url.trim() : '';
    if (rawUrl && !isAllowedNavigationUrl(rawUrl)) {
      throw new ExecutionActionError(
        'INVALID_URL',
        `Unsupported or invalid New Tab URL: "${rawUrl}". Only http:// and https:// URLs are permitted.`
      );
    }

    try {
      const tab = await this.adapter.tabs.createTab({
        url: rawUrl || undefined,
        active: options.active !== false,
      });

      if (tab.id === null) {
        throw new ExecutionActionError(
          'BROWSER_API_FAILURE',
          'Browser created a tab without returning a valid tab ID.'
        );
      }

      return tab;
    } catch (err) {
      throw this.mapAdapterError(err, 'Failed to create browser tab.');
    }
  }

  /**
   * Resolves the target execution tab ID. If workflow already owns a tab ID, verifies it
   * is still open (never silently switching to a random unrelated tab).
   */
  async resolveExecutionTabId(
    currentTabId: number | null,
    signal?: AbortSignal
  ): Promise<number> {
    this.assertNotAborted(signal);

    if (currentTabId !== null) {
      try {
        const existing = await this.adapter.tabs.getTabInfo(currentTabId);
        if (existing.id === null) {
          throw new ExecutionActionError('TAB_CLOSED', `Execution tab #${currentTabId} was closed.`);
        }
        return existing.id;
      } catch (err) {
        throw this.mapAdapterError(err, `Execution tab #${currentTabId} is no longer available.`);
      }
    }

    try {
      const active = await this.adapter.tabs.getActiveTab();
      if (!active || active.id === null) {
        throw new ExecutionActionError(
          'TAB_CLOSED',
          'No active browser tab found. Add a "New Tab" block first or focus a webpage tab.'
        );
      }
      return active.id;
    } catch (err) {
      throw this.mapAdapterError(err, 'Failed to detect an active browser tab.');
    }
  }

  async navigateTab(
    tabId: number,
    url: string,
    waitForLoad: boolean,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<NormalizedTab> {
    this.assertNotAborted(signal);

    const trimmedUrl = url.trim();
    if (!isAllowedNavigationUrl(trimmedUrl)) {
      throw new ExecutionActionError(
        'INVALID_URL',
        `Invalid or unsupported navigation URL: "${url}". Use a valid http:// or https:// URL.`
      );
    }

    try {
      // Ensure the intended tab still exists before navigating
      await this.adapter.tabs.getTabInfo(tabId);
      const updated = await this.adapter.tabs.navigateTab(tabId, trimmedUrl);

      if (!waitForLoad) {
        return updated;
      }

      return await this.waitForTabLoadCompletion(tabId, timeoutMs, signal);
    } catch (err) {
      throw this.mapAdapterError(err, `Navigation failed for "${trimmedUrl}".`);
    }
  }

  private async waitForTabLoadCompletion(
    tabId: number,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<NormalizedTab> {
    this.assertNotAborted(signal);
    const boundedTimeout = Math.min(Math.max(timeoutMs || 15000, 500), 120000);

    // Check immediately in case navigation already finished synchronously
    const current = await this.adapter.tabs.getTabInfo(tabId);
    if (current.status === 'complete' && current.url && current.url !== 'about:blank') {
      return current;
    }

    return new Promise<NormalizedTab>((resolve, reject) => {
      let settled = false;
      let unsubscribeUpdated: (() => void) | undefined;
      let pollTimer: ReturnType<typeof setInterval> | undefined;
      let timeoutTimer: ReturnType<typeof setTimeout> | undefined;

      const cleanup = () => {
        settled = true;
        unsubscribeUpdated?.();
        if (pollTimer) clearInterval(pollTimer);
        if (timeoutTimer) clearTimeout(timeoutTimer);
        signal?.removeEventListener('abort', onAbort);
      };

      const onAbort = () => {
        if (settled) return;
        cleanup();
        reject(new ExecutionActionError('EXECUTION_CANCELLED', 'Navigation wait cancelled by user.'));
      };

      signal?.addEventListener('abort', onAbort);

      if (this.adapter.tabs.onUpdated) {
        unsubscribeUpdated = this.adapter.tabs.onUpdated((updatedTabId, changeInfo, tab) => {
          if (settled || updatedTabId !== tabId) return;
          if (changeInfo.status === 'complete' || tab.status === 'complete') {
            cleanup();
            resolve(tab);
          }
        });
      }

      // Lightweight backup polling to catch tab close or complete states across browsers
      pollTimer = setInterval(async () => {
        if (settled) return;
        try {
          const info = await this.adapter.tabs.getTabInfo(tabId);
          if (info.status === 'complete') {
            cleanup();
            resolve(info);
          }
        } catch (err) {
          if (settled) return;
          cleanup();
          reject(this.mapAdapterError(err, `Tab #${tabId} closed while navigating.`));
        }
      }, 200);

      timeoutTimer = setTimeout(() => {
        if (settled) return;
        cleanup();
        reject(
          new ExecutionActionError(
            'NAVIGATION_TIMEOUT',
            `Timed out after ${boundedTimeout}ms waiting for tab #${tabId} to finish loading.`
          )
        );
      }, boundedTimeout);
    });
  }

  async waitDelay(durationMs: number, signal?: AbortSignal): Promise<number> {
    this.assertNotAborted(signal);
    const clampedMs = Math.min(Math.max(Math.round(durationMs), 0), 300000);
    if (clampedMs === 0) return 0;

    return new Promise<number>((resolve, reject) => {
      let finished = false;

      const onAbort = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        reject(new ExecutionActionError('EXECUTION_CANCELLED', 'Wait cancelled by user.'));
      };

      signal?.addEventListener('abort', onAbort);

      const timer = setTimeout(() => {
        if (finished) return;
        finished = true;
        signal?.removeEventListener('abort', onAbort);
        resolve(clampedMs);
      }, clampedMs);
    });
  }

  async closeTabIfOpen(tabId: number): Promise<void> {
    try {
      await this.adapter.tabs.closeTab(tabId);
    } catch {
      // Ignore if tab was already closed by user
    }
  }

  async getTabUrlIfOpen(tabId: number | null): Promise<string | undefined> {
    if (tabId === null) return undefined;
    try {
      const tab = await this.adapter.tabs.getTabInfo(tabId);
      return tab.url || undefined;
    } catch {
      return undefined;
    }
  }
}
