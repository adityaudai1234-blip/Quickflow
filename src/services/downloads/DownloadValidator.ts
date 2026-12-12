import { MAX_DOWNLOAD_FILE_BYTES } from './DownloadTypes';

const FORBIDDEN_SCHEMES = ['javascript:', 'vbscript:', 'file:', 'about:', 'chrome:', 'chrome-extension:', 'moz-extension:'];
const INVALID_PATH_CHARS_REGEX = /[<>:"|?*\u0000-\u001F]/;
const RESERVED_WINDOWS_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);

export interface UrlValidationResult {
  valid: boolean;
  url?: string;
  error?: string;
  errorCode?: 'INVALID_URL' | 'UNSUPPORTED_URL_SCHEME';
}

export interface PathValidationResult {
  valid: boolean;
  relativePath?: string;
  filename?: string;
  subfolder?: string;
  error?: string;
}

export function validateDownloadUrl(rawUrl: unknown, baseUrl?: string): UrlValidationResult {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return {
      valid: false,
      error: 'Download URL cannot be empty.',
      errorCode: 'INVALID_URL',
    };
  }

  const trimmed = rawUrl.trim();
  if (trimmed.length > 4096) {
    return {
      valid: false,
      error: 'Download URL exceeds maximum allowed length (4096 chars).',
      errorCode: 'INVALID_URL',
    };
  }

  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:')) {
    return {
      valid: false,
      error: 'Direct user-supplied data: or blob: URLs are not permitted for Download File. Use Download Generated File instead.',
      errorCode: 'UNSUPPORTED_URL_SCHEME',
    };
  }
  if (FORBIDDEN_SCHEMES.some((scheme) => lower.startsWith(scheme))) {
    return {
      valid: false,
      error: `Unsupported or restricted URL scheme in "${trimmed}". Only http:// and https:// URLs are permitted.`,
      errorCode: 'UNSUPPORTED_URL_SCHEME',
    };
  }

  try {
    const parsed =
      baseUrl && /^https?:\/\//i.test(baseUrl)
        ? new URL(trimmed, baseUrl)
        : new URL(trimmed);

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return {
        valid: false,
        error: `Unsupported protocol "${parsed.protocol}". Only http: and https: URLs are permitted.`,
        errorCode: 'UNSUPPORTED_URL_SCHEME',
      };
    }

    return {
      valid: true,
      url: parsed.toString(),
    };
  } catch {
    return {
      valid: false,
      error: `Invalid download URL "${trimmed}". Provide a full http(s) URL or a valid relative URL when a page is loaded.`,
      errorCode: 'INVALID_URL',
    };
  }
}

export function validateSubfolderPath(rawSubfolder: unknown): {
  valid: boolean;
  subfolder: string;
  error?: string;
} {
  if (rawSubfolder === undefined || rawSubfolder === null || String(rawSubfolder).trim() === '') {
    return { valid: true, subfolder: '' };
  }

  const normalizedInput = String(rawSubfolder).trim();
  if (normalizedInput.includes('\\')) {
    return {
      valid: false,
      subfolder: '',
      error: 'Subfolder path must use forward slashes (/) and cannot contain backslashes (\\).',
    };
  }
  if (normalizedInput.startsWith('/')) {
    return {
      valid: false,
      subfolder: '',
      error: 'Subfolder must be a relative path inside the browser Downloads directory (no leading /).',
    };
  }
  if (/^[A-Za-z]:/.test(normalizedInput)) {
    return {
      valid: false,
      subfolder: '',
      error: 'Absolute drive paths are not allowed inside subfolder.',
    };
  }

  const segments = normalizedInput.split('/').filter((s) => s.length > 0);
  if (segments.length > 6) {
    return {
      valid: false,
      subfolder: '',
      error: 'Subfolder path exceeds maximum depth (6 segments).',
    };
  }

  for (const seg of segments) {
    if (seg === '.' || seg === '..' || seg.includes('..')) {
      return {
        valid: false,
        subfolder: '',
        error: 'Path traversal segments (.. or .) are strictly forbidden in subfolder.',
      };
    }
    if (INVALID_PATH_CHARS_REGEX.test(seg)) {
      return {
        valid: false,
        subfolder: '',
        error: `Subfolder segment "${seg}" contains unsupported characters.`,
      };
    }
    const baseUpper = seg.split('.')[0].toUpperCase();
    if (RESERVED_WINDOWS_NAMES.has(baseUpper)) {
      return {
        valid: false,
        subfolder: '',
        error: `Subfolder segment "${seg}" uses a reserved operating system name.`,
      };
    }
  }

  return {
    valid: true,
    subfolder: segments.join('/'),
  };
}

export function validateSingleDownloadFilename(rawFilename: unknown): {
  valid: boolean;
  filename?: string;
  error?: string;
} {
  if (typeof rawFilename !== 'string' || !rawFilename.trim()) {
    return { valid: false, error: 'Filename cannot be empty.' };
  }
  const trimmed = rawFilename.trim();
  if (trimmed.length > 200) {
    return { valid: false, error: 'Filename exceeds maximum length (200 characters).' };
  }
  if (trimmed.includes('/') || trimmed.includes('\\') || trimmed.includes('..')) {
    return {
      valid: false,
      error: 'Filename cannot contain directory separators or ".." traversal. Use the subfolder option instead.',
    };
  }
  if (trimmed === '.' || trimmed === '..' || trimmed.startsWith('.') || trimmed.endsWith('.')) {
    return {
      valid: false,
      error: 'Filename cannot start or end with ".".',
    };
  }
  if (INVALID_PATH_CHARS_REGEX.test(trimmed)) {
    return {
      valid: false,
      error: 'Filename contains invalid filesystem characters (< > : " | ? * or control characters).',
    };
  }
  const baseUpper = trimmed.split('.')[0].toUpperCase();
  if (RESERVED_WINDOWS_NAMES.has(baseUpper)) {
    return {
      valid: false,
      error: `Filename "${trimmed}" uses a reserved operating system filename.`,
    };
  }
  return { valid: true, filename: trimmed };
}

export function buildSafeDownloadRelativePath(
  rawFilename: unknown,
  rawSubfolder?: unknown,
  fallbackFilename?: string
): PathValidationResult {
  const subCheck = validateSubfolderPath(rawSubfolder);
  if (!subCheck.valid) {
    return { valid: false, error: subCheck.error };
  }

  const candidateFilename =
    typeof rawFilename === 'string' && rawFilename.trim().length > 0
      ? rawFilename.trim()
      : fallbackFilename;

  if (!candidateFilename) {
    return { valid: false, error: 'Filename is required or could not be derived.' };
  }

  const fileCheck = validateSingleDownloadFilename(candidateFilename);
  if (!fileCheck.valid || !fileCheck.filename) {
    return { valid: false, error: fileCheck.error };
  }

  const relativePath = subCheck.subfolder
    ? `${subCheck.subfolder}/${fileCheck.filename}`
    : fileCheck.filename;

  return {
    valid: true,
    filename: fileCheck.filename,
    subfolder: subCheck.subfolder || undefined,
    relativePath,
  };
}

export function deriveFilenameFromUrl(url: string, fallback = 'download'): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const rawLast = segments.length > 0 ? decodeURIComponent(segments[segments.length - 1]) : '';
    const cleaned = rawLast
      .replace(INVALID_PATH_CHARS_REGEX, '_')
      .replace(/\.\./g, '_')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 140);
    if (cleaned && validateSingleDownloadFilename(cleaned).valid) {
      return cleaned;
    }
  } catch {
    // Fallback below
  }
  return fallback;
}

export function validateDownloadByteSize(
  byteLength: number,
  maxBytes = MAX_DOWNLOAD_FILE_BYTES
): { valid: boolean; error?: string } {
  if (!Number.isFinite(byteLength) || byteLength < 0) {
    return { valid: false, error: 'Invalid file byte length.' };
  }
  if (byteLength > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File size (${byteLength} bytes) exceeds configured limit (${mb} MB).`,
    };
  }
  return { valid: true };
}
