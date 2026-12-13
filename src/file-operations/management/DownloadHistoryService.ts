import { DownloadManager } from '../../services/downloads/DownloadManager';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import { DownloadOrganizationService } from './DownloadOrganizationService';
import { EnrichedDownloadRecord } from './FileManagementTypes';

export class DownloadHistoryService {
  constructor(
    private readonly downloadManager: DownloadManager,
    private readonly organization: DownloadOrganizationService
  ) {}

  async listDownloads(options: {
    limit?: number;
    includeBrowserHistory?: boolean;
  } = {}): Promise<EnrichedDownloadRecord[]> {
    const raw = await this.downloadManager.listRecentDownloads({
      limit: options.limit ?? 250,
      state: 'all',
      includeBrowserHistory: Boolean(options.includeBrowserHistory),
    });
    return this.organization.enrichDownloads(raw);
  }

  async findDownload(downloadIdOrQuickFlowId: string | number): Promise<QuickFlowDownload | null> {
    await this.downloadManager.init();
    const byTracker = this.downloadManager.tracker.findByAnyId(downloadIdOrQuickFlowId);
    if (byTracker) return byTracker;
    return this.downloadManager.getDownloadInfo(downloadIdOrQuickFlowId) as Promise<QuickFlowDownload | null>;
  }

  /**
   * Deletes QuickFlow download history metadata ONLY (never deletes files on disk).
   */
  async deleteHistoryEntry(options: {
    downloadId: string | number;
    eraseBrowserHistory?: boolean;
  }): Promise<{
    deleted: boolean;
    removedQuickFlowCount: number;
    erasedBrowserIds: number[];
    targetId: string;
  }> {
    await this.downloadManager.init();
    const record = this.downloadManager.tracker.findByAnyId(options.downloadId);
    const targetId = record?.id || String(options.downloadId);

    const res = await this.downloadManager.deleteDownloadHistory({
      downloadId: options.downloadId,
      eraseBrowserHistory: Boolean(options.eraseBrowserHistory),
    });

    if (record) {
      await this.organization.deleteMetadataForDownloads([record.id]);
    }

    return {
      deleted: res.removedQuickFlowCount > 0 || res.erasedBrowserIds.length > 0,
      removedQuickFlowCount: res.removedQuickFlowCount,
      erasedBrowserIds: res.erasedBrowserIds,
      targetId,
    };
  }
}
