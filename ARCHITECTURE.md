# QuickFlow Architecture

QuickFlow isolates shared UI, workflow schemas, and automation execution from browser-specific WebExtensions APIs so the same codebase builds for Web Preview, Google Chrome MV3, and Mozilla Firefox MV3.

## Layered Directory Structure

```text
src/
├── core/
│   ├── browser/           # Cross-browser compatibility layer
│   │   ├── chrome/        # chrome.* MV3 callback/promise adapters
│   │   ├── firefox/       # browser.* Promise-first WebExt adapters
│   │   ├── messaging/     # Typed message envelopes & URL/payload validators
│   │   ├── previewAdapter.ts
│   │   ├── permissionCatalog.ts
│   │   └── types.ts       # IBrowserCompatibilityAdapter contracts
│   ├── execution/         # Automation engine, interpreter, debug, recovery
│   │   ├── executors/     # Tab/DOM, extraction, pagination, transformation & export executors
│   │   └── variables/     # VariableManager, DynamicValueResolver, SafeExpressionEvaluator
│   ├── extraction/        # DuplicateDetectionService & ResultCombinerService (pure local aggregation)
│   ├── transformation/    # Pure local cleaning, manipulation, formatting, mapping, CSV/JSON/TXT & preview services
│   ├── workflow/          # Schema v1.1.0, 90-node registry, validation, sampleWorkflow
│   ├── storage/           # Local-first persistence, folders, tags, export/import hardening
│   ├── templates/         # Built-in templates & categories (including Phases 11–17)
│   ├── settings/          # Preferences storage & validation
│   └── shortcuts/         # In-app customizable keyboard shortcut registry
├── file-operations/
│   ├── reading/           # Local-only FileReaderService, FilePickerService, Text/CSV/JSON readers, FileValidationService, FilePreviewService
│   └── management/        # Phase 17 FilenameTemplateEngine, FileConflictResolver, DownloadOrganizationService, DownloadSearchService, DownloadCleanupService & FileManagementService
├── services/
│   └── downloads/         # DownloadManager, DownloadQueue, DownloadTracker, DownloadEventManager, DownloadResourceManager, DownloadValidator
├── extension/
│   ├── background/        # MV3 background worker / script, context menus, command routing, download trigger listeners
│   ├── content/           # DOM actions, Structured & Pagination detection/wait/scroll/click services
│   └── popup/             # Extension action popup UI
├── components/            # Shared React UI (Canvas, Toolbar, Panels, FileOperations/FileReadingProperties, FilePreviewPanel, Modals)
├── features/              # Feature views (Dashboard, Downloads, Templates, Logs, History)
└── state/                 # Zustand stores (workflow, execution, downloads, debug, UI, preferences, toast)
```

## Cross-Browser Adapter Boundary

- Shared UI (`src/components`, `src/features`, `src/state`) and `WorkflowEngine` depend exclusively on `IBrowserCompatibilityAdapter` (`src/core/browser/types.ts`). All UI selector tests, structured previews, pagination scans, and Downloads dashboard actions dispatch validated runtime messages rather than accessing browser APIs directly.
- `browserDetector.ts` and `browserAdapter.ts` select `createChromeAdapter()`, `createFirefoxAdapter()`, or `createPreviewAdapter()` at runtime based on build target (`__QUICKFLOW_TARGET__`) and namespace capability checks.
- **Chrome MV3** (`extension/chrome/manifest.json`) runs `background/background.js` as an ESM Service Worker (`type: "module"`). Because Chrome Service Workers lack `URL.createObjectURL`, `DownloadResourceManager` encodes `GeneratedFileData` payloads as UTF-8 Base64 `data:` URLs safely (capped at 10 MB), while Firefox/page contexts create Blob URLs revoked only after terminal download states (`complete` / `interrupted` / `cancelled`).
- **Firefox WebExtensions MV3** (`extension/firefox/manifest.json`) runs `background/background.js` as an IIFE entry under `background.scripts` with `browser_specific_settings.gecko` and Promise-first `browser.downloads` APIs.
- **Local File Reading Across Browsers (`src/file-operations/reading/`)**: File selection uses standard HTML `<input type="file">` universally across Chrome, Firefox, and web preview (with optional `showOpenFilePicker` progressive enhancement only when present). `FilePickerService` keeps raw `File` handles strictly in an in-memory registry keyed by `runtimeFileId` and stores only serializable `SelectedFileReference` metadata inside workflow variables so JSON persistence and execution snapshots remain portable and clean.
- Both Chrome and Firefox share identical DOM, structured data, pagination, download queue, and local file-reading services, subject to browser restrictions on internal pages (`chrome://`, `about:`, `moz-extension://`) and optional permissions (`downloads`, `https://*/*`).

## Execution Engine & MV3 Lifecycle

1. **Graph Validation & Interpretation**: `validateWorkflow()` and `WorkflowInterpreter` verify trigger presence, edge targets, loop/pagination-loop depth limits, break/continue scope, URL safety, selector bounds, JSON-LD paths, pagination bounds (`maxPages`, `maxRecords`, `maxDurationMs`), and expression syntax before running.
2. **State & Checkpointing**: `WorkflowEngine` acquires a single active execution lock (`ExecutionController` + `ExecutionQueue`), creates a `WorkflowRunner`, and writes live snapshots (including `PaginationState` and `lastCheckpointPhase`) to session/local extension storage.
3. **Debug & Recovery**: `DebugController` supports `normal` and `debug` modes (`pause`, `stepOver`, `stepInto`, `stepOut`) and breakpoint checks via `BreakpointManager`. On MV3 worker startup/restart, `recoverInterruptedExecution()` detects active snapshots/checkpoints and marks interrupted runs as `failed` without replaying unfinished clicks; `RecoveryManager` enforces `AMBIGUOUS_RECOVERY_STATE` when `paginationState.lastCheckpointPhase === 'navigating_next'`.

## Build Pipeline

- `vite.config.ts`: Builds shared editor (`index.html`) and popup (`popup/index.html`) into `chrome-dist/` or `firefox-dist/` with `base: './'` (or `dist/` for standalone web preview).
- `scripts/clean-builds.mjs`: Safely removes `chrome-dist/` and/or `firefox-dist/` without touching source files or the other browser target during single-browser builds.
- `scripts/build-extension.mjs`: Cleans the selected target directory, runs the Vite UI build, bundles background and content scripts with `esbuild`, copies target `manifest.json` and icons, and calls `verifyExtensionBuild()`.
- `scripts/verify-builds.mjs`: Validates Chrome and Firefox MV3 manifests, background/content/popup/options/icon entries, relative HTML asset references, and production hygiene rules.
- `scripts/package-extension.mjs`: Runs a verified target build and writes clean archives to `release/QuickFlow-Chrome.zip`, `release/QuickFlow-Firefox.zip`, and `dist/quickflow-<target>-v1.0.0.{zip,xpi}`.
