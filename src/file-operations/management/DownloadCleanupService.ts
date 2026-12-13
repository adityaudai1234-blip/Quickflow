import { DownloadManager } from '../../services/downloads/DownloadManager';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import { DownloadOrganizationService } from './DownloadOrganizationService';
import {
  DownloadCleanupCriteria,
  DownloadCleanupPreview,
  DownloadCleanupResult,
  EnrichedDownloadRecord,
} from './FileManagementTypes';

export class DownloadCleanupService {
  constructor(
    private readonly downloadManager: DownloadManager,
    private readonly organization: DownloadOrganizationService
  ) {}

  buildPreview(
    records: EnrichedDownloadRecord[],
    criteria: DownloadCleanupCriteria = {}
  ): DownloadCleanupPreview {
    const now = Date.now();
    const olderThanMs =
      typeof criteria.olderThanDays === 'number' && criteria.olderThanDays > 0
        ? criteria.olderThanDays * 86_400_000
        : undefined;

    const statusSet =
      Array.isArray(criteria.statusFilter) && criteria.statusFilter.length > 0
        ? new Set(criteria.statusFilter)
        : null;

    const categoryFilter = criteria.category?.trim().toLowerCase() || '';
    const requiredTags = Array.isArray(criteria.tags)
      ? criteria.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : [];

    // Sort newest first to apply keepMostRecent fairly
    const ordered = [...records].sort((a, b) => b.startedAt - a.startedAt);
    const keepCount =
      typeof criteria.keepMostRecent === 'number' && criteria.keepMostRecent > 0
        ? Math.floor(criteria.keepMostRecent)
        : 0;

    let skippedPinnedCount = 0;
    let skippedActiveCount = 0;
    const matched: QuickFlowDownload[] = [];

    ordered.forEach((item, index) => {
      if (index < keepCount) return;

      if (item.status === 'in_progress' || item.status === 'queued') {
        skippedActiveCount += 1;
        return;
      }

      if (!criteria.includePinned && item.metadata?.pinned) {
        skippedPinnedCount += 1;
        return;
      }

      if (statusSet && !statusSet.has(item.status as 'completed' | 'failed' | 'cancelled')) {
        return;
      }

      if (olderThanMs !== undefined && now - item.startedAt < olderThanMs) {
        return;
      }

      if (criteria.includeMissingFilesOnly && item.exists !== false) {
        return;
      }

      if (categoryFilter) {
        const catId = item.metadata?.categoryId?.toLowerCase() || '';
        const catName = item.metadata?.categoryName?.toLowerCase() || '';
        if (catId !== categoryFilter && catName !== categoryFilter) return;
      }

      if (requiredTags.length > 0) {
        const itemTags = new Set((item.metadata?.tags || []).map((t) => t.toLowerCase()));
        if (!requiredTags.every((t) => itemTags.has(t))) return;
      }

      matched.push(item);
    });

    let knownBytesFreedEstimate = 0;
    let unknownSizeCount = 0;
    for (const m of matched) {
      if (typeof m.totalBytes === 'number' && m.totalBytes > 0) {
        knownBytesFreedEstimate += m.totalBytes;
      } else {
        unknownSizeCount += 1;
      }
    }

    return {
      matchedIds: matched.map((m) => m.id),
      matchedCount: matched.length,
      matchedItems: matched,
      knownBytesFreedEstimate,
      unknownSizeCount,
      skippedPinnedCount,
      skippedActiveCount,
    };
  }

  async executeCleanup(
    criteria: DownloadCleanupCriteria,
    options: {
      dryRun?: boolean;
      eraseBrowserHistory?: boolean;
      removeFilesFromDisk?: boolean;
      confirmed?: boolean;
    } = {}
  ): Promise<DownloadCleanupResult> {
    await this.downloadManager.init();
    const raw = this.downloadManager.tracker.listAll({ limit: 500 });
    const enriched = await this.organization.enrichDownloads(raw);
    const preview = this.buildPreview(enriched, criteria);

    if (options.dryRun) {
      return {
        dryRun: true,
        preview,
        removedHistoryCount: 0,
        erasedBrowserIds: [],
        removedFilesCount: 0,
        skippedFilesCount: 0,
        warnings: [],
      };
    }

    let removedHistoryCount = 0;
    const erasedBrowserIds: number[] = [];
    let removedFilesCount = 0;
    let skippedFilesCount = 0;
    const warnings: string[] = [];

    for (const item of preview.matchedItems) {
      if (options.removeFilesFromDisk && options.confirmed) {
        if (
          item.status === 'completed' &&
          item.exists !== false &&
          typeof item.browserDownloadId === 'number'
        ) {
          try {
            await this.downloadManager.removeDownloadedFile(item.id);
            removedFilesCount += 1;
          } catch (err) {
            skippedFilesCount += 1;
            warnings.push(
              `Skipped disk removal for "${item.filename}": ${
                err instanceof Error ? err.message : 'Unsupported'
              }`
            );
          }
        } else {
          skippedFilesCount += 1;
        }
      }

      const deleted = await this.downloadManager.deleteDownloadHistory({
        downloadId: item.id,
        eraseBrowserHistory: Boolean(options.eraseBrowserHistory),
      });
      removedHistoryCount += deleted.removedQuickFlowCount;
      erasedBrowserIds.push(...deleted.erasedBrowserIds);
    }

    if (preview.matchedIds.length > 0) {
      await this.organization.deleteMetadataForDownloads(preview.matchedIds);
    }

    return {
      dryRun: false,
      preview,
      removedHistoryCount,
      erasedBrowserIds,
      removedFilesCount,
      skippedFilesCount,
      warnings,
    };
  }
}
