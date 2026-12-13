/**
 * QuickFlow - Browser Compatibility Layer Types
 * Cross-browser WebExtensions architecture for Google Chrome (MV3) and Mozilla Firefox (WebExtensions MV3).
 * Shared application modules must depend only on these normalized interfaces.
 */

export type BrowserTarget = 'chrome' | 'firefox' | 'universal';

export type BrowserPlatform = 'chrome-mv3' | 'firefox-webext' | 'browser-preview';

export type BrowserErrorCode =
  | 'API_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'TAB_NOT_FOUND'
  | 'INVALID_URL'
  | 'RESTRICTED_URL'
  | 'QUOTA_EXCEEDED'
  | 'RECEIVER_UNAVAILABLE'
  | 'INVALID_MESSAGE'
  | 'TIMEOUT'
  | 'UNKNOWN_ERROR';

export class BrowserAdapterError extends Error {
  public readonly code: BrowserErrorCode;
  public readonly platform: BrowserPlatform;
  public readonly causeDetail?: unknown;

  constructor(
    code: BrowserErrorCode,
    message: string,
    platform: BrowserPlatform = 'browser-preview',
    causeDetail?: unknown
  ) {
    super(message);
    this.name = 'BrowserAdapterError';
    this.code = code;
    this.platform = platform;
    this.causeDetail = causeDetail;
  }
}

export interface BrowserInfo {
  name: string;
  platform: BrowserPlatform;
  target: BrowserTarget;
  vendor: 'Google' | 'Mozilla' | 'Web Preview';
  isExtensionContext: boolean;
  extensionId: string | null;
  version: string;
  manifestVersion: number;
  backgroundType: 'service_worker' | 'scripts' | 'none';
  detectionSource: 'build-target' | 'browser-namespace' | 'chrome-namespace' | 'fallback';
  features: {
    supportsBrowserNamespace: boolean;
    supportsChromeNamespace: boolean;
    storage: boolean;
    tabs: boolean;
    scripting: boolean;
    permissions: boolean;
    contextMenus: boolean;
    commands: boolean;
    alarms: boolean;
    notifications: boolean;
    downloads?: boolean;
  };
}

export interface ExtensionStatus {
  ready: boolean;
  phase: number;
  platform: BrowserPlatform;
  target: BrowserTarget;
  version: string;
  isExtensionContext: boolean;
  initializedAt: number | null;
  contextMenuRegistered: boolean;
  lastActiveTabId: number | null;
  storageBackend: string;
}

export interface ExtensionManifestSummary {
  manifestVersion: number;
  targetBrowser: BrowserTarget;
  permissions: string[];
  optionalPermissions: string[];
  optionalHostPermissions: string[];
  backgroundType: 'service_worker' | 'scripts' | 'none';
  hasDeclarativeNetRequest: boolean;
  hasScriptingApi: boolean;
}

export interface IBrowserStorageArea {
  get<T = unknown>(keys: string | string[] | null): Promise<Record<string, T>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
  clear(): Promise<void>;
  getBytesInUse?(keys?: string | string[] | null): Promise<number>;
}

export interface NormalizedTab {
  id: number | null;
  windowId: number | null;
  index: number;
  url: string;
  title: string;
  active: boolean;
  pinned: boolean;
  status: 'loading' | 'complete' | 'unloaded' | 'unknown';
  favIconUrl?: string;
  incognito?: boolean;
  accessible: boolean;
}

export interface TabQueryOptions {
  active?: boolean;
  currentWindow?: boolean;
  windowId?: number;
  url?: string | string[];
}

export interface CreateTabOptions {
  url?: string;
  active?: boolean;
  pinned?: boolean;
  windowId?: number;
}

export interface UpdateTabOptions {
  url?: string;
  active?: boolean;
  pinned?: boolean;
}

export interface IBrowserTabs {
  getActiveTab(): Promise<NormalizedTab | null>;
  listTabs(queryInfo?: TabQueryOptions): Promise<NormalizedTab[]>;
  createTab(options: CreateTabOptions): Promise<NormalizedTab>;
  navigateTab(tabId: number, url: string): Promise<NormalizedTab>;
  activateTab(tabId: number): Promise<NormalizedTab>;
  closeTab(tabIds: number | number[]): Promise<void>;
  getTabInfo(tabId: number): Promise<NormalizedTab>;
  sendMessage<TResponse = unknown>(tabId: number, message: unknown): Promise<TResponse>;
  onActivated?(callback: (activeInfo: { tabId: number; windowId: number }) => void): () => void;
  onUpdated?(
    callback: (tabId: number, changeInfo: { status?: string; url?: string }, tab: NormalizedTab) => void
  ): () => void;
  // Legacy aliases preserved for backward compatibility
  create(createProperties: { url?: string; active?: boolean }): Promise<{ id?: number; url?: string }>;
  query(queryInfo: { active?: boolean; currentWindow?: boolean }): Promise<Array<{ id?: number; url?: string; title?: string }>>;
  update(tabId: number, updateProperties: { url?: string; active?: boolean }): Promise<{ id?: number; url?: string }>;
  remove(tabIds: number | number[]): Promise<void>;
}

export interface IBrowserScripting {
  executeScript<T = unknown>(injection: {
    target: { tabId: number; allFrames?: boolean };
    func?: (...args: unknown[]) => T;
    files?: string[];
    args?: unknown[];
  }): Promise<Array<{ result: T }>>;
}

export type PermissionName =
  | 'storage'
  | 'tabs'
  | 'activeTab'
  | 'scripting'
  | 'contextMenus'
  | 'commands'
  | 'alarms'
  | 'notifications'
  | 'downloads';

export interface PermissionRequest {
  permissions?: string[];
  origins?: string[];
}

export interface PermissionInfo {
  name: string;
  required: boolean;
  granted: boolean;
  description: string;
  featureImpact: string;
  kind: 'api' | 'host';
}

export interface PermissionStatusSummary {
  required: PermissionInfo[];
  optional: PermissionInfo[];
  hostPermissions: PermissionInfo[];
  allRequiredGranted: boolean;
  canRequestPermissions: boolean;
  grantedApiPermissions: string[];
  grantedOrigins: string[];
}

export interface IBrowserPermissions {
  contains(permissions: PermissionRequest): Promise<boolean>;
  request(permissions: PermissionRequest): Promise<boolean>;
  remove(permissions: PermissionRequest): Promise<boolean>;
  getAll(): Promise<{ permissions: string[]; origins: string[] }>;
  getPermissionStatus(): Promise<PermissionStatusSummary>;
}

export interface ContextMenuCreateOptions {
  id: string;
  title: string;
  parentId?: string;
  type?: 'normal' | 'separator';
  enabled?: boolean;
  contexts?: Array<'all' | 'page' | 'selection' | 'link' | 'editable' | 'image' | 'action'>;
}

export interface IBrowserContextMenus {
  create(options: ContextMenuCreateOptions): Promise<void>;
  removeAll(): Promise<void>;
  onClicked(
    callback: (info: { menuItemId: string | number; pageUrl?: string; selectionText?: string }, tab?: NormalizedTab) => void
  ): () => void;
}

export interface IBrowserNotifications {
  show(options: { id?: string; title: string; message: string }): Promise<boolean>;
}

export type DownloadConflictAction = 'uniquify' | 'overwrite' | 'prompt';

export type NormalizedDownloadState = 'in_progress' | 'interrupted' | 'completed' | 'cancelled';

export interface BrowserDownloadOptions {
  url: string;
  filename?: string;
  saveAs?: boolean;
  conflictAction?: DownloadConflictAction;
  headers?: Array<{ name: string; value: string }>;
  method?: 'GET' | 'POST';
  body?: string;
}

export interface NormalizedDownloadItem {
  id: number;
  url: string;
  finalUrl?: string;
  filename: string;
  mime?: string;
  state: NormalizedDownloadState;
  rawState: 'in_progress' | 'interrupted' | 'complete';
  paused: boolean;
  canResume?: boolean;
  bytesReceived: number;
  totalBytes: number;
  startTime: string;
  endTime?: string;
  estimatedEndTime?: string;
  error?: string;
  danger?: string;
  incognito?: boolean;
  byExtensionId?: string;
  byExtensionName?: string;
  exists?: boolean;
}

export interface DownloadQuery {
  id?: number;
  url?: string;
  filename?: string;
  filenameRegex?: string;
  query?: string[];
  state?: 'in_progress' | 'interrupted' | 'complete';
  paused?: boolean;
  exists?: boolean;
  limit?: number;
  orderBy?: string[];
  startedAfter?: string;
  startedBefore?: string;
}

export interface DownloadDeltaField<T = unknown> {
  previous?: T;
  current?: T;
}

export interface NormalizedDownloadDelta {
  id: number;
  state?: DownloadDeltaField<'in_progress' | 'interrupted' | 'complete'>;
  filename?: DownloadDeltaField<string>;
  url?: DownloadDeltaField<string>;
  finalUrl?: DownloadDeltaField<string>;
  mime?: DownloadDeltaField<string>;
  paused?: DownloadDeltaField<boolean>;
  canResume?: DownloadDeltaField<boolean>;
  error?: DownloadDeltaField<string>;
  totalBytes?: DownloadDeltaField<number>;
  exists?: DownloadDeltaField<boolean>;
  endTime?: DownloadDeltaField<string>;
  danger?: DownloadDeltaField<string>;
}

export interface DownloadAdapterCapabilities {
  show: boolean;
  showDefaultFolder: boolean;
  open: boolean;
  removeFile: boolean;
  erase: boolean;
  renameCompletedFile: false;
  platformNote?: string;
}

export interface IBrowserDownloads {
  download(options: BrowserDownloadOptions): Promise<number>;
  search(query?: DownloadQuery): Promise<NormalizedDownloadItem[]>;
  get(downloadId: number): Promise<NormalizedDownloadItem | null>;
  cancel(downloadId: number): Promise<void>;
  pause?(downloadId: number): Promise<void>;
  resume?(downloadId: number): Promise<void>;
  erase(query: DownloadQuery): Promise<number[]>;
  show?(downloadId: number): Promise<void>;
  showDefaultFolder?(): Promise<void>;
  open?(downloadId: number): Promise<void>;
  removeFile?(downloadId: number): Promise<void>;
  getCapabilities?(): DownloadAdapterCapabilities;
  onCreated(callback: (item: NormalizedDownloadItem) => void): () => void;
  onChanged(callback: (delta: NormalizedDownloadDelta) => void): () => void;
  onErased?(callback: (downloadId: number) => void): () => void;
}

export interface BrowserCommandInfo {
  name: string;
  description: string;
  shortcut: string;
}

export interface IBrowserCommands {
  getAll(): Promise<BrowserCommandInfo[]>;
  onCommand(callback: (command: string, tab?: NormalizedTab) => void): () => void;
}

export type RuntimeMessageSender = {
  id?: string;
  url?: string;
  tab?: NormalizedTab;
  frameId?: number;
};

export interface IBrowserRuntime {
  readonly id: string | null;
  getURL(path: string): string;
  getManifest(): Record<string, unknown> | null;
  sendMessage<TResponse = unknown>(message: unknown): Promise<TResponse>;
  onMessage(
    handler: (
      message: unknown,
      sender: RuntimeMessageSender
    ) => Promise<unknown> | unknown | void
  ): () => void;
  onInstalled?(
    handler: (details: { reason: string; previousVersion?: string }) => void
  ): () => void;
  onStartup?(handler: () => void): () => void;
  openOptionsPage?(): Promise<void>;
}

/**
 * Prepared Phase 5 content script capability contract (types only; execution deferred to Phase 5).
 */
export interface IContentBridgeCapabilities {
  detectElement(selector: string, selectorType: 'css' | 'xpath'): Promise<{ found: boolean; count: number }>;
  interactElement(selector: string, action: 'click' | 'focus' | 'type', value?: string): Promise<{ performed: boolean }>;
  extractText(selector: string, attribute?: string): Promise<{ value: string | null }>;
  waitForElement(selector: string, timeoutMs: number): Promise<{ found: boolean }>;
}

/**
 * Universal browser compatibility adapter interface.
 * Abstracts Chrome's `chrome.*` and Firefox's `browser.*` APIs.
 */
export interface IBrowserCompatibilityAdapter {
  platform: BrowserPlatform;
  target: BrowserTarget;
  isExtensionContext: boolean;
  storage: {
    local: IBrowserStorageArea;
    sync?: IBrowserStorageArea;
    session?: IBrowserStorageArea;
  };
  tabs: IBrowserTabs;
  scripting: IBrowserScripting;
  permissions: IBrowserPermissions;
  contextMenus: IBrowserContextMenus;
  commands: IBrowserCommands;
  runtime: IBrowserRuntime;
  notifications?: IBrowserNotifications;
  downloads?: IBrowserDownloads;
  getBrowserInfo(): BrowserInfo;
  getManifestSummary(): ExtensionManifestSummary;
}
