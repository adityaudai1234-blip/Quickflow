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

export function normalizeChromeDownloadItem(item: any): NormalizedDownloadItem {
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

export function normalizeChromeDownloadDelta(delta: any): NormalizedDownloadDelta {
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

function mapChromeDownloadError(chromeNs: any, err: unknown, fallback: string): BrowserAdapterError {
  const msg =
    (err as any)?.message ||
    (typeof err === 'string' ? err : fallback);
  const lower = String(msg).toLowerCase();
  const code = lower.includes('permission')
    ? 'PERMISSION_DENIED'
    : lower.includes('invalid url') || lower.includes('url')
    ? 'INVALID_URL'
    : 'UNKNOWN_ERROR';
  return new BrowserAdapterError(code, String(msg), 'chrome-mv3', err ?? chromeNs?.runtime?.lastError);
}

function invokeChromeDownloads<T>(
  chromeNs: any,
  call: (cb: (result: T) => void) => Promise<T> | void,
  fallbackMessage: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (err: unknown, value?: T) => {
      if (settled) return;
      settled = true;
      if (err) {
        reject(
          err instanceof BrowserAdapterError
            ? err
            : mapChromeDownloadError(chromeNs, err, fallbackMessage)
        );
      } else {
        resolve(value as T);
      }
    };

    try {
      const maybePromise = call((result: T) => {
        const lastError = chromeNs?.runtime?.lastError;
        if (lastError) {
          finish(lastError);
          return;
        }
        finish(null, result);
      });

      if (maybePromise && typeof (maybePromise as Promise<T>).then === 'function') {
        (maybePromise as Promise<T>)
          .then((res) => finish(null, res))
          .catch((e) => finish(e));
      }
    } catch (e) {
      finish(e);
    }
  });
}

export class ChromeDownloadsAdapter implements IBrowserDownloads {
  constructor(private readonly chromeNs: any) {}

  private ensureDownloadsApi(): any {
    const downloads = this.chromeNs?.downloads;
    if (!downloads) {
      throw new BrowserAdapterError(
        'PERMISSION_DENIED',
        'chrome.downloads API is unavailable. Grant the optional "downloads" permission in Settings.',
        'chrome-mv3'
      );
    }
    return downloads;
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

    const downloadId = await invokeChromeDownloads<number>(
      this.chromeNs,
      (cb) => downloads.download(payload, cb),
      'Chrome download initiation failed.'
    );
    if (typeof downloadId !== 'number' || downloadId < 0) {
      throw new BrowserAdapterError(
        'UNKNOWN_ERROR',
        'Chrome did not return a valid download ID.',
        'chrome-mv3'
      );
    }
    return downloadId;
  }

  async search(query: DownloadQuery = {}): Promise<NormalizedDownloadItem[]> {
    const downloads = this.ensureDownloadsApi();
    const results = await invokeChromeDownloads<any[]>(
      this.chromeNs,
      (cb) => downloads.search(query, cb),
      'Failed to search Chrome download history.'
    );
    return Array.isArray(results) ? results.map(normalizeChromeDownloadItem) : [];
  }

  async get(downloadId: number): Promise<NormalizedDownloadItem | null> {
    const items = await this.search({ id: downloadId });
    return items.length > 0 ? items[0] : null;
  }

  async cancel(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    await invokeChromeDownloads<void>(
      this.chromeNs,
      (cb) => downloads.cancel(downloadId, cb),
      `Failed to cancel download #${downloadId}.`
    );
  }

  async pause(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.pause !== 'function') return;
    await invokeChromeDownloads<void>(
      this.chromeNs,
      (cb) => downloads.pause(downloadId, cb),
      `Failed to pause download #${downloadId}.`
    );
  }

  async resume(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.resume !== 'function') return;
    await invokeChromeDownloads<void>(
      this.chromeNs,
      (cb) => downloads.resume(downloadId, cb),
      `Failed to resume download #${downloadId}.`
    );
  }

  async erase(query: DownloadQuery): Promise<number[]> {
    const downloads = this.ensureDownloadsApi();
    const erasedIds = await invokeChromeDownloads<number[]>(
      this.chromeNs,
      (cb) => downloads.erase(query, cb),
      'Failed to erase Chrome download history entries.'
    );
    return Array.isArray(erasedIds) ? erasedIds : [];
  }

  getCapabilities(): DownloadAdapterCapabilities {
    const downloads = this.chromeNs?.downloads;
    return {
      show: typeof downloads?.show === 'function',
      showDefaultFolder: typeof downloads?.showDefaultFolder === 'function',
      open: typeof downloads?.open === 'function',
      removeFile: typeof downloads?.removeFile === 'function',
      erase: typeof downloads?.erase === 'function',
      renameCompletedFile: false,
      platformNote:
        'Chrome MV3 does not provide a downloads.rename() API for completed files. Choose filenames prior to download via templates or conflict rules.',
    };
  }

  async show(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.show !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'chrome.downloads.show is unavailable in this environment.',
        'chrome-mv3'
      );
    }
    try {
      const maybePromise = downloads.show(downloadId);
      if (maybePromise && typeof maybePromise.then === 'function') {
        await maybePromise;
      }
    } catch (err) {
      throw mapChromeDownloadError(this.chromeNs, err, `Failed to reveal download #${downloadId}.`);
    }
  }

  async showDefaultFolder(): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.showDefaultFolder !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'chrome.downloads.showDefaultFolder is unavailable in this environment.',
        'chrome-mv3'
      );
    }
    try {
      const maybePromise = downloads.showDefaultFolder();
      if (maybePromise && typeof maybePromise.then === 'function') {
        await maybePromise;
      }
    } catch (err) {
      throw mapChromeDownloadError(
        this.chromeNs,
        err,
        'Failed to open default browser downloads folder.'
      );
    }
  }

  async open(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.open !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'chrome.downloads.open is unavailable in this environment.',
        'chrome-mv3'
      );
    }
    await invokeChromeDownloads<void>(
      this.chromeNs,
      (cb) => downloads.open(downloadId, cb),
      `Failed to open downloaded file #${downloadId}. Opening files requires a completed download and an active user gesture.`
    );
  }

  async removeFile(downloadId: number): Promise<void> {
    const downloads = this.ensureDownloadsApi();
    if (typeof downloads.removeFile !== 'function') {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'chrome.downloads.removeFile is unavailable in this environment.',
        'chrome-mv3'
      );
    }
    await invokeChromeDownloads<void>(
      this.chromeNs,
      (cb) => downloads.removeFile(downloadId, cb),
      `Failed to remove downloaded file #${downloadId} from disk.`
    );
  }

  onCreated(callback: (item: NormalizedDownloadItem) => void): () => void {
    const downloads = this.chromeNs?.downloads;
    if (!downloads?.onCreated?.addListener) return () => {};
    const listener = (item: any) => callback(normalizeChromeDownloadItem(item));
    downloads.onCreated.addListener(listener);
    return () => downloads.onCreated.removeListener(listener);
  }

  onChanged(callback: (delta: NormalizedDownloadDelta) => void): () => void {
    const downloads = this.chromeNs?.downloads;
    if (!downloads?.onChanged?.addListener) return () => {};
    const listener = (delta: any) => callback(normalizeChromeDownloadDelta(delta));
    downloads.onChanged.addListener(listener);
    return () => downloads.onChanged.removeListener(listener);
  }

  onErased(callback: (downloadId: number) => void): () => void {
    const downloads = this.chromeNs?.downloads;
    if (!downloads?.onErased?.addListener) return () => {};
    downloads.onErased.addListener(callback);
    return () => downloads.onErased.removeListener(callback);
  }
}
