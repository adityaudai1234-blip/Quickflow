import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import { splitFilenameAndExtension } from './FilenameTemplateEngine';
import {
  DownloadSearchQuery,
  DownloadStatisticsResult,
  EnrichedDownloadRecord,
} from './FileManagementTypes';
import { FileOperationValidator } from './FileOperationValidator';

function wildcardGlobToRegex(glob: string): RegExp {
  const escaped = glob
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.');
  return new RegExp(`^${escaped}$`, 'i');
}

export class DownloadSearchService {
  constructor(private readonly validator = new FileOperationValidator()) {}

  search(records: EnrichedDownloadRecord[], query: DownloadSearchQuery = {}): EnrichedDownloadRecord[] {
    let compiledRegex: RegExp | null = null;
    if (query.filenamePattern && query.filenamePattern.trim()) {
      const rawPattern = query.filenamePattern.trim();
      compiledRegex = query.useRegex
        ? this.validator.validateRegexPattern(rawPattern)
        : wildcardGlobToRegex(rawPattern);
    }

    const searchText = query.query?.trim().toLowerCase() || '';
    const extFilter = query.extension?.replace(/^\./, '').trim().toLowerCase() || '';
    const categoryFilter = query.category?.trim().toLowerCase() || '';
    const requiredTags = Array.isArray(query.tags)
      ? query.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : [];

    let matched = records.filter((item) => {
      if (query.status && query.status !== 'all' && item.status !== query.status) {
        return false;
      }
      if (query.sourceType && query.sourceType !== 'all' && item.sourceType !== query.sourceType) {
        return false;
      }
      if (query.workflowId && item.workflowId !== query.workflowId) {
        return false;
      }
      if (query.pinnedOnly && !item.metadata?.pinned) {
        return false;
      }
      if (extFilter) {
        const itemExt = (item.extension || splitFilenameAndExtension(item.filename).extension).toLowerCase();
        if (itemExt !== extFilter) return false;
      }
      if (categoryFilter) {
        const catId = item.metadata?.categoryId?.toLowerCase() || '';
        const catName = item.metadata?.categoryName?.toLowerCase() || '';
        if (catId !== categoryFilter && catName !== categoryFilter) {
          return false;
        }
      }
      if (requiredTags.length > 0) {
        const itemTags = new Set((item.metadata?.tags || []).map((t) => t.toLowerCase()));
        if (!requiredTags.every((t) => itemTags.has(t))) {
          return false;
        }
      }
      if (typeof query.dateAfterMs === 'number' && item.startedAt < query.dateAfterMs) {
        return false;
      }
      if (typeof query.dateBeforeMs === 'number' && item.startedAt > query.dateBeforeMs) {
        return false;
      }
      if (typeof query.minBytes === 'number') {
        if (item.totalBytes <= 0 || item.totalBytes < query.minBytes) return false;
      }
      if (typeof query.maxBytes === 'number') {
        if (item.totalBytes <= 0 || item.totalBytes > query.maxBytes) return false;
      }
      if (compiledRegex) {
        if (!compiledRegex.test(item.filename) && !compiledRegex.test(item.relativePath || '')) {
          return false;
        }
      }
      if (searchText) {
        const haystack = [
          item.filename,
          item.relativePath,
          item.url,
          item.workflowName,
          item.mimeType,
          item.metadata?.categoryName,
          item.metadata?.notes,
          item.metadata?.displayLabel,
          ...(item.metadata?.tags || []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(searchText)) return false;
      }
      return true;
    });

    const sortBy = query.sortBy || 'newest';
    matched = [...matched].sort((a, b) => {
      switch (sortBy) {
        case 'oldest':
          return a.startedAt - b.startedAt;
        case 'largest': {
          const sa = a.totalBytes > 0 ? a.totalBytes : -1;
          const sb = b.totalBytes > 0 ? b.totalBytes : -1;
          return sb - sa;
        }
        case 'smallest': {
          const sa = a.totalBytes > 0 ? a.totalBytes : Number.MAX_SAFE_INTEGER;
          const sb = b.totalBytes > 0 ? b.totalBytes : Number.MAX_SAFE_INTEGER;
          return sa - sb;
        }
        case 'filename_az':
          return a.filename.localeCompare(b.filename);
        case 'newest':
        default:
          return b.startedAt - a.startedAt;
      }
    });

    if (typeof query.limit === 'number' && query.limit > 0) {
      matched = matched.slice(0, Math.min(500, Math.floor(query.limit)));
    }

    return matched;
  }

  computeStatistics(records: Array<QuickFlowDownload | EnrichedDownloadRecord>): DownloadStatisticsResult {
    const categoriesCount: Record<string, number> = {};
    const tagsCount: Record<string, number> = {};
    const extensionsCount: Record<string, number> = {};
    const workflowsCount: Record<string, number> = {};

    let completedCount = 0;
    let failedCount = 0;
    let cancelledCount = 0;
    let inProgressCount = 0;
    let queuedCount = 0;
    let generatedFileCount = 0;
    let urlDownloadCount = 0;
    let knownSizeBytes = 0;
    let knownSizeCount = 0;
    let unknownSizeCount = 0;

    for (const item of records) {
      if (item.status === 'completed') completedCount += 1;
      else if (item.status === 'failed') failedCount += 1;
      else if (item.status === 'cancelled') cancelledCount += 1;
      else if (item.status === 'in_progress') inProgressCount += 1;
      else if (item.status === 'queued') queuedCount += 1;

      if (item.sourceType === 'generated_file') generatedFileCount += 1;
      else urlDownloadCount += 1;

      if (typeof item.totalBytes === 'number' && item.totalBytes > 0) {
        knownSizeBytes += item.totalBytes;
        knownSizeCount += 1;
      } else {
        unknownSizeCount += 1;
      }

      const ext =
        ('extension' in item && item.extension
          ? item.extension
          : splitFilenameAndExtension(item.filename).extension) || 'none';
      extensionsCount[ext] = (extensionsCount[ext] ?? 0) + 1;

      if (item.workflowName) {
        workflowsCount[item.workflowName] = (workflowsCount[item.workflowName] ?? 0) + 1;
      }

      if ('metadata' in item && item.metadata) {
        if (item.metadata.categoryName) {
          categoriesCount[item.metadata.categoryName] =
            (categoriesCount[item.metadata.categoryName] ?? 0) + 1;
        }
        for (const t of item.metadata.tags) {
          tagsCount[t] = (tagsCount[t] ?? 0) + 1;
        }
      }
    }

    return {
      totalCount: records.length,
      completedCount,
      failedCount,
      cancelledCount,
      inProgressCount,
      queuedCount,
      generatedFileCount,
      urlDownloadCount,
      knownSizeBytes,
      knownSizeCount,
      unknownSizeCount,
      averageKnownSizeBytes:
        knownSizeCount > 0 ? Math.round(knownSizeBytes / knownSizeCount) : null,
      categoriesCount,
      tagsCount,
      extensionsCount,
      workflowsCount,
    };
  }
}
