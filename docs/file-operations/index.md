---
title: File Operations & Limitations
description: Complete guide to downloading files, local file reading (Text/CSV/JSON), dynamic filenames, organization, cleanup, and browser security sandbox limits.
---

# File Operations, Reading & Management

QuickFlow separates file handling across three cooperative layers:
1. **Phase 15 (`file_operations`)**: Downloading URLs and Phase 14 generated files into the browser Downloads folder with queue management and download events.
2. **Phase 16 (`file_reading`)**: Reading and validating local Text, CSV, and JSON files through explicit user-initiated file selection.
3. **Phase 17 (`advanced_file_management`)**: Dynamic filename generation, conflict resolution, record organization (categories, tags, pins, notes), search, statistics, and safe history cleanup.

---

## Downloading Files & Generated Payloads

- **Remote URLs (`download_file`, `download_multiple_files`)**: Permits `http://` and `https://` URLs cleanly; enforces bounded concurrency (`1–5`) and optional URL deduplication for batch queues.
- **CSV / JSON / TXT Exports (`download_generated_file`)**: Saves `GeneratedFileData` directly from Phase 14. On Chrome MV3 (where Service Workers lack `URL.createObjectURL`), `DownloadResourceManager` encodes payloads cleanly as Base64 `data:` URLs (capped at 10 MB); on Firefox/page contexts, Blob URLs are tracked and deterministically revoked after terminal completion.
- **Progress, Waiting & Cancellation**: Track live percentages in the **Downloads** view or use `wait_for_download`, `cancel_download`, `get_download_info`, and download event triggers (`on_download_started`, `on_download_completed`, `on_download_failed`).

---

## Importing & Reading Local Files (Text, CSV, JSON)

1. Use **Select File (`select_file`)** to prompt a browser file picker (`<input type="file">`).
2. Optionally inspect or validate first using **Get File Metadata (`get_file_metadata`)** and **Validate File (`validate_file`)**.
3. Parse contents locally with **Read Text File**, **Read CSV File**, or **Read JSON File** (`20 MB` max size, `50,000` CSV rows, JSON nesting depth `<= 100`, UTF-8/UTF-16 BOM stripping, binary NUL rejection).
4. Use **Parse CSV Content** or **Parse JSON Content** to parse raw string variables directly without a file picker.

---

## Dynamic Filenames, Conflicts, Organization & Cleanup

- **Dynamic Naming (`generate_filename`)**: Evaluates safe tokens (`{{filename}}`, `{{extension}}`, `{{date}}`, `{{time}}`, `{{timestamp}}`, `{{workflowName}}`, `{{counter:3}}`, `{{var}}`) while sanitizing illegal characters and blocking `..` traversal.
- **Conflict Resolution (`resolve_filename_conflict`)**: Detects duplicates in QuickFlow history and applies `numeric_suffix`, `timestamp`, `unique_id`, `replace`, `skip`, or `error`.
- **Categories, Tags & Search (`organize_download_records`, `search_downloads`, `get_download_statistics`)**: Categorize records, attach tags/notes, protect pinned entries from cleanup, search with glob/regex patterns, and inspect accurate `knownTotalBytes` + `unknownSizeCount` metrics.
- **Clean History (`clean_download_history`, `delete_download_history_entry`)**: Supports `dryRun: true` previews and deletes **metadata history entries only** by default—leaving downloaded files on disk completely untouched.

---

## Understanding Browser File Access Limitations

::: warning Critical Platform & Security Sandbox Rules
Browser extensions (both Google Chrome MV3 and Mozilla Firefox WebExtensions) enforce strict operating-system isolation rules. QuickFlow respects every platform boundary honestly and never attempts workarounds:

1. **Extensions Run Inside a Security Sandbox**: Extensions cannot read arbitrary paths like `C:\Users\...\data.csv` or `/home/user/report.json` silently.
2. **File Selection Requires User Interaction**: Reading local files via `select_file` or `read_downloaded_file` always opens a browser-controlled picker triggered by user interaction.
3. **Downloads API Does Not Expose File Bytes**: `chrome.downloads` / `browser.downloads` provides download metadata (`id`, `filename`, `url`, `bytesReceived`, `state`), **not** read access to the file's bytes on disk.
4. **History Entry != Local File Access**: Having a `QuickFlowDownload` record or browser history entry does **not** grant permission to read that file back without the user explicitly picking it (`read_downloaded_file`).
5. **Runtime `File` Handles Do Not Survive Restarts**: `FilePickerService` keeps raw `File` handles strictly in transient memory keyed by `runtimeFileId`. If an MV3 worker restarts, referencing stale `SelectedFileReference` metadata cleanly throws `FILE_REFERENCE_EXPIRED` so the user re-selects the file safely.
6. **Completed Download Renaming Is Unsupported by MV3 APIs**: Neither Chrome nor Firefox MV3 exposes a `downloads.rename()` API for already-completed downloads (`UNSUPPORTED`). Supported alternatives:
   - Use **Generate Dynamic Filename** *before* calling `download_file` / `download_generated_file`.
   - Configure `rename_download` with `strategy: "redownload_if_url"` to re-download remote HTTP/HTTPS files under a fresh name.
7. **Removing History vs Deleting Disk Files**: `delete_download_history` and `delete_download_history_entry` remove **metadata records only**. Deleting an actual file on disk via `remove_downloaded_file` requires browser `downloads.removeFile()` support, a valid completed `browserDownloadId`, and explicit confirmation (`confirmed: true`).
8. **Chrome vs Firefox Differences**: Firefox provides Promise-first `browser.downloads` and supports Blob URL downloads in background scripts; Chrome MV3 ESM Service Workers lack `URL.createObjectURL` and rely on QuickFlow's Base64 `data:` download encoding cleanly.
:::
