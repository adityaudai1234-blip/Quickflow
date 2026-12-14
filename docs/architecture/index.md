---
title: Architecture & Diagrams
description: Complete QuickFlow technical architecture, directory organization, and 10 Mermaid lifecycle diagrams verified against the codebase.
---

# QuickFlow Architecture

QuickFlow separates shared React UI, workflow schemas, and automation execution from browser-specific WebExtensions APIs so **one codebase** compiles into standalone Web Preview, Google Chrome MV3, and Mozilla Firefox MV3 distributions.

![QuickFlow Cross-Browser MV3 Architecture and Messaging Flow](/diagrams/quickflow-architecture-flow.svg)

---

## Layered Directory Structure

```text
src/
├── core/
│   ├── browser/           # Chrome MV3, Firefox WebExt, and Web Preview adapters + messaging
│   ├── execution/         # WorkflowEngine, WorkflowRunner, WorkflowInterpreter, DebugController, executors, variables
│   ├── extraction/        # DuplicateDetectionService & ResultCombinerService
│   ├── transformation/    # DataCleaningService, DataManipulationService, DataFormattingService, DataExportService
│   ├── workflow/          # Schema v1.1.0, 90-node NODE_REGISTRY, graph validation
│   ├── storage/           # Local-first adapter, migrateWorkflow, folders, import/export hardening
│   ├── templates/         # Curated starter templates
│   ├── settings/          # User preferences
│   └── shortcuts/         # Customizable keyboard shortcut registry
├── file-operations/
│   ├── reading/           # FileReaderService, FilePickerService, Text/CSV/JSON readers, validation, previews
│   └── management/        # FileManagementService, FilenameTemplateEngine, FileConflictResolver, search & cleanup
├── services/downloads/    # DownloadManager, DownloadQueue, DownloadTracker, DownloadResourceManager
├── extension/
│   ├── background/        # MV3 background script/service worker, context menus, commands, download events
│   ├── content/           # DOM actions, Structured Data extractors, Pagination observers & scrollers
│   └── popup/             # Toolbar extension popup UI
├── components/            # React Flow Canvas, Palette, PropertiesPanel, Modals, Previews
├── features/              # Dashboard, Downloads, Templates, Logs, History
└── state/                 # Zustand stores
```

---

## 1. High-Level QuickFlow Architecture

```mermaid
flowchart TD
    UI["QuickFlow Studio & Popup UI<br/>(React 19 + XYFlow 12 + Zustand)"] --> Editor["Workflow Canvas & PropertiesPanel"]
    Editor --> Def["Workflow Definition (Schema v1.1.0)"]
    Def --> Engine["WorkflowEngine & WorkflowInterpreter"]
    Engine --> Registry["NODE_REGISTRY + NodeExecutorRegistry (90 Nodes)"]
    Registry --> Adapter["IBrowserCompatibilityAdapter"]
    Adapter --> Chrome["Chrome MV3 (chrome.* ESM SW)"]
    Adapter --> Firefox["Firefox MV3 (browser.* IIFE Scripts)"]
    Engine --> Vars["VariableManager & SafeExpressionEvaluator"]
    Engine --> Storage["Local-First Storage Adapter (storage.local)"]
```

---

## 2. Workflow Execution Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Validating: StartExecution
    Validating --> Failed: Structural / Security Error
    Validating --> Running: Acquire ExecutionController Lock
    Running --> Paused: Hit Breakpoint / Pause
    Paused --> Running: Step / Resume
    Running --> Cancelling: User Stop / AbortSignal
    Cancelling --> Cancelled: Release Lock (try/finally)
    Running --> Completed: Reach End / Leaf Node
    Running --> Failed: Node Error / Worker Restart
    Completed --> [*]
    Failed --> [*]
    Cancelled --> [*]
```

---

## 3. Node Execution Flow

```mermaid
flowchart LR
    Fetch["Fetch Node & Edges"] --> Breakpoint{"Breakpoint<br/>Enabled?"}
    Breakpoint -->|Yes| Pause["DebugController.pause()"]
    Pause --> Resolve
    Breakpoint -->|No| Resolve["Resolve {{variables}} via DynamicValueResolver"]
    Resolve --> Dispatch["NodeExecutorRegistry.execute(node, context)"]
    Dispatch --> Checkpoint["Persist NodeExecutionRecord & Snapshot"]
    Checkpoint --> Branch{"Handle Select"}
    Branch -->|true / false / body / complete / output| Next["Queue Next Node"]
```

---

## 4. Browser Adapter Architecture

```mermaid
flowchart TD
    Shared["Shared Code (WorkflowEngine, Components, Downloads, Storage)"] --> Contract["IBrowserCompatibilityAdapter"]
    Contract --> Detector["browserDetector.ts (__QUICKFLOW_TARGET__)"]
    Detector -->|chrome| Chrome["createChromeAdapter()<br/>chrome.* callback/Promise + Base64 data: URLs"]
    Detector -->|firefox| Firefox["createFirefoxAdapter()<br/>browser.* Promise-first + Blob URLs"]
    Detector -->|web| Preview["createPreviewAdapter()<br/>localStorage fallback"]
```

---

## 5. Data Extraction Pipeline (Phases 11–12)

```mermaid
flowchart LR
    Engine["WorkflowRunner / Executor"] -->|Validated Tab Message| BG["Background Script"]
    BG -->|scripting.executeScript / sendMessage| Content["Isolated Content Script"]
    Content --> Wait["MutationObserver Element Wait"]
    Wait --> Parse["DOM / Table colspan / JSON-LD / Microdata / OG Parser"]
    Parse --> Sanitize["Strip __proto__ keys & resolve http/https URLs"]
    Sanitize -->|Bounded Result| Vars["VariableManager ($variableName)"]
```

---

## 6. Pagination Lifecycle (Phase 13)

```mermaid
flowchart TD
    Start["detect_pagination / pagination_loop"] --> Guard{"Check maxPages, maxRecords,<br/>maxDurationMs, stopOnSelector"}
    Guard -->|Within Bounds| Body["Execute body Handle Extraction"]
    Body --> Checkpoint["Save Checkpoint (lastCheckpointPhase = navigating_next)"]
    Checkpoint --> Advance["click_next_page / navigate_next_page / infinite_scroll"]
    Advance --> Settle["wait_for_page_change (MutationObserver)"]
    Settle --> UrlCheck{"stopOnRepeatedUrl or<br/>no new content?"}
    UrlCheck -->|No| Guard
    UrlCheck -->|Yes| Complete["Exit via complete Handle → combine & dedupe"]
    Guard -->|Limit Reached| Complete
```

---

## 7. Data Transformation Pipeline (Phase 14)

```mermaid
flowchart LR
    Source["Read Upstream $sourceVariable"] --> Clone["Immutable Clone (Never Mutates Input)"]
    Clone --> Clean["Clean Text / Remove Empty / Normalize"]
    Clean --> Shape["Filter (AND/OR) → Sort → Map Columns / Aggregate"]
    Shape --> Format["Format Numbers & Explicit Dates / Safe Regex"]
    Format --> Gen["generate_csv / generate_json / generate_text_file"]
    Gen --> Output["Store Summary + GeneratedFileData in Memory"]
```

---

## 8. File Download Lifecycle (Phases 15 & 17)

```mermaid
flowchart TD
    Init["download_file / download_generated_file / download_multiple_files"] --> Perm{"Optional 'downloads'<br/>Permission Granted?"}
    Perm -->|No| FailPerm["PERMISSION_DENIED"]
    Perm -->|Yes| Validate["Validate http/https URL, Relative Filename, Size <= 10 MB"]
    Validate --> Name["generate_filename & resolve_filename_conflict"]
    Name --> Resource["DownloadResourceManager<br/>(Chrome: Base64 data: | Firefox: Blob URL)"]
    Resource --> Queue["DownloadQueue (1–5 Concurrent)"]
    Queue --> Events["Track Chrome/Firefox Download Deltas"]
    Events --> Terminal["Settled (completed / failed / cancelled)<br/>Revoke Temporary Blob URLs"]
```

---

## 9. File Import & Parsing Lifecycle (Phase 16)

```mermaid
flowchart LR
    User["User Clicks File Picker (<input type='file'>)"] --> Picker["FilePickerService<br/>Keep Live File in Memory (runtimeFileId)"]
    Picker --> Ref["Store Serializable SelectedFileReference in Variables"]
    Ref --> Validate["validate_file (ext, MIME, size, headers/keys)"]
    Validate --> Decode["TextDecoder (strict UTF-8/UTF-16, strip BOM, reject NUL)"]
    Decode --> Parse["CSVParser (RFC-4180) / JSONParser (native JSON.parse + depth cap)"]
    Parse --> Result["Output Parsed Rows / Objects (Log Content Redacted)"]
```

---

## 10. Chrome & Firefox Build Pipeline

```mermaid
flowchart LR
    Src["src/ + extension/ + vite.config.ts"] --> Clean["scripts/clean-builds.mjs<br/>Clean ONLY selected target"]
    Clean --> Vite["Vite Build (UI + Popup, base: './', sourcemap: false)"]
    Vite --> Esbuild["esbuild Background & Content Scripts"]
    Esbuild -->|target: chrome116 ESM SW| ChromeDist["chrome-dist/"]
    Esbuild -->|target: firefox128 IIFE| FirefoxDist["firefox-dist/"]
    ChromeDist --> Verify["scripts/verify-builds.mjs<br/>Manifest, Paths & Hygiene Check"]
    FirefoxDist --> Verify
    Verify --> Pack["scripts/package-extension.mjs<br/>release/QuickFlow-*.zip & dist/*.xpi"]
```
