---
title: Frequently Asked Questions (FAQ)
description: Answers to common questions about QuickFlow, AI independence, Chrome/Firefox support, local storage, CSV/JSON files, downloads, and security.
---

# Frequently Asked Questions (FAQ)

### What is QuickFlow?
QuickFlow is a visual, node-based browser workflow automation extension for Google Chrome and Mozilla Firefox MV3. You compose reusable workflows out of 90 typed automation, extraction, pagination, data transformation, and file blocks.

### Is QuickFlow free?
Yes. QuickFlow executes completely on your local browser compute with zero subscriptions, API keys, or cloud servers.

### Does QuickFlow require AI?
**No.** QuickFlow requires zero AI models or LLM API keys to create or run workflows. Everything executes deterministically using CSS/XPath selectors, structured extractors, rule groups, and typed nodes.

### Which browsers are supported?
- **Google Chrome** `>= 116` (`chrome-dist/`, Manifest V3 ESM Service Worker)
- **Mozilla Firefox** `>= 128.0` (`firefox-dist/`, Manifest V3 `background.scripts` + `.xpi` packages)

### Does QuickFlow work offline?
Yes for editor building, local CSV/JSON/TXT file reading, data transformation, template cloning, and inspecting logs/history. Automating remote websites requires network access to those websites.

### Where are workflows stored?
Workflows, folders, tags, user settings, and execution logs stay exclusively in your browser's local extension storage (`chrome.storage.local` / `browser.storage.local`, or `localStorage` in web preview).

### Can workflows be exported?
Yes. Export single workflows or bundles as JSON files cleanly—variables marked `sensitive: true` have their values cleared automatically on export, and JSON imports validate against size caps and prototype-pollution guards.

### Can I extract data from multiple pages?
Yes. Use `Pagination Loop` (`pagination_loop`) or `Extract Across Pages` (`extract_across_pages`) across **next buttons**, **next URLs (`rel="next"`)**, **`{{pageNumber}}` URL patterns**, and **infinite scroll**, paired with `Combine Extracted Results` and `Remove Duplicate Records`.

### Can I export data to CSV?
Yes. Use `Generate CSV` (`generate_csv`) to build RFC-4180 CSV content (with optional UTF-8 BOM for Excel, custom delimiter, and object flattening), followed by `Download Generated File` (`download_generated_file`) to save it locally.

### Can I import CSV and JSON files?
Yes. Use `Select File` (`select_file`) with `Read CSV File` (`read_csv_file`) or `Read JSON File` (`read_json_file`)—or parse raw variables directly with `Parse CSV Content` / `Parse JSON Content`.

### Can QuickFlow automatically read downloaded files?
**No—by browser security design.** Extensions cannot silently read arbitrary files from your Downloads folder without explicit user interaction. Use `Read Downloaded File` (`read_downloaded_file`), which matches a download record and asks you to select the file explicitly via browser picker.

### Can QuickFlow rename completed downloads?
**Not natively on disk.** Both Chrome and Firefox MV3 `downloads` APIs do not support renaming completed files on disk (`rename_download` reports this transparently). Use `Generate Dynamic Filename` *before* downloading to set final names upfront, or configure `rename_download` with `strategy: "redownload_if_url"` for remote HTTP/HTTPS URLs.

### Does QuickFlow upload files to a server?
**Never.** All file parsing, CSV/JSON generation, transformations, and workflow storage execute strictly inside your local browser with zero external telemetry.

### Why does a website block automation?
Some sites restrict scripted requests via anti-bot defenses, CAPTCHAs, dynamic obfuscated selectors, or cross-origin frames; additionally, browsers forbid content scripts inside internal pages (`chrome://`, `about:`, extension stores).

### Why do some elements fail to load?
Single-page apps often render content asynchronously after initial tab load. Add a `Wait / Delay` or `Wait for Page Change` node, enable `waitForElement: true`, and verify selectors with **Test Selector** in the Properties Panel.

### Can QuickFlow execute arbitrary JavaScript?
**No.** QuickFlow enforces a strict zero-`eval()` / zero-`new Function()` architecture (`SafeExpressionEvaluator`) for security and Manifest V3 CSP compliance.

### How do I report a bug?
Follow the guidelines in [Contributing](/contributing/) and include your browser target/version (Chrome vs Firefox), workflow structure, and sanitized console/execution logs without pasting credentials.

### How do I contribute?
See [Contributing](/contributing/) for QuickFlow's architectural boundaries (`IBrowserCompatibilityAdapter`), Vitest testing standards, and dual Chrome/Firefox verification steps.
