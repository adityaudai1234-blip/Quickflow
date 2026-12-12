export interface FileProcessingLimits {
  maxFileSizeBytes: number;
  maxCsvRows: number;
  maxPreviewRows: number;
  maxTextPreviewChars: number;
  maxJsonPreviewNodes: number;
  maxJsonDepth: number;
  maxConcurrentOperations: number;
  yieldBatchSize: number;
}

export const DEFAULT_FILE_PROCESSING_LIMITS: Readonly<FileProcessingLimits> = {
  maxFileSizeBytes: 20 * 1024 * 1024, // 20 MB
  maxCsvRows: 50_000,
  maxPreviewRows: 100,
  maxTextPreviewChars: 20_000,
  maxJsonPreviewNodes: 500,
  maxJsonDepth: 100,
  maxConcurrentOperations: 2,
  yieldBatchSize: 2500,
};

let activeLimits: FileProcessingLimits = { ...DEFAULT_FILE_PROCESSING_LIMITS };

export function getFileProcessingLimits(): FileProcessingLimits {
  return { ...activeLimits };
}

export function configureFileProcessingLimits(
  overrides: Partial<FileProcessingLimits>
): FileProcessingLimits {
  activeLimits = {
    maxFileSizeBytes:
      typeof overrides.maxFileSizeBytes === 'number' && overrides.maxFileSizeBytes > 0
        ? Math.floor(overrides.maxFileSizeBytes)
        : activeLimits.maxFileSizeBytes,
    maxCsvRows:
      typeof overrides.maxCsvRows === 'number' && overrides.maxCsvRows > 0
        ? Math.floor(overrides.maxCsvRows)
        : activeLimits.maxCsvRows,
    maxPreviewRows:
      typeof overrides.maxPreviewRows === 'number' && overrides.maxPreviewRows > 0
        ? Math.floor(overrides.maxPreviewRows)
        : activeLimits.maxPreviewRows,
    maxTextPreviewChars:
      typeof overrides.maxTextPreviewChars === 'number' && overrides.maxTextPreviewChars > 0
        ? Math.floor(overrides.maxTextPreviewChars)
        : activeLimits.maxTextPreviewChars,
    maxJsonPreviewNodes:
      typeof overrides.maxJsonPreviewNodes === 'number' && overrides.maxJsonPreviewNodes > 0
        ? Math.floor(overrides.maxJsonPreviewNodes)
        : activeLimits.maxJsonPreviewNodes,
    maxJsonDepth:
      typeof overrides.maxJsonDepth === 'number' && overrides.maxJsonDepth > 0
        ? Math.floor(overrides.maxJsonDepth)
        : activeLimits.maxJsonDepth,
    maxConcurrentOperations:
      typeof overrides.maxConcurrentOperations === 'number' && overrides.maxConcurrentOperations >= 1
        ? Math.min(8, Math.floor(overrides.maxConcurrentOperations))
        : activeLimits.maxConcurrentOperations,
    yieldBatchSize:
      typeof overrides.yieldBatchSize === 'number' && overrides.yieldBatchSize >= 100
        ? Math.floor(overrides.yieldBatchSize)
        : activeLimits.yieldBatchSize,
  };
  return { ...activeLimits };
}

export function resetFileProcessingLimits(): FileProcessingLimits {
  activeLimits = { ...DEFAULT_FILE_PROCESSING_LIMITS };
  return { ...activeLimits };
}
