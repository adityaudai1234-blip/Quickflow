import { getFileProcessingLimits } from './FileLimits';
import { fileMetadataService, isLikelyBinaryBytes } from './FileMetadataService';
import { FileProcessingError, throwIfFileAborted } from './FileProcessingErrors';
import { ReadTextOptions, ReadTextResult, SupportedTextEncoding } from './FileTypes';

const SUPPORTED_ENCODINGS = new Set<string>(['auto', 'utf-8', 'utf8', 'utf-16le', 'utf-16be']);

function normalizeEncodingName(raw: string | undefined): 'auto' | SupportedTextEncoding {
  const cleaned = (raw || 'utf-8').trim().toLowerCase();
  if (!SUPPORTED_ENCODINGS.has(cleaned)) {
    throw new FileProcessingError(
      'INVALID_ENCODING',
      `Unsupported text encoding "${raw}". Supported encodings: auto, utf-8, utf-16le, utf-16be.`
    );
  }
  if (cleaned === 'utf8') return 'utf-8';
  return cleaned as 'auto' | SupportedTextEncoding;
}

export async function readBlobBytes(file: Blob, signal?: AbortSignal): Promise<Uint8Array> {
  throwIfFileAborted(signal, 'Reading file bytes');
  if (typeof file.arrayBuffer === 'function') {
    try {
      const buf = await file.arrayBuffer();
      throwIfFileAborted(signal, 'Reading file bytes');
      return new Uint8Array(buf);
    } catch (err) {
      if (err instanceof FileProcessingError) throw err;
      throw new FileProcessingError(
        'FILE_READ_FAILED',
        err instanceof Error ? `Failed to read file bytes: ${err.message}` : 'Failed to read file bytes.'
      );
    }
  }

  if (typeof FileReader !== 'undefined') {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      const onAbort = () => {
        try {
          reader.abort();
        } catch {
          // Ignore abort cleanup error
        }
        reject(new FileProcessingError('EXECUTION_CANCELLED', 'File reading was cancelled.'));
      };
      signal?.addEventListener('abort', onAbort, { once: true });
      reader.onload = () => {
        signal?.removeEventListener('abort', onAbort);
        if (reader.result instanceof ArrayBuffer) {
          resolve(new Uint8Array(reader.result));
        } else {
          reject(new FileProcessingError('FILE_READ_FAILED', 'Unexpected FileReader buffer result.'));
        }
      };
      reader.onerror = () => {
        signal?.removeEventListener('abort', onAbort);
        reject(
          new FileProcessingError(
            'FILE_READ_FAILED',
            reader.error?.message || 'Failed to read local file.'
          )
        );
      };
      reader.readAsArrayBuffer(file);
    });
  }

  if (typeof (file as unknown as { text?: () => Promise<string> }).text === 'function') {
    const txt = await (file as unknown as { text: () => Promise<string> }).text();
    throwIfFileAborted(signal, 'Reading file bytes');
    return new TextEncoder().encode(txt);
  }

  throw new FileProcessingError('FILE_READ_FAILED', 'Current environment cannot read File bytes.');
}

function detectBomEncoding(bytes: Uint8Array): {
  bomEncoding: SupportedTextEncoding | null;
  bomBytes: number;
} {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { bomEncoding: 'utf-8', bomBytes: 3 };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { bomEncoding: 'utf-16le', bomBytes: 2 };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { bomEncoding: 'utf-16be', bomBytes: 2 };
  }
  return { bomEncoding: null, bomBytes: 0 };
}

export function decodeBytesSafely(
  bytes: Uint8Array,
  requestedEncoding = 'utf-8',
  stripBom = true
): { text: string; encodingUsed: SupportedTextEncoding; bomDetected: boolean } {
  const normalized = normalizeEncodingName(requestedEncoding);
  const { bomEncoding, bomBytes } = detectBomEncoding(bytes);

  if (bytes.length > 0 && !bomEncoding && isLikelyBinaryBytes(bytes)) {
    throw new FileProcessingError(
      'INVALID_ENCODING',
      'File appears to contain binary NUL or control bytes and cannot be safely decoded as text.'
    );
  }

  let effectiveEncoding: SupportedTextEncoding;
  if (normalized === 'auto') {
    effectiveEncoding = bomEncoding ?? 'utf-8';
  } else {
    effectiveEncoding = normalized;
  }

  // If explicit encoding mismatches UTF-16 BOM or UTF-16 is requested on non-even length bytes
  if (
    (effectiveEncoding === 'utf-16le' || effectiveEncoding === 'utf-16be') &&
    bytes.length % 2 !== 0
  ) {
    throw new FileProcessingError(
      'INVALID_ENCODING',
      `Invalid ${effectiveEncoding.toUpperCase()} byte stream: odd byte count (${bytes.length}).`
    );
  }

  const sliceOffset =
    stripBom && bomEncoding && bomEncoding === effectiveEncoding ? bomBytes : 0;
  const payload = sliceOffset > 0 ? bytes.subarray(sliceOffset) : bytes;

  try {
    const decoder = new TextDecoder(effectiveEncoding, { fatal: true, ignoreBOM: stripBom });
    let decoded = decoder.decode(payload);
    if (stripBom && decoded.charCodeAt(0) === 0xfeff) {
      decoded = decoded.slice(1);
    }
    return {
      text: decoded,
      encodingUsed: effectiveEncoding,
      bomDetected: bomEncoding !== null,
    };
  } catch (err) {
    throw new FileProcessingError(
      'INVALID_ENCODING',
      `Failed to decode file using ${effectiveEncoding.toUpperCase()}: ${
        err instanceof Error ? err.message : 'invalid byte sequence'
      }.`
    );
  }
}

export class TextFileReader {
  async readFile(file: File, options: ReadTextOptions = {}): Promise<ReadTextResult> {
    throwIfFileAborted(options.signal, 'Text file reading');
    const limits = getFileProcessingLimits();
    const maxBytes =
      typeof options.maxFileSizeBytes === 'number' && options.maxFileSizeBytes > 0
        ? Math.floor(options.maxFileSizeBytes)
        : limits.maxFileSizeBytes;

    const metadata = fileMetadataService.extractMetadata(file);
    if (metadata.sizeBytes > maxBytes) {
      throw new FileProcessingError(
        'FILE_SIZE_LIMIT_EXCEEDED',
        `File "${metadata.name}" (${metadata.sizeBytes} bytes) exceeds maximum allowed limit (${maxBytes} bytes).`
      );
    }

    const bytes = await readBlobBytes(file, options.signal);
    if (bytes.byteLength > maxBytes) {
      throw new FileProcessingError(
        'FILE_SIZE_LIMIT_EXCEEDED',
        `File "${metadata.name}" (${bytes.byteLength} bytes) exceeds maximum allowed limit (${maxBytes} bytes).`
      );
    }

    if (bytes.byteLength === 0) {
      return {
        text: '',
        encoding: options.encoding && options.encoding !== 'auto' ? options.encoding : 'utf-8',
        bomDetected: false,
        lineCount: 0,
        charCount: 0,
        totalCharCount: 0,
        byteLength: 0,
        truncated: false,
        isEmpty: true,
        metadata,
      };
    }

    const { text: decoded, encodingUsed, bomDetected } = decodeBytesSafely(
      bytes,
      options.encoding || 'utf-8',
      options.stripBom !== false
    );

    let processed = decoded;
    if (options.lineEndings === 'lf') {
      processed = processed.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    } else if (options.lineEndings === 'crlf') {
      processed = processed.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, '\r\n');
    }

    if (options.trimWhitespace) {
      processed = processed.trim();
    }

    const totalCharCount = processed.length;
    const maxChars =
      typeof options.maxChars === 'number' && options.maxChars > 0
        ? Math.floor(options.maxChars)
        : undefined;
    const truncated = maxChars !== undefined && processed.length > maxChars;
    const finalText = truncated ? processed.slice(0, maxChars) : processed;
    const lineCount = finalText.length === 0 ? 0 : finalText.split(/\r\n|\r|\n/).length;

    return {
      text: finalText,
      encoding: encodingUsed,
      bomDetected,
      lineCount,
      charCount: finalText.length,
      totalCharCount,
      byteLength: bytes.byteLength,
      truncated,
      isEmpty: finalText.length === 0,
      metadata,
    };
  }
}

export const textFileReader = new TextFileReader();
