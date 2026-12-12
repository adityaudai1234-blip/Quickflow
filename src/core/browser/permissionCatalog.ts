import { PermissionInfo, PermissionStatusSummary } from './types';

export interface PermissionDefinition {
  name: string;
  required: boolean;
  kind: 'api' | 'host';
  description: string;
  featureImpact: string;
}

export const EXTENSION_PERMISSION_CATALOG: PermissionDefinition[] = [
  {
    name: 'storage',
    required: true,
    kind: 'api',
    description: 'Store saved workflows, folders, and extension preferences locally.',
    featureImpact: 'Required for workflow persistence across sessions.',
  },
  {
    name: 'activeTab',
    required: true,
    kind: 'api',
    description: 'Access basic metadata of the currently active tab upon user invocation.',
    featureImpact: 'Allows popup and context menu to inspect the active page safely.',
  },
  {
    name: 'contextMenus',
    required: true,
    kind: 'api',
    description: 'Register the "Open with QuickFlow" browser context menu entry.',
    featureImpact: 'Provides right-click quick launch into QuickFlow Editor.',
  },
  {
    name: 'tabs',
    required: false,
    kind: 'api',
    description: 'List, open, navigate, activate, and close browser tabs.',
    featureImpact: 'Needed for viewing full tab URLs/titles and Phase 5 tab actions.',
  },
  {
    name: 'scripting',
    required: false,
    kind: 'api',
    description: 'Inject QuickFlow content scripts into authorized web pages.',
    featureImpact: 'Prepares page element inspection and Phase 5 DOM automation.',
  },
  {
    name: 'notifications',
    required: false,
    kind: 'api',
    description: 'Show desktop browser notifications when workflows complete or fail.',
    featureImpact: 'Enables optional completion and error notifications in extension settings.',
  },
  {
    name: 'downloads',
    required: false,
    kind: 'api',
    description: 'Start, monitor, cancel, and manage browser downloads initiated by workflows.',
    featureImpact: 'Required for File Operations download blocks, progress tracking, and download events.',
  },
  {
    name: 'https://*/*',
    required: false,
    kind: 'host',
    description: 'Optional host access to HTTPS websites when automating workflows.',
    featureImpact: 'Requested on demand only when automating specific or broad HTTPS sites.',
  },
  {
    name: 'http://*/*',
    required: false,
    kind: 'host',
    description: 'Optional host access to HTTP websites (e.g. local development targets).',
    featureImpact: 'Requested on demand only when automating local or HTTP targets.',
  },
];

export const ALLOWED_OPTIONAL_API_PERMISSIONS = new Set(
  EXTENSION_PERMISSION_CATALOG.filter((p) => !p.required && p.kind === 'api').map((p) => p.name)
);

export const ALLOWED_OPTIONAL_HOST_PERMISSIONS = new Set(
  EXTENSION_PERMISSION_CATALOG.filter((p) => !p.required && p.kind === 'host').map((p) => p.name)
);

export function buildPermissionStatusSummary(
  grantedPermissions: string[],
  grantedOrigins: string[],
  canRequestPermissions: boolean
): PermissionStatusSummary {
  const apiSet = new Set(grantedPermissions);
  const originSet = new Set(grantedOrigins);

  const items: PermissionInfo[] = EXTENSION_PERMISSION_CATALOG.map((def) => ({
    name: def.name,
    required: def.required,
    kind: def.kind,
    description: def.description,
    featureImpact: def.featureImpact,
    granted:
      def.kind === 'api'
        ? apiSet.has(def.name)
        : originSet.has(def.name) || originSet.has('<all_urls>'),
  }));

  const required = items.filter((p) => p.required);
  const optional = items.filter((p) => !p.required && p.kind === 'api');
  const hostPermissions = items.filter((p) => p.kind === 'host');

  return {
    required,
    optional,
    hostPermissions,
    allRequiredGranted: required.every((p) => p.granted),
    canRequestPermissions,
    grantedApiPermissions: grantedPermissions,
    grantedOrigins,
  };
}
