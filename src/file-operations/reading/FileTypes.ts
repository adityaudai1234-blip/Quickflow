export type SupportedFileFormat = 'text' | 'csv' | 'json' | 'unknown';

export type SupportedTextEncoding = 'utf-8' | 'utf-16le' | 'utf-16be';

export type LineEndingNormalization = 'preserve' | 'lf' | 'crlf';

export type CsvDelimiterMode = ',' | ';' | '\t' | 'custom';

/**
 * Serializable file descriptor stored safely inside workflow variables or snapshots.
 * Never holds raw File handles or local OS filesystem paths.
 */
export interface SelectedFileReference {
  runtimeFileId: string;
  name: string;
  extension: string;
  size: number;
  sizeBytes: number;
  type: string;
  mimeType: string;
  lastModified: number;
  lastModifiedIso: string;
  detectedFormat: SupportedFileFormat;
  source: 'file_picker' | 'reimport_download' | 'runtime_binding';
  downloadId?: string;
}

export interface FileMetadata {
  name: string;
  extension: string;
  mimeType: string;
  sizeBytes: number;
  lastModified: number;
  lastModifiedIso: string;
  isEmpty: boolean;
  detectedFormat: SupportedFileFormat;
  matchesAcceptedTypes: boolean | null;
}

export interface FilePickerOptions {
  accept?: string[];
  multiple?: boolean;
  preferredApi?: 'input' | 'file_system_access_or_input';
  signal?: AbortSignal;
}

export interface FilePickerResult {
  cancelled: boolean;
  files: File[];
  references: SelectedFileReference[];
  usedApi: 'input_file' | 'file_system_access' | 'runtime_binding';
}

export interface FilePickerPromptRequest {
  requestId: string;
  nodeId?: string;
  nodeLabel?: string;
  accept: string[];
  multiple: boolean;
  reason: string;
  expectedFilename?: string;
  expectedSizeBytes?: number;
  downloadId?: string;
}

export interface ReadTextOptions {
  encoding?: string;
  maxFileSizeBytes?: number;
  maxChars?: number;
  lineEndings?: LineEndingNormalization;
  trimWhitespace?: boolean;
  stripBom?: boolean;
  signal?: AbortSignal;
}

export interface ReadTextResult {
  text: string;
  encoding: string;
  bomDetected: boolean;
  lineCount: number;
  charCount: number;
  totalCharCount: number;
  byteLength: number;
  truncated: boolean;
  isEmpty: boolean;
  metadata: FileMetadata;
}

export interface CsvParseWarning {
  row: number;
  code: 'missing_columns' | 'extra_columns' | 'duplicate_header' | 'empty_file';
  message: string;
}

export interface ReadCsvOptions {
  delimiter?: CsvDelimiterMode | string;
  customDelimiter?: string;
  firstRowHeaders?: boolean;
  customHeaders?: string[] | string;
  quoteChar?: string;
  escapeChar?: string;
  skipEmptyRows?: boolean;
  trimCellValues?: boolean;
  maxRows?: number;
  maxFileSizeBytes?: number;
  outputFormat?: 'objects' | 'arrays';
  encoding?: string;
  signal?: AbortSignal;
}

export interface ReadCsvResult {
  rows: Array<Record<string, string>> | string[][];
  headers: string[];
  rawRowCount: number;
  recordCount: number;
  truncated: boolean;
  warnings: CsvParseWarning[];
  delimiterUsed: string;
  metadata?: FileMetadata;
}

export interface ReadJsonOptions {
  jsonPath?: string;
  expectedRootType?: 'any' | 'object' | 'array';
  maxDepth?: number;
  maxFileSizeBytes?: number;
  encoding?: string;
  signal?: AbortSignal;
}

export interface ReadJsonResult {
  data: unknown;
  rootType: 'object' | 'array' | 'primitive';
  extractedFromPath?: string;
  topLevelCount: number;
  maxDepthObserved: number;
  metadata?: FileMetadata;
}

export interface FileValidationOptions {
  acceptedExtensions?: string[];
  acceptedMimeTypes?: string[];
  expectedFormat?: SupportedFileFormat | 'auto';
  minSizeBytes?: number;
  maxSizeBytes?: number;
  allowEmpty?: boolean;
  requiredCsvColumns?: string[];
  requiredJsonKeys?: string[];
  delimiter?: CsvDelimiterMode | string;
  customDelimiter?: string;
  encoding?: string;
  signal?: AbortSignal;
}

export interface FileValidationResult {
  isValid: boolean;
  status: 'valid' | 'invalid' | 'valid_with_warnings';
  detectedFormat: SupportedFileFormat;
  errors: string[];
  warnings: string[];
  metadata: FileMetadata;
  summary: string;
}

export interface FilePreviewData {
  format: SupportedFileFormat;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  encoding?: string;
  status: 'valid' | 'invalid' | 'valid_with_warnings';
  isTruncated: boolean;
  totalRecordCount?: number;
  previewedCount?: number;
  headers?: string[];
  csvRows?: Array<Record<string, unknown> | unknown[]>;
  jsonData?: unknown;
  textPreview?: string;
  lineCount?: number;
  errors: string[];
  warnings: string[];
  metadata: FileMetadata;
}

export interface DownloadMatchReport {
  downloadId?: string;
  expectedFilename?: string;
  selectedFilename: string;
  expectedSizeBytes?: number;
  selectedSizeBytes: number;
  expectedMimeType?: string;
  selectedMimeType: string;
  matchConfidence: 'exact' | 'probable' | 'mismatch' | 'unverified';
  differences: string[];
}

export interface ReimportDownloadedFileResult {
  reference: SelectedFileReference;
  metadata: FileMetadata;
  matchReport: DownloadMatchReport;
  parsed?: ReadTextResult | ReadCsvResult | ReadJsonResult;
  preview?: FilePreviewData;
}
