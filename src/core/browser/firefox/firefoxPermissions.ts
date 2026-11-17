import {
  BrowserAdapterError,
  IBrowserPermissions,
  PermissionRequest,
  PermissionStatusSummary,
} from '../types';
import { buildPermissionStatusSummary } from '../permissionCatalog';

export class FirefoxPermissionsAdapter implements IBrowserPermissions {
  constructor(private readonly browserNs: any) {}

  private ensurePermissionsApi(): any {
    const perms = this.browserNs?.permissions;
    if (!perms) {
      throw new BrowserAdapterError(
        'API_UNAVAILABLE',
        'browser.permissions API is unavailable in this context.',
        'firefox-webext'
      );
    }
    return perms;
  }

  async contains(permissions: PermissionRequest): Promise<boolean> {
    const perms = this.ensurePermissionsApi();
    try {
      return Boolean(await perms.contains(permissions));
    } catch (err) {
      throw new BrowserAdapterError(
        'PERMISSION_DENIED',
        err instanceof Error ? err.message : 'Permission check failed',
        'firefox-webext',
        err
      );
    }
  }

  async request(permissions: PermissionRequest): Promise<boolean> {
    const perms = this.ensurePermissionsApi();
    try {
      return Boolean(await perms.request(permissions));
    } catch (err) {
      throw new BrowserAdapterError(
        'PERMISSION_DENIED',
        err instanceof Error ? err.message : 'Permission request failed',
        'firefox-webext',
        err
      );
    }
  }

  async remove(permissions: PermissionRequest): Promise<boolean> {
    const perms = this.ensurePermissionsApi();
    try {
      return Boolean(await perms.remove(permissions));
    } catch (err) {
      throw new BrowserAdapterError(
        'PERMISSION_DENIED',
        err instanceof Error ? err.message : 'Permission removal failed',
        'firefox-webext',
        err
      );
    }
  }

  async getAll(): Promise<{ permissions: string[]; origins: string[] }> {
    const perms = this.browserNs?.permissions;
    if (!perms?.getAll) {
      return { permissions: [], origins: [] };
    }
    try {
      const res = await perms.getAll();
      return {
        permissions: Array.isArray(res?.permissions) ? res.permissions : [],
        origins: Array.isArray(res?.origins) ? res.origins : [],
      };
    } catch {
      return { permissions: [], origins: [] };
    }
  }

  async getPermissionStatus(): Promise<PermissionStatusSummary> {
    const granted = await this.getAll();
    const canRequest = typeof this.browserNs?.permissions?.request === 'function';
    return buildPermissionStatusSummary(granted.permissions, granted.origins, canRequest);
  }
}
