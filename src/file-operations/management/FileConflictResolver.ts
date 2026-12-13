import { ExecutionActionError } from '../../core/execution/ContentScriptBridge';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import {
  formatTemplateDate,
  sanitizeFilenameSegment,
  sanitizeSubfolderPath,
  splitFilenameAndExtension,
} from './FilenameTemplateEngine';
import { FileConflictCheckResult, FileConflictStrategy } from './FileManagementTypes';

export function buildShortUniqueId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

const HISTORY_CHECK_CAVEAT =
  'Conflict detection checks QuickFlow download history and known browser records. Files created outside QuickFlow or modified externally on disk cannot be directly inspected by browser extensions and continue using browser conflictAction.';

export class FileConflictResolver {
  resolve(options: {
    filename: string;
    subfolder?: string;
    strategy: FileConflictStrategy;
    existingDownloads: QuickFlowDownload[];
    reservedNames?: Set<string>;
  }): FileConflictCheckResult {
    const split = splitFilenameAndExtension(options.filename);
    const cleanStem = sanitizeFilenameSegment(split.baseName || 'download') || 'download';
    const extSuffix = split.extension ? `.${split.extension}` : '';
    const originalFilename = `${cleanStem}${extSuffix}`;

    const subCheck = sanitizeSubfolderPath(options.subfolder);
    if (!subCheck.valid) {
      throw new ExecutionActionError(
        'INVALID_FILENAME',
        subCheck.error || 'Invalid subfolder path in conflict resolution.'
      );
    }

    const toRel = (name: string) => (subCheck.subfolder ? `${subCheck.subfolder}/${name}` : name);
    const originalRelativePath = toRel(originalFilename);

    const occupiedPaths = new Set<string>();
    const matchedHistoryIds: string[] = [];

    for (const item of options.existingDownloads) {
      if (item.exists === false) continue;
      const itemRel = (item.relativePath || item.filename || '').trim().toLowerCase();
      const itemLeaf = (item.filename || '').split(/[/\\]/).pop()?.trim().toLowerCase() || '';
      if (itemRel) occupiedPaths.add(itemRel);
      if (!subCheck.subfolder && itemLeaf) occupiedPaths.add(itemLeaf);
      if (
        itemRel === originalRelativePath.toLowerCase() ||
        (!subCheck.subfolder && itemLeaf === originalFilename.toLowerCase())
      ) {
        matchedHistoryIds.push(item.id);
      }
    }

    if (options.reservedNames) {
      for (const r of options.reservedNames) {
        occupiedPaths.add(r.toLowerCase());
      }
    }

    const hasConflict =
      occupiedPaths.has(originalRelativePath.toLowerCase()) ||
      (!subCheck.subfolder && occupiedPaths.has(originalFilename.toLowerCase()));

    if (!hasConflict) {
      return {
        hasConflict: false,
        originalFilename,
        originalRelativePath,
        resolvedFilename: originalFilename,
        resolvedRelativePath: originalRelativePath,
        strategy: options.strategy,
        shouldDownload: true,
        browserConflictAction: options.strategy === 'replace' ? 'overwrite' : 'uniquify',
        matchedHistoryIds,
        caveat: HISTORY_CHECK_CAVEAT,
      };
    }

    switch (options.strategy) {
      case 'skip': {
        return {
          hasConflict: true,
          originalFilename,
          originalRelativePath,
          resolvedFilename: originalFilename,
          resolvedRelativePath: originalRelativePath,
          strategy: 'skip',
          shouldDownload: false,
          browserConflictAction: 'uniquify',
          matchedHistoryIds,
          caveat: HISTORY_CHECK_CAVEAT,
        };
      }

      case 'error': {
        throw new ExecutionActionError(
          'FILE_CONFLICT',
          `Filename conflict detected for "${originalRelativePath}" (${matchedHistoryIds.length} matching history entry).`
        );
      }

      case 'replace': {
        return {
          hasConflict: true,
          originalFilename,
          originalRelativePath,
          resolvedFilename: originalFilename,
          resolvedRelativePath: originalRelativePath,
          strategy: 'replace',
          shouldDownload: true,
          browserConflictAction: 'overwrite',
          matchedHistoryIds,
          caveat: HISTORY_CHECK_CAVEAT,
        };
      }

      case 'timestamp': {
        const stamp = formatTemplateDate(new Date(), 'YYYYMMDD_HHmmss');
        let candidate = `${cleanStem}_${stamp}${extSuffix}`;
        let counter = 1;
        while (occupiedPaths.has(toRel(candidate).toLowerCase())) {
          candidate = `${cleanStem}_${stamp}_${counter}${extSuffix}`;
          counter += 1;
        }
        return {
          hasConflict: true,
          originalFilename,
          originalRelativePath,
          resolvedFilename: candidate,
          resolvedRelativePath: toRel(candidate),
          strategy: 'timestamp',
          shouldDownload: true,
          browserConflictAction: 'uniquify',
          matchedHistoryIds,
          caveat: HISTORY_CHECK_CAVEAT,
        };
      }

      case 'unique_id': {
        let candidate = `${cleanStem}_${buildShortUniqueId()}${extSuffix}`;
        while (occupiedPaths.has(toRel(candidate).toLowerCase())) {
          candidate = `${cleanStem}_${buildShortUniqueId()}${extSuffix}`;
        }
        return {
          hasConflict: true,
          originalFilename,
          originalRelativePath,
          resolvedFilename: candidate,
          resolvedRelativePath: toRel(candidate),
          strategy: 'unique_id',
          shouldDownload: true,
          browserConflictAction: 'uniquify',
          matchedHistoryIds,
          caveat: HISTORY_CHECK_CAVEAT,
        };
      }

      case 'numeric_suffix':
      default: {
        let index = 1;
        let candidate = `${cleanStem} (${index})${extSuffix}`;
        while (occupiedPaths.has(toRel(candidate).toLowerCase())) {
          index += 1;
          candidate = `${cleanStem} (${index})${extSuffix}`;
          if (index > 10000) {
            throw new ExecutionActionError(
              'FILE_CONFLICT',
              `Exceeded maximum conflict suffix attempts for "${originalFilename}".`
            );
          }
        }
        return {
          hasConflict: true,
          originalFilename,
          originalRelativePath,
          resolvedFilename: candidate,
          resolvedRelativePath: toRel(candidate),
          strategy: 'numeric_suffix',
          shouldDownload: true,
          browserConflictAction: 'uniquify',
          matchedHistoryIds,
          caveat: HISTORY_CHECK_CAVEAT,
        };
      }
    }
  }
}
