# Security Summary

QuickFlow has been audited end-to-end across Phases 1–18 with zero vulnerabilities identified in QuickFlow source code (`src/`, `extension/`, `scripts/`). All data processing, workflow execution, extraction, transformation, export generation, file reading, and download history organization run strictly locally in the user's browser with zero remote code execution, zero external telemetry, and least-privilege MV3 permissions.

### Key Protections Verified

- **Least-Privilege Manifests**: Both `extension/chrome/manifest.json` and `extension/firefox/manifest.json` request only `storage`, `activeTab`, and `contextMenus` upfront. Elevated capabilities (`tabs`, `scripting`, `notifications`, `downloads`, and `http://*/*` + `https://*/*` host patterns) are strictly `optional_permissions`. Firefox omits `"alarms"` from `optional_permissions` so `manifest.json` validates with zero warnings.
- **No `eval()` or Dynamic Code Execution**: Expressions (`SafeExpressionEvaluator`), variable interpolation (`{{var}}`), filename templates (`FilenameTemplateEngine`), JSON parsing (`JSON.parse`), CSV parsing, and JSON-LD path extraction operate via deterministic parsers with strict nesting limits (`maxDepth`), never invoking `eval()`, `new Function()`, or webpage script injection outside standard content-script messaging.
- **Prototype Pollution & Import Hardening**: JSON workflow imports, CSV/JSON file parsers, structured extractors, dot-path resolvers (`SafePathAndRegex`), and storage migration (`migrateWorkflow`) reject or strip `__proto__`, `constructor`, and `prototype` keys, enforce payload size and element limits, and discard malformed nodes or dangling edges cleanly.
- **URL Scheme & Path Traversal Enforcement**: Navigation, new tab, download URL, next-page link resolution, and open-graph extractors permit only `http://` and `https://` targets (blocking `javascript:`, `data:`, `vbscript:`, and `file:`). Download filenames and subfolders reject `..` traversal, drive-qualified paths, control characters, and Windows reserved filenames.
- **ReDoS & Sensitive Data Hygiene**: User-defined regex rules (`filter_records`, `replace_text`, `extract_text_patterns`, `clean_text`) run through `validateSafeRegex()`. Sensitive variables are masked in execution logs, snapshots, notifications, and workflow JSON exports (`""`). Raw `File` handles from `<input type="file">` remain strictly in transient runtime memory and never persist to storage.
- **Explicit Confirmation for Disk File Removal**: `delete_download_history`, `delete_download_history_entry`, and default `clean_download_history` operate purely on QuickFlow metadata records; browser `downloads.removeFile()` requires explicit support checks and interactive confirmation (`remove_downloaded_file`).

### Build & Dependency Hygiene

- Production extension builds (`chrome-dist/`, `firefox-dist/`) and release archives (`release/QuickFlow-Chrome.zip`, `release/QuickFlow-Firefox.zip`) are verified to exclude `.map`, `.ts`, `.tsx`, test files, and `node_modules/`.
- Two transitive npm advisories exist in dev/preview-only dependencies (`express` -> `body-parser`, `@google/genai` -> `ws`); neither package is imported anywhere in QuickFlow source code or bundled into Chrome/Firefox extensions.
