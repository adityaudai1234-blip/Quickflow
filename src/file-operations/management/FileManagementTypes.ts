import { DownloadAdapterCapabilities } from '../../core/browser/types';
import {
  QuickFlowDownload,
  QuickFlowDownloadStatus,
} from '../../services/downloads/DownloadTypes';

export const DOWNLOAD_ORG_META_STORAGE_KEY = 'quickflow:downloads:organization_meta';
export const DOWNLOAD_CATEGORIES_STORAGE_KEY = 'quickflow:downloads:categories';
export const DOWNLOAD_TAGS_STORAGE_KEY = 'quickflow:downloads:tags';

export const DEFAULT_MAX_FILENAME_LENGTH = 200;
export const DEFAULT_BATCH_MAX_CONCURRENCY = 5;
export const HARD_BATCH_MAX_CONCURRENCY = 10;

export type FileConflictStrategy =
  | 'numeric_suffix'
  | 'timestamp'
  | 'unique_id'
  | 'replace'
  | 'skip'
  | 'error';

export type DownloadSortOrder =
  | 'newest'
  | 'oldest'
  | 'largest'
  | 'smallest'
  | 'filename_az';

export type RenameStrategy = 'attempt_browser_rename' | 'redownload_with_new_name' | 'reject';

export type BatchManageOperation =
  | 'assign_category'
  | 'add_tags'
  | 'remove_tags'
  | 'set_pinned'
  | 'delete_history_entries'
  | 'remove_downloaded_files'
  | 'resolve_conflicts';

export interface FilenameTemplateContext {
  baseFilename?: string;
  extension?: string;
  workflowName?: string;
  workflowId?: string;
  counter?: number;
  date?: Date | number;
  variables?: Record<string, unknown>;
}

export interface GenerateFilenameOptions {
  template: string;
  baseFilename?: string;
  extension?: string;
  subfolder?: string;
  workflowName?: string;
  workflowId?: string;
  counter?: number;
  counterPadWidth?: number;
  counterIncrementKey?: string;
  maxLength?: number;
  caseStyle?: 'preserve' | 'lowercase' | 'kebab' | 'snake';
  sanitizeInvalidChars?: boolean;
  variables?: Record<string, unknown>;
}

export interface GeneratedFilenameResult {
  filename: string;
  baseName: string;
  extension: string;
  subfolder?: string;
  relativePath: string;
  tokensUsed: string[];
  truncated: boolean;
  warnings: string[];
}

export interface FileConflictCheckResult {
  hasConflict: boolean;
  originalFilename: string;
  originalRelativePath: string;
  resolvedFilename: string;
  resolvedRelativePath: string;
  strategy: FileConflictStrategy;
  shouldDownload: boolean;
  browserConflictAction: 'uniquify' | 'overwrite' | 'prompt';
  matchedHistoryIds: string[];
  caveat: string;
}

export interface DownloadCategoryDefinition {
  id: string;
  name: string;
  description?: string;
  colorToken?: string;
  createdAt: number;
}

export interface QuickFlowFileMetadata {
  downloadId: string;
  categoryId?: string;
  categoryName?: string;
  tags: string[];
  notes?: string;
  pinned?: boolean;
  displayLabel?: string;
  updatedAt: number;
}

export interface EnrichedDownloadRecord extends QuickFlowDownload {
  metadata?: QuickFlowFileMetadata;
  extension: string;
}

export interface DownloadSearchQuery {
  query?: string;
  filenamePattern?: string;
  useRegex?: boolean;
  status?: QuickFlowDownloadStatus | 'all';
  sourceType?: 'url' | 'generated_file' | 'all';
  workflowId?: string;
  category?: string;
  tags?: string[];
  pinnedOnly?: boolean;
  extension?: string;
  dateAfterMs?: number;
  dateBeforeMs?: number;
  minBytes?: number;
  maxBytes?: number;
  sortBy?: DownloadSortOrder;
  limit?: number;
  includeBrowserHistory?: boolean;
}

export interface DownloadStatisticsResult {
  totalCount: number;
  completedCount: number;
  failedCount: number;
  cancelledCount: number;
  inProgressCount: number;
  queuedCount: number;
  generatedFileCount: number;
  urlDownloadCount: number;
  knownSizeBytes: number;
  knownSizeCount: number;
  unknownSizeCount: number;
  averageKnownSizeBytes: number | null;
  categoriesCount: Record<string, number>;
  tagsCount: Record<string, number>;
  extensionsCount: Record<string, number>;
  workflowsCount: Record<string, number>;
}

export interface DownloadCleanupCriteria {
  olderThanDays?: number;
  statusFilter?: Array<'completed' | 'failed' | 'cancelled'>;
  category?: string;
  tags?: string[];
  keepMostRecent?: number;
  includeMissingFilesOnly?: boolean;
  includePinned?: boolean;
}

export interface DownloadCleanupPreview {
  matchedIds: string[];
  matchedCount: number;
  matchedItems: QuickFlowDownload[];
  knownBytesFreedEstimate: number;
  unknownSizeCount: number;
  skippedPinnedCount: number;
  skippedActiveCount: number;
}

export interface DownloadCleanupResult {
  dryRun: boolean;
  preview: DownloadCleanupPreview;
  removedHistoryCount: number;
  erasedBrowserIds: number[];
  removedFilesCount: number;
  skippedFilesCount: number;
  warnings: string[];
}

export interface RenameDownloadOptions {
  downloadId: string | number;
  newFilename: string;
  strategy?: RenameStrategy;
  subfolder?: string;
}

export interface RenameDownloadResult {
  renamed: boolean;
  unsupported: boolean;
  strategy: RenameStrategy;
  downloadId: string | number;
  requestedFilename: string;
  resolvedRelativePath?: string;
  newDownload?: QuickFlowDownload;
  reason: string;
  suggestedWorkarounds: string[];
  capabilities: DownloadAdapterCapabilities;
}

export interface FileOperationConfirmationRequest {
  requestId: string;
  operation:
    | 'remove_downloaded_file'
    | 'clean_download_history'
    | 'delete_download_history_entry'
    | 'batch_manage_downloads';
  title: string;
  description: string;
  affectedFiles: Array<{
    id: string;
    filename: string;
    relativePath?: string;
    status?: string;
    totalBytes?: number;
  }>;
  deletesFilesFromDisk: boolean;
  deletesHistoryRecords: boolean;
  createdAt: number;
}

export interface FileOperationConfirmationResponse {
  requestId: string;
  confirmed: boolean;
}

export interface BatchManageResult {
  operation: BatchManageOperation;
  totalRequested: number;
  uniqueTargetCount: number;
  succeededCount: number;
  failedCount: number;
  skippedCount: number;
  succeededIds: string[];
  failures: Array<{
    id: string;
    error: string;
    errorCode?: string;
  }>;
  results: unknown[];
}
