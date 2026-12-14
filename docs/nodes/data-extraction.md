---
title: Data Extraction Nodes (Phase 11)
description: Reference for Extract Text, Extract Multiple Elements, Extract Link, Extract Image URL, Extract Attribute, and Extract Element Information.
---

# Data Extraction Nodes (6 Blocks)

Phase 11 introduces specialized read-only DOM extraction blocks with built-in element waiting (`MutationObserver`), whitespace normalization, relative-to-absolute URL resolution, and capped result bounds.

## CSS Selector Quick Examples

```css
.product-card          /* Card container */
.product-title         /* Product heading text */
.product-price         /* Price label */
a.product-link         /* Anchor link href */
img.product-image      /* Image src or data-src */
```

You can verify any selector against the active browser tab using **Test Selector** inside the Properties Panel before running your workflow.

---

## Extract Text (`extract_text`)

1. **Description**: Waits for and extracts normalized `innerText` or `textContent` from a single matching DOM element.
2. **Purpose**: Captures clean product titles, prices, descriptions, or invisible `textContent` labels.
3. **Inputs**: Handle `input`; active tab DOM.
4. **Configuration Options**:
   - `selector`, `selectorType` (`'css' | 'xpath'`)
   - `mode`: `'innerText' | 'textContent'`
   - `variableName`: Output variable name
   - `trimWhitespace`, `normalizeWhitespace`: Collapse excessive whitespace/newlines
   - `waitForElement`, `timeoutMs`, `required`: Wait up to `timeoutMs`; fail cleanly if `required: true` and missing
5. **Outputs**: Handle `output`; string written to `$variableName`.
6. **Example Usage**: `{ "selector": ".product-title", "mode": "innerText", "variableName": "title", "trimWhitespace": true, "normalizeWhitespace": true, "required": true }`
7. **Workflow Example**: `Navigate → Extract Text (.product-title) → Generate JSON`
8. **Common Errors**: `ELEMENT_NOT_FOUND` (when `required: true`), `INVALID_SELECTOR`, `TIMEOUT`.
9. **Limitations**: Extracts only the first matching node; use `extract_multiple` for arrays.

---

## Extract Multiple Elements (`extract_multiple`)

1. **Description**: Extracts text values across all matching DOM elements in document order (capped at `500` items).
2. **Purpose**: Collects lists of titles, breadcrumbs, bullet points, or prices without writing loops.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `mode`, `maxElements` (max `500`), `variableName`, `trimWhitespace`, `normalizeWhitespace`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`; `string[]` saved to `$variableName`.
6. **Example Usage**: `{ "selector": ".product-price", "maxElements": 100, "variableName": "prices", "normalizeWhitespace": true }`
7. **Workflow Example**: `New Tab → Extract Multiple Elements (.product-title) → Clean Text`
8. **Common Errors**: Empty array when selector matches nothing (`required: false`) or `ELEMENT_NOT_FOUND` (`required: true`).
9. **Limitations**: Capped at `500` elements per call; for large paginated listings use Phase 13 `extract_repeating_records` + `extract_across_pages`.

---

## Extract Link (`extract_link`)

1. **Description**: Extracts anchor text, raw `href`, and resolved absolute `url` without navigating.
2. **Purpose**: Collects valid `http://` / `https://` destinations from `<a>` tags cleanly while blocking dangerous schemes.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `includeText`, `includeUrl`, `includeHref`, `trimWhitespace`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`; object `{ text?, url?, href? }`.
6. **Example Usage**: `{ "selector": "a.product-link", "includeText": true, "includeUrl": true, "includeHref": false, "variableName": "linkInfo" }`
7. **Workflow Example**: `Extract Link → Navigate ({{linkInfo.url}})`
8. **Common Errors**: `INVALID_URL` if link uses `javascript:` or `vbscript:`.
9. **Limitations**: Extracts the first matched anchor; use `extract_repeating_records` for lists of links.

---

## Extract Image URL (`extract_image_url`)

1. **Description**: Extracts resolved `src`, optional lazy-load fallback (`data-src`, `data-lazy-src`), `alt`, and `title` from `<img>` elements.
2. **Purpose**: Gathers downloadable image URLs and descriptive metadata for catalogs.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `includeSrc`, `includeRawSrc`, `includeAlt`, `includeTitle`, `lazyAttribute`, `multiple`, `maxElements`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`; single image object or array when `multiple: true`.
6. **Example Usage**: `{ "selector": "img.product-image", "lazyAttribute": "data-src", "includeSrc": true, "includeAlt": true, "multiple": true, "maxElements": 50, "variableName": "productImages" }`
7. **Workflow Example**: `Extract Image URL (multiple) → Download Multiple Files`
8. **Common Errors**: Missing lazy attributes fall back cleanly or return null when absent; unsafe `data:` / `javascript:` schemes filtered.
9. **Limitations**: Inspects `<img>` attributes (`src` / `lazyAttribute`) rather than CSS `background-image`.

---

## Extract Attribute (`extract_attribute`)

1. **Description**: Reads a single attribute (`data-sku`, `aria-label`, `datetime`, etc.) from one or multiple matching elements.
2. **Purpose**: Captures structured machine-readable values stored in HTML data attributes.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `attributeName`, `variableName`, `multiple`, `maxElements`, `trimWhitespace`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`; string or `string[]` when `multiple: true`.
6. **Example Usage**: `{ "selector": ".product-card", "attributeName": "data-sku", "multiple": true, "maxElements": 200, "variableName": "skuList" }`
7. **Workflow Example**: `Extract Attribute (data-sku) → Build Structured Object`
8. **Common Errors**: `ELEMENT_NOT_FOUND` when `required: true`, blocked if targeting password field values.
9. **Limitations**: Maximum `500` items when `multiple: true`.

---

## Extract Element Information (`extract_element_info`)

1. **Description**: Captures rich diagnostic metadata of a DOM element (tag name, normalized text, ID, class list, selected attributes, and current page URL).
2. **Purpose**: Inspects element identity or gathers combined attributes/text in one step.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `includeTagName`, `includeText`, `includeId`, `includeClasses`, `includeAttributes`, `attributeNames`, `includeUrl`, `trimWhitespace`, `waitForElement`, `timeoutMs`, `required`.
5. **Outputs**: Handle `output`; structured metadata object `{ tagName, text, id, classes, attributes, url }`.
6. **Example Usage**: `{ "selector": "#main-offer", "includeTagName": true, "includeText": true, "includeAttributes": true, "attributeNames": ["data-id", "data-tier"], "variableName": "offerInfo" }`
7. **Workflow Example**: `Extract Element Information → Build Structured Object → Generate JSON`
8. **Common Errors**: `ELEMENT_NOT_FOUND`, `INVALID_SELECTOR`.
9. **Limitations**: Large attribute maps can be bounded via `attributeNames` whitelist to keep snapshots compact.
