---
title: Advanced Data Extraction
description: Practical tutorials for extracting product info, multiple elements, HTML tables, JSON-LD/Microdata/Open Graph, multi-page pagination, and deduplication.
---

# Advanced Data Extraction Guides

QuickFlow combines **Phase 11 DOM Extraction**, **Phase 12 Structured Data**, and **Phase 13 Pagination & Deduplication** so you can scrape rich datasets visually without writing JavaScript.

![QuickFlow Phases 11-17 Data Extraction, Transformation, Download and File Reading Pipeline](/diagrams/quickflow-data-pipeline.svg)

---

## Extracting Product Information

Typical e-commerce or catalog cards share a repeating container selector (`.product-card`) with child fields inside each card.

Use **Extract Repeating Records (`extract_repeating_records`)** to keep fields paired per card instead of aligning separate arrays by guesswork:

```json
{
  "containerSelector": ".product-card",
  "variableName": "catalogItems",
  "maxRecords": 250,
  "skipEmptyRecords": true,
  "fields": [
    { "fieldName": "name", "selector": ".product-title", "extractionType": "text", "trimWhitespace": true },
    { "fieldName": "price", "selector": ".product-price", "extractionType": "text", "trimWhitespace": true },
    { "fieldName": "productUrl", "selector": "a.product-link", "extractionType": "link_url" },
    { "fieldName": "imageUrl", "selector": "img.product-image", "extractionType": "image_url", "lazyAttribute": "data-src" },
    { "fieldName": "sku", "selector": ".sku-badge", "extractionType": "attribute", "attributeName": "data-sku" }
  ]
}
```

- **Relative URLs Resolved**: `link_url` and `image_url` automatically resolve relative `/products/123` URLs against the active page origin while filtering unsafe `javascript:` / `vbscript:` schemes.
- **Missing Field Handling**: If one card is missing an optional badge, that field safely yields `null` / `""` without shifting subsequent cards.

---

## Extracting Multiple Elements (`querySelector` vs `querySelectorAll`)

| Mode | Browser API Semantics | QuickFlow Block |
| :--- | :--- | :--- |
| First match only | `document.querySelector(selector)` | `extract_text`, `extract_link`, `extract_attribute` (`multiple: false`) |
| Ordered collection | `document.querySelectorAll(selector)` | `extract_multiple`, `extract_image_url` (`multiple: true`), `extract_attribute` (`multiple: true`) |

- **Missing Elements**: Set `required: false` to get empty arrays (`[]`) instead of failing when optional sections are absent.
- **Result Caps**: `extract_multiple` enforces `maxElements <= 500`; `extract_repeating_records` supports up to configured `maxRecords`.
- **Text Normalization**: Enable both `trimWhitespace: true` and `normalizeWhitespace: true` to collapse multi-line HTML indentation into crisp single spaces.

---

## Extracting HTML Tables (`extract_html_table`)

QuickFlow's table extraction engine handles real-world irregular HTML tables cleanly:

- **Header Extraction**: Reads `<thead>` rows (or configurable `headerRowIndex` inside `<tbody>`).
- **Duplicate Headers**: Automatically appends suffixes (`Price`, `Price_2`, `Price_3`) instead of overwriting earlier columns.
- **Empty Headers / Empty Cells**: Blank `<th>` headers normalize to `Column_1`, `Column_2`; empty `<td>` cells preserve column alignment.
- **`rowspan` & `colspan` Expansion**: Merged header and body cells expand into the grid cleanly so every row object stays rectangular.
- **Nested Table Isolation**: Child `<table>` elements nested inside a cell do not leak their `<tr>`/`<td>` nodes into the outer parent table's row list.
- **Targeted Slicing**: Use `extract_table_rows` (`startRow`, `maxRows`) or `extract_table_columns` (`columnNames: ["Name", "Total"]`) when only part of a large table is needed.

---

## Extracting Structured Metadata

Many sites embed clean machine-readable schemas directly in HTML:

| Format | QuickFlow Block | What It Captures |
| :--- | :--- | :--- |
| **JSON-LD** | `extract_json_ld` | `<script type="application/ld+json">`, `@graph` flattening, `@type` filtering (`Product`, `Article`), dot/bracket `jsonPath`. |
| **Microdata** | `extract_microdata` | `itemscope` / `itemtype` / `itemprop` nested trees without child leakage. |
| **Open Graph** | `extract_open_graph` | `<meta property="og:*">` normalized keys with absolute image/URL resolution. |
| **Meta Tags** | `extract_meta_tags` | Standard `name`, `property`, and `http-equiv` tags filtered cleanly. |

All structured extractors enforce prototype-pollution guards (`__proto__`, `constructor`, `prototype` stripped) and output size limits (`maxOutputBytes`).

---

## Multi-Page Pagination & Duplicate Removal

```mermaid
flowchart LR
    Open["Navigate Listing"] --> Detect["Detect Pagination"]
    Detect --> Loop["Pagination Loop<br/>(next_button / url_pattern / infinite_scroll)"]
    Loop -->|body| Extract["Extract Repeating Records"]
    Extract --> Loop
    Loop -->|complete| Combine["Combine Extracted Results"]
    Combine --> Dedupe["Remove Duplicate Records<br/>(url / id / fields / exact)"]
```

### Pagination Strategies
1. **Next Button (`next_button`)**: Clicks `.next a` / button and waits via `MutationObserver` for DOM/URL updates.
2. **Next URL (`next_url`)**: Extracts `<link rel="next">` or link `href` and navigates directly.
3. **URL Pattern (`url_pattern`)**: Substitutes `{{pageNumber}}` directly across pages (`?page=1`, `?page=2`).
4. **Infinite Scroll (`infinite_scroll`)**: Scrolls viewport bottom, fixed `scrollDistancePx`, or a scrollable container (`scrollContainerSelector`) and stops when `stopOnNoNewContent` triggers.

### Duplicate Removal (`remove_duplicate_records`)

| Strategy | Best For | Conflict Resolution Options |
| :--- | :--- | :--- |
| `exact` | Identical primitive values or identical objects | `keep_first`, `keep_last` |
| `id` | Catalog rows sharing a `sku` or `id` field | `keep_first`, `keep_last`, `most_complete` |
| `url` / normalized URL | Product URLs differing only by trailing slash or tracking params | `keep_first`, `keep_last`, `most_complete` |
| `fields` (composite key) | Records unique by `(title + vendor)` | `keep_first`, `keep_last`, `most_complete` |
