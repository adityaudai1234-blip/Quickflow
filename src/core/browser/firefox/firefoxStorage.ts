import { BrowserAdapterError, IBrowserStorageArea } from '../types';

export class FirefoxStorageArea implements IBrowserStorageArea {
  constructor(
    private readonly browserNs: any,
    private readonly areaName: 'local' | 'sync' | 'session' = 'local'
  ) {}

  private getArea(): any {
    const area = this.browserNs?.storage?.[this.areaName];
    if (!area) {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        `browser.storage.${this.areaName} API is not available.`,
        'firefox-webext'
      );
    }
    return area;
  }

  private normalizeStorageError(err: unknown): BrowserAdapterError {
    const msg = err instanceof Error ? err.message : String(err || 'Firefox storage error');
    const code = msg.toLowerCase().includes('quota') ? 'QUOTA_EXCEEDED' : 'UNKNOWN_ERROR';
    return new BrowserAdapterError(code, msg, 'firefox-webext', err);
  }

  async get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>> {
    const area = this.getArea();
    try {
      const res = await area.get(keys);
      return (res as Record<string, T>) ?? {};
    } catch (err) {
      throw this.normalizeStorageError(err);
    }
  }

  async set(items: Record<string, unknown>): Promise<void> {
    const area = this.getArea();
    try {
      await area.set(items);
    } catch (err) {
      throw this.normalizeStorageError(err);
    }
  }

  async remove(keys: string | string[]): Promise<void> {
    const area = this.getArea();
    try {
      await area.remove(keys);
    } catch (err) {
      throw this.normalizeStorageError(err);
    }
  }

  async clear(): Promise<void> {
    const area = this.getArea();
    try {
      await area.clear();
    } catch (err) {
      throw this.normalizeStorageError(err);
    }
  }

  async getBytesInUse(keys?: string | string[] | null): Promise<number> {
    const area = this.getArea();
    if (typeof area.getBytesInUse !== 'function') {
      return 0;
    }
    try {
      return await area.getBytesInUse(keys ?? null);
    } catch {
      return 0;
    }
  }
}
