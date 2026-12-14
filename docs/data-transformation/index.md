---
title: Data Transformation & Export
description: Clean text, remove empties, filter, sort, project/rename fields, merge, group, aggregate, format numbers & dates, run safe regexes, and generate CSV/JSON/TXT payloads.
---

# Data Transformation & Local Export Guide

QuickFlow's Phase 14 transformation engine (`src/core/transformation/`) processes extracted arrays and objects cleanly in local memory—**never mutating upstream source variables** and bounding transformations safely at `25,000` records.

---

## Before & After Examples

### 1. Text Cleaning (`clean_text`) & Empty Removal (`remove_empty_values`, `remove_empty_records`)

**Input (`rawProducts`):**
```json
[
  { "title": "  <b>Solar</b>   Charger\n ", "price": 49.5, "stock": 0, "notes": "" },
  { "title": "", "price": null, "stock": null }
]
```

After running **Clean Text** (`stripHtmlTags`, `collapseSpaces`, `trimWhitespace`), **Remove Empty Values** (`preserveZero: true`, `preserveFalse: true`), and **Remove Empty Records** (`requiredFields: ["title"]`):
```json
[
  { "title": "Solar Charger", "price": 49.5, "stock": 0 }
]
```
Notice `stock: 0` is preserved cleanly by `preserveZero: true`!

---

### 2. Filtering (`filter_records`) & Multi-Field Sorting (`sort_records`)

Filter active products above `$25` using `AND` / `OR` rule groups (`equals`, `greater_than`, `contains`, `matches_regex`, `is_not_empty`), then sort by `price` descending and `title` ascending stably without mutating the source array.

---

### 3. Selecting, Renaming & Mapping Columns (`select_fields`, `rename_fields`, `map_columns`)

- **Select Fields**: Extract nested paths like `pricing.amount` with flat output keys (`amount`).
- **Rename Fields**: Map keys with explicit conflict behavior (`error`, `skip`, `overwrite`).
- **Map Columns**: Visually reorder columns in the Properties Panel, fill missing defaults, and run inline transforms (`trim`, `to_number`, `resolve_url`).

---

### 4. Merging, Grouping & Aggregation (`merge_objects`, `group_records`, `aggregate_data`)

Given grouped category buckets or raw product rows, **Aggregate Data** computes metrics globally or per `groupByField`:
- `count`, `unique_count`, `sum`, `average`, `minimum`, `maximum`, `median`.

---

### 5. Formatting Numbers & Explicit Dates (`format_numbers`, `format_dates`)

- **Format Numbers**: Format `1499.5` as `"$1,499.50"` (`USD`), `"1,499.5"` (`decimal`), or `"45.0%"` (`percent`).
- **Format Dates**: Requires an explicit `inputFormat` (such as `YYYY-MM-DD`, `MM/DD/YYYY`, `DD/MM/YYYY`, or `ISO`) and rejects impossible calendar dates like `2025-02-30` cleanly instead of guessing ambiguous formats.

---

### 6. ReDoS-Safe Regex & Type Conversion (`replace_text`, `extract_text_patterns`, `convert_data_types`)

- Extract emails, URLs, numbers, or named regex groups safely.
- `validateSafeRegex()` rejects catastrophic backtracking patterns (nested quantifiers and excessive backreferences) before execution.
- `convert_data_types` parses explicit numeric strings (`"49.90"` → `49.9`) or booleans (`"true"` → `true`) cleanly.

---

## CSV and JSON Export Generation

### CSV Generation (`generate_csv`)

QuickFlow follows **RFC-4180 CSV** rules deterministically:

- **Escaping**: Cells containing delimiters, quotes (`"`), or newlines wrap automatically in quotes with doubled inner quotes (`""`).
- **Custom Delimiters**: Supports comma (`,`), semicolon (`;`), tab (`\t`), or custom single-character delimiters.
- **Headers & Flattening**: Derives consistent ordered headers or uses explicit `columns`, flattens nested objects (`pricing.amount`), and serializes arrays cleanly (`join` or JSON).
- **Unicode & Excel Compatibility**: Enable `includeBom: true` to prepend UTF-8 BOM (`\uFEFF`) so Microsoft Excel opens accented and non-Latin characters cleanly.

### JSON & Text Generation (`generate_json`, `generate_text_file`)

- **Generate JSON**: Supports compact (`prettyPrint: false`) or indented JSON (`indentSpaces: 2`), optional `includeFields`/`excludeFields` filtering, and optional object wrapping (`rootKey: "items"`).
- **Generate Text File**: Builds UTF-8 reports from templates (`headerText`, `recordTemplate: "{{sku}}: {{title}} ($ {{price}})"`, `footerText`).

All three generators output compact summary metadata to `$variableName` and full `GeneratedFileData` payloads to `$fileVariableName`—ready to preview inline or pass to [Download Generated File](/nodes/file-operations#download-generated-file-download-generated-file).
