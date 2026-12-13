import {
  BrowserAdapterError,
  DownloadAdapterCapabilities,
  DownloadQuery,
  IBrowserCompatibilityAdapter,
  IBrowserDownloads,
  NormalizedDownloadItem,
} from '../../core/browser/types';
import { ExecutionActionError } from '../../core/execution/ContentScriptBridge';
import { DownloadEventManager } from './DownloadEventManager';
import { DownloadQueue } from './DownloadQueue';
import {
  DownloadResourceManager,
  normalizeGeneratedContentForDownload,
} from './DownloadResourceManager';
import { DownloadTracker } from './DownloadTracker';
import {
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
  DownloadExecutionMeta,
  DownloadMultipleFilesOptions,
  DownloadMultipleFilesResult,
  DownloadNotificationEvent,
  DownloadQueueSnapshot,
  QuickFlowDownload,
  StartGeneratedFileDownloadOptions,
  StartUrlDownloadOptions,
} from './DownloadTypes';
import {
  buildSafeDownloadRelativePath,
  deriveFilenameFromUrl,
  validateDownloadByteSize,
  validateDownloadUrl,
} from './DownloadValidator';

const POLL_FALLBACK_INTERVAL_MS = 180;

export class DownloadManager {
  public readonly resources = new DownloadResourceManager();
  public readonly tracker: DownloadTracker;
  public readonly queue: DownloadQueue;
  public readonly events: DownloadEventManager;

  private initialized = false;
  private readonly notificationListeners = new Set<(event: DownloadNotificationEvent) => void>();

  constructor(private readonly adapter: IBrowserCompatibilityAdapter) {
    this.tracker = new DownloadTracker(adapter.storage?.local);
    this.queue = new DownloadQueue(this.tracker, adapter.storage?.local);
    this.events = new DownloadEventManager(adapter.downloads, this.tracker);
  }

  private get downloadsApi(): IBrowserDownloads | undefined {
    return this.adapter.downloads;
  }

  async init(): Promise<void> {
    if (this.initialized) return;
    await this.tracker.loadFromStorage();
    this.events.attachListeners();
    await this.queue.reconcileAfterRestart(this.downloadsApi);
    this.initialized = true;
  }

  dispose(): void {
    this.events.dispose();
    this.resources.cleanupAll();
    this.notificationListeners.clear();
    this.initialized = false;
  }

  onNotification(listener: (event: DownloadNotificationEvent) => void): () => void {
    this.notificationListeners.add(listener);
    return () => {
      this.notificationListeners.delete(listener);
    };
  }

  private emitNotification(event: DownloadNotificationEvent): void {
    for (const listener of this.notificationListeners) {
      try {
        listener(event);
      } catch {
        // Isolate notification subscriber errors
      }
    }
  }

  async hasDownloadsPermission(): Promise<boolean> {
    if (!this.downloadsApi) return false;
    try {
      const granted = await this.adapter.permissions.contains({ permissions: ['downloads'] });
      // In mock/test adapters where permissions.contains returns false despite downloadsApi stub, allow if extension runtime check or explicit
      if (granted) return true;
      // Preview / unit test fallback when isExtensionContext is false or chrome/browser downloads stub exists
      const info = this.adapter.getBrowserInfo();
      return Boolean(info.features.downloads && !this.adapter.isExtensionContext);
    } catch {
      return false;
    }
  }

  private mapDownloadError(
    err: unknown,
    fallbackCode:
      | 'DOWNLOAD_FAILED'
      | 'DOWNLOAD_CANCELLED'
      | 'DOWNLOAD_TIMEOUT'
      | 'PERMISSION_DENIED'
      | 'INVALID_URL'
      | 'UNSUPPORTED_URL_SCHEME' = 'DOWNLOAD_FAILED'
  ): ExecutionActionError {
    if (err instanceof ExecutionActionError) return err;
    if (err instanceof BrowserAdapterError) {
      if (err.code === 'PERMISSION_DENIED' || err.code === 'API_UNAVAILABLE') {
        return new ExecutionActionError(
          'PERMISSION_DENIED',
          `${err.message} Enable optional "downloads" permission in Settings → Permissions.`,
          false
        );
      }
      if (err.code === 'INVALID_URL') {
        return new ExecutionActionError('INVALID_URL', err.message, false);
      }
      return new ExecutionActionError(fallbackCode, err.message, false);
    }
    return new ExecutionActionError(
      fallbackCode,
      err instanceof Error ? err.message : 'Download operation failed.',
      false
    );
  }

  private assertNotAborted(signal?: AbortSignal): void {
    if (signal?.aborted) {
      throw new ExecutionActionError('EXECUTION_CANCELLED', 'Workflow execution was cancelled.');
    }
  }

  async ensureDownloadsAvailable(): Promise<IBrowserDownloads> {
    if (!this.downloadsApi) {
      throw new ExecutionActionError(
        'PERMISSION_DENIED',
        'Downloads API is unavailable. Install as a Chrome or Firefox extension and grant the optional "downloads" permission.'
      );
    }
    if (this.adapter.isExtensionContext) {
      const hasPerm = await this.adapter.permissions
        .contains({ permissions: ['downloads'] })
        .catch(() => false);
      if (!hasPerm) {
        throw new ExecutionActionError(
          'PERMISSION_DENIED',
          'Downloads permission has not been granted. Open Settings → Permissions to enable optional "downloads" access.'
        );
      }
    }
    return this.downloadsApi;
  }

  async startUrlDownload(
    options: StartUrlDownloadOptions,
    meta: DownloadExecutionMeta = {}
  ): Promise<QuickFlowDownload> {
    await this.init();
    this.assertNotAborted(meta.signal);

    const urlCheck = validateDownloadUrl(options.url, meta.baseUrl);
    if (!urlCheck.valid || !urlCheck.url) {
      throw new ExecutionActionError(
        urlCheck.errorCode || 'INVALID_URL',
        urlCheck.error || 'Invalid download URL.'
      );
    }

    const derivedName = deriveFilenameFromUrl(urlCheck.url, 'downloaded-file');
    const pathCheck = buildSafeDownloadRelativePath(options.filename, options.subfolder, derivedName);
    if (!pathCheck.valid || !pathCheck.relativePath || !pathCheck.filename) {
      throw new ExecutionActionError(
        'INVALID_FILENAME',
        pathCheck.error || 'Invalid download filename or subfolder.'
      );
    }

    const downloadsApi = await this.ensureDownloadsAvailable();
    const conflictAction = options.conflictAction || 'uniquify';
    const saveAs = Boolean(options.saveAs);

    const quickFlowId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();
    const record = this.tracker.register({
      id: quickFlowId,
      workflowId: meta.workflowId,
      workflowName: meta.workflowName,
      executionId: meta.executionId,
      nodeId: meta.nodeId,
      sourceType: 'url',
      url: urlCheck.url,
      filename: pathCheck.filename,
      relativePath: pathCheck.relativePath,
      subfolder: pathCheck.subfolder,
      conflictAction,
      saveAs,
      status: 'queued',
      paused: false,
      bytesReceived: 0,
      totalBytes: -1,
      startedAt: now,
      updatedAt: now,
      canRetry: true,
    });

    this.queue.emitSnapshot();

    await this.queue.enqueue(
      quickFlowId,
      async () => {
        this.assertNotAborted(meta.signal);
        this.tracker.updateFields(quickFlowId, { status: 'in_progress' });
        this.queue.emitSnapshot();

        try {
          const browserDownloadId = await downloadsApi.download({
            url: urlCheck.url!,
            filename: pathCheck.relativePath,
            conflictAction,
            saveAs,
          });
          const bound = this.tracker.bindBrowserId(quickFlowId, browserDownloadId);
          this.emitNotification({
            kind: 'started',
            title: 'Download Started',
            message: `Downloading ${pathCheck.filename}`,
            download: bound || record,
          });

          // Pull initial state in case download resolved immediately
          try {
            const initialItem = await downloadsApi.get(browserDownloadId);
            if (initialItem) {
              this.tracker.updateFromBrowserItem(initialItem);
            }
          } catch {
            // Rely on events or waitForDownload polling
          }
        } catch (err) {
          const mapped = this.mapDownloadError(err, 'DOWNLOAD_FAILED');
          const failed = this.tracker.updateFields(quickFlowId, {
            status: 'failed',
            error: mapped.message,
            errorCode: mapped.code,
            completedAt: Date.now(),
            canRetry: true,
          });
          this.emitNotification({
            kind: 'failed',
            title: 'Download Failed',
            message: `${pathCheck.filename}: ${mapped.message}`,
            download: failed,
          });
          this.queue.emitSnapshot();
          throw mapped;
        }
      },
      () => {
        this.tracker.updateFields(quickFlowId, {
          status: 'cancelled',
          errorCode: 'DOWNLOAD_CANCELLED',
          error: 'Download cancelled while queued.',
          completedAt: Date.now(),
          canRetry: true,
        });
        this.queue.emitSnapshot();
      }
    );

    const latest = this.tracker.getById(quickFlowId)!;
    if (latest.status === 'cancelled') {
      throw new ExecutionActionError('DOWNLOAD_CANCELLED', 'Download was cancelled before completion.');
    }

    if (options.waitForCompletion) {
      return await this.waitForDownload(
        quickFlowId,
        options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
        meta.signal
      );
    }

    return latest;
  }

  async startGeneratedFileDownload(
    options: StartGeneratedFileDownloadOptions,
    meta: DownloadExecutionMeta = {}
  ): Promise<QuickFlowDownload> {
    await this.init();
    this.assertNotAborted(meta.signal);

    const normalized = normalizeGeneratedContentForDownload({
      generatedFile: options.generatedFile,
      content: options.content,
      format: options.format,
      mimeType: options.mimeType,
      filename: options.filename,
      includeBom: options.includeBom,
    });

    if (!normalized.content && options.generatedFile === undefined && options.content === undefined) {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        'No generated file object or text content provided to Download Generated File.'
      );
    }

    const sizeCheck = validateDownloadByteSize(normalized.byteLength);
    if (!sizeCheck.valid) {
      throw new ExecutionActionError(
        'FILE_SIZE_LIMIT_EXCEEDED',
        sizeCheck.error || 'Generated file exceeds maximum allowed size.'
      );
    }

    const pathCheck = buildSafeDownloadRelativePath(
      normalized.filename,
      options.subfolder,
      `quickflow-export.${normalized.format}`
    );
    if (!pathCheck.valid || !pathCheck.relativePath || !pathCheck.filename) {
      throw new ExecutionActionError(
        'INVALID_FILENAME',
        pathCheck.error || 'Invalid generated download filename or subfolder.'
      );
    }

    const downloadsApi = await this.ensureDownloadsAvailable();
    const resource = this.resources.createGeneratedFileResource({
      content: normalized.content,
      mimeType: normalized.mimeType,
      filename: pathCheck.filename,
    });

    const conflictAction = options.conflictAction || 'uniquify';
    const saveAs = Boolean(options.saveAs);
    const quickFlowId = `dl_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const now = Date.now();

    const record = this.tracker.register({
      id: quickFlowId,
      workflowId: meta.workflowId,
      workflowName: meta.workflowName,
      executionId: meta.executionId,
      nodeId: meta.nodeId,
      sourceType: 'generated_file',
      url: resource.isBlobUrl ? resource.url : `data:${normalized.mimeType}`,
      filename: pathCheck.filename,
      relativePath: pathCheck.relativePath,
      subfolder: pathCheck.subfolder,
      mimeType: normalized.mimeType,
      format: normalized.format,
      conflictAction,
      saveAs,
      status: 'queued',
      paused: false,
      bytesReceived: 0,
      totalBytes: normalized.byteLength,
      startedAt: now,
      updatedAt: now,
      canRetry: false,
      resourceId: resource.id,
      sourceDataSummary: `generated:${normalized.format} (${normalized.byteLength} bytes)`,
    });

    try {
      await this.queue.enqueue(
        quickFlowId,
        async () => {
          this.assertNotAborted(meta.signal);
          this.tracker.updateFields(quickFlowId, { status: 'in_progress' });
          this.queue.emitSnapshot();

          try {
            const browserDownloadId = await downloadsApi.download({
              url: resource.url,
              filename: pathCheck.relativePath,
              conflictAction,
              saveAs,
            });
            const bound = this.tracker.bindBrowserId(quickFlowId, browserDownloadId);
            this.emitNotification({
              kind: 'started',
              title: 'Export Download Started',
              message: `Downloading ${pathCheck.filename}`,
              download: bound || record,
            });

            try {
              const initialItem = await downloadsApi.get(browserDownloadId);
              if (initialItem) {
                const updated = this.tracker.updateFromBrowserItem(initialItem);
                if (
                  updated &&
                  (updated.status === 'completed' ||
                    updated.status === 'failed' ||
                    updated.status === 'cancelled')
                ) {
                  this.resources.scheduleRevoke(resource.id, 1500);
                }
              }
            } catch {
              // Rely on events / waitForDownload
            }
          } catch (err) {
            this.resources.revokeResource(resource.id);
            const mapped = this.mapDownloadError(err, 'DOWNLOAD_FAILED');
            const failed = this.tracker.updateFields(quickFlowId, {
              status: 'failed',
              error: mapped.message,
              errorCode: mapped.code,
              completedAt: Date.now(),
            });
            this.emitNotification({
              kind: 'failed',
              title: 'Export Download Failed',
              message: `${pathCheck.filename}: ${mapped.message}`,
              download: failed,
            });
            this.queue.emitSnapshot();
            throw mapped;
          }
        },
        () => {
          this.resources.revokeResource(resource.id);
          this.tracker.updateFields(quickFlowId, {
            status: 'cancelled',
            errorCode: 'DOWNLOAD_CANCELLED',
            error: 'Generated download cancelled while queued.',
            completedAt: Date.now(),
          });
          this.queue.emitSnapshot();
        }
      );

      const current = this.tracker.getById(quickFlowId)!;
      if (current.status === 'cancelled') {
        throw new ExecutionActionError('DOWNLOAD_CANCELLED', 'Download was cancelled before completion.');
      }

      if (options.waitForCompletion !== false) {
        const finalRecord = await this.waitForDownload(
          quickFlowId,
          options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
          meta.signal
        );
        this.resources.scheduleRevoke(resource.id, 1500);
        return finalRecord;
      }

      // Schedule delayed cleanup so generated download retains Blob URL until browser finishes reading
      const unsubCleanup = this.tracker.subscribe((updated) => {
        if (updated.id !== quickFlowId) return;
        if (
          updated.status === 'completed' ||
          updated.status === 'failed' ||
          updated.status === 'cancelled'
        ) {
          this.resources.scheduleRevoke(resource.id, 1500);
          unsubCleanup();
        }
      });
      this.resources.scheduleRevoke(resource.id, 120000);
      return current;
    } catch (err) {
      this.resources.revokeResource(resource.id);
      throw err;
    }
  }

  async waitForDownload(
    downloadIdOrQuickFlowId: string | number,
    timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS,
    signal?: AbortSignal
  ): Promise<QuickFlowDownload> {
    await this.init();
    this.assertNotAborted(signal);

    let current = this.tracker.findByAnyId(downloadIdOrQuickFlowId);

    // If not tracked yet and numeric browser ID passed, hydrate from browser downloads API
    if (!current && typeof downloadIdOrQuickFlowId === 'number' && this.downloadsApi) {
      const item = await this.downloadsApi.get(downloadIdOrQuickFlowId);
      if (item) {
        current = this.tracker.register({
          id: `dl_ext_${item.id}`,
          browserDownloadId: item.id,
          sourceType: 'url',
          url: item.url,
          finalUrl: item.finalUrl,
          filename: item.filename || `download-${item.id}`,
          relativePath: item.filename || `download-${item.id}`,
          mimeType: item.mime,
          conflictAction: 'uniquify',
          saveAs: false,
          status:
            item.state === 'completed'
              ? 'completed'
              : item.state === 'cancelled'
              ? 'cancelled'
              : item.state === 'interrupted'
              ? 'failed'
              : 'in_progress',
          rawState: item.rawState,
          paused: item.paused,
          bytesReceived: item.bytesReceived,
          totalBytes: item.totalBytes,
          startedAt: Date.now(),
          updatedAt: Date.now(),
          error: item.error,
        });
      }
    }

    if (!current) {
      throw new ExecutionActionError(
        'DOWNLOAD_FAILED',
        `Download "${String(downloadIdOrQuickFlowId)}" could not be found.`
      );
    }

    const finalizeIfTerminal = (rec: QuickFlowDownload): QuickFlowDownload | null => {
      if (rec.status === 'completed') {
        if (rec.resourceId) this.resources.scheduleRevoke(rec.resourceId, 1500);
        this.emitNotification({
          kind: 'completed',
          title: 'Download Completed',
          message: `${rec.filename} downloaded successfully.`,
          download: rec,
        });
        this.queue.emitSnapshot();
        return rec;
      }
      if (rec.status === 'cancelled') {
        if (rec.resourceId) this.resources.revokeResource(rec.resourceId);
        this.queue.emitSnapshot();
        throw new ExecutionActionError(
          'DOWNLOAD_CANCELLED',
          rec.error || `Download "${rec.filename}" was cancelled.`
        );
      }
      if (rec.status === 'failed') {
        if (rec.resourceId) this.resources.revokeResource(rec.resourceId);
        this.emitNotification({
          kind: 'failed',
          title: 'Download Failed',
          message: `${rec.filename}: ${rec.error || 'Download interrupted'}`,
          download: rec,
        });
        this.queue.emitSnapshot();
        throw new ExecutionActionError(
          'DOWNLOAD_INTERRUPTED',
          rec.error || `Download "${rec.filename}" failed or was interrupted.`
        );
      }
      return null;
    };

    const immediate = finalizeIfTerminal(current);
    if (immediate) return immediate;

    return await new Promise<QuickFlowDownload>((resolve, reject) => {
      let settled = false;
      let timeoutTimer: ReturnType<typeof setTimeout> | null = null;
      let pollTimer: ReturnType<typeof setInterval> | null = null;
      let unsubTracker = () => {};

      const cleanup = () => {
        if (timeoutTimer) clearTimeout(timeoutTimer);
        if (pollTimer) clearInterval(pollTimer);
        unsubTracker();
        signal?.removeEventListener('abort', onAbort);
      };

      const checkRecord = (rec: QuickFlowDownload) => {
        if (settled) return;
        try {
          const done = finalizeIfTerminal(rec);
          if (done) {
            settled = true;
            cleanup();
            resolve(done);
          }
        } catch (err) {
          settled = true;
          cleanup();
          reject(err);
        }
      };

      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        if (current && typeof current.browserDownloadId === 'number' && this.downloadsApi) {
          void this.cancelDownload(current.id).catch(() => {});
        }
        reject(new ExecutionActionError('EXECUTION_CANCELLED', 'Workflow cancelled while waiting for download.'));
      };

      signal?.addEventListener('abort', onAbort, { once: true });

      unsubTracker = this.tracker.subscribe((updated) => {
        if (updated.id === current!.id) {
          checkRecord(updated);
        }
      });

      // Fallback status check in case runtime does not emit onChanged deltas reliably
      if (this.downloadsApi && typeof current!.browserDownloadId === 'number') {
        const bId = current!.browserDownloadId;
        pollTimer = setInterval(() => {
          void this.downloadsApi!
            .get(bId)
            .then((item) => {
              if (!item || settled) return;
              const updated = this.tracker.updateFromBrowserItem(item);
              if (updated) checkRecord(updated);
            })
            .catch(() => {});
        }, POLL_FALLBACK_INTERVAL_MS);
      }

      if (timeoutMs > 0) {
        timeoutTimer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          const timedOut = this.tracker.updateFields(current!.id, {
            status: 'failed',
            errorCode: 'DOWNLOAD_TIMEOUT',
            error: `Timed out waiting for download "${current!.filename}" after ${timeoutMs}ms.`,
            canRetry: current!.sourceType === 'url',
          });
          if (timedOut?.resourceId) this.resources.revokeResource(timedOut.resourceId);
          this.queue.emitSnapshot();
          reject(
            new ExecutionActionError(
              'DOWNLOAD_TIMEOUT',
              `Timed out waiting for download "${current!.filename}" after ${timeoutMs}ms.`
            )
          );
        }, timeoutMs);
      }
    });
  }

  async downloadMultipleFiles(
    options: DownloadMultipleFilesOptions,
    meta: DownloadExecutionMeta = {}
  ): Promise<DownloadMultipleFilesResult> {
    await this.init();
    this.assertNotAborted(meta.signal);

    const failurePolicy = options.failurePolicy || 'continue';
    const maxConcurrency = Math.max(1, Math.min(5, Math.floor(options.maxConcurrency || 2)));
    const prevConcurrency = this.queue.getMaxConcurrency();
    this.queue.setMaxConcurrency(maxConcurrency);

    const seenUrls = new Set<string>();
    const normalizedItems: Array<{ url: string; filename?: string; subfolder?: string }> = [];
    for (const item of options.items || []) {
      const urlStr = String(item?.url || '').trim();
      if (!urlStr) continue;
      if (options.deduplicateUrls !== false) {
        if (seenUrls.has(urlStr)) continue;
        seenUrls.add(urlStr);
      }
      normalizedItems.push({
        url: urlStr,
        filename: item.filename,
        subfolder: item.subfolder || options.subfolder,
      });
    }

    const results: QuickFlowDownload[] = [];
    const completedDownloads: QuickFlowDownload[] = [];
    const failedDownloads: DownloadMultipleFilesResult['failedDownloads'] = [];
    let cancelledCount = 0;
    let stopRequested = false;

    try {
      const workers = normalizedItems.map(async (item) => {
        if (stopRequested || meta.signal?.aborted) return;

        try {
          const startedOrDone = await this.startUrlDownload(
            {
              url: item.url,
              filename: item.filename,
              subfolder: item.subfolder,
              conflictAction: options.conflictAction || 'uniquify',
              waitForCompletion: options.waitForAll !== false,
              timeoutMs: options.timeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
            },
            meta
          );
          results.push(startedOrDone);
          if (startedOrDone.status === 'completed' || (options.waitForAll === false && startedOrDone.status === 'in_progress')) {
            completedDownloads.push(startedOrDone);
          }
        } catch (err) {
          const code = err instanceof ExecutionActionError ? err.code : 'DOWNLOAD_FAILED';
          const message = err instanceof Error ? err.message : String(err);
          if (code === 'EXECUTION_CANCELLED' || code === 'DOWNLOAD_CANCELLED') {
            cancelledCount += 1;
          }
          failedDownloads.push({
            url: item.url,
            filename: item.filename || deriveFilenameFromUrl(item.url),
            error: message,
            errorCode: code,
          });
          if (failurePolicy === 'stop') {
            stopRequested = true;
          } else if (failurePolicy === 'fail_workflow') {
            stopRequested = true;
            throw err;
          }
        }
      });

      await Promise.all(workers);

      this.emitNotification({
        kind: 'batch_summary',
        title: 'Batch Downloads Finished',
        message: `${completedDownloads.length} of ${normalizedItems.length} files downloaded (${failedDownloads.length} failed).`,
        summary: {
          total: normalizedItems.length,
          completed: completedDownloads.length,
          failed: failedDownloads.length,
        },
      });

      return {
        total: normalizedItems.length,
        completedCount: completedDownloads.length,
        failedCount: failedDownloads.length,
        cancelledCount,
        results,
        completedDownloads,
        failedDownloads,
      };
    } finally {
      this.queue.setMaxConcurrency(prevConcurrency);
    }
  }

  async cancelDownload(downloadIdOrQuickFlowId: string | number): Promise<{
    cancelled: boolean;
    download?: QuickFlowDownload;
  }> {
    await this.init();
    const record = this.tracker.findByAnyId(downloadIdOrQuickFlowId);

    if (record && record.status === 'queued') {
      const removed = this.queue.cancelQueued(record.id);
      if (record.resourceId) this.resources.revokeResource(record.resourceId);
      const updated = this.tracker.updateFields(record.id, {
        status: 'cancelled',
        errorCode: 'DOWNLOAD_CANCELLED',
        error: 'Download cancelled before starting.',
        completedAt: Date.now(),
        canRetry: record.sourceType === 'url',
      });
      this.queue.emitSnapshot();
      return { cancelled: removed, download: updated };
    }

    const browserId =
      typeof downloadIdOrQuickFlowId === 'number'
        ? downloadIdOrQuickFlowId
        : record?.browserDownloadId;

    if (typeof browserId !== 'number') {
      throw new ExecutionActionError(
        'DOWNLOAD_FAILED',
        `No active browser download ID found for "${String(downloadIdOrQuickFlowId)}".`
      );
    }

    const downloadsApi = await this.ensureDownloadsAvailable();
    try {
      await downloadsApi.cancel(browserId);
    } catch (err) {
      throw this.mapDownloadError(err, 'DOWNLOAD_CANCELLED');
    }

    if (record?.resourceId) {
      this.resources.revokeResource(record.resourceId);
    }

    const updated = record
      ? this.tracker.updateFields(record.id, {
          status: 'cancelled',
          rawState: 'interrupted',
          errorCode: 'DOWNLOAD_CANCELLED',
          error: 'USER_CANCELED',
          completedAt: Date.now(),
          canRetry: record.sourceType === 'url',
        })
      : undefined;

    this.queue.emitSnapshot();
    return { cancelled: true, download: updated };
  }

  async retryDownload(quickFlowDownloadId: string): Promise<QuickFlowDownload> {
    await this.init();
    const record = this.tracker.getById(quickFlowDownloadId);
    if (!record) {
      throw new ExecutionActionError('DOWNLOAD_FAILED', `Download record "${quickFlowDownloadId}" not found.`);
    }
    if (record.status !== 'failed' && record.status !== 'cancelled') {
      throw new ExecutionActionError(
        'DOWNLOAD_FAILED',
        'Only failed or cancelled downloads can be safely retried.'
      );
    }
    if (record.sourceType !== 'url') {
      throw new ExecutionActionError(
        'DOWNLOAD_FAILED',
        'Generated file content was released after the run finished. Re-run the workflow to re-generate and download.'
      );
    }

    return await this.startUrlDownload(
      {
        url: record.url,
        filename: record.filename,
        subfolder: record.subfolder,
        conflictAction: record.conflictAction,
        saveAs: record.saveAs,
        waitForCompletion: false,
      },
      {
        workflowId: record.workflowId,
        workflowName: record.workflowName,
        executionId: record.executionId,
        nodeId: record.nodeId,
      }
    );
  }

  async getDownloadInfo(
    downloadIdOrQuickFlowId: string | number
  ): Promise<QuickFlowDownload | NormalizedDownloadItem | null> {
    await this.init();
    const record = this.tracker.findByAnyId(downloadIdOrQuickFlowId);

    const browserId =
      typeof downloadIdOrQuickFlowId === 'number'
        ? downloadIdOrQuickFlowId
        : record?.browserDownloadId;

    if (typeof browserId === 'number' && this.downloadsApi) {
      try {
        const live = await this.downloadsApi.get(browserId);
        if (live && record) {
          return this.tracker.updateFromBrowserItem(live) ?? record;
        }
        if (live) return live;
      } catch {
        // Fall back to tracked metadata
      }
    }

    return record ?? null;
  }

  /**
   * Privacy-preserving listing: defaults strictly to QuickFlow-initiated downloads.
   * Only queries browser-wide download history when includeBrowserHistory === true.
   */
  async listRecentDownloads(options: {
    limit?: number;
    state?: 'all' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
    workflowId?: string;
    includeBrowserHistory?: boolean;
  } = {}): Promise<QuickFlowDownload[]> {
    await this.init();
    const limit = Math.max(1, Math.min(200, Math.floor(options.limit || 25)));
    const qfItems = this.tracker.listAll({
      status: options.state || 'all',
      workflowId: options.workflowId,
      limit,
    });

    if (!options.includeBrowserHistory) {
      return qfItems;
    }

    const downloadsApi = await this.ensureDownloadsAvailable();
    const browserQuery: DownloadQuery = {
      limit,
      orderBy: ['-startTime'],
    };
    if (options.state === 'in_progress') browserQuery.state = 'in_progress';
    else if (options.state === 'completed') browserQuery.state = 'complete';
    else if (options.state === 'failed' || options.state === 'cancelled') {
      browserQuery.state = 'interrupted';
    }

    const browserItems = await downloadsApi.search(browserQuery);
    const byBrowserId = new Map<number, QuickFlowDownload>();
    for (const qf of qfItems) {
      if (typeof qf.browserDownloadId === 'number') {
        byBrowserId.set(qf.browserDownloadId, qf);
      }
    }

    const merged: QuickFlowDownload[] = [...qfItems];
    for (const item of browserItems) {
      if (byBrowserId.has(item.id)) continue;
      merged.push({
        id: `browser_${item.id}`,
        browserDownloadId: item.id,
        sourceType: 'url',
        url: item.url,
        finalUrl: item.finalUrl,
        filename: item.filename || `download-${item.id}`,
        relativePath: item.filename || `download-${item.id}`,
        mimeType: item.mime,
        conflictAction: 'uniquify',
        saveAs: false,
        status:
          item.state === 'completed'
            ? 'completed'
            : item.state === 'cancelled'
            ? 'cancelled'
            : item.state === 'interrupted'
            ? 'failed'
            : 'in_progress',
        rawState: item.rawState,
        paused: item.paused,
        bytesReceived: item.bytesReceived,
        totalBytes: item.totalBytes,
        startedAt: Date.parse(item.startTime) || Date.now(),
        updatedAt: Date.now(),
        error: item.error,
        exists: item.exists,
      });
    }

    return merged.slice(0, limit);
  }

  /**
   * Removes download history records ONLY (never calls removeFile / never deletes disk files).
   */
  async deleteDownloadHistory(options: {
    downloadId?: string | number;
    olderThanHours?: number;
    status?: 'completed' | 'failed' | 'cancelled';
    eraseBrowserHistory?: boolean;
  } = {}): Promise<{ removedQuickFlowCount: number; erasedBrowserIds: number[] }> {
    await this.init();
    const olderThanMs =
      typeof options.olderThanHours === 'number' && options.olderThanHours > 0
        ? options.olderThanHours * 3600 * 1000
        : undefined;

    let removedQuickFlowCount = 0;
    const erasedBrowserIds: number[] = [];

    if (options.downloadId !== undefined && options.downloadId !== '') {
      const target = this.tracker.findByAnyId(options.downloadId);
      if (target) {
        removedQuickFlowCount = this.tracker.deleteRecords({ id: target.id });
        if (options.eraseBrowserHistory && typeof target.browserDownloadId === 'number' && this.downloadsApi) {
          const erased = await this.downloadsApi.erase({ id: target.browserDownloadId });
          erasedBrowserIds.push(...erased);
        }
      } else if (options.eraseBrowserHistory && typeof options.downloadId === 'number' && this.downloadsApi) {
        const erased = await this.downloadsApi.erase({ id: options.downloadId });
        erasedBrowserIds.push(...erased);
      }
    } else if (!options.status && olderThanMs === undefined) {
      removedQuickFlowCount = this.tracker.clearCompletedOrAllHistory(true);
    } else {
      removedQuickFlowCount = this.tracker.deleteRecords({
        status: options.status,
        olderThanMs,
      });
    }

    this.queue.emitSnapshot();
    return { removedQuickFlowCount, erasedBrowserIds };
  }

  getAdapterCapabilities(): DownloadAdapterCapabilities {
    if (this.downloadsApi?.getCapabilities) {
      return this.downloadsApi.getCapabilities();
    }
    return {
      show: typeof this.downloadsApi?.show === 'function',
      showDefaultFolder: typeof this.downloadsApi?.showDefaultFolder === 'function',
      open: typeof this.downloadsApi?.open === 'function',
      removeFile: typeof this.downloadsApi?.removeFile === 'function',
      erase: typeof this.downloadsApi?.erase === 'function',
      renameCompletedFile: false,
      platformNote:
        'Chrome and Firefox MV3 do not support renaming completed files via downloads API.',
    };
  }

  private async resolveBrowserDownloadRecord(downloadIdOrQuickFlowId: string | number): Promise<{
    record?: QuickFlowDownload;
    browserDownloadId?: number;
  }> {
    await this.init();
    const record = this.tracker.findByAnyId(downloadIdOrQuickFlowId);
    const numericId =
      typeof downloadIdOrQuickFlowId === 'number'
        ? downloadIdOrQuickFlowId
        : typeof downloadIdOrQuickFlowId === 'string' && /^\d+$/.test(downloadIdOrQuickFlowId.trim())
        ? Number(downloadIdOrQuickFlowId.trim())
        : undefined;
    const browserDownloadId = record?.browserDownloadId ?? numericId;
    return { record, browserDownloadId };
  }

  async showDownloadLocation(downloadIdOrQuickFlowId?: string | number): Promise<{
    shown: boolean;
    defaultFolder: boolean;
    browserDownloadId?: number;
  }> {
    const downloadsApi = await this.ensureDownloadsAvailable();
    if (downloadIdOrQuickFlowId === undefined || downloadIdOrQuickFlowId === '') {
      if (typeof downloadsApi.showDefaultFolder !== 'function') {
        throw new ExecutionActionError(
          'UNSUPPORTED_OPERATION',
          'Browser does not support opening the default downloads folder from this extension.'
        );
      }
      try {
        await downloadsApi.showDefaultFolder();
        return { shown: true, defaultFolder: true };
      } catch (err) {
        throw this.mapDownloadError(err, 'DOWNLOAD_FAILED');
      }
    }

    const { browserDownloadId } = await this.resolveBrowserDownloadRecord(downloadIdOrQuickFlowId);
    if (typeof browserDownloadId !== 'number') {
      if (typeof downloadsApi.showDefaultFolder === 'function') {
        try {
          await downloadsApi.showDefaultFolder();
          return { shown: true, defaultFolder: true };
        } catch (err) {
          throw this.mapDownloadError(err, 'DOWNLOAD_FAILED');
        }
      }
      throw new ExecutionActionError(
        'NOT_FOUND',
        `Download "${String(downloadIdOrQuickFlowId)}" has no browser download ID to locate.`
      );
    }

    if (typeof downloadsApi.show !== 'function') {
      throw new ExecutionActionError(
        'UNSUPPORTED_OPERATION',
        'downloads.show is unavailable on this browser adapter.'
      );
    }

    try {
      await downloadsApi.show(browserDownloadId);
      return { shown: true, defaultFolder: false, browserDownloadId };
    } catch (err) {
      throw this.mapDownloadError(err, 'DOWNLOAD_FAILED');
    }
  }

  async openDownloadItem(downloadIdOrQuickFlowId: string | number): Promise<{
    opened: boolean;
    browserDownloadId: number;
  }> {
    const downloadsApi = await this.ensureDownloadsAvailable();
    if (typeof downloadsApi.open !== 'function') {
      throw new ExecutionActionError(
        'UNSUPPORTED_OPERATION',
        'downloads.open is unavailable on this browser adapter.'
      );
    }

    const { record, browserDownloadId } = await this.resolveBrowserDownloadRecord(downloadIdOrQuickFlowId);
    if (typeof browserDownloadId !== 'number') {
      throw new ExecutionActionError(
        'NOT_FOUND',
        `Download "${String(downloadIdOrQuickFlowId)}" has no associated browser download ID.`
      );
    }

    if (record && record.status !== 'completed') {
      throw new ExecutionActionError(
        'UNSUPPORTED_OPERATION',
        `Only completed downloads can be opened (current status: ${record.status}).`
      );
    }

    if (record?.exists === false) {
      throw new ExecutionActionError(
        'NOT_FOUND',
        `Downloaded file "${record.filename}" no longer exists on disk.`
      );
    }

    try {
      await downloadsApi.open(browserDownloadId);
      return { opened: true, browserDownloadId };
    } catch (err) {
      if (err instanceof BrowserAdapterError && err.code === 'API_UNAVAILABLE') {
        throw new ExecutionActionError('UNSUPPORTED_OPERATION', err.message, false);
      }
      throw this.mapDownloadError(err, 'DOWNLOAD_FAILED');
    }
  }

  async removeDownloadedFile(downloadIdOrQuickFlowId: string | number): Promise<{
    removed: boolean;
    browserDownloadId: number;
    quickFlowId?: string;
    filename?: string;
  }> {
    const downloadsApi = await this.ensureDownloadsAvailable();
    if (typeof downloadsApi.removeFile !== 'function') {
      throw new ExecutionActionError(
        'UNSUPPORTED_OPERATION',
        'downloads.removeFile is not supported by this browser adapter.'
      );
    }

    const { record, browserDownloadId } = await this.resolveBrowserDownloadRecord(downloadIdOrQuickFlowId);
    if (typeof browserDownloadId !== 'number') {
      throw new ExecutionActionError(
        'NOT_FOUND',
        `Cannot remove file for "${String(downloadIdOrQuickFlowId)}": no browser download ID is associated with this record.`
      );
    }

    // Verify completed status from record or live browser item
    let item = record;
    if (!item) {
      const live = await downloadsApi.get(browserDownloadId).catch(() => null);
      if (live) {
        if (live.state !== 'completed') {
          throw new ExecutionActionError(
            'UNSUPPORTED_OPERATION',
            `Cannot remove incomplete download #${browserDownloadId} (state: ${live.state}). Only completed downloads can be removed from disk.`
          );
        }
        if (live.exists === false) {
          throw new ExecutionActionError(
            'NOT_FOUND',
            `Downloaded file #${browserDownloadId} is already missing from disk.`
          );
        }
      }
    } else {
      if (item.status !== 'completed') {
        throw new ExecutionActionError(
          'UNSUPPORTED_OPERATION',
          `Cannot remove "${item.filename}" because its status is "${item.status}". Only completed downloads can be removed from disk.`
        );
      }
      if (item.exists === false) {
        throw new ExecutionActionError(
          'NOT_FOUND',
          `Downloaded file "${item.filename}" has already been removed or moved.`
        );
      }
    }

    try {
      await downloadsApi.removeFile(browserDownloadId);
      if (record) {
        this.tracker.updateFields(record.id, { exists: false });
      }
      this.queue.emitSnapshot();
      return {
        removed: true,
        browserDownloadId,
        quickFlowId: record?.id,
        filename: record?.filename,
      };
    } catch (err) {
      if (err instanceof BrowserAdapterError && err.code === 'API_UNAVAILABLE') {
        throw new ExecutionActionError('UNSUPPORTED_OPERATION', err.message, false);
      }
      throw this.mapDownloadError(err, 'DOWNLOAD_FAILED');
    }
  }

  getQueueSnapshot(): DownloadQueueSnapshot {
    return this.queue.getSnapshot();
  }
}
