import { GeneratedFileData } from '../../core/execution/types';
import { MAX_DOWNLOAD_FILE_BYTES } from './DownloadTypes';
import { validateDownloadByteSize } from './DownloadValidator';

export interface ManagedDownloadResource {
  id: string;
  url: string;
  mimeType: string;
  filename: string;
  byteLength: number;
  isBlobUrl: boolean;
  createdAt: number;
  revoked: boolean;
  revokedAt?: number;
}

function encodeUtf8BytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function measureUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).byteLength;
  }
  return unescape(encodeURIComponent(text)).length;
}

export function normalizeGeneratedContentForDownload(params: {
  generatedFile?: GeneratedFileData;
  content?: string;
  format?: 'csv' | 'json' | 'txt';
  mimeType?: string;
  filename?: string;
  includeBom?: boolean;
}): {
  content: string;
  mimeType: string;
  format: 'csv' | 'json' | 'txt';
  filename: string;
  byteLength: number;
} {
  const format: 'csv' | 'json' | 'txt' =
    params.format || params.generatedFile?.format || 'txt';

  const defaultMime =
    format === 'csv'
      ? 'text/csv;charset=utf-8'
      : format === 'json'
      ? 'application/json;charset=utf-8'
      : 'text/plain;charset=utf-8';

  const mimeType =
    params.mimeType || params.generatedFile?.mimeType || defaultMime;

  let content =
    typeof params.content === 'string'
      ? params.content
      : typeof params.generatedFile?.content === 'string'
      ? params.generatedFile.content
      : '';

  if (format === 'csv' && params.includeBom && !content.startsWith('\uFEFF')) {
    content = `\uFEFF${content}`;
  }

  const defaultFilename = `quickflow-export.${format}`;
  const filename =
    (params.filename && params.filename.trim()) ||
    params.generatedFile?.filename ||
    defaultFilename;

  const byteLength = measureUtf8ByteLength(content);
  return {
    content,
    mimeType,
    format,
    filename,
    byteLength,
  };
}

/**
 * Manages temporary Blob / Base64 Data URLs for generated downloads across both
 * Firefox background scripts / UI pages (Blob URL) and Chrome MV3 Service Workers
 * (which lack URL.createObjectURL, falling back safely to UTF-8 Base64 data URLs).
 */
export class DownloadResourceManager {
  private readonly resources = new Map<string, ManagedDownloadResource>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  createGeneratedFileResource(params: {
    content: string;
    mimeType: string;
    filename: string;
    maxBytes?: number;
  }): ManagedDownloadResource {
    const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
    const bytes = encoder
      ? encoder.encode(params.content)
      : Uint8Array.from(unescape(encodeURIComponent(params.content)), (c) => c.charCodeAt(0));

    const sizeCheck = validateDownloadByteSize(
      bytes.byteLength,
      params.maxBytes ?? MAX_DOWNLOAD_FILE_BYTES
    );
    if (!sizeCheck.valid) {
      throw new Error(sizeCheck.error || 'Generated file exceeds maximum download size.');
    }

    const id = `dlres_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const canUseBlobUrl =
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function';

    let url: string;
    let isBlobUrl = false;
    if (canUseBlobUrl) {
      const blob = new Blob([bytes], { type: params.mimeType });
      url = URL.createObjectURL(blob);
      isBlobUrl = true;
    } else {
      const base64 = encodeUtf8BytesToBase64(bytes);
      const baseMime = params.mimeType.split(';')[0] || 'text/plain';
      url = `data:${baseMime};charset=utf-8;base64,${base64}`;
      isBlobUrl = false;
    }

    const record: ManagedDownloadResource = {
      id,
      url,
      mimeType: params.mimeType,
      filename: params.filename,
      byteLength: bytes.byteLength,
      isBlobUrl,
      createdAt: Date.now(),
      revoked: false,
    };

    this.resources.set(id, record);
    return record;
  }

  getResource(id: string): ManagedDownloadResource | undefined {
    return this.resources.get(id);
  }

  listResources(): ManagedDownloadResource[] {
    return Array.from(this.resources.values());
  }

  revokeResource(id: string): boolean {
    const pendingTimer = this.timers.get(id);
    if (pendingTimer) {
      clearTimeout(pendingTimer);
      this.timers.delete(id);
    }

    const resource = this.resources.get(id);
    if (!resource || resource.revoked) {
      return false;
    }

    if (resource.isBlobUrl && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      try {
        URL.revokeObjectURL(resource.url);
      } catch {
        // Non-fatal
      }
    }

    resource.revoked = true;
    resource.revokedAt = Date.now();
    return true;
  }

  scheduleRevoke(id: string, delayMs = 2000): void {
    const resource = this.resources.get(id);
    if (!resource || resource.revoked) return;

    const existing = this.timers.get(id);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.revokeResource(id);
    }, Math.max(0, delayMs));
    this.timers.set(id, timer);
  }

  cleanupAll(): number {
    let revokedCount = 0;
    for (const id of this.resources.keys()) {
      if (this.revokeResource(id)) {
        revokedCount += 1;
      }
    }
    this.timers.forEach((t) => clearTimeout(t));
    this.timers.clear();
    return revokedCount;
  }
}
