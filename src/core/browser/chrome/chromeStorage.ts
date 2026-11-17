import { BrowserAdapterError, IBrowserStorageArea } from '../types';

function promisifyChromeStorage<T>(
  chromeNs: any,
  invoke: (cb: (res: T) => void) => Promise<T> | void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const maybePromise = invoke((result: T) => {
        const err = chromeNs?.runtime?.lastError;
        if (err) {
          const msg = err.message || 'Chrome storage error';
          const code = msg.toLowerCase().includes('quota') ? 'QUOTA_EXCEEDED' : 'UNKNOWN_ERROR';
          reject(new BrowserAdapterError(code, msg, 'chrome-mv3', err));
          return;
        }
        resolve(result);
      });

      if (maybePromise && typeof (maybePromise as Promise<T>).then === 'function') {
        (maybePromise as Promise<T>).then(resolve).catch((e) => {
          const msg = e instanceof Error ? e.message : String(e);
          const code = msg.toLowerCase().includes('quota') ? 'QUOTA_EXCEEDED' : 'UNKNOWN_ERROR';
          reject(new BrowserAdapterError(code, msg, 'chrome-mv3', e));
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      reject(new BrowserAdapterError('UNKNOWN_ERROR', msg, 'chrome-mv3', e));
    }
  });
}

export class ChromeStorageArea implements IBrowserStorageArea {
  constructor(
    private readonly chromeNs: any,
    private readonly areaName: 'local' | 'sync' | 'session' = 'local'
  ) {}

  private getArea(): any {
    const area = this.chromeNs?.storage?.[this.areaName];
    if (!area) {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        `chrome.storage.${this.areaName} API is not available.`,
        'chrome-mv3'
      );
    }
    return area;
  }

  async get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>> {
    const area = this.getArea();
    const res = await promisifyChromeStorage<Record<string, T>>(this.chromeNs, (cb) =>
      area.get(keys, cb)
    );
    return res ?? {};
  }

  async set(items: Record<string, unknown>): Promise<void> {
    const area = this.getArea();
    await promisifyChromeStorage<void>(this.chromeNs, (cb) => area.set(items, cb));
  }

  async remove(keys: string | string[]): Promise<void> {
    const area = this.getArea();
    await promisifyChromeStorage<void>(this.chromeNs, (cb) => area.remove(keys, cb));
  }

  async clear(): Promise<void> {
    const area = this.getArea();
    await promisifyChromeStorage<void>(this.chromeNs, (cb) => area.clear(cb));
  }

  async getBytesInUse(keys?: string | string[] | null): Promise<number> {
    const area = this.getArea();
    if (typeof area.getBytesInUse !== 'function') {
      return 0;
    }
    return promisifyChromeStorage<number>(this.chromeNs, (cb) =>
      area.getBytesInUse(keys ?? null, cb)
    );
  }
}
