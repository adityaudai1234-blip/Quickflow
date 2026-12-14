---
title: Advanced File Management Nodes (Phase 17)
description: Reference for Rename Download, Generate Filename, Resolve Filename Conflict, Organize Download Records, Search Downloads, Delete History, Remove File, Clean History, Statistics, and Batch Manage Downloads.
---

# Advanced File Management Nodes (10 Blocks)

Phase 17 adds naming automation, collision resolution, metadata tagging/organization, metrics, and strict history-vs-disk lifecycle separation.

---

## Rename Download (`rename_download`)

1. **Description**: Handles MV3 post-completion rename constraints transparently: reports browser API limitation cleanly, or re-downloads a remote HTTP/HTTPS URL under a new filename when configured.
2. **Configuration Options**: `downloadId`, `newFilename`, `subfolder`, `strategy` (`'report_unsupported' | 'fail' | 'redownload_if_url'`), `variableName`.
3. **Limitations**: Standard Chrome & Firefox MV3 `downloads` APIs do **not** provide a post-download file rename API (`UNSUPPORTED`). Use **Generate Dynamic Filename** *before* downloading to assign final names upfront.

---

## Generate Dynamic Filename (`generate_filename`)

1. **Description**: Evaluates deterministic filename templates (`{{filename}}`, `{{extension}}`, `{{date}}`, `{{time}}`, `{{timestamp}}`, `{{workflowName}}`, `{{counter:3}}`, and `{{variable}}`) with traversal & character sanitization.
2. **Configuration Options**: `template`, `baseFilename`, `extension`, `subfolder`, `workflowName`, `counter`, `counterPadWidth`, `counterIncrementKey`, `maxLength`, `caseStyle`, `sanitizeInvalidChars`, `variableName`, `relativePathVariableName`.
3. **Example Usage**: `{ "template": "{{workflowName}}-{{date}}-{{counter:3}}.{{extension}}", "baseFilename": "report", "extension": "csv", "subfolder": "exports", "variableName": "safeName" }`
4. **Limitations**: Strips or blocks `..`, leading slashes, Windows reserved names, and control chars; no dynamic code expressions.

---

## Resolve Filename Conflict (`resolve_filename_conflict`)

1. **Description**: Inspects QuickFlow's tracked download history to detect duplicate relative paths and resolves collisions via `numeric_suffix`, `timestamp`, `unique_id`, `replace`, `skip`, or `error`.
2. **Configuration Options**: `filename`, `subfolder`, `strategy`, `variableName`, `resultVariableName`.
3. **Limitations**: Resolves against tracked QuickFlow history rather than arbitrary unindexed OS directory listings.

---

## Organize Download Records (`organize_download_records`)

1. **Description**: Attaches categories, tags (`addTags` / `removeTags`), notes, display labels, and pin protection to one or multiple QuickFlow download records.
2. **Configuration Options**: `downloadId`, `downloadIdsVariable`, `category`, `addTags`, `removeTags`, `notes`, `pinned`, `displayLabel`, `variableName`.

---

## Search Downloads (`search_downloads`)

1. **Description**: Searches and filters QuickFlow download history by query, glob/regex filename pattern, status, sourceType, workflowId, category, tags, pin state, extension, age, byte bounds, and sort order.
2. **Configuration Options**: `query`, `filenamePattern`, `useRegex`, `status`, `sourceType`, `workflowId`, `category`, `tags`, `pinnedOnly`, `extension`, `dateAfterDays`, `minBytes`, `maxBytes`, `sortBy`, `limit`, `includeBrowserHistory`, `variableName`, `countVariableName`.

---

## Delete Download History Entry (`delete_download_history_entry`)

1. **Description**: Removes a metadata entry from QuickFlow download history (and optionally browser download history if `eraseBrowserHistory: true`) **without touching files on disk**.
2. **Configuration Options**: `downloadId`, `eraseBrowserHistory`, `requireConfirmation`, `confirmed`, `variableName`.

---

## Remove Downloaded File (`remove_downloaded_file`)

1. **Description**: Permanently removes a completed download file from disk via `downloads.removeFile()` **only** when supported by the browser extension API AND explicitly authorized (`confirmed: true`).
2. **Configuration Options**: `downloadId`, `requireConfirmation`, `confirmed`, `alsoDeleteHistoryEntry`, `failIfUnsupported`, `variableName`.
3. **Limitations**: Fails safely in Web Preview or unconfirmed runs; never runs automatically without explicit user confirmation.

---

## Clean Download History (`clean_download_history`)

1. **Description**: Supports dry-run preview (`dryRun: true`) or retention-based history cleanup (`olderThanDays`, `keepMostRecent`, `includePinned`, `statusFilter`, `category`, `tags`).
2. **Configuration Options**: `olderThanDays`, `statusFilter`, `category`, `tags`, `keepMostRecent`, `includeMissingFilesOnly`, `includePinned`, `dryRun`, `eraseBrowserHistory`, `removeFilesFromDisk`, `requireConfirmation`, `confirmed`, `variableName`.
3. **Limitations**: Files on disk remain untouched unless `removeFilesFromDisk: true` AND `confirmed: true` with browser support.

---

## Get Download Statistics (`get_download_statistics`)

1. **Description**: Computes counts by status, category, tag, and extension, plus `knownTotalBytes` alongside explicit `unknownSizeCount` so missing browser byte totals are never misreported as `0 B`.
2. **Configuration Options**: `status`, `category`, `workflowId`, `includeBrowserHistory`, `variableName`.

---

## Batch Manage Downloads (`batch_manage_downloads`)

1. **Description**: Runs bounded-concurrency (`1–10`) batch categorization, tagging, pinning, conflict checks, or safe history cleanup across multiple download IDs.
2. **Configuration Options**: `sourceVariable`, `downloadIds`, `operation`, `category`, `tags`, `pinned`, `conflictStrategy`, `eraseBrowserHistory`, `maxConcurrency`, `failurePolicy`, `confirmed`, `variableName`.
