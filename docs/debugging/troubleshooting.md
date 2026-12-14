---
title: Troubleshooting Reference
description: Structured diagnostics and solutions for extension loading, manifests, permissions, selectors, timeouts, CSV/JSON parsing, downloads, storage, Chrome, and Firefox issues.
---

# Troubleshooting Reference

Each entry follows a consistent diagnostic structure: **Symptoms**, **Possible Causes**, **Diagnostic Steps**, **Recommended Solutions**, **Relevant Logs**, and **Browser-Specific Notes**.

---

## 1. Extension Not Loading
- **Symptoms**: Chrome "Load unpacked" fails or Firefox "Load Temporary Add-on" rejects selection.
- **Possible Causes**: Selected project root instead of `chrome-dist/` or `firefox-dist/`; missing compiled assets; stale build.
- **Diagnostic Steps**: Run `npm run verify:builds` and confirm `manifest.json` exists directly inside `chrome-dist/` or `firefox-dist/`.
- **Recommended Solutions**: Run `npm run build`, then select `chrome-dist/` (Chrome) or `firefox-dist/manifest.json` (Firefox).
- **Relevant Logs**: CLI output from `verify-builds.mjs`.
- **Browser-Specific Notes**: In Firefox `about:debugging`, select `firefox-dist/manifest.json` or `dist/quickflow-firefox-v1.0.0.xpi`.

## 2. Manifest Errors
- **Symptoms**: Browser complains about unsupported keys or `optional_permissions` warnings.
- **Possible Causes**: Using Chrome's `extension/chrome/manifest.json` inside Firefox (or vice versa), or declaring unsupported permissions like `"alarms"` inside Firefox `optional_permissions`.
- **Diagnostic Steps**: Run `npm run verify:builds` and inspect `firefox-dist/manifest.json` and Firefox Browser Console (`Ctrl+Shift+J`).
- **Recommended Solutions**: Always build via `npm run build:chrome` and `npm run build:firefox`.
- **Relevant Logs**: `[FIREFOX (firefox-dist/)] Invalid Firefox optional_permissions entry...` in `verify-builds.mjs`.
- **Browser-Specific Notes**: Chrome uses `background.service_worker` (`type: "module"`); Firefox uses `background.scripts` + `browser_specific_settings.gecko`.

## 3. Missing Permissions
- **Symptoms**: `PERMISSION_DENIED` when running `New Tab`, `Download File`, or `Execute Script`.
- **Possible Causes**: Optional permissions (`tabs`, `scripting`, `notifications`, `downloads`, `https://*/*`) have not been granted yet.
- **Diagnostic Steps**: Open QuickFlow **Settings -> Permissions** and inspect granted status.
- **Recommended Solutions**: Grant required optional permissions via the in-app Permissions toggle and approve the browser dialog.
- **Relevant Logs**: `BrowserAdapterError: PERMISSION_DENIED` in execution logs.
- **Browser-Specific Notes**: Firefox allows toggling host access under `about:addons` -> QuickFlow -> **Permissions** tab.

## 4. Website Not Responding / Restricted Page
- **Symptoms**: `RESTRICTED_URL` or `RECEIVER_UNAVAILABLE`.
- **Possible Causes**: Active tab is an internal browser page (`chrome://`, `about:`, `moz-extension://`, Chrome Web Store / AMO) or unloaded tab.
- **Diagnostic Steps**: Check `tab.url` in execution logs.
- **Recommended Solutions**: Navigate first to an `http://` or `https://` website before running DOM extraction or clicks.
- **Relevant Logs**: `RESTRICTED_URL` / `Cannot inject content script into restricted page`.
- **Browser-Specific Notes**: Both Chrome and Firefox block extension scripting on internal browser UI and add-on galleries.

## 5. Element Not Found (`ELEMENT_NOT_FOUND`)
- **Symptoms**: Extraction or click fails stating selector matched zero elements.
- **Possible Causes**: Element loads asynchronously after page load, is inside an iframe, or selector typo.
- **Diagnostic Steps**: Click **Test Selector** in QuickFlow Properties Panel against the active tab, or test `document.querySelector(...)` in page DevTools.
- **Recommended Solutions**: Add a `Wait / Delay` or `Wait for Page Change` node before extraction, enable `waitForElement: true`, or set `required: false` for optional fields.
- **Relevant Logs**: `[browser] ELEMENT_NOT_FOUND for selector "..."`.
- **Browser-Specific Notes**: Identical across Chrome and Firefox.

## 6. Invalid CSS / XPath Selector (`INVALID_SELECTOR`)
- **Symptoms**: Validation or execution rejects selector string immediately.
- **Possible Causes**: Unmatched brackets `[attr="val`, stray characters, or `selectorType` set to `css` while passing an XPath `//div`.
- **Diagnostic Steps**: Verify `selectorType` (`css` vs `xpath`) matches your expression.
- **Recommended Solutions**: Fix syntax or switch `selectorType` to `xpath`.
- **Relevant Logs**: `INVALID_SELECTOR`.
- **Browser-Specific Notes**: Identical DOM `querySelector` / `document.evaluate` behavior across both browsers.

## 7. Navigation Timeout (`NAVIGATION_TIMEOUT`)
- **Symptoms**: `Navigate to URL` or `Navigate Next Page` fails after waiting `timeoutMs`.
- **Possible Causes**: Slow network, heavy ads blocking `load` event, or SPA client routing without full tab reload.
- **Diagnostic Steps**: Inspect tab load bar and increase `timeoutMs`.
- **Recommended Solutions**: Increase `timeoutMs` (e.g., `25000`), or on SPAs use `wait_for_page_change` (`dom_content_changed`) instead of waiting on full page reloads.
- **Relevant Logs**: `NAVIGATION_TIMEOUT`.
- **Browser-Specific Notes**: Both browsers emit `tabs.onUpdated` `status: 'complete'`.

## 8. Workflow Execution Failure & Runner Lock
- **Symptoms**: Subsequent run reports runner busy or previous run failed unexpectedly.
- **Possible Causes**: Active run still waiting or stopped abruptly; `ExecutionLimits` exceeded (`maxDurationMs`, step limit).
- **Diagnostic Steps**: Open **Logs & History** or inspect `WorkflowEngine.isRunning()`.
- **Recommended Solutions**: Click **Stop (`Escape`)** cleanly; `WorkflowRunner` releases execution locks inside `try/finally`.
- **Relevant Logs**: `EXECUTION_FAILED`, `EXECUTION_LIMIT_EXCEEDED`.
- **Browser-Specific Notes**: Check background console in Chrome/Firefox if a tab closed mid-step (`TAB_CLOSED`).

## 9. Background Service-Worker Suspension
- **Symptoms**: Run fails after Chrome Service Worker restarted mid-execution (`BROWSER_API_FAILURE` / `AMBIGUOUS_RECOVERY_STATE`).
- **Possible Causes**: Idle MV3 worker terminated during long wait or mid-navigation.
- **Diagnostic Steps**: Inspect recovery banner in QuickFlow Studio and checkpoint snapshot in `Execution History`.
- **Recommended Solutions**: Keep individual `Wait` delays under `30s`; re-run cleanly after inspecting partial results (never auto-replay unsafe clicks).
- **Relevant Logs**: `[recovery] Workflow execution was interrupted when the extension background worker suspended`.
- **Browser-Specific Notes**: Most common in Chrome MV3 ephemeral Service Workers; Firefox background scripts stay resilient during active runs.

## 10. Missing Variables (`MISSING_VARIABLE`)
- **Symptoms**: `Condition`, `Navigate`, or `Clean Text` fails referencing undefined variable.
- **Possible Causes**: Typo in `variableName`, upstream branch skipped setting the variable, or testing a downstream node in isolation without initializing variables.
- **Diagnostic Steps**: Inspect **Live Variables** in Debugger/Logs right before the failing block.
- **Recommended Solutions**: Check exact spelling (`sourceVariable` without `{{}}` vs interpolated fields with `{{var}}`), or guard with Condition `exists`.
- **Relevant Logs**: `MISSING_VARIABLE: Condition references undefined variable "..."`.
- **Browser-Specific Notes**: Same across all targets.

## 11. CSV Parsing Errors (`CSV_PARSE_ERROR`)
- **Symptoms**: `Read CSV File` or `Parse CSV Content` fails or aligns columns unexpectedly.
- **Possible Causes**: Semicolon/tab file parsed as comma, unclosed quote `"`, or `maxRows` exceeded (`50,000` default limit).
- **Diagnostic Steps**: Use **Test File Preview** in `Read CSV File` properties with `delimiter: "auto"`.
- **Recommended Solutions**: Set `delimiter` explicitly (`;`, `\t`, or `custom`), normalize quotes, or disable `firstRowHeaders` if file has no header row.
- **Relevant Logs**: `CSV_PARSE_ERROR`.
- **Browser-Specific Notes**: Handled purely in JS (`CSVFileReader`) identically on Chrome & Firefox.

## 12. Invalid JSON (`INVALID_JSON` / `JSON_PATH_NOT_FOUND`)
- **Symptoms**: `Read JSON File` or `Parse JSON Content` rejects payload or path.
- **Possible Causes**: Trailing commas/comments (non-RFC JSON), depth > `maxDepth` (default 100), or mismatched `jsonPath`.
- **Diagnostic Steps**: Validate JSON syntax and preview root keys in `Read JSON File` Properties Panel.
- **Recommended Solutions**: Fix malformed JSON, raise `maxDepth` carefully if needed, or adjust `jsonPath` (e.g., `catalog.items`).
- **Relevant Logs**: `INVALID_JSON`, `JSON_PATH_NOT_FOUND`.
- **Browser-Specific Notes**: Native `JSON.parse()` behavior is identical.

## 13. Unsupported File Format
- **Symptoms**: `Validate File` or `Select File` rejects chosen file.
- **Possible Causes**: Extension or MIME mismatch against `acceptedExtensions` / `acceptedTypes`, or binary content (`NUL` bytes) opened in `Read Text File`.
- **Diagnostic Steps**: Check `get_file_metadata` output (`extension`, `mimeType`, `detectedFormat`).
- **Recommended Solutions**: Export source as UTF-8/UTF-16 `.txt`, `.csv`, `.tsv`, or `.json`.
- **Relevant Logs**: `UNSUPPORTED_FILE_FORMAT`, `INVALID_ENCODING`.
- **Browser-Specific Notes**: Browsers sometimes report blank MIME for `.tsv`/`.log`; QuickFlow checks extension fallback cleanly.

## 14. File Too Large (`FILE_TOO_LARGE` / `PAYLOAD_TOO_LARGE`)
- **Symptoms**: Local file read (>20 MB default) or generated download (>10 MB) aborts.
- **Possible Causes**: Oversized export or input CSV/JSON exceeding safety bounds.
- **Diagnostic Steps**: Inspect `get_file_metadata` size or check record count before exporting.
- **Recommended Solutions**: Split large datasets (`split_data`), filter rows first (`filter_records`), or adjust `maxFileSizeMb` within browser memory limits.
- **Relevant Logs**: `FILE_TOO_LARGE`, `PAYLOAD_TOO_LARGE`.
- **Browser-Specific Notes**: Especially important on Chrome MV3 Base64 `data:` download encoding (`10 MB` cap).

## 15. Download Failure (`DOWNLOAD_FAILED` / `INVALID_FILENAME`)
- **Symptoms**: `Download File` or `Download Generated File` fails.
- **Possible Causes**: HTTP 403/404 or offline network error, invalid URL scheme (`file:`, `blob:`), `..` path traversal in filename/subfolder, or Windows reserved name (`CON`, `NUL`).
- **Diagnostic Steps**: Check `get_download_info` or **Downloads** view error message.
- **Recommended Solutions**: Use valid `http://` / `https://` URLs, run filenames through `generate_filename`, and verify optional `downloads` permission is granted.
- **Relevant Logs**: `[download] DOWNLOAD_FAILED` or `INVALID_FILENAME`.
- **Browser-Specific Notes**: Both Chrome and Firefox enforce safe relative download paths inside Downloads.

## 16. Download Rename Limitations (`rename_download`)
- **Symptoms**: `Rename Download` reports `UNSUPPORTED` instead of renaming a file on disk.
- **Possible Causes**: MV3 WebExtensions `downloads` API does not support renaming already-completed local files on disk.
- **Diagnostic Steps**: Check `rename_download` output status (`unsupported`).
- **Recommended Solutions**: Generate names upfront using `Generate Dynamic Filename` before downloading, or set `rename_download` `strategy` to `"redownload_if_url"` for remote HTTP/HTTPS files.
- **Relevant Logs**: `[advanced_file_management] Native post-download disk rename is unsupported by MV3 browser APIs.`
- **Browser-Specific Notes**: Applies to **both** Chrome and Firefox MV3.

## 17. Storage Quota Errors (`QUOTA_EXCEEDED`)
- **Symptoms**: Saving huge workflows, logs, or snapshots throws storage quota warning.
- **Possible Causes**: Storing megabytes of extracted data inside persistent workflow snapshots or keeping unbounded history records.
- **Diagnostic Steps**: Inspect `RetentionSettings` and snapshot counts in Settings / History.
- **Recommended Solutions**: Lower `maxHistoryRecords` / `maxSnapshots`, clear old logs, or export large scraped datasets to CSV/JSON files instead of saving inside workflow variables long-term.
- **Relevant Logs**: `QUOTA_EXCEEDED`.
- **Browser-Specific Notes**: `chrome.storage.local` / `browser.storage.local` quotas apply; web preview `localStorage` is typically tighter (~5–10 MB).

## 18. Firefox Compatibility Problems
- **Symptoms**: Background behavior differs or temporary add-on disappears on restart.
- **Possible Causes**: Unloaded temporary extension after restart; missing host permission toggle in `about:addons`; unsigned `.xpi` blocked in Release Firefox.
- **Diagnostic Steps**: Check `about:debugging#/runtime/this-firefox` and `Ctrl+Shift+J` Browser Console.
- **Recommended Solutions**: Reload in `about:debugging` during development, grant host permissions in Settings or `about:addons`, or sign `.xpi` via AMO (`web-ext sign`) for Release installs.
- **Relevant Logs**: Firefox Browser Console messages.
- **Browser-Specific Notes**: Requires Firefox `>= 128.0`.

## 19. Chrome Compatibility Problems
- **Symptoms**: Popup/Service Worker stops mid-download or Blob download errors in background logs.
- **Possible Causes**: Service Worker lacks `URL.createObjectURL`, or Worker restarted mid-task.
- **Diagnostic Steps**: Inspect Chrome Service Worker DevTools (`chrome://extensions/`).
- **Recommended Solutions**: QuickFlow automatically uses Base64 `data:` encoding in Chrome SW (`DownloadResourceManager` <= 10 MB); ensure `chrome-dist/` is fresh (`npm run build:chrome`) and click Reload (`↻`) on the extension card.
- **Relevant Logs**: Chrome Service Worker console.
- **Browser-Specific Notes**: Requires Chrome `>= 116`.
