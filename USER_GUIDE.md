# QuickFlow User Guide

## 1. Getting Started

Open QuickFlow from the browser toolbar popup (`Open Full Editor`) or via keyboard shortcut (`Alt+Shift+Q` for Editor, `Alt+Shift+W` for Workflows Dashboard).

- **Canvas View**: Build workflows visually by dragging blocks from the left palette or pressing the node search shortcut (`Ctrl+K` / `Cmd+K` by default).
- **Workflows View**: Organize saved workflows into folders and tags, mark favorites, search/filter, duplicate, or export/import JSON backups.
- **Templates View**: Start quickly from curated scraping, form automation, or multi-step logic templates.
- **Logs & History View**: Inspect execution step logs, variable timelines, run history, and safe recovery checkpoints.

## 2. Building Workflows

1. **Trigger**: Every runnable workflow begins with a **Manual Trigger** block.
2. **Browser Actions**:
   - **New Tab**: Open an `http://` or `https://` tab (or blank tab).
   - **Navigate**: Load a URL in the active tab or a new tab and optionally wait for page load completion.
   - **Click Element / Type Text**: Target page elements with CSS or XPath selectors.
   - **Wait**: Pause for a fixed duration (`ms` or `s`) or wait until a selector becomes visible.
3. **Data Extraction & Multi-Page Pagination (Phases 11–13)**:
   - **Element & Page Extraction**: **Get Text**, **Get Attribute**, **Get Input Value**, **Get Element Count**, **Extract Text**, **Extract Multiple Elements**, **Extract Link**, **Extract Image URL**, **Extract Attribute**, and **Extract Element Information** store single values, arrays, or element metadata objects into workflow variables.
   - **HTML Tables (`extract_html_table`, `extract_table_rows`, `extract_table_columns`)**: Extracts structured headers, row objects/arrays, or specific columns (by header name or 0-based index), automatically expanding `colspan`/`rowspan`, normalizing duplicate headers (`Price`, `Price_2`), and isolating nested tables.
   - **Structured Metadata (`extract_json_ld`, `extract_microdata`, `extract_open_graph`, `extract_meta_tags`)**: Safely parses `application/ld+json` (`@graph` + `@type` filtering + dot/bracket `jsonPath`), `itemscope`/`itemprop` hierarchies, `og:*` metadata with URL resolution, and `<meta>` tags.
   - **Repeating Records & Object Composition (`extract_repeating_records`, `build_structured_object`)**: Extracts multi-field item objects from repeating cards/containers in DOM order and combines workflow variables into clean nested JSON objects using field mappings or a safe JSON template.
   - **Pagination & Infinite Scroll (`pagination_loop`, `extract_across_pages`, `click_next_page`, `navigate_next_page`, `wait_for_page_change`, `detect_pagination`)**: Automates multi-page listings and HTML tables via next-button clicks, `<link rel="next">` / selector URLs, `{{pageNumber}}` URL patterns, or bounded bottom/distance/container infinite scroll with configurable page, record, and duration limits plus stop-selector and repeated-URL protection.
   - **Combining & Deduplicating Results (`combine_extracted_results`, `remove_duplicate_records`)**: Flattens grouped page outputs (preserving `pageNumber` and `sourceUrl`), merges multi-source arrays or objects by key, and removes duplicate records by exact match, ID, normalized URL, or composite key (`keep_first`, `keep_last`, `most_complete`).
   - **Non-Destructive Previews**: Click **Preview Extraction** on Structured Data blocks or **Detect Pagination** on Pagination blocks to inspect active-tab structure read-only before running.
4. **Data Transformation & Local Export Content Generation (Phase 14)**:
   - **Cleaning (`clean_text`, `remove_empty_values`, `remove_empty_records`, `normalize_data`)**: Clean whitespace, line breaks, HTML tags/entities, Unicode NFC/NFKC forms, empty properties (preserving `0` and `false` by default), and standardized field names/booleans/URLs without mutating upstream extracted variables.
   - **Reshaping & Aggregating (`filter_records`, `sort_records`, `select_fields`, `rename_fields`, `merge_objects`, `split_data`, `group_records`, `aggregate_data`)**: Filter via AND/OR rule groups, perform stable multi-field sorts, project or rename nested dot paths, merge datasets by key, partition into batches, group into keyed buckets, and compute `count`, `sum`, `average`, `minimum`, `maximum`, `median`, and `unique_count` metrics.
   - **Formatting & Visual Column Mapping (`format_numbers`, `format_dates`, `replace_text`, `extract_text_patterns`, `convert_data_types`, `map_columns`)**: Format locale numbers/currencies/percentages, parse explicit calendar dates strictly without guessing ambiguous formats, extract regex/preset patterns safely, convert explicit field types, and drag/reorder columns interactively in the **Map Columns** properties editor.
   - **Local Export Content Generation (`generate_csv`, `generate_json`, `generate_text_file`)**: Generate RFC-4180 CSV (custom delimiter, quotes, UTF-8 BOM, nested flattening), compact or pretty-printed JSON, and UTF-8 `.txt` reports entirely in local memory, storing formatted text in your target variable and `GeneratedFileData` metadata in `generatedFile` without invoking browser downloads.
   - **Live Transformation Previews**: Use **Preview Result** on any Data Transformation block to inspect bounded live output tables, JSON payloads, or file metadata against your sample or active workflow variables.
5. **File Operations & Downloads Dashboard (Phase 15)**:
   - **Downloading Files & Exports (`download_file`, `download_generated_file`, `download_multiple_files`)**: Save remote `http/https` URLs or Phase 14 `GeneratedFileData` CSV/JSON/TXT payloads directly into your browser's Downloads directory (with optional safe relative subfolder like `quickflow/exports`, `uniquify`/`overwrite`/`prompt` conflict policies, and bounded 1–5 concurrency for batch downloads).
   - **Lifecycle Controls (`wait_for_download`, `cancel_download`, `get_download_info`, `list_recent_downloads`, `delete_download_history`)**: Track active downloads, wait asynchronously, cancel running or queued transfers, inspect live percentages and transfer speeds, and clear QuickFlow history metadata (downloaded files on disk are **never** deleted).
   - **Download Event Triggers (`on_download_started`, `on_download_completed`, `on_download_failed`)**: Use at the root of a workflow to react automatically when matching downloads start/complete/fail in the background, or mid-workflow to await the next matching download event.
   - **Downloads View**: Open **Downloads** in the left sidebar to pause/resume the queue, filter by status, cancel or retry URL transfers, and inspect transfer metadata.

6. **File Reading & Processing (Phase 16)**:
   - **Selecting Local Files (`select_file`)**: Opens a user-initiated browser file picker (`<input type="file">` / optional File System Access picker) so workflows never silently touch disk paths. Stores a serializable `SelectedFileReference` (`runtimeFileId`, sanitized basename, extension, MIME type, byte size, `lastModified`) in workflow variables while retaining the in-memory `File` handle strictly at runtime.
   - **Reading Text, CSV & JSON Files (`read_text_file`, `read_csv_file`, `read_json_file`)**: Decodes UTF-8/UTF-16 files locally with BOM stripping and binary NUL-byte rejection, parses RFC-4180 CSV/TSV files (custom delimiters, quotes/escapes, multiline cells, header deduplication, missing/extra column warnings) into objects or 2D arrays, and parses JSON safely via `JSON.parse()` with depth caps and dot/bracket `jsonPath` extraction.
   - **Parsing Variable Payloads (`parse_csv_content`, `parse_json_content`)**: Parses CSV or JSON strings and Phase 14 `GeneratedFileData` payloads already stored inside workflow variables.
   - **Inspecting & Validating (`get_file_metadata`, `validate_file`)**: Checks extension, MIME type, size bounds, empty file policies, encoding validity, required CSV columns, and required JSON top-level keys without mutating workflow variables if validation fails.
   - **Re-importing Downloaded Files (`read_downloaded_file`)**: Matches a completed QuickFlow download record, prompts explicit user file selection (never silently reading the Downloads folder), reports filename/size match confidence, and optionally parses CSV/JSON/text directly. Also available as **Verify & Preview Local File** in the **Downloads** dashboard.
   - **Live Bounded Preview**: Select a test file in the properties panel on any File Reading block to inspect bounded CSV tables (max 100 rows), collapsible JSON trees, text previews, and metadata directly inside the editor.
7. **Advanced File Management & Download Organization (Phase 17)**:
   - **Dynamic Filenames & Conflict Resolution (`generate_filename`, `resolve_filename_conflict`)**: Format names from safe tokens (`{{filename}}`, `{{extension}}`, `{{date}}`, `{{time}}`, `{{timestamp}}`, `{{workflowName}}`, `{{counter:3}}`, `{{varName}}`) with live editor preview, sanitize reserved characters and `..` paths, and detect duplicate filenames in tracked history (`numeric_suffix`, `timestamp`, `unique_id`, `replace`, `skip`, `error`).
   - **Categories, Tags, Search & Metrics (`organize_download_records`, `search_downloads`, `get_download_statistics`, `batch_manage_downloads`)**: Organize downloads in workflows or in the **Downloads** view with custom categories, `#tags`, notes, and cleanup protection (`Pinned`), filter with glob/regex patterns, inspect honest known-size vs unknown-size counts, and run bounded-concurrency batch actions.
   - **History Cleanup vs Disk Removal (`clean_download_history`, `delete_download_history_entry`, `remove_downloaded_file`)**: History cleanup and `delete_download_history_entry` delete metadata records only—files on disk remain untouched. Deleting a completed file from disk (`remove_downloaded_file` or **Downloads -> Remove File (Disk)**) is strictly opt-in, requires browser extension `downloads.removeFile()` support, and prompts for explicit confirmation.
   - **Honest MV3 Rename Handling (`rename_download`)**: WebExtensions MV3 does not provide a post-completion disk rename API; `rename_download` reports this transparently or re-downloads a remote URL under the new filename when configured. Use **Generate Dynamic Filename** before downloading to set names upfront.

## 3. Variables, Conditions & Loops

- **Variables**: Define initial workflow variables (including marking secrets as **Sensitive**) or update them dynamically with **Set Variable**.
- **Dynamic Values**: Reference variables inside URLs, selectors, typed text, or messages using `{{variableName}}` (supports nested property paths like `{{item.title}}`).
- **Conditions**: Connect `true` and `false` output handles using simple comparisons, nested AND/OR rule groups, or safe arithmetic/boolean expressions.
- **Loops**: Repeat actions via **Count**, **For Each** (over arrays), **While**, **DOM Elements**, or **Pagination Loop** (`body` -> `complete`). Use **Break** and **Continue** inside loop bodies to control iteration flow.

## 4. Debugging & Safe Recovery

- Click **Step / Debug** or toggle breakpoints on individual blocks to inspect runtime variables, step over/into/out of loops, or edit variable values while paused.
- If a run fails on a safe read-only or deterministic block, you can use single-node retry from the logs/inspector view.
- If the browser closes or the MV3 background worker suspends mid-run, QuickFlow marks the interrupted run cleanly (blocking automatic resume during ambiguous `navigating_next` pagination transitions so next-page clicks are never blindly replayed).

## 5. Exporting, Importing & Permissions

- **Export**: Sensitive variable values and temporary UI selection flags are automatically stripped from exported JSON files.
- **Import Preview**: Before saving an imported `.json` file, QuickFlow previews its schema version, required permissions, validation status, and ID collisions, allowing you to copy or explicitly confirm overwriting.
- **Permissions**: Optional permissions (`tabs`, `scripting`, `notifications`, `downloads`, and `http/https` host access) can be requested or revoked anytime in **Settings -> Permissions**.

## 6. Keyboard Accessibility & Workspace Polish

- Press **Escape** to close open modals, drawers, or the canvas context menu cleanly.
- All toolbar controls, inspector tabs, download actions, and modals expose accessible ARIA labels and focus-visible rings (`Tab` / `Shift+Tab`), respecting `prefers-reduced-motion` system settings automatically.


