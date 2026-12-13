import {
  BrowserAdapterError,
  BrowserDownloadOptions,
  DownloadAdapterCapabilities,
  DownloadQuery,
  IBrowserDownloads,
  NormalizedDownloadDelta,
  NormalizedDownloadItem,
  NormalizedDownloadState,
} from '../types';

function mapRawState(
  rawState: unknown,
  errorCode?: unknown
): { rawState: 'in_progress' | 'interrupted' | 'complete'; state: NormalizedDownloadState } {
  const normalizedRaw =
    rawState === 'complete' || rawState === 'interrupted' ? rawState : 'in_progress';
  if (normalizedRaw === 'complete') {
    return { rawState: 'complete', state: 'completed' };
  }
  if (normalizedRaw === 'interrupted') {
    const errUpper = typeof errorCode === 'string' ? errorCode.toUpperCase() : '';
    return {
      rawState: 'interrupted',
      state: errUpper === 'USER_CANCELED' || errUpper === 'USER_SHUTDOWN' ? 'cancelled' : 'interrupted',
    };
  }
  return { rawState: 'in_progress', state: 'in_progress' };
}

export function normalizeFirefoxDownloadItem(item: any): NormalizedDownloadItem {
  const { rawState, state } = mapRawState(item?.state, item?.error);
  return {
    id: typeof item?.id === 'number' ? item.id : -1,
    url: typeof item?.url === 'string' ? item.url : '',
    finalUrl: typeof item?.finalUrl === 'string' ? item.finalUrl : undefined,
    filename: typeof item?.filename === 'string' ? item.filename : '',
    mime: typeof item?.mime === 'string' ? item.mime : undefined,
    state,
    rawState,
    paused: Boolean(item?.paused),
    canResume: typeof item?.canResume === 'boolean' ? item.canResume : undefined,
    bytesReceived: typeof item?.bytesReceived === 'number' && item.bytesReceived >= 0 ? item.bytesReceived : 0,
    totalBytes: typeof item?.totalBytes === 'number' ? item.totalBytes : -1,
    startTime: typeof item?.startTime === 'string' ? item.startTime : new Date().toISOString(),
    endTime: typeof item?.endTime === 'string' ? item.endTime : undefined,
    estimatedEndTime:
      typeof item?.estimatedEndTime === 'string' ? item.estimatedEndTime : undefined,
    error: typeof item?.error === 'string' ? item.error : undefined,
    danger: typeof item?.danger === 'string' ? item.danger : undefined,
    incognito: typeof item?.incognito === 'boolean' ? item.incognito : undefined,
    byExtensionId: typeof item?.byExtensionId === 'string' ? item.byExtensionId : undefined,
    byExtensionName: typeof item?.byExtensionName === 'string' ? item.byExtensionName : undefined,
    exists: typeof item?.exists === 'boolean' ? item.exists : undefined,
  };
}

export function normalizeFirefoxDownloadDelta(delta: any): NormalizedDownloadDelta {
  return {
    id: typeof delta?.id === 'number' ? delta.id : -1,
    state: delta?.state,
    filename: delta?.filename,
    url: delta?.url,
    finalUrl: delta?.finalUrl,
    mime: delta?.mime,
    paused: delta?.paused,
    canResume: delta?.canResume,
    error: delta?.error,
    totalBytes: delta?.totalBytes,
    exists: delta?.exists,
    endTime: delta?.endTime,
    danger: delta?.danger,
  };
}

export class FirefoxDownloadsAdapter implements IBrowserDownloads {
  constructor(private readonly browserNs: any) {}

  private ensureDownloadsApi(): any {
    const downloads = this.browserNs?.downloads;
    if (!downloads) {
      throw new BrowserAdapterError(
        'PERMISSION_DENIED',
        'browser.downloads API is unavailable. Grant the optional "downloads" permission in Settings.',
        'firefox-webext'
      );
    }
    return downloads;
  }

  private normalizeDownloadError(err: unknown, fallback: string): BrowserAdapterError {
    if (err instanceof BrowserAdapterError) return err;
    const msg = err instanceof Error ? err.message : String(err || fallback);
    const lower = msg.toLowerCase();
    const code = lower.includes('permission')
      ? 'PERMISSION_DENIED'
      : lower.includes('invalid url') || lower.includes('url')
      ? 'INVALID_URL'
      : 'UNKNOWN_ERROR';
    return new BrowserAdapterError(code, msg, 'firefox-webext', err);
  }

  async download(options: BrowserDownloadOptions): Promise<number> {
    const downloads = this.ensureDownloadsApi();
    const payload: Record<string, unknown> = {
      url: options.url,
    };
    if (options.filename) payload.filename = options.filename;
    if (typeof options.saveAs === 'boolean') payload.saveAs = options.saveAs;
    if (options.conflictAction) payload.conflictAction = options.conflictAction;
    if (Array.isArray(options.headers) && options.headers.length > 0) {
      payload.headers = options.headers;
    }
    if (options.method) payload.method = options.method;
    if (typeof options.body === 'string') payload.body = options.body;

    try {
      const downloadId = await downloads.download(payload);
      if (typeof downloadId !== 'number' || downloadId < 0) {
        throw new BrowserAdapterError(
          'UNKNOWN_ERROR',
          'Firefox did not return a valid download ID.',
          'firefox-webext'
        );
      }
      return downloadId;
    } catch (err) {
      throw this.normalizeDownloadError(err, 'Firefox download initiation failed.');
    }
  }

  async search(query: DownloadQuery = {}): Promise<NormalizedDownloadItem[]> {
    const downloads = this.ensureDownloadsApi();
    try {
      const results = await downloads.search(query);
      return Array.isArray(results) ? results.map(normalizeFirefoxDownloadItem) : [];
    } catch (err) {
      throw this.normalizeDownloadError(err, 'Failed to search Firefox download history.');
    }
  }

  async get(downloadId: number): Promise<NormalizedDownloadItem | null> {
    const items = await this.search({ id: downloadId });
    return items.length > 0 ? items[0] : null;
  }

  async cancel(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    try {
      await downloads.cancel(downloadId);
    } catch (err) {
      throw this.normalizeDownloadError(err, `Failed to cancel Firefox download #${downloadId}.`);
    }
  }

  async pause(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.pause !== 'function') return;
    try {
      await downloads.pause(downloadId);
    } catch (err) {
      throw this.normalizeDownloadError(err, `Failed to pause Firefox download #${downloadId}.`);
    }
  }

  async resume(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.resume !== 'function') return;
    try {
      await downloads.resume(downloadId);
    } catch (err) {
      throw this.normalizeDownloadError(err, `Failed to resume Firefox download #${downloadId}.`);
    }
  }

  async erase(query: DownloadQuery): Promise<number[]> {
    const downloads = this.ensureDownloadsApi();
    try {
      const erased = await downloads.erase(query);
      return Array.isArray(erased) ? erased : [];
    } catch (err) {
      throw this.normalizeDownloadError(err, 'Failed to erase Firefox download history entries.');
    }
  }

  getCapabilities(): DownloadAdapterCapabilities {
    const downloads = this.browserNs?.downloads;
    return {
      show: typeof downloads?.show === 'function',
      showDefaultFolder: typeof downloads?.showDefaultFolder === 'function',
      open: typeof downloads?.open === 'function',
      removeFile: typeof downloads?.removeFile === 'function',
      erase: typeof downloads?.erase === 'function',
      renameCompletedFile: false,
      platformNote:
        'Firefox WebExtensions do not support renaming completed files via downloads API. Configure target filenames prior to download.',
    };
  }

  async show(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.show !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'browser.downloads.show is unavailable in this environment.',
        'firefox-webext'
      );
    }
    try {
      await downloads.show(downloadId);
    } catch (err) {
      throw this.normalizeDownloadError(err, `Failed to reveal Firefox download #${downloadId}.`);
    }
  }

  async showDefaultFolder(): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.showDefaultFolder !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'browser.downloads.showDefaultFolder is unavailable in this environment.',
        'firefox-webext'
      );
    }
    try {
      await downloads.showDefaultFolder();
    } catch (err) {
      throw this.normalizeDownloadError(
        err,
        'Failed to open default Firefox downloads folder.'
      );
    }
  }

  async open(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.open !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'browser.downloads.open is unavailable in this environment.',
        'firefox-webext'
      );
    }
    try {
      await downloads.open(downloadId);
    } catch (err) {
      throw this.normalizeDownloadError(
        err,
        `Failed to open Firefox download #${downloadId}. Opening requires a completed download and user gesture.`
      );
    }
  }

  async removeFile(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.removeFile !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'browser.downloads.removeFile is unavailable in this environment.',
        'firefox-webext'
      );
    }
    try {
      await downloads.removeFile(downloadId);
    } catch (err) {
      throw this.normalizeDownloadError(
        err,
        `Failed to remove Firefox downloaded file #${downloadId} from disk.`
      );
    }
  }

  onCreated(callback: (item: NormalizedDownloadItem) => void): () => void {
    const downloads = this.browserNs?.downloads;
    if (!downloads?.onCreated?.addListener) return () => {};
    const listener = (item: any) => callback(normalizeFirefoxDownloadItem(item));
    downloads.onCreated.addListener(listener);
    return () => downloads.onCreated.removeListener(listener);
  }

  onChanged(callback: (delta: NormalizedDownloadDelta) => void): () => void {
    const downloads = this.browserNs?.downloads;
    if (!downloads?.onChanged?.addListener) return () => {};
    const listener = (delta: any) => callback(normalizeFirefoxDownloadDelta(delta));
    downloads.onChanged.addListener(listener);
    return () => downloads.onChanged.removeListener(listener);
  }

  onErased(callback: (downloadId: number) => void): () => void {
    const downloads = this.browserNs?.downloads;
    if (!downloads?.onErased?.addListener) return () => {};
    downloads.onErased.addListener(callback);
    return () => downloads.onErased.removeListener(callback);
  }
}
