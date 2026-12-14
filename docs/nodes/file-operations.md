---
title: File Operations & Download Events (Phase 15)
description: Reference for Download File, Download Generated File, Download Multiple Files, Wait/Cancel/Info/List/Delete History, and Download Event Triggers.
---

# File Operations & Event Nodes (11 Blocks)

Phase 15 manages downloads cleanly through `IBrowserCompatibilityAdapter.downloads` (requiring optional permission `downloads`). Filenames and subfolders stay strictly inside the user's browser **Downloads** directory—absolute paths and `..` traversal segments are always blocked.

---

## Download File (`download_file`)

1. **Description**: Downloads an `http://` or `https://` URL directly into Downloads with conflict handling and optional completion wait.
2. **Purpose**: Saves remote images, PDFs, archives, or linked assets discovered during scraping.
3. **Inputs**: Handle `input`; `url`, `filename`, and `subfolder` support `{{variable}}`.
4. **Configuration Options**: `url`, `filename`, `subfolder`, `conflictAction` (`'uniquify' | 'overwrite' | 'prompt'`), `saveAs`, `waitForCompletion`, `timeoutMs`, `variableName`, `idVariableName`.
5. **Outputs**: Handle `output`; writes `QuickFlowDownload` record to `$variableName` and numeric/string ID to `$idVariableName`.
6. **Example Usage**: `{ "url": "{{image.src}}", "filename": "cover.jpg", "subfolder": "quickflow/images", "conflictAction": "uniquify", "waitForCompletion": true }`
7. **Workflow Example**: `Extract Image URL → Download File → End`
8. **Common Errors**: `INVALID_URL` (`file:`, `javascript:`, `blob:` rejected), `PERMISSION_DENIED` (`downloads` permission missing), `DOWNLOAD_FAILED`, `INVALID_FILENAME`.
9. **Limitations**: Subfolder/filename path length capped at 200 characters; Windows reserved names (`CON`, `NUL`, etc.) rejected.

---

## Download Generated File (`download_generated_file`)

1. **Description**: Downloads Phase 14 `GeneratedFileData` (from `generate_csv`, `generate_json`, `generate_text_file`) or raw variable text locally.
2. **Purpose**: Persists transformed CSV/JSON/TXT payloads directly to Downloads cross-browser.
3. **Inputs**: Handle `input`; reads `$fileVariableName` or `$contentVariableName`.
4. **Configuration Options**: `sourceMode` (`'generated_file' | 'variable_content'`), `fileVariableName`, `contentVariableName`, `format`, `filename`, `subfolder`, `includeBom`, `conflictAction`, `saveAs`, `waitForCompletion`, `timeoutMs`, `variableName`, `idVariableName`.
5. **Outputs**: Handle `output`; `QuickFlowDownload` record.
6. **Example Usage**: `{ "sourceMode": "generated_file", "fileVariableName": "csvFile", "waitForCompletion": true, "variableName": "downloadRes" }`
7. **Workflow Example**: `Generate CSV ($csvFile) → Download Generated File → End`
8. **Common Errors**: `PAYLOAD_TOO_LARGE` (> 10 MB ceiling), missing `GeneratedFileData`.
9. **Limitations**: Chrome MV3 Service Workers lack `URL.createObjectURL`, so `DownloadResourceManager` transparently uses safe UTF-8 Base64 `data:` URLs (capped at 10 MB) on Chrome while using tracked Blob URLs in Firefox/page contexts.

---

## Download Multiple Files (`download_multiple_files`)

1. **Description**: Batch-downloads an array of URLs or `{ url, filename }` objects with bounded concurrency (`1–5`) and optional URL deduplication.
2. **Purpose**: Downloads image galleries, document lists, or multi-asset catalogs without saturating browser limits.
3. **Inputs**: Handle `input`; reads `$sourceVariable`.
4. **Configuration Options**: `sourceVariable`, `urlField`, `filenameField`, `subfolder`, `conflictAction`, `maxConcurrency` (`1–5`), `waitForAll`, `timeoutMs`, `failurePolicy` (`'continue' | 'stop' | 'fail_workflow'`), `deduplicateUrls`, `variableName`, `completedVariableName`, `failedVariableName`.
5. **Outputs**: Handle `output`; summary + completed and failed arrays.
6. **Example Usage**: `{ "sourceVariable": "gallery", "urlField": "src", "maxConcurrency": 3, "deduplicateUrls": true, "failurePolicy": "continue", "waitForAll": true }`
7. **Workflow Example**: `Extract Image URL (multiple) → Download Multiple Files → Generate JSON (summary)`
8. **Common Errors**: `DOWNLOAD_FAILED` per URL, `PERMISSION_DENIED`.
9. **Limitations**: Concurrency clamped between `1` and `5` to avoid browser download throttling.

---

## Wait for Download (`wait_for_download`)

1. **Description**: Waits asynchronously until a queued or active download ID reaches `completed`, `interrupted`, or `cancelled`.
2. **Purpose**: Synchronizes workflows when `download_file` was started with `waitForCompletion: false`.
3. **Configuration Options**: `downloadId`, `timeoutMs`, `failOnError`, `variableName`, `statusVariableName`.

## Cancel Download (`cancel_download`)

1. **Description**: Cancels an active or queued workflow download by ID (`ignoreIfCompleted` avoids errors on already finished transfers).
2. **Configuration Options**: `downloadId`, `variableName`, `ignoreIfCompleted`.

## Get Download Info (`get_download_info`)

1. **Description**: Inspects live download status, `bytesReceived`, `totalBytes`, percentage, speed, and errors for a download ID.
2. **Configuration Options**: `downloadId`, `variableName`, `progressVariableName`, `statusVariableName`.

## List Recent Downloads (`list_recent_downloads`)

1. **Description**: Returns recent QuickFlow-tracked downloads (never scans browser-wide download history unless `includeBrowserHistory: true` is opted into).
2. **Configuration Options**: `limit`, `stateFilter`, `workflowOnly`, `includeBrowserHistory`, `variableName`.

## Delete Download History (`delete_download_history`)

1. **Description**: Clears QuickFlow history metadata entries (`all`, `completed`, `failed`, `older_than`, or `by_id`) without touching files on disk.
2. **Configuration Options**: `scope`, `downloadId`, `olderThanHours`, `eraseBrowserHistory`, `variableName`.
3. **Limitations**: Never invokes `downloads.removeFile()`.

---

## Download Event Triggers & Listeners

### On Download Started (`on_download_started`)
- **Purpose**: Reacts at workflow root or awaits mid-flow when a download starts matching `filenameFilter` / `urlFilter`.
- **Configuration**: `enabled`, `filenameFilter`, `urlFilter`, `onlyQuickFlowDownloads`, `timeoutMs`, `outputVariable`.

### On Download Completed (`on_download_completed`)
- **Purpose**: Fires or resolves mid-flow when a matching download finishes cleanly.
- **Configuration**: Same filter options + recursion guard to avoid infinite self-trigger loops.

### On Download Failed (`on_download_failed`)
- **Purpose**: Fires or resolves when a matching download fails or is interrupted (`retry` / alert flows).
- **Configuration**: Same filter options.
