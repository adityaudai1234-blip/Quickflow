import { FORBIDDEN_PATH_KEYS } from '../../core/transformation/SafePathAndRegex';
import { getFileProcessingLimits } from './FileLimits';
import { fileMetadataService } from './FileMetadataService';
import { FilePreviewData, ReadCsvResult, ReadJsonResult, ReadTextResult } from './FileTypes';

function boundJsonForPreview(
  value: unknown,
  budget: { remaining: number; truncated: boolean },
  depth = 0
): unknown {
  if (depth > 8 || budget.remaining <= 0) {
    budget.truncated = true;
    return '[Preview truncated]';
  }
  budget.remaining--;

  if (value === null || typeof value !== 'object') {
    return value;
  }

  if (Array.isArray(value)) {
    const cap = Math.min(value.length, 25);
    if (value.length > cap) budget.truncated = true;
    return value.slice(0, cap).map((item) => boundJsonForPreview(item, budget, depth + 1));
  }

  const out: Record<string, unknown> = {};
  const keys = Object.keys(value as Record<string, unknown>);
  const cap = Math.min(keys.length, 40);
  if (keys.length > cap) budget.truncated = true;
  for (let i = 0; i < cap; i++) {
    const k = keys[i];
    if (FORBIDDEN_PATH_KEYS.has(k)) continue;
    out[k] = boundJsonForPreview((value as Record<string, unknown>)[k], budget, depth + 1);
  }
  return out;
}

export class FilePreviewService {
  fromTextResult(file: File, result: ReadTextResult): FilePreviewData {
    const limits = getFileProcessingLimits();
    const previewLimit = limits.maxTextPreviewChars;
    const truncatedByPreview = result.text.length > previewLimit;
    const textPreview = truncatedByPreview
      ? result.text.slice(0, previewLimit)
      : result.text;

    return {
      format: result.metadata.detectedFormat === 'unknown' ? 'text' : result.metadata.detectedFormat,
      filename: result.metadata.name,
      mimeType: result.metadata.mimeType,
      sizeBytes: result.metadata.sizeBytes,
      encoding: result.encoding,
      status: result.isEmpty ? 'valid_with_warnings' : 'valid',
      isTruncated: result.truncated || truncatedByPreview,
      totalRecordCount: result.lineCount,
      previewedCount: textPreview ? textPreview.split(/\r\n|\r|\n/).length : 0,
      textPreview,
      lineCount: result.lineCount,
      errors: [],
      warnings: result.isEmpty ? ['File is empty (0 bytes).'] : [],
      metadata: result.metadata,
    };
  }

  fromCsvResult(file: File, result: ReadCsvResult): FilePreviewData {
    const limits = getFileProcessingLimits();
    const metadata = result.metadata ?? fileMetadataService.extractMetadata(file);
    const maxPreview = limits.maxPreviewRows;
    const previewRows = result.rows.slice(0, maxPreview);
    const warnings = result.warnings.map((w) => w.message);

    return {
      format: 'csv',
      filename: metadata.name,
      mimeType: metadata.mimeType,
      sizeBytes: metadata.sizeBytes,
      status: warnings.length > 0 ? 'valid_with_warnings' : 'valid',
      isTruncated: result.truncated || result.rows.length > maxPreview,
      totalRecordCount: result.recordCount,
      previewedCount: previewRows.length,
      headers: result.headers,
      csvRows: previewRows,
      errors: [],
      warnings,
      metadata,
    };
  }

  fromJsonResult(file: File, result: ReadJsonResult): FilePreviewData {
    const limits = getFileProcessingLimits();
    const metadata = result.metadata ?? fileMetadataService.extractMetadata(file);
    const budget = { remaining: limits.maxJsonPreviewNodes, truncated: false };
    const boundedJson = boundJsonForPreview(result.data, budget, 0);

    return {
      format: 'json',
      filename: metadata.name,
      mimeType: metadata.mimeType,
      sizeBytes: metadata.sizeBytes,
      status: 'valid',
      isTruncated: budget.truncated,
      totalRecordCount: result.topLevelCount,
      previewedCount: Array.isArray(boundedJson) ? boundedJson.length : result.topLevelCount,
      jsonData: boundedJson,
      errors: [],
      warnings: budget.truncated ? ['JSON preview capped for responsiveness.'] : [],
      metadata,
    };
  }
}

export const filePreviewService = new FilePreviewService();
