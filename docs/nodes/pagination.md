---
title: Pagination Nodes (Phase 13)
description: Reference for Pagination Loop, Click Next Page, Navigate to Next Page, Wait for Page Change, Detect Pagination, Extract Across Pages, Combine Extracted Results, and Remove Duplicate Records.
---

# Pagination Nodes (8 Blocks)

Phase 13 automates multi-page scraping across **next buttons**, **next URLs (`rel="next"`)**, **`{{pageNumber}}` URL patterns**, and **infinite scrolling** with hard bounds, duplicate guards, and safe MV3 checkpointing.

---

## Pagination Loop (`pagination_loop`)

1. **Description**: Executes a `body` subgraph across pages using next buttons, next-page hrefs, URL patterns, or infinite scrolling before transitioning cleanly to `complete`.
2. **Purpose**: Visual loop container when each page requires multiple custom nodes (`Extract` + `Wait` + `Condition`).
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `paginationMethod` (`'next_button' | 'next_url' | 'url_pattern' | 'infinite_scroll'`), `nextButtonSelector`, `selectorType`, `nextUrlSelector`, `urlPattern`, `startPage`, `maxPages`, `delayBetweenPagesMs`, `waitForChangeCondition`, `waitForChangeSelector`, `waitForChangeTimeoutMs`, `maxDurationMs`, `maxRetries`, `stopOnNoNewContent`, `stopOnRepeatedUrl`, `stopOnSelector`, `scrollMode`, `scrollDistancePx`, `scrollContainerSelector`, `itemsSelector`, `pageVariableName`, `indexVariableName`, `outputVariableName`.
5. **Outputs**: Handles `body` (runs inside each page) and `complete` (runs after last page or stop guard).
6. **Example Usage**: `{ "paginationMethod": "next_button", "nextButtonSelector": "a.next", "maxPages": 10, "stopOnRepeatedUrl": true, "pageVariableName": "currentPage" }`
7. **Workflow Example**: `Trigger → Navigate → Pagination Loop ─body→ Extract Repeating Records → Pagination Loop ─complete→ Combine Extracted Results`
8. **Common Errors**: Missing `nextButtonSelector` when mode is `next_button`; `LOOP_LIMIT_EXCEEDED` if `maxPages` invalid; `AMBIGUOUS_RECOVERY_STATE` if MV3 worker restarts mid-`navigating_next`.
9. **Limitations**: `maxPages` is capped at `1000` (default UI limit `200`). Never auto-replays next-page clicks after a worker crash (`RetrySafetyManager`).

---

## Click Next Page (`click_next_page`)

1. **Description**: Clicks a next-page or load-more button with disabled/missing guards, duplicate-click prevention, and optional change waiting.
2. **Purpose**: Manual single-step pagination transitions inside custom `Loop` or conditional flows.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `textMatch`, `waitBeforeClickMs`, `waitForChange`, `waitCondition`, `waitSelector`, `timeoutMs`, `failIfMissing`, `failIfDisabled`, `preventDuplicateClick`, `variableName`.
5. **Outputs**: Handle `output`; writes `{ clicked, disabled, missing, previousUrl, currentUrl }` to `$variableName`.
6. **Example Usage**: `{ "selector": "button[aria-label='Next']", "failIfDisabled": false, "waitForChange": true, "variableName": "nextClick" }`
7. **Workflow Example**: `Extract → Click Next Page → Wait for Page Change`
8. **Common Errors**: `ELEMENT_NOT_FOUND` (`failIfMissing: true`), disabled button stop.
9. **Limitations**: Requires page content script access on active tab.

---

## Navigate to Next Page (`navigate_next_page`)

1. **Description**: Resolves the next URL via `auto_detect` (`rel="next"`), `selector_href`, or `url_pattern` (`{{pageNumber}}`) and navigates safely.
2. **Purpose**: Fast direct URL transitions without simulating mouse clicks.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `sourceMode` (`'auto_detect' | 'selector_href' | 'url_pattern'`), `selector`, `selectorType`, `urlPattern`, `pageNumber`, `waitForLoad`, `timeoutMs`, `stopOnRepeatedUrl`, `failIfMissing`, `variableName`.
5. **Outputs**: Handle `output`; sets `$variableName`.
6. **Example Usage**: `{ "sourceMode": "url_pattern", "urlPattern": "https://example.com/list?page={{currentPage}}", "pageNumber": "{{nextPage}}", "stopOnRepeatedUrl": true }`
7. **Workflow Example**: `Loop (count: 5) → Navigate to Next Page → Extract HTML Table`
8. **Common Errors**: `INVALID_URL` if resolved `href` uses `javascript:` or non-http scheme.
9. **Limitations**: Blocks `javascript:`, `data:`, `vbscript:`, and `file:` schemes.

---

## Wait for Page Change (`wait_for_page_change`)

1. **Description**: Waits via `MutationObserver` + polling for URL updates, title changes, DOM content mutations, or target selector states.
2. **Purpose**: Prevents reading stale page 1 content right after clicking Next on React/Vue SPAs.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `condition` (`'dom_content_changed' | 'url_changed' | 'title_changed' | 'selector_appeared' | 'selector_disappeared'`), `selector`, `selectorType`, `previousValue`, `timeoutMs`, `pollIntervalMs`, `variableName`.
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "condition": "dom_content_changed", "timeoutMs": 10000, "pollIntervalMs": 200, "variableName": "pageChange" }`
7. **Workflow Example**: `Click Next Page → Wait for Page Change → Extract Text`
8. **Common Errors**: `TIMEOUT` if page content does not mutate before `timeoutMs`.
9. **Limitations**: Relies on DOM changes or URL mutations; static non-mutating clicks time out safely.

---

## Detect Pagination (`detect_pagination`)

1. **Description**: Non-destructively inspects the active page for `rel="next"`, next buttons, numbered pagination links, and disabled controls.
2. **Purpose**: Probes pagination patterns safely (both mid-workflow and via **Detect Pagination** button in editor) without clicking anything.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `nextSelectorHint`, `containerSelectorHint`, `variableName`, `required`.
5. **Outputs**: Handle `output`; metadata object `{ hasPagination, hasNextButton, nextButtonSelector, nextUrl, currentPage, isNextDisabled }`.
6. **Example Usage**: `{ "variableName": "paginationInfo", "required": false }`
7. **Workflow Example**: `Open Website → Detect Pagination → Condition ($paginationInfo.hasPagination)`
8. **Common Errors**: Fails only if `required: true` and no pagination signals exist.
9. **Limitations**: Heuristic DOM detection; custom icon-only buttons may require supplying `nextSelectorHint`.

---

## Extract Across Pages (`extract_across_pages`)

1. **Description**: All-in-one bounded multi-page extractor supporting repeating cards, HTML tables, JSON-LD, Microdata, or multiple elements across `next_button`, `next_url`, `url_pattern`, and `infinite_scroll`.
2. **Purpose**: Simplifies standard multi-page scraping into a single node without manually wiring loop edges.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `extractionTarget`, `paginationMethod`, `containerSelector`, `selectorType`, `fields`, `hasHeaders`, `schemaType`, `extractMode`, `nextButtonSelector`, `nextUrlSelector`, `urlPattern`, `startPage`, `scrollMode`, `scrollDistancePx`, `scrollContainerSelector`, `itemsSelector`, `maxPages`, `maxRecords`, `maxDurationMs`, `delayBetweenPagesMs`, `timeoutMs`, `waitCondition`, `waitSelector`, `stopOnNoNewContent`, `stopOnRepeatedUrl`, `stopOnSelector`, `includePageMetadata`, `outputMode` (`'combined' | 'grouped_by_page'`), `deduplicate`, `dedupeStrategy`, `dedupeFields`, `conflictResolution`, `variableName`, `pageResultsVariableName`.
5. **Outputs**: Handle `output`; writes flattened or per-page records to `$variableName` (and `$pageResultsVariableName`).
6. **Example Usage**: `{ "extractionTarget": "repeating_records", "paginationMethod": "next_button", "containerSelector": ".product-card", "nextButtonSelector": "a.next", "maxPages": 5, "maxRecords": 500, "deduplicate": true, "variableName": "allProducts" }`
7. **Workflow Example**: `Trigger → Navigate → Extract Across Pages → Sort Records → Generate CSV`
8. **Common Errors**: `MAX_RECORDS_REACHED` truncation warning, `NAVIGATION_TIMEOUT`.
9. **Limitations**: Hard caps at `1000` pages / `10,000` records per run.

---

## Combine Extracted Results (`combine_extracted_results`)

1. **Description**: Merges multiple variable arrays, flattens grouped per-page results (preserving `pageNumber` & `sourceUrl`), or joins records by matching key.
2. **Purpose**: Unifies multi-source or grouped `Pagination Loop` batches into a single clean dataset.
3. **Inputs**: Handle `input`; reads `sourceVariables`.
4. **Configuration Options**: `sourceVariables`, `combineMode`, `mergeKey`, `preservePageMetadata`, `deduplicate`, `dedupeStrategy`, `dedupeFields`, `conflictResolution`, `variableName`.
5. **Outputs**: Handle `output`; unified array written to `$variableName`.
6. **Example Usage**: `{ "sourceVariables": ["pageResults"], "combineMode": "flatten_pages", "preservePageMetadata": true, "variableName": "combinedItems" }`
7. **Workflow Example**: `Pagination Loop [complete] → Combine Extracted Results → Remove Duplicate Records`
8. **Common Errors**: Empty output if source variables are unset or non-arrays.
9. **Limitations**: Prototype keys (`__proto__`, `constructor`, `prototype`) are ignored when merging objects.

---

## Remove Duplicate Records (`remove_duplicate_records`)

1. **Description**: Deduplicates an array using `exact`, `id`, `normalized_url`, `fields`, or composite key matching with `keep_first`, `keep_last`, or `most_complete` resolution.
2. **Purpose**: Eliminates overlapping items caused by dynamic sorting or sticky featured cards across pages.
3. **Inputs**: Handle `input`; reads `$sourceVariable`.
4. **Configuration Options**: `sourceVariable`, `strategy`, `keyFields`, `idField`, `urlField`, `caseSensitive`, `trimWhitespace`, `normalizeUrls`, `ignoreEmptyKeys`, `conflictResolution`, `variableName`.
5. **Outputs**: Handle `output`; deduplicated array written to `$variableName`.
6. **Example Usage**: `{ "sourceVariable": "combinedItems", "strategy": "url", "urlField": "url", "normalizeUrls": true, "conflictResolution": "keep_first", "variableName": "uniqueItems" }`
7. **Workflow Example**: `Combine Extracted Results → Remove Duplicate Records → Generate CSV`
8. **Common Errors**: Non-array input throws `INVALID_INPUT`.
9. **Limitations**: Preserves original relative order of kept records.
