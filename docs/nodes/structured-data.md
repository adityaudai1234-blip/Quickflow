---
title: Structured Data Nodes (Phase 12)
description: Reference for HTML Table extraction, JSON-LD, Microdata, Open Graph, Meta Tags, Repeating Records, and Build Structured Object.
---

# Structured Data Nodes (9 Blocks)

Phase 12 extracts tabular data, embedded schema metadata, and multi-field repeating item cards directly into clean typed objects and arrays. Every extraction node supports **Preview Extraction** (read-only live tab scan) inside the editor.

---

## Extract HTML Table (`extract_html_table`)

1. **Description**: Parses `<table>` headers (`<thead>` / first row), `<tbody>` rows, and optional `<tfoot>`, expanding `colspan`/`rowspan` cells cleanly while isolating nested tables.
2. **Purpose**: Converts complex web tables directly into structured row objects or 2D arrays.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `hasHeaders`, `headerRowIndex`, `includeFooter`, `outputFormat` (`'objects' | 'arrays' | 'full'`), `maxRows`, `trimWhitespace`, `normalizeWhitespace`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`; writes array of keyed row objects (or table structure) to `$variableName`.
6. **Example Usage**: `{ "selector": "table.pricing", "hasHeaders": true, "outputFormat": "objects", "maxRows": 500, "variableName": "pricingTable" }`
7. **Workflow Example**: `Extract HTML Table → Filter Records → Generate CSV`
8. **Common Errors**: `ELEMENT_NOT_FOUND`, target matched non-`<table>` container, or `INVALID_SELECTOR`.
9. **Limitations**: Duplicate headers are automatically disambiguated (`Price`, `Price_2`); empty headers fall back cleanly (`Column_1`).

---

## Extract Table Rows (`extract_table_rows`)

1. **Description**: Extracts a bounded slice (`startRow`, `maxRows`) of body rows from an HTML table.
2. **Purpose**: Targets specific row ranges on large tables without loading unnecessary rows.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `hasHeaders`, `headerRowIndex`, `startRow`, `maxRows`, `rowFormat` (`'object' | 'array'`), `trimWhitespace`, `normalizeWhitespace`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`; array of sliced rows.
6. **Example Usage**: `{ "selector": "#ledger", "startRow": 0, "maxRows": 50, "rowFormat": "object", "variableName": "topRows" }`
7. **Workflow Example**: `Extract Table Rows → Sort Records → Generate JSON`
8. **Common Errors**: `ELEMENT_NOT_FOUND` if table selector fails.
9. **Limitations**: Operates on rendered DOM rows only (combine with Phase 13 pagination for multi-page server tables).

---

## Extract Table Columns (`extract_table_columns`)

1. **Description**: Extracts targeted table columns by header label or 0-based index into a column dictionary or flat array.
2. **Purpose**: Pulls just `SKU` or `Price` columns from wide tables cleanly.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `columnNames`, `hasHeaders`, `headerRowIndex`, `maxRows`, `outputMode` (`'column_map' | 'single_array'`), `trimWhitespace`, `normalizeWhitespace`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "selector": "table.inventory", "columnNames": ["SKU", "Stock"], "outputMode": "column_map", "variableName": "stockCols" }`
7. **Workflow Example**: `Extract Table Columns → Download Multiple Files`
8. **Common Errors**: Requested header name missing (returns empty column array unless `required: true`).
9. **Limitations**: `single_array` mode flattens values across matching columns; use `column_map` when keeping multiple columns distinct.

---

## Extract JSON-LD (`extract_json_ld`)

1. **Description**: Safely parses `<script type="application/ld+json">` blocks using `JSON.parse()`, supporting `@graph`, `@type` filtering, and dot/bracket `jsonPath`.
2. **Purpose**: Reads structured `Product`, `Article`, `Event`, or `Organization` schema directly without brittle CSS selectors.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `variableName`, `schemaType`, `index`, `extractAll`, `jsonPath`, `selectedFields`, `flattenGraph`, `maxOutputBytes`, `required`.
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "schemaType": "Product", "flattenGraph": true, "jsonPath": "offers.price", "variableName": "ldPrice" }`
7. **Workflow Example**: `Navigate → Extract JSON-LD (Product) → Build Structured Object`
8. **Common Errors**: Invalid JSON in page `<script>` is skipped safely; prototype keys (`__proto__`, `constructor`, `prototype`) are stripped.
9. **Limitations**: Clamped at `maxOutputBytes` (default 256 KB, max 512 KB) and max object depth 32.

---

## Extract Microdata (`extract_microdata`)

1. **Description**: Extracts HTML5 Microdata (`itemscope`, `itemtype`, `itemprop`) trees without leaking child nested properties into parent nodes.
2. **Purpose**: Captures Schema.org attributes embedded directly on DOM tags.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `variableName`, `itemTypeFilter`, `rootSelector`, `multiple`, `maxItems`, `includeAttributes`, `trimWhitespace`, `required`.
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "itemTypeFilter": "Product", "multiple": true, "maxItems": 100, "variableName": "microdataProducts" }`
7. **Workflow Example**: `Extract Microdata → Normalize Data → Generate JSON`
8. **Common Errors**: Missing microdata returns empty array (or fails if `required: true`).
9. **Limitations**: Pages using purely JSON-LD instead of `itemprop` attributes return empty results; check **Preview Extraction** first.

---

## Extract Open Graph Metadata (`extract_open_graph`)

1. **Description**: Normalizes `<meta property="og:*">` tags, resolving relative image/canonical URLs and preserving repeated tags as arrays.
2. **Purpose**: Captures page title, social preview image, description, and canonical URL cleanly.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `variableName`, `properties`, `resolveUrls`, `stripPrefix`, `required`.
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "properties": ["og:title", "og:image", "og:url"], "resolveUrls": true, "stripPrefix": true, "variableName": "ogMeta" }`
7. **Workflow Example**: `Navigate → Extract Open Graph Metadata → Build Structured Object`
8. **Common Errors**: None if `required: false`.
9. **Limitations**: Reads `<head>` meta tags present in DOM; SPA pages must update meta tags before execution.

---

## Extract Meta Tags (`extract_meta_tags`)

1. **Description**: Reads `<meta>` elements filtered by `name`, `property`, or `http-equiv`.
2. **Purpose**: Collects SEO descriptions, keywords, viewport, robots, and custom application meta fields.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `variableName`, `filterNames`, `includeStandard`, `includeProperty`, `includeHttpEquiv`, `preserveMultiple`, `required`.
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "filterNames": ["description", "author"], "includeStandard": true, "variableName": "pageMeta" }`
7. **Workflow Example**: `Extract Meta Tags → Generate JSON`
8. **Common Errors**: Missing required tag when `required: true`.
9. **Limitations**: Excludes empty meta attributes cleanly.

---

## Extract Repeating Records (`extract_repeating_records`)

1. **Description**: Iterates matching repeating card/list containers and extracts multiple relative sub-selectors per item into structured objects.
2. **Purpose**: Extracts complete product catalogs, search results, reviews, or job listings in a single pass.
3. **Inputs**: Handle `input`.
4. **Configuration Options**:
   - `containerSelector`, `containerSelectorType`
   - `fields`: Array of `{ fieldName, selector, selectorType, extractionType, attributeName, trimWhitespace, normalizeWhitespace }`
   - `maxRecords`, `skipEmptyRecords`, `waitForElement`, `timeoutMs`, `required`
   - `variableName`
5. **Outputs**: Handle `output`; `Array<Record<string, unknown>>`.
6. **Example Usage**:
   ```json
   {
     "containerSelector": ".product-card",
     "variableName": "products",
     "maxRecords": 200,
     "skipEmptyRecords": true,
     "fields": [
       { "fieldName": "title", "selector": ".product-title", "extractionType": "text" },
       { "fieldName": "price", "selector": ".product-price", "extractionType": "text" },
       { "fieldName": "url", "selector": "a.product-link", "extractionType": "link_url" },
       { "fieldName": "image", "selector": "img.product-image", "extractionType": "image_url" }
     ]
   }
   ```
7. **Workflow Example**: `Pagination Loop [body] → Extract Repeating Records`
8. **Common Errors**: Wrong relative selector inside container (test with **Preview Extraction**).
9. **Limitations**: Bounded by `maxRecords` (clamped safely to memory limits).

---

## Build Structured Object (`build_structured_object`)

1. **Description**: Composes nested JSON objects cleanly from existing workflow variables via explicit field mappings or a safe JSON template.
2. **Purpose**: Combines results from multiple extraction blocks (e.g., Open Graph + Product fields + timestamp) into one unified record.
3. **Inputs**: Handle `input`; reads variables referenced in `fields` or `jsonTemplate`.
4. **Configuration Options**: `variableName`, `sourceMode` (`'field_mappings' | 'json_template'`), `fields`, `jsonTemplate`, `ignoreEmptyFields`, `maxDepth`.
5. **Outputs**: Handle `output`; composed object written to `$variableName`.
6. **Example Usage**: `{ "sourceMode": "field_mappings", "fields": [{ "targetPath": "meta.title", "sourceVariable": "ogTitle" }, { "targetPath": "items", "sourceVariable": "products" }], "variableName": "bundle" }`
7. **Workflow Example**: `Extract Text + Extract Open Graph → Build Structured Object → Generate JSON`
8. **Common Errors**: Prototype keys (`__proto__`) blocked; invalid `jsonTemplate`.
9. **Limitations**: Nesting depth clamped by `maxDepth` (default max 32).
