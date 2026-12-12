import { hasSafePath } from '../../core/transformation/SafePathAndRegex';
import { getFileProcessingLimits } from './FileLimits';
import { fileMetadataService, parseAcceptTokens } from './FileMetadataService';
import { throwIfFileAborted } from './FileProcessingErrors';
import {
  FileValidationOptions,
  FileValidationResult,
  SupportedFileFormat,
} from './FileTypes';
import { TextFileReader } from './TextFileReader';
import { parseCsvText } from './parsers/CSVParser';
import { parseJsonText } from './parsers/JSONParser';

const FORMAT_MIME_COMPATIBILITY: Record<SupportedFileFormat, string[]> = {
  text: ['text/plain', 'text/markdown', 'text/csv', 'text/tab-separated-values', 'application/octet-stream'],
  csv: ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel', 'text/tab-separated-values', 'application/octet-stream'],
  json: ['application/json', 'text/json', 'text/plain', 'application/geo+json', 'application/octet-stream'],
  unknown: [],
};

export class FileValidationService {
  constructor(private readonly textReader = new TextFileReader()) {}

  async validateFile(
    file: File,
    options: FileValidationOptions = {}
  ): Promise<FileValidationResult> {
    throwIfFileAborted(options.signal, 'File validation');
    const limits = getFileProcessingLimits();
    const metadata = fileMetadataService.extractMetadata(file, options.acceptedExtensions);

    const errors: string[] = [];
    const warnings: string[] = [];

    const maxSizeBytes =
      typeof options.maxSizeBytes === 'number' && options.maxSizeBytes > 0
        ? Math.floor(options.maxSizeBytes)
        : limits.maxFileSizeBytes;
    const minSizeBytes =
      typeof options.minSizeBytes === 'number' && options.minSizeBytes >= 0
        ? Math.floor(options.minSizeBytes)
        : 0;

    // 1. Extension check
    const acceptedExts = parseAcceptTokens(options.acceptedExtensions).map((t) =>
      t.startsWith('.') ? t.slice(1) : t
    );
    if (acceptedExts.length > 0 && !acceptedExts.includes(metadata.extension)) {
      errors.push(
        `File extension ".${metadata.extension || 'none'}" is not in allowed extensions (${acceptedExts.join(', ')}).`
      );
    }

    // 2. MIME check
    const acceptedMimes = parseAcceptTokens(options.acceptedMimeTypes);
    if (acceptedMimes.length > 0) {
      const mimeOk = acceptedMimes.some((pattern) =>
        pattern.endsWith('/*')
          ? metadata.mimeType.startsWith(pattern.slice(0, -1))
          : metadata.mimeType === pattern
      );
      if (!mimeOk) {
        errors.push(
          `MIME type "${metadata.mimeType}" is not allowed (expected: ${acceptedMimes.join(', ')}).`
        );
      }
    }

    // 3. Size & Empty check
    if (metadata.sizeBytes > maxSizeBytes) {
      errors.push(
        `File size (${metadata.sizeBytes} bytes) exceeds maximum limit (${maxSizeBytes} bytes).`
      );
    }
    if (metadata.sizeBytes < minSizeBytes) {
      errors.push(
        `File size (${metadata.sizeBytes} bytes) is below minimum size (${minSizeBytes} bytes).`
      );
    }
    if (metadata.isEmpty && options.allowEmpty === false) {
      errors.push('File is empty (0 bytes).');
    }

    // Determine target format to inspect actual contents (never trust extension alone)
    const targetFormat: SupportedFileFormat =
      options.expectedFormat && options.expectedFormat !== 'auto'
        ? options.expectedFormat
        : metadata.detectedFormat;

    if (
      targetFormat !== 'unknown' &&
      file.type &&
      !FORMAT_MIME_COMPATIBILITY[targetFormat].includes(file.type.toLowerCase().split(';')[0].trim())
    ) {
      warnings.push(
        `Browser MIME type "${file.type}" differs from expected ${targetFormat.toUpperCase()} MIME types; validating actual content.`
      );
    }

    let detectedFormat: SupportedFileFormat = metadata.detectedFormat;

    // Only attempt content decode if file size is within safe readable bounds
    if (metadata.sizeBytes <= maxSizeBytes && !metadata.isEmpty) {
      try {
        const textResult = await this.textReader.readFile(file, {
          encoding: options.encoding || 'utf-8',
          maxFileSizeBytes: maxSizeBytes,
          stripBom: true,
          signal: options.signal,
        });

        if (targetFormat === 'json') {
          try {
            const parsedJson = parseJsonText(textResult.text, {
              maxDepth: limits.maxJsonDepth,
              signal: options.signal,
            });
            detectedFormat = 'json';

            const requiredKeys = (options.requiredJsonKeys || []).map((k) => k.trim()).filter(Boolean);
            if (requiredKeys.length > 0) {
              const targetObj = Array.isArray(parsedJson.data)
                ? parsedJson.data[0]
                : parsedJson.data;
              if (!targetObj || typeof targetObj !== 'object') {
                errors.push(
                  `Cannot verify required JSON keys (${requiredKeys.join(', ')}) because JSON payload contains no object.`
                );
              } else {
                const missing = requiredKeys.filter((k) => !hasSafePath(targetObj, k));
                if (missing.length > 0) {
                  errors.push(`Missing required JSON key(s): ${missing.join(', ')}.`);
                }
              }
            }
          } catch (err) {
            errors.push(err instanceof Error ? err.message : 'Invalid JSON file content.');
          }
        } else if (targetFormat === 'csv') {
          try {
            const parsedCsv = await parseCsvText(textResult.text, {
              delimiter: options.delimiter,
              customDelimiter: options.customDelimiter,
              firstRowHeaders: true,
              signal: options.signal,
            });
            detectedFormat = 'csv';

            for (const w of parsedCsv.warnings) {
              if (w.code !== 'empty_file') {
                warnings.push(w.message);
              }
            }

            const requiredCols = (options.requiredCsvColumns || [])
              .map((c) => c.trim())
              .filter(Boolean);
            if (requiredCols.length > 0) {
              const headerSet = new Set(parsedCsv.headers);
              const missingCols = requiredCols.filter((c) => !headerSet.has(c));
              if (missingCols.length > 0) {
                errors.push(`Missing required CSV column(s): ${missingCols.join(', ')}.`);
              }
            }
          } catch (err) {
            errors.push(err instanceof Error ? err.message : 'Invalid CSV file content.');
          }
        } else if (targetFormat === 'text') {
          detectedFormat = 'text';
        }
      } catch (err) {
        errors.push(err instanceof Error ? err.message : 'Failed to inspect file content.');
      }
    }

    const isValid = errors.length === 0;
    const status: FileValidationResult['status'] = !isValid
      ? 'invalid'
      : warnings.length > 0
      ? 'valid_with_warnings'
      : 'valid';

    const summary = isValid
      ? warnings.length > 0
        ? `Valid ${detectedFormat.toUpperCase()} with ${warnings.length} warning(s)`
        : `Valid ${detectedFormat.toUpperCase()} (${metadata.sizeBytes} bytes)`
      : `Validation failed: ${errors[0]}`;

    return {
      isValid,
      status,
      detectedFormat,
      errors,
      warnings,
      metadata,
      summary,
    };
  }
}

export const fileValidationService = new FileValidationService();
