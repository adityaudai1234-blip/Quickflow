import { FileMetadata, SupportedFileFormat } from './FileTypes';

const TEXT_EXTENSIONS = new Set(['txt', 'text', 'log', 'md', 'markdown', 'tsv', 'ini', 'cfg']);
const CSV_EXTENSIONS = new Set(['csv', 'tsv']);
const JSON_EXTENSIONS = new Set(['json', 'jsonl', 'geojson']);

/**
 * Strips any directory components so QuickFlow never exposes local OS filesystem paths.
 */
export function sanitizeFileBasename(rawName: string): string {
  const trimmed = String(rawName || '').trim();
  if (!trimmed) return 'unnamed_file';
  const segments = trimmed.split(/[/\\]/);
  const last = segments[segments.length - 1]?.trim();
  return last || 'unnamed_file';
}

export function extractFileExtension(filename: string): string {
  const base = sanitizeFileBasename(filename);
  const lastDot = base.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === base.length - 1) return '';
  return base.slice(lastDot + 1).toLowerCase();
}

export function normalizeMimeType(rawType: string | undefined, extension: string): string {
  const clean = (rawType || '').split(';')[0].trim().toLowerCase();
  if (clean) return clean;
  if (extension === 'csv') return 'text/csv';
  if (extension === 'tsv') return 'text/tab-separated-values';
  if (extension === 'json' || extension === 'jsonl' || extension === 'geojson') {
    return 'application/json';
  }
  if (TEXT_EXTENSIONS.has(extension)) return 'text/plain';
  return 'application/octet-stream';
}

export function detectExtensionFormat(
  filename: string,
  mimeType?: string
): SupportedFileFormat {
  const ext = extractFileExtension(filename);
  const cleanMime = (mimeType || '').split(';')[0].trim().toLowerCase();

  if (ext === 'csv' || cleanMime === 'text/csv' || cleanMime === 'application/csv') {
    return 'csv';
  }
  if (ext === 'json' || cleanMime === 'application/json' || cleanMime.endsWith('+json')) {
    return 'json';
  }
  if (ext === 'tsv') {
    return 'csv';
  }
  if (TEXT_EXTENSIONS.has(ext) || cleanMime.startsWith('text/')) {
    return 'text';
  }
  if (JSON_EXTENSIONS.has(ext)) return 'json';
  if (CSV_EXTENSIONS.has(ext)) return 'csv';
  return 'unknown';
}

export function parseAcceptTokens(accept?: string[] | string): string[] {
  if (!accept) return [];
  const rawList = Array.isArray(accept) ? accept : accept.split(',');
  return rawList
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function matchesAcceptedFileTypes(
  filename: string,
  mimeType: string,
  accept?: string[] | string
): boolean | null {
  const tokens = parseAcceptTokens(accept);
  if (tokens.length === 0) return null;

  const ext = extractFileExtension(filename);
  const normalizedMime = normalizeMimeType(mimeType, ext);

  return tokens.some((token) => {
    if (token === '*' || token === '*/*') return true;
    if (token.startsWith('.')) {
      return ext === token.slice(1);
    }
    if (token.endsWith('/*')) {
      const prefix = token.slice(0, -1); // e.g. 'text/'
      return normalizedMime.startsWith(prefix);
    }
    if (token.includes('/')) {
      return normalizedMime === token;
    }
    return ext === token;
  });
}

export function isLikelyBinaryBytes(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 4096);
  if (sampleLen === 0) return false;

  // Detect UTF-16 BOMs first — UTF-16 legitimately contains 0x00 bytes
  if (
    sampleLen >= 2 &&
    ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))
  ) {
    return false;
  }

  let suspiciousCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) return true;
    if (b < 0x09 || (b > 0x0d && b < 0x20)) {
      suspiciousCount++;
    }
  }
  return suspiciousCount / sampleLen > 0.15;
}

export class FileMetadataService {
  extractMetadata(
    file: Pick<File, 'name' | 'size' | 'type' | 'lastModified'>,
    acceptedTypes?: string[] | string
  ): FileMetadata {
    const name = sanitizeFileBasename(file.name);
    const extension = extractFileExtension(name);
    const sizeBytes = typeof file.size === 'number' && Number.isFinite(file.size) ? Math.max(0, file.size) : 0;
    const mimeType = normalizeMimeType(file.type, extension);
    const lastModified =
      typeof file.lastModified === 'number' && Number.isFinite(file.lastModified)
        ? file.lastModified
        : 0;
    const lastModifiedIso = lastModified > 0 ? new Date(lastModified).toISOString() : '';

    return {
      name,
      extension,
      mimeType,
      sizeBytes,
      lastModified,
      lastModifiedIso,
      isEmpty: sizeBytes === 0,
      detectedFormat: detectExtensionFormat(name, mimeType),
      matchesAcceptedTypes: matchesAcceptedFileTypes(name, mimeType, acceptedTypes),
    };
  }
}

export const fileMetadataService = new FileMetadataService();
