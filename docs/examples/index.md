---
title: Example Workflow Library
description: Five complete, production-realistic QuickFlow workflow blueprints using real implemented node types, configs, inputs, outputs, and troubleshooting tips.
---

# Example Workflow Library

These five complete workflow blueprints use **exact implemented QuickFlow node types** and match scenarios verified in QuickFlow's automated Phase 18 end-to-end integration test suite.

---

## Example 1: Website Data Extraction

### Objective
Open a webpage, wait for content, extract structured product data (`extract_multiple` + `build_structured_object`), generate an RFC-4180 CSV, and download it locally.

```text
Trigger (trigger)
  ↓
New Tab (new_tab)
  ↓
Wait / Delay (wait)
  ↓
Extract Multiple Elements (extract_multiple)
  ↓
Build Structured Object (build_structured_object)
  ↓
Generate CSV (generate_csv)
  ↓
Download Generated File (download_generated_file)
  ↓
End (end)
```

- **Key Node Configurations**:
  - `new_tab`: `{ "url": "https://example.com/catalog", "active": true }`
  - `wait`: `{ "waitType": "fixed", "duration": 500, "unit": "ms" }`
  - `extract_multiple`: `{ "selector": ".product-title", "mode": "innerText", "trimWhitespace": true, "variableName": "titles" }`
  - `build_structured_object`: `{ "sourceMode": "field_mappings", "fields": [{ "targetPath": "titles", "sourceVariable": "titles" }], "variableName": "catalogBundle" }`
  - `generate_csv`: `{ "sourceVariable": "catalogBundle", "filename": "website-extract.csv", "includeBom": true, "fileVariableName": "csvFile" }`
  - `download_generated_file`: `{ "sourceMode": "generated_file", "fileVariableName": "csvFile", "waitForCompletion": true }`
- **Expected Output**: Downloaded `website-extract.csv` with UTF-8 BOM and normalized text cells.
- **Common Problems**: Missing optional `tabs`/`scripting` permissions on extension load, or stale selector returning `[]` when `wait` duration is too short for JS hydration.

---

## Example 2: Multi-Page Product Collection

### Objective
Detect pagination on a product listing, iterate across pages with `Pagination Loop`, collect repeating cards, merge per-page arrays, deduplicate by URL, sort by price, and download a clean CSV.

```text
Trigger (trigger)
  ↓
New Tab (new_tab)
  ↓
Detect Pagination (detect_pagination)
  ↓
Pagination Loop (pagination_loop) ──body──▶ Extract Repeating Records (extract_repeating_records)
  │
  └─complete─▶ Combine Extracted Results (combine_extracted_results)
                 ↓
               Remove Duplicate Records (remove_duplicate_records)
                 ↓
               Sort Records (sort_records)
                 ↓
               Generate CSV (generate_csv)
                 ↓
               Download Generated File (download_generated_file)
                 ↓
               End (end)
```

- **Key Node Configurations**:
  - `pagination_loop`: `{ "paginationMethod": "next_button", "nextButtonSelector": "a.next", "maxPages": 5, "stopOnRepeatedUrl": true, "pageVariableName": "currentPage" }`
  - `extract_repeating_records`: `{ "containerSelector": ".product-card", "fields": [{ "fieldName": "title", "selector": ".product-title", "extractionType": "text" }, { "fieldName": "price", "selector": ".price", "extractionType": "text" }, { "fieldName": "url", "selector": "a", "extractionType": "link_url" }], "variableName": "pageItems" }`
  - `combine_extracted_results`: `{ "sourceVariables": ["pageResults"], "combineMode": "flatten_pages", "preservePageMetadata": true, "variableName": "allProducts" }`
  - `remove_duplicate_records`: `{ "sourceVariable": "allProducts", "strategy": "url", "urlField": "url", "normalizeUrls": true, "conflictResolution": "keep_first", "variableName": "uniqueProducts" }`
  - `sort_records`: `{ "sourceVariable": "uniqueProducts", "sortRules": [{ "field": "price", "direction": "asc", "type": "number" }], "variableName": "sortedProducts" }`
- **Common Problems**: Connecting `pagination_loop` back-edge on the wrong handle (must use `body` handle inside the loop and `complete` handle to exit), or omitting `stopOnRepeatedUrl` when the last page button remains clickable.

---

## Example 3: CSV Import and Transformation

### Objective
Prompt the user to pick a local `.csv` file, validate headers and size, parse into record objects, clean whitespace/case, filter active rows, map columns, and export clean JSON.

```text
Trigger (trigger)
  ↓
Select File (select_file)
  ↓
Validate File (validate_file)
  ↓
Read CSV File (read_csv_file)
  ↓
Clean Text (clean_text)
  ↓
Filter Records (filter_records)
  ↓
Map Columns (map_columns)
  ↓
Generate JSON (generate_json)
  ↓
Download Generated File (download_generated_file)
  ↓
End (end)
```

- **Sample Input CSV**:
  ```csv
  name,status,price
    alpha gadget ,active,49.5
  beta widget,archived,19.0
   gamma  pro ,active,99.0
  ```
- **Expected Output JSON**:
  ```json
  [
    { "name": "Alpha Gadget", "status": "active", "price": "49.5" },
    { "name": "Gamma Pro", "status": "active", "price": "99.0" }
  ]
  ```
- **Common Problems**: Selecting a `.txt` or oversized file triggers `Validate File` (`failOnInvalid: true`); `FILE_REFERENCE_EXPIRED` occurs if worker restarted between `select_file` and `read_csv_file`.

---

## Example 4: JSON Processing

### Objective
Import a local `.json` catalog, extract nested `catalog.items` via `jsonPath`, loop through items applying a threshold `Condition`, format a text report, and save it locally.

```text
Trigger (trigger)
  ↓
Select File (select_file)
  ↓
Read JSON File (read_json_file)
  ↓
Normalize Data (normalize_data)
  ↓
Loop (for_each: normalizedItems) ──body──▶ Condition ($item.count > 0) ──true──▶ Set Variable / Build Object
  │
  └─complete─▶ Generate Text File (generate_text_file)
                 ↓
               Download Generated File (download_generated_file)
                 ↓
               End (end)
```

- **Key Node Configurations**:
  - `read_json_file`: `{ "sourceVariable": "jsonRef", "jsonPath": "catalog.items", "expectedRootType": "array", "variableName": "itemsList" }`
  - `normalize_data`: `{ "sourceVariable": "itemsList", "targetFields": ["title", "count"], "normalizeStrings": true, "normalizeNumbers": true, "variableName": "normalizedItems" }`
  - `generate_text_file`: `{ "sourceVariable": "normalizedItems", "contentMode": "records", "recordTemplate": "{{sku}}: {{title}} (qty={{count}})", "filename": "inventory-report.txt", "fileVariableName": "txtFile" }`
- **Common Problems**: Incorrect `jsonPath` yielding `JSON_PATH_NOT_FOUND`, or passing a non-array root when `expectedRootType: "array"` is enabled.

---

## Example 5: Download Organization

### Objective
Search tracked QuickFlow download history, organize matching files with categories and tags, compute storage statistics, safely preview/clean expired history metadata (without deleting disk files), and export a JSON audit summary.

```text
Trigger (trigger)
  ↓
Search Downloads (search_downloads)
  ↓
Organize Download Records (organize_download_records)
  ↓
Get Download Statistics (get_download_statistics)
  ↓
Clean Download History (clean_download_history — dryRun / metadata only)
  ↓
Generate JSON (generate_json)
  ↓
Download Generated File (download_generated_file)
  ↓
End (end)
```

- **Key Node Configurations**:
  - `search_downloads`: `{ "category": "Finance", "tags": ["verified"], "variableName": "matchedDownloads", "countVariableName": "matchCount" }`
  - `organize_download_records`: `{ "downloadIdsVariable": "matchedDownloads", "category": "Finance", "addTags": ["audited"], "pinned": false }`
  - `get_download_statistics`: `{ "variableName": "downloadStats" }`
  - `clean_download_history`: `{ "olderThanDays": 30, "keepMostRecent": 10, "includePinned": false, "removeFilesFromDisk": false, "dryRun": false }`
- **Expected Output**: Audit JSON containing `totalDownloads`, `knownTotalBytes`, `unknownSizeCount`, and cleaned history record count, while disk files remain untouched.
