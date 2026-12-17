<div align="center">

<img src="./docs/quickflow-sticker.svg" alt="QuickFlow — Cross-Browser Visual Workflow Automation Sticker" width="640" />

<br />

# QuickFlow — Cross-Browser Visual Workflow Automation

**Build, debug, and run visual browser automation workflows natively in Google Chrome and Mozilla Firefox — local-first, privacy-respecting, and zero telemetry.**

<p>
  <img src="https://img.shields.io/badge/Version-1.0.0-4F46E5?style=for-the-badge" alt="Version 1.0.0" />
  <img src="https://img.shields.io/badge/Chrome-MV3%20(116%2B)-0EA5E9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Chrome MV3" />
  <img src="https://img.shields.io/badge/Firefox-MV3%20%2B%20.xpi%20(128%2B)-EA580C?style=for-the-badge&logo=firefox&logoColor=white" alt="Firefox MV3" />
  <img src="https://img.shields.io/badge/Phases%201--18-90%20Nodes%20Verified-10B981?style=for-the-badge" alt="90 Nodes Verified" />
</p>
<p>
  <img src="https://img.shields.io/badge/React-19-06B6D4?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/React_Flow-XYFlow%2012-EC4899?style=flat-square" alt="React Flow" />
  <img src="https://img.shields.io/badge/Privacy-100%25%20Local--First-16A34A?style=flat-square" alt="100% Local-First" />
  <img src="https://img.shields.io/badge/Security-No%20eval()%20%7C%20Zero%20Telemetry-0F172A?style=flat-square" alt="Zero Telemetry" />
</p>

</div>

---

## Table of Contents

- [Overview](#overview)
- [How QuickFlow Works (Live SVGs)](#how-quickflow-works-live-svgs)
  - [1. Live Workflow Execution & Runtime Inspector](#1-live-workflow-execution--runtime-inspector)
  - [2. Cross-Browser MV3 Architecture & Local Boundary](#2-cross-browser-mv3-architecture--local-boundary)
  - [3. Phases 11–17 Data & File Operations Pipeline](#3-phases-1117-data--file-operations-pipeline)
- [Core Capabilities](#core-capabilities)
- [Supported Automation Nodes (90 Blocks)](#supported-automation-nodes-90-blocks)
- [Prerequisites](#prerequisites)
- [Local Development Setup](#local-development-setup)
- [Build Commands & Artifacts](#build-commands--artifacts)
- [GitHub Actions CI/CD, Downloads & Releases](#github-actions-cicd-downloads--releases)
  - [1. Downloading Chrome, Firefox & XPI Builds from GitHub Actions](#1-downloading-chrome-firefox--xpi-builds-from-github-actions)
  - [2. Creating a Version Tag & Automated GitHub Releases](#2-creating-a-version-tag--automated-github-releases)
  - [3. Optional Mozilla AMO XPI Signing Setup](#3-optional-mozilla-amo-xpi-signing-setup)
- [Building & Creating Firefox `.xpi` Packages](#building--creating-firefox-xpi-packages)
  - [1. Automated `.xpi` Build (Recommended)](#1-automated-xpi-build-recommended)
  - [2. Manual `.xpi` Packaging (`zip` / `web-ext`)](#2-manual-xpi-packaging-zip--web-ext)
  - [3. Signed vs. Unsigned `.xpi` in Firefox](#3-signed-vs-unsigned-xpi-in-firefox)
- [Testing in Google Chrome](#testing-in-google-chrome)
  - [1. Install the Chrome Unpacked Extension](#1-install-the-chrome-unpacked-extension)
  - [2. Chrome Verification Checklist](#2-chrome-verification-checklist)
  - [3. Inspecting Chrome Service Worker & Logs](#3-inspecting-chrome-service-worker--logs)
- [Testing in Mozilla Firefox](#testing-in-mozilla-firefox)
  - [1. Option A — Load Temporary Add-on (Standard Firefox Release)](#1-option-a--load-temporary-add-on-standard-firefox-release)
  - [2. Option B — Install a Mozilla-Signed or Unsigned `.xpi` via `about:addons`](#2-option-b--install-a-mozilla-signed-or-unsigned-xpi-via-aboutaddons)
  - [3. Firefox Verification Checklist](#3-firefox-verification-checklist)
  - [4. Inspecting Firefox Background Script & Console](#4-inspecting-firefox-background-script--console)
- [Automated Test Suite & Code Quality](#automated-test-suite--code-quality)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Security & Privacy Model](#security--privacy-model)
- [Project Layout](#project-layout)
- [Further Documentation](#further-documentation)

---

## Overview

**QuickFlow** is a cross-browser WebExtensions MV3 automation studio inspired by visual node-graph tools. Instead of writing brittle automation scripts from scratch, users compose reusable browser workflows out of typed action, data, and control-flow blocks on an interactive React Flow canvas and run them directly against real browser tabs and DOM elements.

A shared `BrowserAdapter` abstraction isolates Chrome (`chrome.*` Service Worker ESM) and Firefox (`browser.*` MV3 background scripts) platform differences so the editor, interpreter, variable resolver, debugger, templates, and storage engine share **one identical codebase**.

---

## How QuickFlow Works (Live SVGs)

> *All diagrams below are native animated **Live SVGs** powered purely by SVG SMIL animations (zero JavaScript, 100% CSP-safe).*

### 1. Live Workflow Execution & Runtime Inspector

<div align="center">
  <img src="./docs/quickflow-live-workflow.svg" alt="QuickFlow Live Workflow Execution Canvas and Runtime Inspector" width="100%" />
</div>

1. **Graph Validation & Lock Acquisition**: Before running, `WorkflowInterpreter` validates triggers, handle edges, selector lengths, pagination limits (`maxPages`, `maxRecords`, `maxDurationMs`), and expressions while `WorkflowEngine` acquires a single execution lock.
2. **Scoped Content Script Execution**: Each action block (`Extract Repeating Records`, `Pagination Loop`, `Click`, `Type`) dispatches typed messages to the isolated Content Script on the active tab (`tab #101`), extracting DOM cards cleanly without injecting `eval()`.
3. **Pagination Body & Complete Handles**: Inside `Pagination Loop`, each `body` pass loops cleanly back into extraction (`page 1 → 2 → 3`) with `MutationObserver` page-change waiting and repeated-URL guards until hitting `complete →`.
4. **Live Variable State & Checkpointing**: Variables (`$currentPage`, `$items`, `$csvFile`) and step logs stream live to the UI inspector while checkpoints persist to `storage.local` so Service Worker restarts fail safely instead of replaying unfinished clicks.

---

### 2. Cross-Browser MV3 Architecture & Local Boundary

<div align="center">
  <img src="./docs/quickflow-architecture-flow.svg" alt="QuickFlow Cross-Browser MV3 Architecture and Messaging Flow" width="100%" />
</div>

- **Unified `IBrowserCompatibilityAdapter`**: Shared React components, Zustand stores, and the execution engine never call `chrome.*` or `browser.*` directly. Every tab, script, notification, storage, and download call goes through one typed compatibility interface.
- **Target-Specific MV3 Runtimes**:
  - **Chrome MV3 (`chrome-dist/`)**: Runs `background/background.js` as an ESM Service Worker (`type: "module"`) and encodes `GeneratedFileData` downloads as UTF-8 Base64 `data:` URLs safely (since Chrome Service Workers lack `URL.createObjectURL`).
  - **Firefox WebExt MV3 (`firefox-dist/`)**: Runs `background/background.js` as a bundled IIFE entry under `background.scripts` with `browser_specific_settings.gecko` (`quickflow@automation.dev`), Promise-first `browser.*` APIs, and clean Firefox MV3 `optional_permissions` (no `"alarms"` warning).
- **Zero-Telemetry Security Boundary**: Everything executes locally inside the browser—zero remote analytics, zero cloud storage, deterministic `SafeExpressionEvaluator`, and prototype-pollution guards on every JSON import and storage migration.

---

### 3. Phases 11–17 Data & File Operations Pipeline

<div align="center">
  <img src="./docs/quickflow-data-pipeline.svg" alt="QuickFlow Phases 11-17 Data Extraction, Transformation, Download and File Reading Pipeline" width="100%" />
</div>

| Stage | What Happens Under the Hood | Key Safeguards |
| :--- | :--- | :--- |
| **1. Extract & Paginate** *(Phases 11–13)* | Reads element text, links, images, HTML tables (`colspan`/`rowspan` expansion), JSON-LD (`@graph`/`@type`), Microdata, Open Graph tags, and multi-page/infinite-scroll feeds. | Bounded page/record/duration limits, nested-table isolation, deterministic deduplication. |
| **2. Transform & Build** *(Phase 14)* | Cleans text/HTML, filters with `AND`/`OR` rules, sorts stably, groups/aggregates stats, formats currencies/explicit dates, maps columns, and generates RFC-4180 CSV, JSON, or TXT payloads in memory. | Non-mutating transforms, ReDoS-checked regex patterns, zero external network calls. |
| **3. Name & Download** *(Phases 15 & 17)* | Evaluates dynamic naming tokens (`{{date}}`, `{{counter:3}}`), resolves duplicate filename conflicts, queues bounded concurrent downloads (`1–5x`), and organizes history tags/categories. | Relative Downloads folder sandboxing, no silent disk deletion (explicit confirmation required). |
| **4. Read & Re-Import** *(Phase 16)* | Accepts user-selected local `.csv`, `.tsv`, `.json`, or `.txt` files via standard `<input type="file">`, strips BOM, rejects binary NUL bytes, validates schemas, and populates workflow variables. | Live `File` handles stay strictly in memory (`runtimeFileId`); expired restarts throw `FILE_REFERENCE_EXPIRED` cleanly. |

---

## Core Capabilities

- **Visual Node-Graph Editor**: Drag-and-drop block palette, multi-handle branching edges (`True`/`False`, `Body`/`Exit`), snap-to-grid canvas, minimap, undo/redo history, real-time structural validation, and accessible keyboard controls.
- **Real Browser Automation Engine**: Executes workflows inside live tabs and content scripts — opening tabs, navigating URLs, clicking elements (CSS/XPath), typing text, waiting for timers or DOM visibility, and extracting text, attributes, input values, and element counts.
- **Data Transformation & Local Export Generation (Phase 14)**: Clean text & normalize whitespace/HTML, remove empty values/records cleanly, filter/sort/reshape/split/group/aggregate records, format numbers & explicit dates, run ReDoS-safe regex replacements & pattern extraction, map/reorder columns visually, and generate local CSV, JSON, and TXT `GeneratedFileData` payloads with bounded live previews.
- **Dynamic Variables & Control Flow**: Typed workflow variables, `{{variable}}` template interpolation across URLs/selectors/text, expression & multi-rule `AND`/`OR` conditions, `count` / `while` / `for_each` / `elements` loops, plus `Break Loop` and `Continue Loop` signals.
- **Step-by-Step Debugger & Recovery**: Breakpoints on individual nodes, step-over execution, pause/resume/stop controls, single-node testing, live variable & node I/O inspection, execution history timeline, and checkpoint snapshot recovery if a Service Worker restarts mid-run.
- **Templates, Productivity & Organization**: Pre-built reusable template library with category filtering & search, folders/tags/favorites, workflow duplication, versioned schema JSON import/export with integrity checks, and configurable user settings.
- **File Operations & Download Management (Phase 15)**: Download URLs or local CSV/JSON/TXT `GeneratedFileData` files cleanly into the user's Downloads directory via `optional_permissions: ["downloads"]`, run bounded-concurrency batch downloads, monitor live transfer progress in the **Downloads** dashboard, pause/resume queues, cancel or retry transfers, listen for `on_download_started` / `on_download_completed` / `on_download_failed` events, and clean history metadata without ever touching files on disk.
- **File Reading & Local Parsing (Phase 16)**: Import local `.txt`, `.csv`, `.tsv`, `.json`, and log files strictly via user-initiated browser file pickers (`select_file`, `read_downloaded_file`), decode UTF-8/UTF-16 with BOM & binary checks, parse RFC-4180 CSV/TSV & JSON locally with zero `eval()`, parse Phase 14 `GeneratedFileData` variables directly (`parse_csv_content`, `parse_json_content`), validate schemas (`validate_file`, `get_file_metadata`), inspect bounded live tables/JSON trees in the UI, and verify downloaded files safely.
- **Advanced File Management & Organization (Phase 17)**: Build collision-safe filenames with token templates (`generate_filename`, `resolve_filename_conflict`), organize downloads into custom categories, tags, notes, and pins (`organize_download_records`), query and aggregate download metrics (`search_downloads`, `get_download_statistics`), batch-manage records (`batch_manage_downloads`), preview and clean old history metadata (`clean_download_history`, `delete_download_history_entry`), and remove completed files from disk only when explicitly supported and confirmed (`remove_downloaded_file`), while honestly reporting WebExtensions MV3 `rename_download` limitations.
- **Cross-Browser Extension Infrastructure**: Separate Chrome MV3 (`chrome-dist/`) and Firefox MV3 (`firefox-dist/`) production distributions, optional permission prompts (`tabs`, `scripting`, `notifications`, `downloads`, hosts), popup launcher, context menus, and global browser shortcuts.

---

## Supported Automation Nodes (90 Blocks)

| Category | Node Type | Key | Summary |
| :--- | :--- | :--- | :--- |
| **Flow** | **Trigger** | `trigger` | Starts a workflow manually, on page load (`urlMatchPattern`), via keyboard shortcut, or on an interval timer. |
| **Flow** | **Wait / Delay** | `wait` | Pauses execution for a fixed duration (`ms`/`s` with optional jitter) or until a CSS/XPath element becomes visible. |
| **Flow** | **End** | `end` | Marks workflow completion status, logs a completion message, and optionally closes the active tab. |
| **Browser** | **New Tab** | `new_tab` | Opens a new tab at a target URL in foreground or background mode. |
| **Browser** | **Navigate to URL** | `navigate` | Navigates the current or target tab to a static or `{{var}}`-interpolated URL with load-wait timeout. |
| **Browser** | **Click Element** | `click_element` | Waits for and performs a mouse click on an HTML element matched via CSS selector or XPath. |
| **Browser** | **Type Text** | `type_text` | Focuses an input/textarea/contenteditable field, optionally clears it, and types static or dynamic text. |
| **Data** | **Set Variable** | `set_variable` | Creates or updates typed variables (`string`, `number`, `boolean`, `array`, `json`) with optional masking (`sensitive`). |
| **Data** | **Get Text** | `get_text` | Extracts `innerText` or text attributes from a matching DOM node into a workflow variable. |
| **Data** | **Get Attribute** | `get_attribute` | Reads any HTML attribute (`href`, `src`, `data-*`, `alt`, etc.) into a workflow variable. |
| **Data** | **Get Input Value** | `get_input_value` | Reads the current `.value` or checkbox/radio state from form inputs, selects, or textareas. |
| **Data** | **Get Element Count** | `get_element_count` | Counts DOM nodes matching a CSS/XPath selector and saves the numeric count to a variable. |
| **Data Extraction** | **Extract Text** | `extract_text` | Waits for and extracts normalized `innerText` or `textContent` from an element. |
| **Data Extraction** | **Extract Multiple Elements** | `extract_multiple` | Extracts text values from up to 500 matching DOM elements in order. |
| **Data Extraction** | **Extract Link** | `extract_link` | Extracts link text, raw `href`, and resolved absolute URL without navigating. |
| **Data Extraction** | **Extract Image URL** | `extract_image_url` | Extracts resolved `src`, lazy fallback attributes (`data-src`), `alt`, and `title`. |
| **Data Extraction** | **Extract Attribute** | `extract_attribute` | Reads `data-*`, `aria-*`, or standard HTML attributes across one or many elements. |
| **Data Extraction** | **Extract Element Information** | `extract_element_info` | Captures structured element metadata (tag, text, ID, classes, selected attributes, URL). |
| **Structured Data** | **Extract HTML Table** | `extract_html_table` | Parses tables (`thead`/`tbody`, `colspan`/`rowspan`, nested-table isolation, normalized headers). |
| **Structured Data** | **Extract Table Rows** | `extract_table_rows` | Extracts sliced table body rows (`startRow`, `maxRows`) as keyed objects or cell arrays. |
| **Structured Data** | **Extract Table Columns** | `extract_table_columns` | Extracts targeted columns by header name or 0-based index as a column map or single array. |
| **Structured Data** | **Extract JSON-LD** | `extract_json_ld` | Safely parses `application/ld+json` (`@graph`, `@type`, safe dot/bracket `jsonPath`, bounded bytes). |
| **Structured Data** | **Extract Microdata** | `extract_microdata` | Captures nested `itemscope`/`itemtype`/`itemprop` trees without child leakage. |
| **Structured Data** | **Extract Open Graph Metadata** | `extract_open_graph` | Normalizes `og:*` metadata with URL resolution and repeated tag array preservation. |
| **Structured Data** | **Extract Meta Tags** | `extract_meta_tags` | Reads `<meta>` tags by `name`, `property`, or `http-equiv` with filter options. |
| **Structured Data** | **Extract Repeating Records** | `extract_repeating_records` | Extracts structured records from repeating containers via scoped relative field mappings. |
| **Structured Data** | **Build Structured Object** | `build_structured_object` | Composes nested JSON payloads from workflow variables using field paths or safe JSON templates. |
| **Pagination** | **Pagination Loop** | `pagination_loop` | Iterates `Body` -> `Exit` across pages via next buttons, next URLs, URL patterns, or infinite scroll. |
| **Pagination** | **Click Next Page** | `click_next_page` | Clicks a next-page or load-more button with disabled/missing guards and duplicate-click protection. |
| **Pagination** | **Navigate Next Page** | `navigate_next_page` | Navigates directly to an auto-detected, selector-extracted, or `{{pageNumber}}` pattern URL. |
| **Pagination** | **Wait for Page Change** | `wait_for_page_change` | Waits via `MutationObserver` + polling for URL, title, DOM, text, or selector transitions. |
| **Pagination** | **Detect Pagination** | `detect_pagination` | Non-destructively inspects `rel="next"`, next buttons, numbered links, or load-more controls. |
| **Pagination** | **Extract Across Pages** | `extract_across_pages` | Runs bounded multi-page extraction across repeating records, tables, JSON-LD, microdata, or scroll feeds. |
| **Pagination** | **Combine Extracted Results** | `combine_extracted_results` | Merges multi-page arrays, flattens grouped page results, or joins records by key. |
| **Pagination** | **Remove Duplicate Records** | `remove_duplicate_records` | Deduplicates arrays by exact match, unique ID, normalized URL, selected fields, or composite keys. |
| **Data Transformation** | **Clean Text** | `clean_text` | Trims whitespace, collapses spaces, removes line breaks, strips HTML tags/entities, normalizes Unicode, and converts case. |
| **Data Transformation** | **Remove Empty Values** | `remove_empty_values` | Strips `null`, `undefined`, and blank strings recursively while preserving `0` and `false`. |
| **Data Transformation** | **Remove Empty Records** | `remove_empty_records` | Filters out all-empty records or records missing required fields cleanly. |
| **Data Transformation** | **Normalize Data** | `normalize_data` | Normalizes whitespace, Unicode NFC/NFKC, trimmed field names, booleans, numbers, explicit dates, and URLs. |
| **Data Transformation** | **Filter Records** | `filter_records` | Filters arrays with `AND`/`OR` rule groups across 15 text, numeric, empty, boolean, and safe regex operators. |
| **Data Transformation** | **Sort Records** | `sort_records` | Non-mutating stable multi-field ascending/descending sort (`text`, `number`, `date`, `auto`) with missing-value placement. |
| **Data Transformation** | **Select Fields** | `select_fields` | Projects selected fields or nested dot paths with aliases and missing-field policies. |
| **Data Transformation** | **Rename Fields** | `rename_fields` | Renames object/record keys safely with `error`, `skip`, or `overwrite` conflict handling. |
| **Data Transformation** | **Merge Objects** | `merge_objects` | Merges multiple variables via `deep_object`, `shallow_object`, `append_arrays`, or `records_by_key`. |
| **Data Transformation** | **Split Data** | `split_data` | Splits arrays into fixed-size chunks, fixed batch counts, or field-keyed partitions. |
| **Data Transformation** | **Group Records** | `group_records` | Groups records by one or multiple fields into flat keyed buckets or nested trees. |
| **Data Transformation** | **Aggregate Data** | `aggregate_data` | Computes `count`, `unique_count`, `sum`, `average`, `minimum`, `maximum`, and `median` globally or per group. |
| **Data Transformation** | **Format Numbers** | `format_numbers` | Formats numbers with explicit precision, locale grouping, currency symbols, percentage, and prefix/suffix. |
| **Data Transformation** | **Format Dates** | `format_dates` | Validates explicit calendar input formats and formats to ISO, date-only, datetime, long date, or timestamps in target timezone. |
| **Data Transformation** | **Replace Text** | `replace_text` | Replaces exact substrings or ReDoS-checked regex patterns across strings, arrays, or fields. |
| **Data Transformation** | **Extract Text Patterns** | `extract_text_patterns` | Extracts emails, URLs, numbers, custom regex matches, or named capture groups. |
| **Data Transformation** | **Convert Data Types** | `convert_data_types` | Converts fields explicitly to string, number, integer, boolean, null, array, or object with strict checks. |
| **Data Transformation** | **Map Columns** | `map_columns` | Visually reorders, renames, defaults, and inline-transforms columns (`resolve_url`, `to_number`, `keep_text`, etc.). |
| **Data Transformation** | **Generate CSV** | `generate_csv` | Generates RFC-4180 CSV content + `GeneratedFileData` metadata with custom delimiter, quoting, BOM, and flattening. |
| **Data Transformation** | **Generate JSON** | `generate_json` | Serializes filtered/flattened JSON payloads (pretty or compact) + `GeneratedFileData` metadata locally. |
| **Data Transformation** | **Generate Text File** | `generate_text_file` | Generates UTF-8 text reports from static text, variables, templates, or `{{field}}` record layouts. |
| **File Operations** | **Download File** | `download_file` | Downloads a static or `{{var}}` URL safely inside the browser's Downloads directory with optional completion wait. |
| **File Operations** | **Download Generated File** | `download_generated_file` | Downloads Phase 14 `GeneratedFileData` (CSV/JSON/TXT) or raw variable text (Chrome SW uses Base64 `data:` fallback cleanly). |
| **File Operations** | **Download Multiple Files** | `download_multiple_files` | Batch-downloads extracted URL arrays with bounded concurrency (1–5), URL deduplication, and `continue`/`stop`/`fail_workflow` policies. |
| **File Operations** | **Wait For Download** | `wait_for_download` | Waits for an active or queued download ID to settle cleanly with configurable timeout. |
| **File Operations** | **Cancel Download** | `cancel_download` | Cancels an active or queued workflow download by ID cleanly. |
| **File Operations** | **Get Download Info** | `get_download_info` | Inspects current status, bytes received, total bytes, speed, ETA, and error metadata for a download ID. |
| **File Operations** | **List Recent Downloads** | `list_recent_downloads` | Lists recent QuickFlow-tracked downloads (with explicit opt-in for browser-wide history). |
| **File Operations** | **Delete Download History** | `delete_download_history` | Removes download history metadata only — downloaded files on disk are never deleted. |
| **File Operations** | **On Download Started** | `on_download_started` | Triggers a workflow or waits mid-flow when a matching download starts. |
| **File Operations** | **On Download Completed** | `on_download_completed` | Triggers a workflow or waits mid-flow when a matching download completes cleanly. |
| **File Operations** | **On Download Failed** | `on_download_failed` | Triggers a workflow or waits mid-flow when a matching download fails or is interrupted. |
| **File Reading** | **Select File** | `select_file` | Opens a user-initiated file picker (`<input type="file">`) and stores serializable `SelectedFileReference` metadata cleanly. |
| **File Reading** | **Read Text File** | `read_text_file` | Decodes UTF-8/UTF-16 text files locally with BOM stripping, binary rejection, line-ending normalization, and size caps. |
| **File Reading** | **Read CSV File** | `read_csv_file` | Parses local RFC-4180 CSV/TSV files into structured objects or 2D arrays with delimiter/quote options and row bounds. |
| **File Reading** | **Read JSON File** | `read_json_file` | Parses local JSON files natively (`JSON.parse`) with nesting depth limits, prototype-key stripping, and `jsonPath` extraction. |
| **File Reading** | **Parse CSV Content** | `parse_csv_content` | Parses raw CSV strings or Phase 14 `GeneratedFileData` variables directly into workflow arrays or objects. |
| **File Reading** | **Parse JSON Content** | `parse_json_content` | Safely parses JSON strings or Phase 14 `GeneratedFileData` payloads already stored in workflow variables. |
| **File Reading** | **Get File Metadata** | `get_file_metadata` | Inspects filename basename, extension, MIME type, byte size, `lastModified`, empty status, and detected format. |
| **File Reading** | **Validate File** | `validate_file` | Validates extension, MIME, size limits, encoding, required CSV headers, and required JSON keys before parsing. |
| **File Reading** | **Read Downloaded File** | `read_downloaded_file` | Matches a QuickFlow download record and verifies/parses the file only after explicit user local selection. |
| **File Management** | **Rename Download** | `rename_download` | Handles MV3 rename limitations honestly (no browser disk rename API): reports unsupported, fails cleanly, or re-downloads with a new filename. |
| **File Management** | **Generate Dynamic Filename** | `generate_filename` | Evaluates safe token templates (`{{filename}}`, `{{date}}`, `{{counter:3}}`, `{{var}}`) with sanitization & traversal protection. |
| **File Management** | **Resolve Filename Conflict** | `resolve_filename_conflict` | Checks tracked download history to resolve duplicate names (`numeric_suffix`, `timestamp`, `unique_id`, `replace`, `skip`, `error`). |
| **File Management** | **Organize Download Records** | `organize_download_records` | Assigns QuickFlow categories, tags, notes, display labels, and pin protection to download records cleanly. |
| **File Management** | **Search Downloads** | `search_downloads` | Filters download records by text, glob/regex filename pattern, status, category, tags, size, age, and sort order. |
| **File Management** | **Delete Download History Entry** | `delete_download_history_entry` | Removes a download history metadata entry only (downloaded files on disk remain completely untouched). |
| **File Management** | **Remove Downloaded File** | `remove_downloaded_file` | Permanently removes a completed download from disk via browser `downloads.removeFile()` only after explicit user confirmation. |
| **File Management** | **Clean Download History** | `clean_download_history` | Runs a safe dry-run preview or age/count/pinned-aware cleanup of expired history metadata (and optional confirmed disk deletion). |
| **File Management** | **Get Download Statistics** | `get_download_statistics` | Computes download totals, category/tag/extension breakdowns, and known byte counts alongside explicit unknown-size counts. |
| **File Management** | **Batch Manage Downloads** | `batch_manage_downloads` | Runs bounded-concurrency (1–10) batch categorization, tagging, pinning, conflict resolution, or cleanup across download IDs. |
| **Logic** | **Condition** | `condition` | Branches execution into `True` or `False` handles using single rules, `AND`/`OR` rule groups, or safe expressions. |
| **Logic** | **Loop** | `loop` | Iterates `Body` -> `Exit` across fixed `count`, `while` rules, `for_each` arrays, or live DOM element collections. |
| **Logic** | **Break Loop** | `break` | Immediately exits the nearest enclosing `Loop` or `Pagination Loop` block and continues from its `Exit` handle. |
| **Logic** | **Continue Loop** | `continue` | Skips the remainder of the current loop iteration and advances to the next iteration. |

---

## Prerequisites

| Requirement | Recommended Version | Notes |
| :--- | :--- | :--- |
| **Node.js** | `>= 20.x` (tested on `v22.x`) | Powers Vite, esbuild, Vitest, and the zero-dependency `.zip`/`.xpi` packager. |
| **npm** | `>= 10.x` | Installed alongside Node.js. |
| **Google Chrome** | `>= 116` | Required by `minimum_chrome_version` in `extension/chrome/manifest.json`. |
| **Mozilla Firefox** | `>= 140.0` | Required by `browser_specific_settings.gecko.strict_min_version` (supporting `data_collection_permissions`) in `extension/firefox/manifest.json`. |
| **Firefox Dev / Nightly** *(optional)* | Latest | Only required if permanently installing an **unsigned** `.xpi` via `about:config`. |

---

## Local Development Setup

Clone or enter the workspace and install dependencies:

```bash
npm install
```

Run the interactive UI dev server (editor, dashboard, templates, simulator/debug views) on port `3000`:

```bash
npm run dev
```

Open `http://localhost:3000` in your browser. Note that live multi-tab WebExtensions API calls (`chrome.tabs`, `chrome.scripting`, `chrome.notifications`) operate in real extension builds loaded into Chrome or Firefox, while web preview mode uses the safe local fallback adapter.

---

## Build Commands & Artifacts

All build, clean, verification, and packaging scripts live in `scripts/`:

| Command | Action | Output Path |
| :--- | :--- | :--- |
| `npm run clean` | Safely removes `chrome-dist/` and `firefox-dist/` without touching source files | — |
| `npm run build:chrome` | Cleans `chrome-dist/`, builds Chrome MV3 UI + ESM Service Worker + IIFE content script + manifest + icons, and verifies all references | `chrome-dist/` |
| `npm run build:firefox` | Cleans `firefox-dist/`, builds Firefox MV3 UI + IIFE background script + IIFE content script + Gecko manifest + icons, and verifies all references | `firefox-dist/` |
| `npm run build` | Cleans both distribution folders, builds both `chrome-dist/` and `firefox-dist/`, and verifies both targets | `chrome-dist/` & `firefox-dist/` |
| `npm run verify:builds` | Validates both Chrome & Firefox manifests, assets, HTML links, and production hygiene rules | Console output |
| `npm run build:web` | Builds the standalone web preview bundle via Vite | `dist/` |
| `npm run package:chrome` | Builds & verifies `chrome-dist/`, then creates the Chrome Web Store archive | `release/QuickFlow-Chrome.zip` & `dist/quickflow-chrome-v1.0.0.zip` |
| `npm run package:firefox` | Builds & verifies `firefox-dist/`, then creates both Firefox `.zip` and `.xpi` | `release/QuickFlow-Firefox.zip`, `release/QuickFlow-Firefox.xpi`, `dist/quickflow-firefox-v1.0.0.{zip,xpi}` |
| `npm run package:xpi` | Alias for `package:firefox` focused on generating the `.xpi` package | `release/QuickFlow-Firefox.xpi` & `dist/quickflow-firefox-v1.0.0.xpi` |
| `npm run package:all` | Builds and packages Chrome `.zip`, Firefox `.zip`, and Firefox `.xpi` | `release/QuickFlow-*.{zip,xpi}` & `dist/quickflow-*.{zip,xpi}` |
| `npm run typecheck` / `npm run lint` | Runs strict TypeScript typechecking (`tsc --noEmit`) | Console output |
| `npm test` | Runs the complete Vitest suite (`vitest run`) | Console output |

### Extension Build Output Layout

After running `npm run build` (and optionally `npm run package:all`):

```text
QuickFlow/
├── chrome-dist/                 # Ready to load unpacked in Chrome (chrome://extensions)
│   ├── manifest.json            # Chrome MV3 manifest (service_worker + type: module)
│   ├── index.html               # Full editor, dashboard, templates, settings
│   ├── popup/index.html         # Toolbar popup entry point
│   ├── assets/                  # Compiled JS & CSS bundles (no sourcemaps)
│   ├── background/background.js # Bundled ESM Service Worker
│   ├── content/content.js       # Self-contained IIFE content script
│   └── icons/                   # icon-16.png, icon-48.png, icon-128.png
├── firefox-dist/                # Ready to load in Firefox (about:debugging)
│   ├── manifest.json            # Firefox MV3 manifest (gecko id + background.scripts)
│   ├── index.html
│   ├── popup/index.html
│   ├── assets/
│   ├── background/background.js # Self-contained IIFE background script
│   ├── content/content.js       # Self-contained IIFE content script
│   └── icons/
├── release/                     # Clean store/release packages (root manifest.json, ignored in git)
│   ├── QuickFlow-Chrome.zip
│   ├── QuickFlow-Firefox.zip
│   └── QuickFlow-Firefox.xpi    # Unsigned XPI (testing / Dev / Nightly / temporary add-on)
└── dist/                        # Optional web preview & versioned archives
    ├── quickflow-chrome-v1.0.0.zip
    ├── quickflow-firefox-v1.0.0.zip
    └── quickflow-firefox-v1.0.0.xpi
```

---

## GitHub Actions CI/CD, Downloads & Releases

QuickFlow uses `.github/workflows/build-extensions.yml` to verify TypeScript, linting, and Vitest tests, build isolated `chrome-dist/` and `firefox-dist/` bundles, validate manifests and archive roots, and package distributable `.zip` and `.xpi` bundles automatically on pushes, pull requests, manual runs (`workflow_dispatch`), and `v*` version tags.

### 1. Downloading Chrome, Firefox & XPI Builds from GitHub Actions

1. Open the repository's **Actions** tab on GitHub and select the **QuickFlow Cross-Browser Build, Packaging & Release** workflow.
2. Click the latest successful workflow run (for a branch, pull request, or tag).
3. Scroll down to **Artifacts** to download the target build you need:
   - **Chrome ZIP:** Download `QuickFlow-Chrome-ZIP` (contains `QuickFlow-Chrome-<version>.zip`), or `QuickFlow-Chrome-Extension` (`chrome-dist/`).
   - **Firefox ZIP:** Download `QuickFlow-Firefox-ZIP` (contains `QuickFlow-Firefox-<version>.zip`), or `QuickFlow-Firefox-Extension` (`firefox-dist/`).
   - **Firefox XPI (unsigned):** Download `QuickFlow-Firefox-XPI` (contains `QuickFlow-Firefox-<version>.xpi`).
4. Extract the outer GitHub artifact ZIP (GitHub Actions wraps every artifact in a download container ZIP) to access the packaged extension `.zip` or `.xpi` inside.

### 2. Creating a Version Tag & Automated GitHub Releases

When a version tag matching `v*` (such as `v1.0.0`, `v1.1.0`, or `v2.0.0`) is pushed after updating `package.json` and both extension manifests to the matching version:

```bash
# Ensure package.json, extension/chrome/manifest.json, and extension/firefox/manifest.json share the release version
git tag -a v1.0.0 -m "QuickFlow v1.0.0"
git push origin v1.0.0
```

Once `verify`, `build-chrome`, and `build-firefox` all succeed, the `release` job automatically creates a GitHub Release for that tag and attaches:

- `QuickFlow-Chrome-<tag>.zip`
- `QuickFlow-Firefox-<tag>.zip`
- `QuickFlow-Firefox-<tag>.xpi` *(unsigned development/testing XPI)*

If any verification check or browser build fails, the GitHub Release is not published.

### 3. Optional Mozilla AMO XPI Signing Setup

QuickFlow defines its Gecko add-on ID (`quickflow@automation.dev`, `strict_min_version: 140.0`) in `extension/firefox/manifest.json`, and keeps Mozilla AMO signing **optional** so ordinary CI and PR builds never fail without credentials.

To enable automated Mozilla Add-ons (`web-ext sign`) signing in GitHub Actions:

1. Generate an API key (`JWT issuer`) and secret (`JWT secret`) in the [Mozilla Add-ons Developer Hub](https://addons.mozilla.org/developers/addon/api/key/).
2. Add the following repository **Secrets** in GitHub (**Settings -> Secrets and variables -> Actions**):
   - `AMO_JWT_ISSUER`: Your Mozilla AMO JWT issuer key.
   - `AMO_JWT_SECRET`: Your Mozilla AMO JWT secret.
3. Either trigger **QuickFlow Cross-Browser Build, Packaging & Release** via **Run workflow** with **`Attempt Mozilla AMO XPI signing`** checked, or set repository variable `AMO_SIGNING_ENABLED=true`.
4. When Mozilla returns a signed package, the `sign-firefox-xpi` job uploads it separately as `QuickFlow-Firefox-Signed-XPI` while keeping the unsigned `QuickFlow-Firefox-XPI` artifact unchanged.

---

## Building & Creating Firefox `.xpi` Packages

A Firefox `.xpi` file is a standard PKZIP archive where `manifest.json` sits directly at the **root** of the archive (never nested inside a parent directory such as `firefox/manifest.json`).

### 1. Automated `.xpi` Build (Recommended)

Run the built-in Node packager — it works cross-platform (Linux, macOS, Windows) without requiring an external `zip` binary:

```bash
npm run package:xpi
```

What `npm run package:xpi` automatically executes:

1. Cleans `firefox-dist/` and rebuilds the Vite UI, Firefox IIFE background script (`target: firefox128`), and IIFE content script with production defines and **zero sourcemaps**.
2. Copies `extension/firefox/manifest.json` (`quickflow@automation.dev`, `strict_min_version: 140.0`, `data_collection_permissions: { required: ["none"] }`) and `extension/icons/*.png`.
3. Validates that `manifest_version === 3`, `manifest.version === package.json` (`1.0.0`), all referenced HTML/JS/CSS/background/content/icon files exist, and **no** `.map`, `.ts`, `.tsx`, `.test.`, `.spec.`, or `node_modules/` files are present.
4. Packages the files with CRC32 + deflate compression into:
   - `dist/quickflow-firefox-v1.0.0.zip`
   - `dist/quickflow-firefox-v1.0.0.xpi`

Verify archive integrity and confirm `manifest.json` is at the archive root:

```bash
unzip -t dist/quickflow-firefox-v1.0.0.xpi
unzip -l dist/quickflow-firefox-v1.0.0.xpi | head -n 20
```

---

### 2. Manual `.xpi` Packaging (`zip` / `web-ext`)

If you prefer creating or inspecting the `.xpi` using standard CLI tools after `npm run build:firefox`:

#### Using `zip`

Always `cd` **inside** `firefox-dist` so `manifest.json` is at the top level of the archive:

```bash
npm run build:firefox
cd firefox-dist
zip -r -FS ../dist/quickflow-firefox-manual.xpi .
cd ..
```

#### Using Mozilla `web-ext`

`web-ext` validates Firefox manifest structure automatically and builds a clean `.zip`/`.xpi`:

```bash
npm run build:firefox
npx web-ext lint --source-dir firefox-dist
npx web-ext build --source-dir firefox-dist --artifacts-dir dist --overwrite-dest
```

*(Note: `web-ext build` creates `dist/quickflow-*.zip`, which can be copied to `.xpi` or replaced directly by `npm run package:xpi`.)*

---

### 3. Signed vs. Unsigned `.xpi` in Firefox

Mozilla enforces cryptographic add-on signatures differently depending on the Firefox channel:

| Firefox Edition | Unsigned `.xpi` via `about:addons` | Temporary Load via `about:debugging` | Signed `.xpi` via AMO |
| :--- | :--- | :--- | :--- |
| **Firefox Release** (Standard) | Blocked by Mozilla policy | Allowed (persists until browser restart) | Permanent install allowed |
| **Firefox Developer Edition / Nightly / ESR** | Allowed if `xpinstall.signatures.required` = `false` in `about:config` | Allowed | Permanent install allowed |

#### Signing an `.xpi` via Mozilla Add-ons (AMO) for Distribution

To produce a signed `.xpi` that installs permanently in **standard Firefox Release** (either self-distributed/unlisted or listed on AMO):

1. Generate API credentials (`JWT issuer` and `JWT secret`) at [Mozilla Add-ons Developer Hub](https://addons.mozilla.org/developers/addon/api/key/).
2. Run `web-ext sign` against the built extension:

```bash
npm run build:firefox
export WEB_EXT_API_KEY="your-amo-jwt-issuer"
export WEB_EXT_API_SECRET="your-amo-jwt-secret"

npx web-ext sign \
  --source-dir firefox-dist \
  --artifacts-dir dist/signed \
  --channel unlisted
```

The signed `.xpi` will be downloaded into `dist/signed/`.

---

## Testing in Google Chrome

### 1. Install the Chrome Unpacked Extension

1. Obtain the Chrome extension files either by:
   - Downloading `QuickFlow-Chrome-ZIP` from GitHub Actions (or `QuickFlow-Chrome-<tag>.zip` from a GitHub Release), or
   - Building locally:
     ```bash
     npm run build:chrome
     # or to generate release/QuickFlow-Chrome.zip:
     npm run package:chrome
     ```
2. If using a downloaded `.zip`, extract `QuickFlow-Chrome-*.zip` to a local folder (so `manifest.json` sits directly inside that folder).
3. Open Google Chrome and navigate to `chrome://extensions/`.
4. Enable **Developer mode** (toggle in the top-right corner).
5. Select **Load unpacked**.
6. Select the extracted extension directory (or `chrome-dist/` when built locally).
7. Confirm **QuickFlow — Visual Workflow Automation** appears cleanly with **0 errors** in the extension card, and pin it to your toolbar for quick popup access.

### 2. Chrome Verification Checklist

Walk through these end-to-end checks after loading `chrome-dist/`:

1. **Popup & Launchers**:
   - Click the toolbar icon (or press `Ctrl+Shift+Q` / `Cmd+Shift+Q`) to open `popup/index.html`.
   - Test **Open Full Editor** (`Alt+Shift+Q`) and **Workflow Dashboard** (`Alt+Shift+W`), verifying both open in dedicated tabs (`index.html`).
2. **Context Menu**:
   - Right-click any standard `https://` webpage and confirm **QuickFlow** context menu entries appear and launch the editor/workflow cleanly.
3. **Optional Permissions Grant Flow**:
   - Open QuickFlow **Settings** (`options/index.html`).
   - Grant optional permissions (`tabs`, `scripting`, `notifications`, and host access `https://*/*`) and confirm Chrome's native permission dialog approves and persists the state.
4. **Live Workflow Execution**:
   - Open the **Templates** library or build a workflow: `Trigger -> New Tab (https://example.com) -> Wait (500ms) -> Get Text (h1 -> $heading) -> Condition ($heading exists) -> End`.
   - Click **Run** and verify the tab opens, DOM text is extracted into `$heading`, variables update, and **Execution History** logs each step with duration and snapshots.
5. **Debugger & Breakpoints**:
   - Toggle a breakpoint on a node, run in **Step / Debug** mode, inspect variables mid-run, **Step Over**, and **Resume** to completion.
6. **Service Worker Restart Recovery**:
   - Start a longer workflow (e.g. with a `5s` Wait node), open `chrome://extensions` -> click **service worker** -> terminate/restart it, and verify QuickFlow safely detects/recovers interrupted run snapshots without corrupting stored workflows.
7. **Import / Export & Autosave**:
   - Export a workflow JSON, reload the extension tab, and re-import it; verify nodes, edges, variables, and folder/tag metadata round-trip intact.

### 3. Inspecting Chrome Service Worker & Logs

- On `chrome://extensions`, click **Inspect views: service worker** on the QuickFlow card to view background execution logs and storage events.
- Right-click inside the QuickFlow popup and click **Inspect** to debug popup UI and runtime messaging.
- After code changes, rebuild (`npm run build:chrome`) and click the **Reload (↻)** button on the QuickFlow card in `chrome://extensions`.

---

## Testing in Mozilla Firefox

### 1. Option A — Load Temporary Add-on (Standard Firefox Release)

Works on **all** Firefox editions (including standard Firefox Release) using either an unsigned `.xpi` or the unpacked `firefox-dist/` folder:

1. Download `QuickFlow-Firefox-XPI` / `QuickFlow-Firefox-Extension` from GitHub Actions (or `QuickFlow-Firefox-<tag>.xpi` from a GitHub Release), or build locally with `npm run package:xpi`.
2. Open Mozilla Firefox and navigate to `about:debugging#/runtime/this-firefox`.
3. Select **Load Temporary Add-on...**.
4. Select the Firefox `manifest.json` (inside `firefox-dist/` or extracted `QuickFlow-Firefox-*.zip`) or the packaged `QuickFlow-Firefox-*.xpi` file as supported by Firefox.
5. Confirm **QuickFlow — Visual Workflow Automation** loads under **Temporary Extensions** with ID `quickflow@automation.dev`.

> **Important:** Temporary installations are **removed automatically when Firefox restarts**. Permanent installation in standard Firefox Release normally requires a **Mozilla-signed `.xpi`** package.

---

### 2. Option B — Install a Mozilla-Signed or Unsigned `.xpi` via `about:addons`

- **Installing a Mozilla-signed `.xpi` (Recommended for permanent use in standard Firefox Release):**
  1. Download a Mozilla AMO-signed `.xpi` (from `QuickFlow-Firefox-Signed-XPI` if AMO signing is configured, or from `dist/signed/*.xpi` after running `web-ext sign`).
  2. Open `about:addons` -> **Extensions** -> click the **gear icon (⚙)** -> **Install Add-on From File...**.
  3. Select the Mozilla-signed `.xpi` and confirm installation. Signed add-ons persist across browser restarts without modifying `about:config`.
- **Installing an unsigned `release/QuickFlow-Firefox.xpi` (Firefox Developer Edition, Nightly, or ESR only):**
  1. Standard Firefox Release blocks unsigned `.xpi` installation via `about:addons`. On Developer Edition, Nightly, or ESR, navigate to `about:config`, search for `xpinstall.signatures.required`, and set it to **`false`**.
  2. Navigate to `about:addons` -> **Extensions** -> click the **gear icon (⚙)** -> **Install Add-on From File...** and select `release/QuickFlow-Firefox.xpi`.

---

### 3. Firefox Verification Checklist

1. **Extension Toolbar & Popup**: Click the QuickFlow icon (open the Extensions puzzle icon if hidden and choose **Pin to Toolbar**), verify popup renders cleanly, and verify keyboard shortcuts (`Ctrl+Shift+Q` / `Alt+Shift+Q` / `Alt+Shift+W`).
2. **Optional Host & API Permissions**: In Firefox MV3, grant optional `tabs`, `scripting`, `notifications`, and `https://*/*` permissions from QuickFlow Settings and accept Firefox's permission doorhanger. Also verify Firefox's **Permissions** tab in `about:addons` -> QuickFlow allows toggling host access.
3. **Cross-Tab Automation & Content Script**: Run a workflow that opens a tab, clicks an element, types text, extracts values (`Get Text`, `Get Attribute`, `Get Element Count`), evaluates a `Loop` + `Condition`, and finishes at `End`.
4. **Local-First Persistence**: Close and reopen the QuickFlow dashboard tab (`index.html`), confirming workflows, folders, execution logs, and settings persist via `browser.storage.local`.
5. **Popup & Dashboard Responsiveness**: Verify there are no CSP violations, unhandled promise rejections, or console errors in Firefox's Add-on Debugger.

### 4. Inspecting Firefox Background Script & Console

- In `about:debugging#/runtime/this-firefox`, click **Inspect** next to **QuickFlow** to attach Firefox's DevTools directly to `background/background.js` and view all logs, network checks (there should be zero outbound telemetry), and `storage.local` state.
- Use `Ctrl+Shift+J` (`Cmd+Shift+J` on macOS) to open the **Browser Console** for extension-level warnings or manifest diagnostics.

---

## Automated Test Suite & Code Quality

QuickFlow ships with **Vitest test suites** covering the workflow engine, variable resolver, expression/condition evaluator, loops (`count`/`while`/`for_each`/`elements`/`pagination_loop`/`break`/`continue`), Phase 11 DOM extraction, Phase 12 structured data & table extraction, Phase 13 multi-page pagination, infinite scroll & deduplication, Phase 14 data transformation, formatting & local export generation, Phase 15 file downloading & queue lifecycle, Phase 16 local file reading, CSV/JSON/TXT parsing & download verification, Phase 17 advanced file management, naming & cleanup, debugger breakpoints & snapshots, template cloning, storage persistence, browser adapters, manifest invariants, import security limits, and error recovery:

```bash
# Run TypeScript strict typecheck
npm run typecheck

# Run full Vitest test suite
npm test

# Clean build + verify both Chrome & Firefox packages
npm run package:all
unzip -t dist/quickflow-chrome-v1.0.0.zip
unzip -t dist/quickflow-firefox-v1.0.0.zip
unzip -t dist/quickflow-firefox-v1.0.0.xpi
```

---

## Keyboard Shortcuts

### Extension Commands (Chrome & Firefox)

*(Customizable at `chrome://extensions/shortcuts` in Chrome or `about:addons` -> ⚙ -> **Manage Extension Shortcuts** in Firefox.)*

| Shortcut | Command | Action |
| :--- | :--- | :--- |
| `Ctrl+Shift+Q` *(Mac: `Cmd+Shift+Q`)* | `_execute_action` | Open the QuickFlow toolbar popup |
| `Alt+Shift+Q` | `open-quickflow-editor` | Open the Full Visual Workflow Editor in a tab |
| `Alt+Shift+W` | `open-workflow-dashboard` | Open the QuickFlow Workflow Dashboard in a tab |

### In-App Shortcuts

| Shortcut | Context | Action |
| :--- | :--- | :--- |
| `Ctrl/Cmd + Z` | Editor | Undo canvas edit |
| `Ctrl/Cmd + Shift + Z` / `Ctrl/Cmd + Y` | Editor | Redo canvas edit |
| `Ctrl/Cmd + S` | Editor | Save current workflow immediately |
| `Delete` / `Backspace` | Editor | Delete selected node(s) or edge(s) |
| `?` / Help Menu | App | Open Keyboard Shortcuts Reference Modal |

---

## Security & Privacy Model

- **100% Local-First**: Workflows, variables, execution logs, snapshots, and preferences stay strictly in local extension storage (`storage.local` / `localStorage` fallback). Zero analytics, zero telemetry, zero remote servers.
- **No Dynamic Code Evaluation**: Variable interpolation (`{{var}}`) and condition evaluation use a deterministic, CSP-safe parser — **never `eval()` or `new Function()`**.
- **Safe Import Sanitization**: Imported workflow JSON files are size-bounded (`MAX_IMPORT_JSON_BYTES`), prototype-pollution keys (`__proto__`, `constructor`, `prototype`) are stripped recursively, and dangerous URL schemes (`javascript:`, `data:`, `vbscript:`) are blocked before execution.
- **Least-Privilege Permissions**: Only `storage`, `activeTab`, and `contextMenus` are requested upfront; `tabs`, `scripting`, `notifications`, and broad host patterns are strictly `optional_permissions`.

See [`SECURITY.md`](./SECURITY.md) for the complete security architecture and vulnerability checklist.

---

## Project Layout

```text
quickflow/
├── docs/
│   ├── quickflow-sticker.svg            # Live animated project sticker
│   ├── quickflow-live-workflow.svg      # Live workflow canvas & runtime inspector SVG
│   ├── quickflow-architecture-flow.svg  # Live cross-browser MV3 messaging flow SVG
│   └── quickflow-data-pipeline.svg      # Live Phases 11–17 data & file pipeline SVG
├── extension/
│   ├── chrome/manifest.json       # Chrome MV3 manifest (Service Worker ESM)
│   ├── firefox/manifest.json      # Firefox MV3 manifest (Gecko + background.scripts)
│   └── icons/                     # 16px, 48px, 128px PNG extension icons
├── popup/
│   └── index.html                 # Extension popup HTML entry point
├── scripts/
│   ├── build-extension.mjs        # Shared Vite + esbuild cross-browser builder
│   ├── clean-builds.mjs           # Isolated distribution cleanup (chrome-dist / firefox-dist)
│   ├── package-extension.mjs      # Deterministic pure-Node ZIP + Firefox .xpi validator & packager
│   └── verify-builds.mjs          # Cross-browser manifest, asset & hygiene validator
├── src/
│   ├── core/
│   │   ├── browser/               # Cross-browser adapter abstraction (Chrome/Firefox/Web)
│   │   ├── execution/             # Workflow interpreter, expression engine, debugger
│   │   ├── settings/              # Extension & editor user preferences
│   │   ├── shortcuts/             # Shortcut definitions & handlers
│   │   ├── storage/               # Local-first storage repository & import/export safety
│   │   ├── templates/             # Reusable workflow templates & categories
│   │   ├── transformation/        # Local data cleaning, manipulation, formatting & export generators
│   │   └── workflow/              # Schema, validation, 90-node registry
│   ├── extension/
│   │   ├── background/            # MV3 background service worker / event script
│   │   ├── content/               # DOM, structured data & pagination content script services
│   │   └── popup/                 # Compact popup UI
│   ├── features/                  # Dashboard, Canvas Editor, Debugger, Downloads, Logs, Templates
│   ├── file-operations/           # Local-only Phase 16 readers & Phase 17 naming, organization, search & cleanup services
│   ├── state/                     # Zustand stores (workflow, execution, downloads, debug, UI)
│   └── test/                      # Vitest test suites covering core modules through Phase 18
├── .github/workflows/
│   ├── build-extensions.yml       # Cross-browser verify, Chrome/Firefox builds, XPI packaging & tag releases
│   ├── ci.yml                     # CI verification & archive checks
│   └── deploy-docs.yml            # GitHub Pages VitePress documentation deployment
├── ARCHITECTURE.md
├── USER_GUIDE.md
├── TESTING_GUIDE.md
├── SECURITY.md
├── CONTRIBUTING.md
└── CHANGELOG.md
```

---

## Further Documentation

| Document | Description |
| :--- | :--- |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Deep dive into the cross-browser adapter layer, background/content messaging, and execution interpreter. |
| [`USER_GUIDE.md`](./USER_GUIDE.md) | Complete walkthrough for creating workflows, variables, loops, breakpoints, and templates. |
| [`TESTING_GUIDE.md`](./TESTING_GUIDE.md) | Automated Vitest matrix plus manual Chrome & Firefox QA procedures. |
| [`SECURITY.md`](./SECURITY.md) | CSP rules, JSON import sanitization, sensitive variable masking, and permission boundaries. |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | Development guidelines, branch hygiene, and adding new automation nodes. |
| [`CHANGELOG.md`](./CHANGELOG.md) | Full release notes from Phase 1 through Phase 18. |
