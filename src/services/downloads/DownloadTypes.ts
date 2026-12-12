import {
  DownloadConflictAction,
  NormalizedDownloadItem,
  NormalizedDownloadState,
} from '../../core/browser/types';
import { GeneratedFileData } from '../../core/execution/types';

export const MAX_DOWNLOAD_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_DOWNLOAD_HISTORY_ITEMS = 250;
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 60000;
export const DEFAULT_DOWNLOAD_PROGRESS_THROTTLE_MS = 120;
export const DOWNLOAD_HISTORY_STORAGE_KEY = 'quickflow:downloads:history';
export const DOWNLOAD_QUEUE_STORAGE_KEY = 'quickflow:downloads:queue';

export type QuickFlowDownloadStatus =
  | 'queued'
  | 'in_progress'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface QuickFlowDownload {
  id: string;
  browserDownloadId?: number;
  workflowId?: string;
  workflowName?: string;
  executionId?: string;
  nodeId?: string;
  sourceType: 'url' | 'generated_file';
  url: string;
  finalUrl?: string;
  filename: string;
  relativePath: string;
  subfolder?: string;
  mimeType?: string;
  format?: 'csv' | 'json' | 'txt';
  conflictAction: DownloadConflictAction;
  saveAs: boolean;
  status: QuickFlowDownloadStatus;
  rawState?: 'in_progress' | 'interrupted' | 'complete';
  paused: boolean;
  bytesReceived: number;
  totalBytes: number; // -1 when browser reports unknown size
  percentage?: number; // undefined when totalBytes <= 0
  speedBytesPerSec?: number;
  estimatedRemainingMs?: number;
  startedAt: number;
  updatedAt: number;
  completedAt?: number;
  durationMs?: number;
  error?: string;
  errorCode?: string;
  danger?: string;
  exists?: boolean;
  canRetry?: boolean;
  resourceId?: string;
  sourceDataSummary?: string;
}

export interface DownloadExecutionMeta {
  workflowId?: string;
  workflowName?: string;
  executionId?: string;
  nodeId?: string;
  baseUrl?: string;
  signal?: AbortSignal;
}

export interface StartUrlDownloadOptions {
  url: string;
  filename?: string;
  subfolder?: string;
  conflictAction?: DownloadConflictAction;
  saveAs?: boolean;
  waitForCompletion?: boolean;
  timeoutMs?: number;
  maxSizeBytes?: number;
}

export interface StartGeneratedFileDownloadOptions {
  generatedFile?: GeneratedFileData;
  content?: string;
  format?: 'csv' | 'json' | 'txt';
  mimeType?: string;
  filename?: string;
  subfolder?: string;
  includeBom?: boolean;
  conflictAction?: DownloadConflictAction;
  saveAs?: boolean;
  waitForCompletion?: boolean;
  timeoutMs?: number;
}

export interface BatchDownloadItemInput {
  url: string;
  filename?: string;
  subfolder?: string;
}

export interface DownloadMultipleFilesOptions {
  items: BatchDownloadItemInput[];
  subfolder?: string;
  conflictAction?: DownloadConflictAction;
  maxConcurrency?: number;
  waitForAll?: boolean;
  timeoutMs?: number;
  failurePolicy?: 'continue' | 'stop' | 'fail_workflow';
  deduplicateUrls?: boolean;
}

export interface DownloadMultipleFilesResult {
  total: number;
  completedCount: number;
  failedCount: number;
  cancelledCount: number;
  results: QuickFlowDownload[];
  completedDownloads: QuickFlowDownload[];
  failedDownloads: Array<{
    url: string;
    filename: string;
    error: string;
    errorCode?: string;
    download?: QuickFlowDownload;
  }>;
}

export interface DownloadQueueSnapshot {
  isPaused: boolean;
  maxConcurrency: number;
  activeIds: string[];
  queuedIds: string[];
  counts: {
    total: number;
    queued: number;
    inProgress: number;
    completed: number;
    failed: number;
    cancelled: number;
  };
  downloads: QuickFlowDownload[];
}

export type DownloadEventType =
  | 'download_started'
  | 'download_completed'
  | 'download_failed';

export interface DownloadEventRecord {
  eventType: DownloadEventType;
  browserDownloadId: number;
  quickFlowId?: string;
  workflowId?: string;
  executionId?: string;
  url: string;
  filename: string;
  state: NormalizedDownloadState | QuickFlowDownloadStatus;
  bytesReceived: number;
  totalBytes: number;
  mimeType?: string;
  error?: string;
  timestamp: number;
  item?: NormalizedDownloadItem;
  quickFlowDownload?: QuickFlowDownload;
}

export type DownloadNotificationKind = 'started' | 'completed' | 'failed' | 'batch_summary';

export interface DownloadNotificationEvent {
  kind: DownloadNotificationKind;
  title: string;
  message: string;
  download?: QuickFlowDownload;
  summary?: {
    total: number;
    completed: number;
    failed: number;
  };
}
