# QuickFlow Security & Privacy Policy

QuickFlow is designed as a **local-first, privacy-respecting browser extension**.

## Privacy Guarantees

- **Zero Telemetry or External Tracking**: QuickFlow does not send workflows, URLs, logs, usage analytics, or variable values to external servers.
- **Local Storage Only**: Workflows, folders, tags, preferences, logs, and recovery snapshots are stored strictly within your browser's local extension storage area (`chrome.storage.local` / `browser.storage.local`).

## Permission Model (Least Privilege)

- **Required Install Permissions**: Only `storage`, `activeTab`, and `contextMenus` are requested at install time.
- **Optional Permissions**: `tabs`, `scripting`, `notifications`, `downloads`, and `https://*/*` / `http://*/*` host access are declared as optional permissions and requested only when enabled or required by the user.

## Safe Execution & Input Hardening

- **No Dynamic Code Evaluation**: Condition and expression evaluation uses QuickFlow's custom recursive-descent tokenizer/parser (`SafeExpressionEvaluator`) with zero `eval()` or `new Function()` usage.
- **URL Scheme Restrictions**: Navigation, new-tab actions, and background context-menu helpers permit `http://` and `https://` targets and reject `javascript:`, `data:`, `vbscript:`, and `file:` URLs as well as browser-internal pages (`chrome://`, `about:`, `moz-extension://`).
- **Sensitive Variable Protection**: Variables marked `sensitive: true` are redacted (`[REDACTED]`) in `type_text` execution logs, `Set Variable` logs, execution snapshots, desktop notifications, and exported JSON files (values cleared to `""`).
- **Safe Retry & Recovery Boundaries**: Actions with uncertain side effects are blocked from automatic replay after worker suspension or failures (`RetrySafetyManager`, `RecoveryManager`).
- **Import Validation Guards**: Imported JSON files enforce a 5 MB payload ceiling, reject prototype-pollution keys (`__proto__`, `constructor`, `prototype`) and excessive nesting, bound workflow/node/edge counts, sanitize metadata strings, and never auto-execute or auto-grant permissions upon import.
- **Safe Structured Data & Object Composition (Phases 11–12)**:
  - **Passive DOM & JSON-LD Parsing**: `JSONLDExtractionService` strictly parses `<script type="application/ld+json">` text with `JSON.parse()` and deterministic path tokenization—never executing `<script>` tags or using `eval()` / `new Function()`.
  - **Prototype Pollution & Circularity Guards**: Structured table parsing, JSON-LD, Microdata, Open Graph, Meta Tags, Repeating Records, and `StructuredObjectBuilder` reject or strip reserved keys (`__proto__`, `constructor`, `prototype`), track object graphs with `WeakSet` cycle detection, clamp nesting depth (max 32 levels), and enforce serialized payload size caps (256 KB default, max 512 KB).
  - **URL & Sensitive Attribute Hardening**: Link, image, and Open Graph extractors validate URLs safely without navigating or triggering side effects, blocking `javascript:`, `data:`, and `vbscript:` schemes, while password inputs remain blocked from automated reading.
  - **Controlled Non-Destructive Preview**: Live UI extraction previews and pagination scans dispatch read-only `PREVIEW_STRUCTURED_EXTRACTION` and `PREVIEW_PAGINATION_DETECTION` messages through background tab validation with bounded counts and zero DOM clicks or mutations.
- **Safe Pagination & Loop Bounds (Phase 13)**:
  - **Bounded Iteration & Stop Controls**: `pagination_loop` and `extract_across_pages` clamp `maxPages` (max 1,000; default UI 200), `maxRecords` (max 10,000), scroll steps, and execution duration, stopping safely on repeated URLs, disabled/missing controls, stop selectors, or no new content.
  - **URL Scheme & Prototype-Key Enforcement**: Next-page URL resolution (`auto_detect`, `selector_href`, `url_pattern`) permits only `http://` and `https://` targets and rejects `javascript:`, `data:`, `vbscript:`, and `file:` schemes; `DuplicateDetectionService` and `ResultCombinerService` ignore `__proto__`, `constructor`, and `prototype` keys cleanly without `eval()` or webpage script execution.
  - **Ambiguous Transition Recovery Guard**: Pagination checkpoints saved during `navigating_next` mark `hasAmbiguousAction = true` (`AMBIGUOUS_RECOVERY_STATE`) so restarted MV3 workers never automatically replay mid-navigation clicks.
- **Safe Data Transformation & Local Export Generation (Phase 14)**:
  - **Zero Dynamic Code Execution**: Text cleaning, HTML stripping/entity decoding, record filtering, formatting, column mapping, and CSV/JSON/TXT export builders execute purely with deterministic TypeScript utilities (`src/core/transformation/`) — never using `eval()`, `new Function()`, or live DOM evaluation.
  - **ReDoS & Prototype-Pollution Guards**: `validateSafeRegex()` blocks catastrophic nested quantifiers and long backreferences in custom regex rules (`clean_text`, `replace_text`, `extract_text_patterns`, `filter_records`), while `SafePathAndRegex` blocks `__proto__`, `constructor`, and `prototype` keys across nested dot-path reads/writes and grouping keys.
  - **Strict Date & Filename Validation**: `format_dates` requires an explicit input format and rejects impossible calendar dates rather than guessing ambiguous `DD/MM/YYYY` vs `MM/DD/YYYY` strings; export generators reject path separators (`/`, `\`), `..` traversal, and control characters in filenames (`INVALID_FILENAME`).
  - **Bounded Memory & Log Hygiene**: Transformation arrays are bounded (25,000 records max; preview truncated at 20 items; generated export content capped cleanly) and export nodes log only compact file metadata (`filename`, `mimeType`, `size`, `format`) rather than dumping multi-megabyte CSV/JSON payloads into logs.
- **Safe File Operations & Downloads (Phase 15)**:
  - **Least-Privilege Downloads Access**: Browser download operations require explicit user grant of the optional `downloads` permission (`optional_permissions: ["downloads"]`). History queries never scan browser-wide downloads silently unless `includeBrowserHistory: true` is opted into.
  - **URL Scheme & Path Traversal Blocking**: Remote URL downloads permit only `http://` and `https://` URLs (rejecting `file:`, `javascript:`, `data:`, and `blob:` schemes). Subfolders and filenames stay strictly relative inside the browser's Downloads directory; absolute paths, `..` traversal segments, Windows reserved filenames (`CON`, `NUL`, etc.), control characters, and oversized (>200 chars) paths are rejected.
  - **No Disk File Deletion or Auto-Opening**: QuickFlow never calls `downloads.removeFile()` or `downloads.open()`—downloaded files on disk are never deleted or auto-executed, and `delete_download_history` removes metadata records only.
  - **Bounded Payloads & Recursion Guards**: Generated CSV/JSON/TXT download payloads are capped at 10 MB, and `DownloadEventManager` attaches a recursion guard to prevent download trigger workflows from re-triggering themselves infinitely.
- **Safe Local File Reading & Parsing (Phase 16)**:
  - **User-Initiated File Access Only**: QuickFlow never silently reads arbitrary filesystem paths or auto-reads the Downloads directory. Every local file read requires explicit user file selection via `select_file`, `read_downloaded_file`, or the properties/Downloads verification picker.
  - **Sanitized References & Non-Persistent Handles**: File picker metadata strips directory segments and OS file paths (`sanitizeFileBasename`), storing only serializable basename, size, MIME, and `lastModified` metadata in variables while keeping raw `File` handles strictly in transient runtime memory (`runtimeFileId`).
  - **Safe Decoding & Parsing**: Text files decode via strict `TextDecoder(..., { fatal: true })` and reject binary NUL payloads (`INVALID_ENCODING`). JSON uses native `JSON.parse()` only (zero `eval()` / `new Function()`), enforces nesting depth limits (`maxDepth: 100`), and strips reserved keys (`__proto__`, `constructor`, `prototype`) in both CSV headers and JSON object graphs.
  - **Resource Caps & Variable Isolation**: Enforces configurable bounds (`20 MB` max file size, `50,000` CSV rows, `100` preview rows, `20,000` preview characters, max `2` concurrent file reads with cooperative yielding), suppresses raw file content dumps in execution logs, and guarantees failed validation or read steps never overwrite existing workflow variables.
- **Safe Advanced File Management & Confirmation Guards (Phase 17)**:
  - **No Code Execution in Filename Templates**: `FilenameTemplateEngine` resolves only deterministic built-in tokens and workflow variables—blocking `eval`, function calls, path traversal (`..`), drive-qualified paths, control characters, and Windows reserved filenames.
  - **Strict History vs Disk Separation**: `delete_download_history_entry` and default `clean_download_history` remove QuickFlow metadata records only and never invoke `downloads.removeFile()`.
  - **Explicit Authorization for Disk Deletion**: `remove_downloaded_file` (and destructive cleanup/batch actions) requires a completed download with a valid browser download ID, browser adapter `removeDownloadedFile` support, and interactive user confirmation before invoking `downloads.removeFile()`.
- **Storage Integrity, Resource Cleanup & Extension Isolation (Phase 18)**:
  - **Resilient Schema Migration**: `migrateWorkflow` rejects non-object/array payloads and prototype-pollution keys (`__proto__`, `constructor`, `prototype`), sanitizes finite coordinates and valid node/edge shapes, and preserves clean state when corrupted records are encountered.
  - **Deterministic Resource & Listener Teardown**: UI export downloads defer `URL.revokeObjectURL` cleanly after triggering download, DOM wait observers disconnect cleanly on abort signals, pagination tracking maps clear in `try/finally`, and `DownloadResourceManager` revokes temporary Blob URLs deterministically.
  - **Build & Dependency Isolation**: Both `chrome-dist/` and `firefox-dist/` bundles exclude source maps, TypeScript sources, tests, and `node_modules/`. Server/SDK dependencies (`express`, `@google/genai`) remain unused in `src/` and never enter extension bundles.

## Reporting Security Issues

If you discover a security concern, please open a private report with reproduction details rather than posting live exploit payloads publicly.

