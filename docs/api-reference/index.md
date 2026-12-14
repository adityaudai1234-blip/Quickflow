---
title: API & Service Reference
description: Authoritative TypeScript interfaces and class APIs inspected directly from QuickFlow source modules.
---

# API & Service Reference

All signatures below reflect exact implemented contracts across `src/core/`, `src/services/downloads/`, and `src/file-operations/`.

---

## 1. Browser Compatibility Layer (`src/core/browser/types.ts`)

### `IBrowserCompatibilityAdapter`
Every shared module communicates exclusively through this interface:
- `getBrowserInfo(): BrowserInfo`
- `storage.local: IBrowserStorageArea` / `storage.session?: IBrowserStorageArea`
- `tabs: IBrowserTabs` (`getActiveTab()`, `listTabs(queryInfo?)`, `createTab(options)`, `navigateTab(tabId, url)`, `activateTab(tabId)`, `closeTab(tabIds)`, `getTabInfo(tabId)`, `sendMessage<TResponse = unknown>(tabId, message)`)
- `scripting: IBrowserScripting` (`executeScript<T>({ target, func?, files?, args? })`)
- `permissions: IBrowserPermissions` (`contains()`, `request()`, `remove()`, `getAll()`, `getPermissionStatus()`)
- `contextMenus: IBrowserContextMenus`
- `notifications: IBrowserNotifications` (`show({ id?, title, message })`)
- `downloads?: IBrowserDownloads`

### `BrowserAdapterError`
```ts
export class BrowserAdapterError extends Error {
  public readonly code: BrowserErrorCode;
  public readonly platform: BrowserPlatform;
  public readonly causeDetail?: unknown;
}
```
`BrowserErrorCode`: `'API_UNAVAILABLE' | 'PERMISSION_DENIED' | 'TAB_NOT_FOUND' | 'INVALID_URL' | 'RESTRICTED_URL' | 'QUOTA_EXCEEDED' | 'RECEIVER_UNAVAILABLE' | 'INVALID_MESSAGE' | 'TIMEOUT' | 'UNKNOWN_ERROR'`.

---

## 2. Workflow Schema & Registry (`src/core/workflow/`)

- `Workflow` (`schemaVersion: '1.1.0'`): `{ id, name, description, schemaVersion, folderId, tags, isFavorite, executionCount, nodes, edges, variables, viewport, metadata, createdAt, updatedAt }`
- `NODE_REGISTRY: Record<NodeType, NodeRegistryEntry>` — Contains all 90 block definitions (`type`, `label`, `shortLabel`, `description`, `category`, `defaultConfig`, `handles`, `summaryFormatter`).
- `validateWorkflow(workflow: Workflow): ValidationResult` (`src/core/workflow/validation.ts`) — Structural graph validation.

---

## 3. Execution Engine (`src/core/execution/WorkflowEngine.ts`)

```ts
export interface StartExecutionOptions {
  mode?: DebugExecutionMode;
  skipBreakpointsOnce?: boolean;
  pauseOnEntry?: boolean;
  initialVariables?: Record<string, unknown>;
  initialVariableEntries?: Record<string, VariableEntry>;
  startFromNodeId?: string;
  singleNodeOnly?: boolean;
  retryOfExecutionId?: string;
  retryAttemptCount?: number;
  resumeSnapshot?: VersionedExecutionSnapshot;
  limits?: Partial<ExecutionLimits>;
}

export class WorkflowEngine {
  public readonly breakpoints: BreakpointManager;
  public readonly snapshots: ExecutionSnapshotManager;
  public readonly history: ExecutionHistoryManager;
  public readonly downloads: DownloadManager;
  public readonly fileReader: FileReaderService;
  public readonly fileManagement: FileManagementService;

  constructor(adapter: IBrowserCompatibilityAdapter, downloadManager?: DownloadManager);

  startExecution(workflow: Workflow, options?: StartExecutionOptions): Promise<StartExecutionResult>;
  executeToCompletion(workflow: Workflow, options?: StartExecutionOptions): Promise<ExecutionSnapshot>;
  stopExecution(executionId?: string): Promise<{ stopped: boolean }>;
  waitForCompletion(): Promise<ExecutionSnapshot | null>;
  pauseExecution(): boolean;
  resumeExecution(): boolean;
  stepOver(): boolean;
  stepInto(): boolean;
  stepOut(): boolean;
  recoverInterruptedExecution(): Promise<ExecutionSnapshot | null>;
  detectRecoveryState(getWorkflowById: (id: string) => Promise<Workflow | null>): Promise<RecoveryDetectionResult>;
  subscribe(listener: (snapshot: ExecutionSnapshot) => void): () => void;
}
```

---

## 4. Variables & Expressions (`src/core/execution/variables/`)

- `VariableManager`: `.set(name, value, meta?)`, `.get(name)`, `.has(name)`, `.resolvePath(dotPath)`, `.getAllEntries()`, `.toObject()`.
- `resolveDynamicValue(template: string, variables: VariableManager, options?: { preserveSingleReferenceType?: boolean })`: Safe `{{path}}` template interpolation without `eval()`.
- `evaluateCondition(config: ConditionConfig, variables: VariableManager): ConditionEvaluationResult`: Evaluates `simple`, `group` (`AND`/`OR`), or `expression` modes cleanly.
- `evaluateSafeExpression(expression: string, variables: VariableManager): unknown`: Deterministic recursive-descent tokenizer/parser (`SafeExpressionEvaluator.ts`).

---

## 5. Data Transformation (`src/core/transformation/`)

Pure stateless transformation utilities:
- `DataCleaningService`: text trimming, space collapsing, HTML stripping/entity decoding, Unicode `NFC`/`NFKC`, recursive empty-value pruning.
- `DataManipulationService`: `AND`/`OR` filtering, stable multi-field sorting, dot-path selection, key renaming, dataset merging, chunk/group splitting, grouping, and aggregation (`count`, `sum`, `average`, `minimum`, `maximum`, `median`, `unique_count`).
- `DataFormattingService`: locale number/currency formatting, strict calendar date parsing/formatting, ReDoS-checked regex replacement & extraction, explicit type casting, and visual column mapping.
- `DataExportService`: RFC-4180 CSV serializer (`includeBom`, custom delimiter, flattened nested keys), JSON exporter, UTF-8 text report builder (`GeneratedFileData`).
- `SafePathAndRegex`: `validateSafeRegex()`, safe dot-path get/set blocking `__proto__`, `constructor`, `prototype`.

---

## 6. Downloads & File Management (`src/services/downloads/` & `src/file-operations/`)

### `DownloadManager` (`src/services/downloads/DownloadManager.ts`)
- `init(): Promise<void>` / `dispose(): void`
- `hasDownloadsPermission(): Promise<boolean>`
- `startUrlDownload(options: StartUrlDownloadOptions, meta?: DownloadExecutionMeta, signal?: AbortSignal): Promise<QuickFlowDownload>`
- `startGeneratedFileDownload(options: StartGeneratedFileDownloadOptions, meta?: DownloadExecutionMeta, signal?: AbortSignal): Promise<QuickFlowDownload>`
- `downloadMultipleFiles(options: DownloadMultipleFilesOptions, meta?: DownloadExecutionMeta, signal?: AbortSignal): Promise<DownloadMultipleFilesResult>`
- `waitForDownload(downloadId: string, timeoutMs?: number, signal?: AbortSignal): Promise<QuickFlowDownload>`
- `cancelDownload(downloadId: string, ignoreIfCompleted?: boolean): Promise<QuickFlowDownload>`
- `getDownloadInfo(downloadId: string): Promise<QuickFlowDownload | null>`
- `listRecentDownloads(options?): Promise<QuickFlowDownload[]>`

### `FileReaderService` (`src/file-operations/reading/FileReaderService.ts`)
- `resolveFileHandle(input: unknown): { file: File; reference?: SelectedFileReference }` (throws `FILE_REFERENCE_EXPIRED` when runtime `File` handles are missing after worker restarts)
- `getMetadata(input: unknown, acceptedTypes?: string[] | string): FileMetadata`
- `validateFile(input: unknown, options: FileValidationOptions): Promise<FileValidationResult>`
- `readTextFile(input: unknown, options: ReadTextOptions, signal?: AbortSignal): Promise<ReadTextResult>`
- `readCsvFile(input: unknown, options: ReadCsvOptions, signal?: AbortSignal): Promise<ReadCsvResult>`
- `readJsonFile(input: unknown, options: ReadJsonOptions, signal?: AbortSignal): Promise<ReadJsonResult>`
- `parseCsvContent(raw: unknown, options: ReadCsvOptions): ReadCsvResult` / `parseJsonContent(raw: unknown, options: ReadJsonOptions): ReadJsonResult`
- `readDownloadedFile(options, signal?: AbortSignal): Promise<ReimportDownloadedFileResult>`

### `FileManagementService` (`src/file-operations/management/FileManagementService.ts`)
- `generateFilename(options: GenerateFilenameOptions): GeneratedFilenameResult`
- `resolveFilenameConflict(filename: string, subfolder?: string, strategy?: FileConflictStrategy): Promise<FileConflictCheckResult>`
- `organizeDownloadRecords(options): Promise<EnrichedDownloadRecord[]>`
- `searchDownloads(query: DownloadSearchQuery): Promise<EnrichedDownloadRecord[]>`
- `getDownloadStatistics(options?): Promise<DownloadStatisticsResult>`
- `cleanDownloadHistory(criteria: DownloadCleanupCriteria, signal?: AbortSignal): Promise<DownloadCleanupResult>`
- `removeDownloadedFile(options, signal?: AbortSignal): Promise<{ deletedFromDisk: boolean }>`
- `renameDownload(options: RenameDownloadOptions, signal?: AbortSignal): Promise<RenameDownloadResult>`
- `batchManageDownloads(options, signal?: AbortSignal): Promise<BatchManageResult>`

---

## 7. Storage Adapter (`src/core/storage/adapter.ts`)

- `migrateWorkflow(raw: unknown): Workflow` — Upgrades `v1.0.0` schemas to `v1.1.0`, rejects prototype-pollution payloads and non-objects, preserves legacy nodes, sanitizes viewport coordinates, and removes dangling edges.
- `StorageAdapter` — Persists workflows, folders, tags, and settings cleanly into `IBrowserStorageArea`.
