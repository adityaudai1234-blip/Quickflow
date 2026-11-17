import {
  BrowserAdapterError,
  IBrowserPermissions,
  PermissionRequest,
  PermissionStatusSummary,
} from '../types';
import { buildPermissionStatusSummary } from '../permissionCatalog';

function invokeChromePermissions<T>(
  chromeNs: any,
  call: (cb: (res: T) => void) => Promise<T> | void
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      const maybePromise = call((result: T) => {
        const err = chromeNs?.runtime?.lastError;
        if (err) {
          reject(
            new BrowserAdapterError(
              'PERMISSION_DENIED',
              err.message || 'Chrome permissions operation failed',
              'chrome-mv3',
              err
            )
          );
          return;
        }
        resolve(result);
      });

      if (maybePromise && typeof (maybePromise as Promise<T>).then === 'function') {
        (maybePromise as Promise<T>).then(resolve).catch((e) => {
          reject(
            new BrowserAdapterError(
              'PERMISSION_DENIED',
              e instanceof Error ? e.message : String(e),
              'chrome-mv3',
              e
            )
          );
        });
      }
    } catch (e) {
      reject(
        new BrowserAdapterError(
          'PERMISSION_DENIED',
          e instanceof Error ? e.message : String(e),
          'chrome-mv3',
          e
        )
      );
    }
  });
}

export class ChromePermissionsAdapter implements IBrowserPermissions {
  constructor(private readonly chromeNs: any) {}

  private ensurePermissionsApi(): any {
    const perms = this.chromeNs?.permissions;
    if (!perms) {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'chrome.permissions API is unavailable in this context.',
        'chrome-mv3'
      );
    }
    return perms;
  }

  async contains(permissions: PermissionRequest): Promise<boolean> {
    const perms = this.ensurePermissionsApi();
    const res = await invokeChromePermissions<boolean>(this.chromeNs, (cb) =>
      perms.contains(permissions, cb)
    );
    return Boolean(res);
  }

  async request(permissions: PermissionRequest): Promise<boolean> {
    const perms = this.ensurePermissionsApi();
    const res = await invokeChromePermissions<boolean>(this.chromeNs, (cb) =>
      perms.request(permissions, cb)
    );
    return Boolean(res);
  }

  async remove(permissions: PermissionRequest): Promise<boolean> {
    const perms = this.ensurePermissionsApi();
    const res = await invokeChromePermissions<boolean>(this.chromeNs, (cb) =>
      perms.remove(permissions, cb)
    );
    return Boolean(res);
  }

  async getAll(): Promise<{ permissions: string[]; origins: string[] }> {
    const perms = this.chromeNs?.permissions;
    if (!perms?.getAll) {
      return { permissions: [], origins: [] };
    }
    const res = await invokeChromePermissions<{ permissions?: string[]; origins?: string[] }>(
      this.chromeNs,
      (cb) => perms.getAll(cb)
    );
    return {
      permissions: Array.isArray(res?.permissions) ? res.permissions : [],
      origins: Array.isArray(res?.origins) ? res.origins : [],
    };
  }

  async getPermissionStatus(): Promise<PermissionStatusSummary> {
    const granted = await this.getAll();
    const canRequest = typeof this.chromeNs?.permissions?.request === 'function';
    return buildPermissionStatusSummary(granted.permissions, granted.origins, canRequest);
  }
}
