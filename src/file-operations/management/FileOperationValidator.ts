import { ExecutionActionError } from '../../core/execution/ContentScriptBridge';
import { DownloadAdapterCapabilities } from '../../core/browser/types';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import { sanitizeSubfolderPath } from './FilenameTemplateEngine';
import {
  DEFAULT_BATCH_MAX_CONCURRENCY,
  HARD_BATCH_MAX_CONCURRENCY,
} from './FileManagementTypes';

export class FileOperationValidator {
  validateFilenameInput(filename: string, subfolder?: string): {
    filename: string;
    subfolder?: string;
  } {
    if (typeof filename !== 'string' || !filename.trim()) {
      throw new ExecutionActionError('INVALID_FILENAME', 'Filename must be a non-empty string.');
    }
    const trimmed = filename.trim();
    if (trimmed.includes('..') || trimmed.startsWith('/') || trimmed.startsWith('\\') || /^[A-Za-z]:/.test(trimmed)) {
      throw new ExecutionActionError(
        'INVALID_FILENAME',
        'Filename cannot contain absolute paths, drive letters, or ".." traversal sequences.'
      );
    }
    if (trimmed.length > 240) {
      throw new ExecutionActionError(
        'INVALID_FILENAME',
        'Filename exceeds safe maximum length of 240 characters.'
      );
    }
    const subCheck = sanitizeSubfolderPath(subfolder);
    if (!subCheck.valid) {
      throw new ExecutionActionError('INVALID_FILENAME', subCheck.error || 'Invalid subfolder.');
    }
    return { filename: trimmed, subfolder: subCheck.subfolder };
  }

  validateRegexPattern(pattern: string): RegExp {
    if (typeof pattern !== 'string' || !pattern.trim()) {
      throw new ExecutionActionError('INVALID_REGEX', 'Search regex pattern cannot be empty.');
    }
    if (pattern.length > 256) {
      throw new ExecutionActionError(
        'INVALID_REGEX',
        'Search regex pattern exceeds maximum length of 256 characters.'
      );
    }
    // Reject obvious nested catastrophic quantifier signatures
    if (/(\([^)]*[+*][^)]*\))[+*]/.test(pattern)) {
      throw new ExecutionActionError(
        'INVALID_REGEX',
        'Unsafe nested quantifier detected in search regex pattern.'
      );
    }
    try {
      return new RegExp(pattern, 'i');
    } catch (err) {
      throw new ExecutionActionError(
        'INVALID_REGEX',
        err instanceof Error ? err.message : 'Invalid regular expression.'
      );
    }
  }

  validateBatchConcurrency(requested?: number): number {
    if (requested === undefined || !Number.isFinite(requested)) {
      return DEFAULT_BATCH_MAX_CONCURRENCY;
    }
    return Math.max(1, Math.min(HARD_BATCH_MAX_CONCURRENCY, Math.floor(requested)));
  }

  assertRemovableDownload(
    record: QuickFlowDownload | undefined,
    capabilities: DownloadAdapterCapabilities
  ): void {
    if (!capabilities.removeFile) {
      throw new ExecutionActionError(
        'UNSUPPORTED_OPERATION',
        'This browser does not expose downloads.removeFile() in the current environment.'
      );
    }
    if (!record) {
      throw new ExecutionActionError('NOT_FOUND', 'Target download record was not found.');
    }
    if (typeof record.browserDownloadId !== 'number') {
      throw new ExecutionActionError(
        'UNSUPPORTED_OPERATION',
        `Download "${record.filename}" does not have a browser download ID.`
      );
    }
    if (record.status !== 'completed') {
      throw new ExecutionActionError(
        'UNSUPPORTED_OPERATION',
        `Only completed downloads can be removed from disk (current status: ${record.status}).`
      );
    }
    if (record.exists === false) {
      throw new ExecutionActionError(
        'NOT_FOUND',
        `Downloaded file "${record.filename}" is already marked missing on disk.`
      );
    }
  }
}
