import type { DownloadManager } from '../../services/downloads/DownloadManager';
import { QuickFlowDownload } from '../../services/downloads/DownloadTypes';
import { CSVFileReader } from './CSVFileReader';
import { getFileProcessingLimits } from './FileLimits';
import { fileMetadataService, sanitizeFileBasename } from './FileMetadataService';
import { FilePickerService, filePickerService } from './FilePickerService';
import { FileProcessingError, throwIfFileAborted } from './FileProcessingErrors';
import { FilePreviewService } from './FilePreviewService';
import {
  DownloadMatchReport,
  FileMetadata,
  FilePreviewData,
  FileValidationOptions,
  FileValidationResult,
  ReadCsvOptions,
  ReadCsvResult,
  ReadJsonOptions,
  ReadJsonResult,
  ReadTextOptions,
  ReadTextResult,
  ReimportDownloadedFileResult,
  SelectedFileReference,
} from './FileTypes';
import { FileValidationService } from './FileValidationService';
import { JSONFileReader } from './JSONFileReader';
import { TextFileReader } from './TextFileReader';
import { parseCsvText } from './parsers/CSVParser';
import { parseJsonText } from './parsers/JSONParser';

export function isSelectedFileReference(value: unknown): value is SelectedFileReference {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const rec = value as Record<string, unknown>;
  return typeof rec.runtimeFileId === 'string' && typeof rec.name === 'string';
}

export class FileReaderService {
  public readonly picker: FilePickerService;
  public readonly textReader = new TextFileReader();
  public readonly csvReader = new CSVFileReader(this.textReader);
  public readonly jsonReader = new JSONFileReader(this.textReader);
  public readonly validator = new FileValidationService(this.textReader);
  public readonly previewer = new FilePreviewService();

  private activeOps = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(
    picker?: FilePickerService,
    private readonly downloads?: DownloadManager
  ) {
    this.picker = picker ?? filePickerService;
  }

  private async withConcurrencySlot<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    throwIfFileAborted(signal, 'File operation');
    const maxConcurrent = getFileProcessingLimits().maxConcurrentOperations;
    if (this.activeOps >= maxConcurrent) {
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => {
          const idx = this.waiters.indexOf(wake);
          if (idx >= 0) this.waiters.splice(idx, 1);
          reject(new FileProcessingError('EXECUTION_CANCELLED', 'Queued file operation cancelled.'));
        };
        const wake = () => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        this.waiters.push(wake);
      });
    }
    this.activeOps++;
    try {
      return await fn();
    } finally {
      this.activeOps = Math.max(0, this.activeOps - 1);
      const next = this.waiters.shift();
      if (next) next();
    }
  }

  /**
   * Resolves a File object from a File instance, a SelectedFileReference, an array (first element),
   * or a runtimeFileId string. Fails cleanly if the runtime handle expired after restart.
   */
  resolveFileHandle(input: unknown): { file: File; reference?: SelectedFileReference } {
    if (typeof File !== 'undefined' && input instanceof File) {
      return { file: input };
    }
    if (Array.isArray(input) && input.length > 0) {
      return this.resolveFileHandle(input[0]);
    }
    if (isSelectedFileReference(input)) {
      const live = this.picker.getFile(input.runtimeFileId);
      if (!live) {
        throw new FileProcessingError(
          'FILE_REFERENCE_EXPIRED',
          `File "${input.name}" is no longer available in memory (workflow restarted or handle released). Please re-select the local file.`
        );
      }
      return { file: live, reference: input };
    }
    if (typeof input === 'string' && input.startsWith('rf_')) {
      const live = this.picker.getFile(input);
      if (!live) {
        throw new FileProcessingError(
          'FILE_REFERENCE_EXPIRED',
          `File reference "${input}" is no longer available in memory. Please re-select the local file.`
        );
      }
      return { file: live };
    }
    throw new FileProcessingError(
      'MISSING_FILE',
      'No selected file reference found. Add a Select File or Read Downloaded File block first.'
    );
  }

  getMetadata(input: unknown, acceptedTypes?: string[] | string): FileMetadata {
    const { file } = this.resolveFileHandle(input);
    return fileMetadataService.extractMetadata(file, acceptedTypes);
  }

  async readTextFile(input: unknown, options: ReadTextOptions = {}): Promise<ReadTextResult> {
    const { file } = this.resolveFileHandle(input);
    return await this.withConcurrencySlot(
      () => this.textReader.readFile(file, options),
      options.signal
    );
  }

  async readCsvFile(input: unknown, options: ReadCsvOptions = {}): Promise<ReadCsvResult> {
    const { file } = this.resolveFileHandle(input);
    return await this.withConcurrencySlot(
      () => this.csvReader.readFile(file, options),
      options.signal
    );
  }

  async readJsonFile(input: unknown, options: ReadJsonOptions = {}): Promise<ReadJsonResult> {
    const { file } = this.resolveFileHandle(input);
    return await this.withConcurrencySlot(
      () => this.jsonReader.readFile(file, options),
      options.signal
    );
  }

  async parseCsvContent(content: unknown, options: ReadCsvOptions = {}): Promise<ReadCsvResult> {
    throwIfFileAborted(options.signal, 'CSV content parsing');
    const text = this.extractStringPayload(content, 'CSV');
    return await parseCsvText(text, options);
  }

  parseJsonContent(content: unknown, options: ReadJsonOptions = {}): ReadJsonResult {
    throwIfFileAborted(options.signal, 'JSON content parsing');
    if (typeof content === 'string') {
      return parseJsonText(content, options);
    }
    // Accept Phase 14 GeneratedFileData ({ content, format, ... }) seamlessly
    if (
      content &&
      typeof content === 'object' &&
      !Array.isArray(content) &&
      typeof (content as { content?: unknown }).content === 'string'
    ) {
      return parseJsonText((content as { content: string }).content, options);
    }
    // If workflow variable already holds a parsed object/array, run JSON path/root-type check via re-serialization guard or reject
    throw new FileProcessingError(
      'INVALID_INPUT_TYPE',
      'Parse JSON Content requires a JSON string or generated file variable containing JSON text.'
    );
  }

  private extractStringPayload(value: unknown, label: string): string {
    if (typeof value === 'string') return value;
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      typeof (value as { content?: unknown }).content === 'string'
    ) {
      return (value as { content: string }).content;
    }
    throw new FileProcessingError(
      'INVALID_INPUT_TYPE',
      `Parse ${label} Content requires a string or generated file object containing text.`
    );
  }

  async validateFile(
    input: unknown,
    options: FileValidationOptions = {}
  ): Promise<FileValidationResult> {
    const { file } = this.resolveFileHandle(input);
    return await this.withConcurrencySlot(
      () => this.validator.validateFile(file, options),
      options.signal
    );
  }

  async buildFilePreview(
    input: unknown,
    options?: { delimiter?: string; customDelimiter?: string; encoding?: string; signal?: AbortSignal }
  ): Promise<FilePreviewData> {
    const { file } = this.resolveFileHandle(input);
    const meta = fileMetadataService.extractMetadata(file);
    const validation = await this.validateFile(file, {
      encoding: options?.encoding,
      delimiter: options?.delimiter,
      customDelimiter: options?.customDelimiter,
      signal: options?.signal,
    });

    if (!validation.isValid) {
      return {
        format: validation.detectedFormat,
        filename: meta.name,
        mimeType: meta.mimeType,
        sizeBytes: meta.sizeBytes,
        status: 'invalid',
        isTruncated: false,
        errors: validation.errors,
        warnings: validation.warnings,
        metadata: meta,
      };
    }

    if (validation.detectedFormat === 'csv') {
      const csv = await this.readCsvFile(file, {
        delimiter: options?.delimiter,
        customDelimiter: options?.customDelimiter,
        encoding: options?.encoding,
        signal: options?.signal,
      });
      const preview = this.previewer.fromCsvResult(file, csv);
      return {
        ...preview,
        warnings: [...new Set([...validation.warnings, ...preview.warnings])],
      };
    }

    if (validation.detectedFormat === 'json') {
      const json = await this.readJsonFile(file, {
        encoding: options?.encoding,
        signal: options?.signal,
      });
      return this.previewer.fromJsonResult(file, json);
    }

    const txt = await this.readTextFile(file, {
      encoding: options?.encoding,
      signal: options?.signal,
    });
    return this.previewer.fromTextResult(file, txt);
  }

  verifyDownloadedFileMatch(
    file: File,
    downloadRecord?: Partial<QuickFlowDownload> | null
  ): DownloadMatchReport {
    const meta = fileMetadataService.extractMetadata(file);
    if (!downloadRecord) {
      return {
        selectedFilename: meta.name,
        selectedSizeBytes: meta.sizeBytes,
        selectedMimeType: meta.mimeType,
        matchConfidence: 'unverified',
        differences: [],
      };
    }

    const expectedFilename = downloadRecord.filename
      ? sanitizeFileBasename(downloadRecord.filename)
      : undefined;
    const expectedSizeBytes =
      typeof downloadRecord.totalBytes === 'number' && downloadRecord.totalBytes > 0
        ? downloadRecord.totalBytes
        : typeof downloadRecord.bytesReceived === 'number' && downloadRecord.bytesReceived > 0
        ? downloadRecord.bytesReceived
        : undefined;
    const expectedMimeType = downloadRecord.mimeType?.split(';')[0].trim().toLowerCase();

    const differences: string[] = [];
    if (expectedFilename && expectedFilename.toLowerCase() !== meta.name.toLowerCase()) {
      differences.push(
        `Filename differs (expected "${expectedFilename}", selected "${meta.name}").`
      );
    }
    if (expectedSizeBytes !== undefined && expectedSizeBytes !== meta.sizeBytes) {
      differences.push(
        `File size differs (expected ${expectedSizeBytes} bytes, selected ${meta.sizeBytes} bytes).`
      );
    }
    if (
      expectedMimeType &&
      meta.mimeType &&
      expectedMimeType !== 'application/octet-stream' &&
      meta.mimeType !== 'application/octet-stream' &&
      expectedMimeType !== meta.mimeType
    ) {
      differences.push(
        `MIME type differs (expected "${expectedMimeType}", selected "${meta.mimeType}").`
      );
    }

    const filenameMatched =
      Boolean(expectedFilename) && expectedFilename!.toLowerCase() === meta.name.toLowerCase();
    const sizeMatched =
      expectedSizeBytes !== undefined && expectedSizeBytes === meta.sizeBytes;

    let matchConfidence: DownloadMatchReport['matchConfidence'];
    if (differences.length === 0 && (filenameMatched || sizeMatched)) {
      matchConfidence = filenameMatched && (sizeMatched || expectedSizeBytes === undefined) ? 'exact' : 'probable';
    } else if (filenameMatched && !sizeMatched) {
      matchConfidence = 'probable';
    } else if (differences.length > 0) {
      matchConfidence = 'mismatch';
    } else {
      matchConfidence = 'unverified';
    }

    return {
      downloadId: downloadRecord.id,
      expectedFilename,
      selectedFilename: meta.name,
      expectedSizeBytes,
      selectedSizeBytes: meta.sizeBytes,
      expectedMimeType,
      selectedMimeType: meta.mimeType,
      matchConfidence,
      differences,
    };
  }

  /**
   * Matches an explicitly user-selected local File against a tracked QuickFlow download record.
   * Never silently accesses disk or Downloads folders without user selection.
   */
  async reimportDownloadedFile(options: {
    file: File;
    downloadId?: string;
    expectedDownload?: Partial<QuickFlowDownload>;
    failOnMismatch?: boolean;
    parseMode?: 'auto' | 'none' | 'text' | 'csv' | 'json';
    csvOptions?: ReadCsvOptions;
    jsonOptions?: ReadJsonOptions;
    textOptions?: ReadTextOptions;
    signal?: AbortSignal;
  }): Promise<ReimportDownloadedFileResult> {
    throwIfFileAborted(options.signal, 'Downloaded file re-import');

    let downloadRecord: Partial<QuickFlowDownload> | undefined = options.expectedDownload;
    if (!downloadRecord && options.downloadId && this.downloads) {
      const found =
        this.downloads.tracker.findByAnyId(options.downloadId) ??
        (await this.downloads.getDownloadInfo(options.downloadId));
      if (found) {
        downloadRecord = {
          id: String(found.id),
          filename: found.filename,
          totalBytes: found.totalBytes,
          bytesReceived: found.bytesReceived,
          relativePath: 'relativePath' in found ? found.relativePath : found.filename,
          mimeType: 'mimeType' in found ? found.mimeType : (found as { mime?: string }).mime,
        };
      }
    }

    const matchReport = this.verifyDownloadedFileMatch(options.file, downloadRecord);
    if (options.failOnMismatch && matchReport.matchConfidence === 'mismatch') {
      throw new FileProcessingError(
        'VALIDATION_FAILED',
        `Selected file "${matchReport.selectedFilename}" does not match expected downloaded file: ${matchReport.differences.join(' ')}`
      );
    }

    const reference = this.picker.registerFile(
      options.file,
      'reimport_download',
      downloadRecord?.id || options.downloadId
    );
    const metadata = fileMetadataService.extractMetadata(options.file);

    let parsed: ReimportDownloadedFileResult['parsed'];
    const parseMode = options.parseMode ?? 'auto';
    const effectiveMode =
      parseMode === 'auto'
        ? metadata.detectedFormat === 'csv'
          ? 'csv'
          : metadata.detectedFormat === 'json'
          ? 'json'
          : 'text'
        : parseMode;

    if (effectiveMode === 'csv') {
      parsed = await this.readCsvFile(options.file, {
        ...options.csvOptions,
        signal: options.signal,
      });
    } else if (effectiveMode === 'json') {
      parsed = await this.readJsonFile(options.file, {
        ...options.jsonOptions,
        signal: options.signal,
      });
    } else if (effectiveMode === 'text') {
      parsed = await this.readTextFile(options.file, {
        ...options.textOptions,
        signal: options.signal,
      });
    }

    return {
      reference,
      metadata,
      matchReport,
      parsed,
    };
  }
}

export const sharedFileReaderService = new FileReaderService(filePickerService);
