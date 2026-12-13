import { IBrowserCompatibilityAdapter, DownloadAdapterCapabilities } from '../../core/browser/types';
import { ExecutionActionError } from '../../core/execution/ContentScriptBridge';
import { DownloadManager } from '../../services/downloads/DownloadManager';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import { DownloadCleanupService } from './DownloadCleanupService';
import { DownloadHistoryService } from './DownloadHistoryService';
import { DownloadOrganizationService } from './DownloadOrganizationService';
import { DownloadSearchService } from './DownloadSearchService';
import { FileConflictResolver } from './FileConflictResolver';
import {
  BatchManageOperation,
  BatchManageResult,
  DownloadCategoryDefinition,
  DownloadCleanupCriteria,
  DownloadCleanupResult,
  DownloadSearchQuery,
  DownloadStatisticsResult,
  EnrichedDownloadRecord,
  FileConflictCheckResult,
  FileConflictStrategy,
  FileOperationConfirmationRequest,
  FileOperationConfirmationResponse,
  GenerateFilenameOptions,
  GeneratedFilenameResult,
  QuickFlowFileMetadata,
  RenameDownloadOptions,
  RenameDownloadResult,
} from './FileManagementTypes';
import { FileNamingService } from './FileNamingService';
import { FileOperationValidator } from './FileOperationValidator';

interface PendingConfirmWaiter {
  request: FileOperationConfirmationRequest;
  resolve: (confirmed: boolean) => void;
  reject: (err: unknown) => void;
}

/**
 * Shared confirmation bus connecting background/engine FileManagementService instances
 * to an interactive UI modal (<FileOperationConfirmModal />) when attached.
 */
class FileOperationConfirmationBus {
  private readonly listeners = new Set<
    (request: FileOperationConfirmationRequest | null) => void
  >();
  private activeWaiter: PendingConfirmWaiter | null = null;

  hasListeners(): boolean {
    return this.listeners.size > 0;
  }

  subscribe(
    listener: (request: FileOperationConfirmationRequest | null) => void
  ): () => void {
    this.listeners.add(listener);
    listener(this.activeWaiter?.request ?? null);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(request: FileOperationConfirmationRequest | null): void {
    for (const listener of this.listeners) {
      try {
        listener(request);
      } catch {
        // Isolate subscriber failures
      }
    }
  }

  requestConfirmation(
    request: Omit<FileOperationConfirmationRequest, 'requestId' | 'createdAt'>,
    signal?: AbortSignal
  ): Promise<boolean> {
    if (signal?.aborted) {
      return Promise.reject(
        new ExecutionActionError('EXECUTION_CANCELLED', 'Workflow execution was cancelled.')
      );
    }

    if (this.listeners.size === 0) {
      return Promise.reject(
        new ExecutionActionError(
          'CONFIRMATION_REQUIRED',
          `${request.title}: Interactive user confirmation is required before proceeding.`
        )
      );
    }

    const fullRequest: FileOperationConfirmationRequest = {
      ...request,
      requestId: `confirm_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      createdAt: Date.now(),
    };

    return new Promise<boolean>((resolve, reject) => {
      const onAbort = () => {
        if (this.activeWaiter?.request.requestId === fullRequest.requestId) {
          this.activeWaiter = null;
          this.emit(null);
        }
        reject(new ExecutionActionError('EXECUTION_CANCELLED', 'Operation cancelled while awaiting confirmation.'));
      };
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      this.activeWaiter = {
        request: fullRequest,
        resolve: (confirmed) => {
          if (signal) signal.removeEventListener('abort', onAbort);
          resolve(confirmed);
        },
        reject: (err) => {
          if (signal) signal.removeEventListener('abort', onAbort);
          reject(err);
        },
      };
      this.emit(fullRequest);
    });
  }

  submitResponse(response: FileOperationConfirmationResponse): void {
    const active = this.activeWaiter;
    if (!active || active.request.requestId !== response.requestId) return;
    this.activeWaiter = null;
    this.emit(null);
    active.resolve(Boolean(response.confirmed));
  }

  cancelActive(): void {
    const active = this.activeWaiter;
    if (!active) return;
    this.activeWaiter = null;
    this.emit(null);
    active.resolve(false);
  }
}

export const sharedFileConfirmationBus = new FileOperationConfirmationBus();

export class FileManagementService {
  public readonly naming = new FileNamingService();
  public readonly conflicts = new FileConflictResolver();
  public readonly validator = new FileOperationValidator();
  public readonly organization: DownloadOrganizationService;
  public readonly searchService: DownloadSearchService;
  public readonly historyService: DownloadHistoryService;
  public readonly cleanupService: DownloadCleanupService;

  constructor(
    public readonly downloadManager: DownloadManager,
    private readonly adapter?: IBrowserCompatibilityAdapter
  ) {
    this.organization = new DownloadOrganizationService(adapter?.storage?.local);
    this.searchService = new DownloadSearchService(this.validator);
    this.historyService = new DownloadHistoryService(this.downloadManager, this.organization);
    this.cleanupService = new DownloadCleanupService(this.downloadManager, this.organization);
  }

  getCapabilities(): DownloadAdapterCapabilities {
    return this.downloadManager.getAdapterCapabilities();
  }

  subscribeConfirmationRequests(
    listener: (request: FileOperationConfirmationRequest | null) => void
  ): () => void {
    return sharedFileConfirmationBus.subscribe(listener);
  }

  submitConfirmationResponse(response: FileOperationConfirmationResponse): void {
    sharedFileConfirmationBus.submitResponse(response);
  }

  async ensureConfirmed(options: {
    confirmed?: boolean;
    requireConfirmation?: boolean;
    operation: FileOperationConfirmationRequest['operation'];
    title: string;
    description: string;
    affectedFiles: FileOperationConfirmationRequest['affectedFiles'];
    deletesFilesFromDisk: boolean;
    deletesHistoryRecords: boolean;
    signal?: AbortSignal;
  }): Promise<void> {
    if (options.signal?.aborted) {
      throw new ExecutionActionError('EXECUTION_CANCELLED', 'Workflow execution was cancelled.');
    }
    if (options.confirmed === true) return;
    if (options.requireConfirmation === false && !options.deletesFilesFromDisk) {
      return;
    }

    const accepted = await sharedFileConfirmationBus.requestConfirmation(
      {
        operation: options.operation,
        title: options.title,
        description: options.description,
        affectedFiles: options.affectedFiles,
        deletesFilesFromDisk: options.deletesFilesFromDisk,
        deletesHistoryRecords: options.deletesHistoryRecords,
      },
      options.signal
    );

    if (!accepted) {
      throw new ExecutionActionError(
        'CONFIRMATION_CANCELLED',
        `${options.title} was cancelled by the user.`
      );
    }
  }

  generateFilename(options: GenerateFilenameOptions): GeneratedFilenameResult {
    return this.naming.generateFilename(options);
  }

  async resolveFilenameConflict(options: {
    filename: string;
    subfolder?: string;
    strategy: FileConflictStrategy;
    reservedNames?: Set<string>;
  }): Promise<FileConflictCheckResult> {
    await this.downloadManager.init();
    const existing = this.downloadManager.tracker.listAll({ limit: 500 });
    return this.conflicts.resolve({
      filename: options.filename,
      subfolder: options.subfolder,
      strategy: options.strategy,
      existingDownloads: existing,
      reservedNames: options.reservedNames,
    });
  }

  /**
   * Honest browser-compliant rename handling:
   * Chrome and Firefox WebExtensions MV3 do NOT offer a post-completion downloads.rename() API.
   * This method never fakes a disk rename: it reports UNSUPPORTED_OPERATION cleanly or optionally
   * initiates a new download under the new filename when `strategy === 'redownload_with_new_name'`.
   */
  async renameDownload(
    options: RenameDownloadOptions,
    meta: { workflowId?: string; workflowName?: string; executionId?: string; nodeId?: string; signal?: AbortSignal } = {}
  ): Promise<RenameDownloadResult> {
    const validated = this.validator.validateFilenameInput(options.newFilename, options.subfolder);
    const normalized = this.naming.normalizeSingleFilename(validated.filename, validated.subfolder);
    const strategy = options.strategy || 'attempt_browser_rename';
    const capabilities = this.getCapabilities();

    const suggestedWorkarounds = [
      'Use "Generate Dynamic Filename" before downloading so the file receives the desired name from the start.',
      'Use "Resolve Filename Conflict" before downloading to handle duplicates deterministically.',
      'Re-download the source URL with the new filename if the remote URL is still accessible.',
    ];

    const target = await this.historyService.findDownload(options.downloadId);

    if (strategy === 'redownload_with_new_name') {
      if (!target) {
        throw new ExecutionActionError(
          'NOT_FOUND',
          `Download record "${String(options.downloadId)}" was not found for re-download with new name.`
        );
      }
      if (target.sourceType !== 'url' || !target.url || target.url.startsWith('blob:')) {
        throw new ExecutionActionError(
          'UNSUPPORTED_OPERATION',
          `Cannot re-download "${target.filename}" because its source (${target.sourceType}) does not have a persistent remote URL.`
        );
      }

      const downloaded = await this.downloadManager.startUrlDownload(
        {
          url: target.url,
          filename: normalized.filename,
          subfolder: normalized.subfolder ?? target.subfolder,
          conflictAction: 'uniquify',
          waitForCompletion: true,
        },
        meta
      );

      return {
        renamed: true,
        unsupported: false,
        strategy,
        downloadId: options.downloadId,
        requestedFilename: normalized.filename,
        resolvedRelativePath: downloaded.relativePath,
        newDownload: downloaded,
        reason:
          'Created a new download with the requested filename (WebExtensions cannot rename completed files in place on disk).',
        suggestedWorkarounds,
        capabilities,
      };
    }

    const reason =
      'Browser extensions (Chrome MV3 and Firefox WebExtensions) do not provide an API to rename a completed file on disk by downloadId.';

    if (strategy === 'reject') {
      throw new ExecutionActionError('UNSUPPORTED_OPERATION', reason);
    }

    return {
      renamed: false,
      unsupported: true,
      strategy,
      downloadId: options.downloadId,
      requestedFilename: normalized.filename,
      resolvedRelativePath: normalized.relativePath,
      reason,
      suggestedWorkarounds,
      capabilities,
    };
  }

  async organizeDownloadRecords(options: {
    downloadIds: string[];
    category?: string | null;
    addTags?: string[];
    removeTags?: string[];
    notes?: string;
    pinned?: boolean;
    displayLabel?: string;
  }): Promise<{
    updatedCount: number;
    missingIds: string[];
    metadata: QuickFlowFileMetadata[];
  }> {
    await this.downloadManager.init();
    const uniqueIds = Array.from(
      new Set(options.downloadIds.map((id) => String(id).trim()).filter(Boolean))
    );
    const updated: QuickFlowFileMetadata[] = [];
    const missingIds: string[] = [];

    for (const id of uniqueIds) {
      const record = this.downloadManager.tracker.findByAnyId(id);
      if (!record) {
        missingIds.push(id);
        continue;
      }
      const meta = await this.organization.updateDownloadOrganization(record.id, {
        category: options.category,
        addTags: options.addTags,
        removeTags: options.removeTags,
        notes: options.notes,
        pinned: options.pinned,
        displayLabel: options.displayLabel,
      });
      updated.push(meta);
    }

    return {
      updatedCount: updated.length,
      missingIds,
      metadata: updated,
    };
  }

  async searchDownloads(query: DownloadSearchQuery = {}): Promise<EnrichedDownloadRecord[]> {
    const records = await this.historyService.listDownloads({
      limit: 500,
      includeBrowserHistory: Boolean(query.includeBrowserHistory),
    });
    return this.searchService.search(records, query);
  }

  async getDownloadStatistics(query: DownloadSearchQuery = {}): Promise<DownloadStatisticsResult> {
    const records = await this.searchDownloads(query);
    return this.searchService.computeStatistics(records);
  }

  async deleteDownloadHistoryEntry(options: {
    downloadId: string | number;
    eraseBrowserHistory?: boolean;
    confirmed?: boolean;
    requireConfirmation?: boolean;
    signal?: AbortSignal;
  }) {
    const record = await this.historyService.findDownload(options.downloadId);
    await this.ensureConfirmed({
      confirmed: options.confirmed,
      requireConfirmation: options.requireConfirmation ?? false,
      operation: 'delete_download_history_entry',
      title: 'Delete Download History Entry',
      description:
        'Removes the download history record only. No file will be deleted from your disk.',
      affectedFiles: [
        {
          id: record?.id || String(options.downloadId),
          filename: record?.filename || `Download #${String(options.downloadId)}`,
          relativePath: record?.relativePath,
          status: record?.status,
          totalBytes: record?.totalBytes,
        },
      ],
      deletesFilesFromDisk: false,
      deletesHistoryRecords: true,
      signal: options.signal,
    });

    return this.historyService.deleteHistoryEntry({
      downloadId: options.downloadId,
      eraseBrowserHistory: options.eraseBrowserHistory,
    });
  }

  async removeDownloadedFile(options: {
    downloadId: string | number;
    confirmed?: boolean;
    alsoDeleteHistoryEntry?: boolean;
    signal?: AbortSignal;
  }): Promise<{
    removed: boolean;
    browserDownloadId: number;
    quickFlowId?: string;
    filename?: string;
    historyDeleted: boolean;
  }> {
    await this.downloadManager.init();
    const record = this.downloadManager.tracker.findByAnyId(options.downloadId);
    const capabilities = this.getCapabilities();
    if (record) {
      this.validator.assertRemovableDownload(record, capabilities);
    }

    await this.ensureConfirmed({
      confirmed: options.confirmed,
      requireConfirmation: true,
      operation: 'remove_downloaded_file',
      title: 'Remove Downloaded File from Disk',
      description:
        'Permanently deletes this completed file from your downloads folder. This action cannot be undone.',
      affectedFiles: [
        {
          id: record?.id || String(options.downloadId),
          filename: record?.filename || `Download #${String(options.downloadId)}`,
          relativePath: record?.relativePath,
          status: record?.status || 'completed',
          totalBytes: record?.totalBytes,
        },
      ],
      deletesFilesFromDisk: true,
      deletesHistoryRecords: Boolean(options.alsoDeleteHistoryEntry),
      signal: options.signal,
    });

    const removed = await this.downloadManager.removeDownloadedFile(options.downloadId);
    let historyDeleted = false;
    if (options.alsoDeleteHistoryEntry) {
      await this.historyService.deleteHistoryEntry({
        downloadId: removed.quickFlowId || removed.browserDownloadId,
        eraseBrowserHistory: false,
      });
      historyDeleted = true;
    }

    return {
      ...removed,
      historyDeleted,
    };
  }

  async cleanDownloadHistory(
    criteria: DownloadCleanupCriteria,
    options: {
      dryRun?: boolean;
      eraseBrowserHistory?: boolean;
      removeFilesFromDisk?: boolean;
      confirmed?: boolean;
      requireConfirmation?: boolean;
      signal?: AbortSignal;
    } = {}
  ): Promise<DownloadCleanupResult> {
    if (options.dryRun) {
      return this.cleanupService.executeCleanup(criteria, { dryRun: true });
    }

    const previewRes = await this.cleanupService.executeCleanup(criteria, { dryRun: true });
    if (previewRes.preview.matchedCount > 0) {
      await this.ensureConfirmed({
        confirmed: options.confirmed,
        requireConfirmation:
          options.removeFilesFromDisk ? true : options.requireConfirmation ?? false,
        operation: 'clean_download_history',
        title: options.removeFilesFromDisk
          ? 'Clean Download History & Remove Matched Files'
          : 'Clean Download History',
        description: options.removeFilesFromDisk
          ? `Removes ${previewRes.preview.matchedCount} history records and attempts to delete completed matched files from disk.`
          : `Removes ${previewRes.preview.matchedCount} download history entries from QuickFlow. Files on disk will remain untouched.`,
        affectedFiles: previewRes.preview.matchedItems.slice(0, 25).map((item) => ({
          id: item.id,
          filename: item.filename,
          relativePath: item.relativePath,
          status: item.status,
          totalBytes: item.totalBytes,
        })),
        deletesFilesFromDisk: Boolean(options.removeFilesFromDisk),
        deletesHistoryRecords: true,
        signal: options.signal,
      });
    }

    return this.cleanupService.executeCleanup(criteria, {
      dryRun: false,
      eraseBrowserHistory: options.eraseBrowserHistory,
      removeFilesFromDisk: options.removeFilesFromDisk,
      confirmed: true,
    });
  }

  async batchManageDownloads(options: {
    downloadIds: Array<string | number>;
    operation: BatchManageOperation;
    category?: string;
    tags?: string[];
    pinned?: boolean;
    conflictStrategy?: FileConflictStrategy;
    eraseBrowserHistory?: boolean;
    maxConcurrency?: number;
    failurePolicy?: 'continue' | 'fail_fast' | 'fail_workflow';
    confirmed?: boolean;
    signal?: AbortSignal;
  }): Promise<BatchManageResult> {
    await this.downloadManager.init();
    const uniqueTargets: Array<{ raw: string | number; key: string; record?: QuickFlowDownload }> = [];
    const seen = new Set<string>();

    for (const raw of options.downloadIds) {
      const rec = this.downloadManager.tracker.findByAnyId(raw);
      const key = rec?.id || String(raw).trim();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      uniqueTargets.push({ raw, key, record: rec });
    }

    const isDestructive =
      options.operation === 'remove_downloaded_files' ||
      options.operation === 'delete_history_entries';

    if (isDestructive && uniqueTargets.length > 0) {
      await this.ensureConfirmed({
        confirmed: options.confirmed,
        requireConfirmation: options.operation === 'remove_downloaded_files' ? true : false,
        operation: 'batch_manage_downloads',
        title:
          options.operation === 'remove_downloaded_files'
            ? `Batch Remove ${uniqueTargets.length} Downloaded Files`
            : `Batch Delete ${uniqueTargets.length} History Entries`,
        description:
          options.operation === 'remove_downloaded_files'
            ? 'Permanently removes the selected completed files from your downloads folder.'
            : 'Removes selected download history entries only (files on disk remain untouched).',
        affectedFiles: uniqueTargets.slice(0, 25).map((t) => ({
          id: t.key,
          filename: t.record?.filename || `Download ${t.key}`,
          relativePath: t.record?.relativePath,
          status: t.record?.status,
          totalBytes: t.record?.totalBytes,
        })),
        deletesFilesFromDisk: options.operation === 'remove_downloaded_files',
        deletesHistoryRecords: options.operation === 'delete_history_entries',
        signal: options.signal,
      });
    }

    const concurrency = this.validator.validateBatchConcurrency(options.maxConcurrency);
    const failures: BatchManageResult['failures'] = [];
    const succeededIds: string[] = [];
    const results: unknown[] = [];
    let skippedCount = 0;
    let cursor = 0;
    let abortedByFailure = false;

    const worker = async () => {
      while (cursor < uniqueTargets.length && !abortedByFailure) {
        if (options.signal?.aborted) {
          throw new ExecutionActionError('EXECUTION_CANCELLED', 'Batch operation cancelled.');
        }
        const target = uniqueTargets[cursor++];
        if (!target) break;

        try {
          let res: unknown = null;
          switch (options.operation) {
            case 'assign_category': {
              const out = await this.organizeDownloadRecords({
                downloadIds: [target.key],
                category: options.category ?? null,
              });
              if (out.updatedCount === 0) {
                throw new ExecutionActionError('NOT_FOUND', `Download "${target.key}" not found.`);
              }
              res = out.metadata[0];
              break;
            }
            case 'add_tags': {
              const out = await this.organizeDownloadRecords({
                downloadIds: [target.key],
                addTags: options.tags || [],
              });
              if (out.updatedCount === 0) {
                throw new ExecutionActionError('NOT_FOUND', `Download "${target.key}" not found.`);
              }
              res = out.metadata[0];
              break;
            }
            case 'remove_tags': {
              const out = await this.organizeDownloadRecords({
                downloadIds: [target.key],
                removeTags: options.tags || [],
              });
              if (out.updatedCount === 0) {
                throw new ExecutionActionError('NOT_FOUND', `Download "${target.key}" not found.`);
              }
              res = out.metadata[0];
              break;
            }
            case 'set_pinned': {
              const out = await this.organizeDownloadRecords({
                downloadIds: [target.key],
                pinned: Boolean(options.pinned),
              });
              if (out.updatedCount === 0) {
                throw new ExecutionActionError('NOT_FOUND', `Download "${target.key}" not found.`);
              }
              res = out.metadata[0];
              break;
            }
            case 'delete_history_entries': {
              const out = await this.historyService.deleteHistoryEntry({
                downloadId: target.raw,
                eraseBrowserHistory: Boolean(options.eraseBrowserHistory),
              });
              if (!out.deleted) {
                skippedCount += 1;
              }
              res = out;
              break;
            }
            case 'remove_downloaded_files': {
              const out = await this.removeDownloadedFile({
                downloadId: target.raw,
                confirmed: true,
                alsoDeleteHistoryEntry: false,
                signal: options.signal,
              });
              res = out;
              break;
            }
            case 'resolve_conflicts': {
              const filename = target.record?.filename || target.key;
              const resolved = await this.resolveFilenameConflict({
                filename,
                subfolder: target.record?.subfolder,
                strategy: options.conflictStrategy || 'numeric_suffix',
              });
              res = resolved;
              break;
            }
          }
          succeededIds.push(target.key);
          results.push(res);
        } catch (err) {
          if (err instanceof ExecutionActionError && err.code === 'EXECUTION_CANCELLED') {
            throw err;
          }
          failures.push({
            id: target.key,
            error: err instanceof Error ? err.message : 'Batch item operation failed.',
            errorCode: err instanceof ExecutionActionError ? err.code : 'UNKNOWN_ERROR',
          });
          if (options.failurePolicy === 'fail_fast') {
            abortedByFailure = true;
          }
        }
      }
    };

    const workers = Array.from(
      { length: Math.min(concurrency, Math.max(1, uniqueTargets.length)) },
      () => worker()
    );
    await Promise.all(workers);

    if (options.failurePolicy === 'fail_workflow' && failures.length > 0) {
      throw new ExecutionActionError(
        'BATCH_PARTIAL_FAILURE',
        `Batch operation "${options.operation}" encountered ${failures.length} failure(s): ${failures[0].error}`
      );
    }

    return {
      operation: options.operation,
      totalRequested: options.downloadIds.length,
      uniqueTargetCount: uniqueTargets.length,
      succeededCount: succeededIds.length,
      failedCount: failures.length,
      skippedCount,
      succeededIds,
      failures,
      results,
    };
  }

  async listCategories(): Promise<DownloadCategoryDefinition[]> {
    return this.organization.listCategories();
  }

  async listTags(): Promise<string[]> {
    return this.organization.listTags();
  }
}
