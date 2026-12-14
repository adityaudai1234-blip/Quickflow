---
title: Browser Automation Nodes
description: Reference for New Tab, Navigate to URL, Click Element, Type Text, Get Text, Get Attribute, Get Input Value, and Get Element Count.
---

# Browser Automation Nodes (8 Blocks)

Browser automation blocks interact directly with Chrome/Firefox tabs (`IBrowserTabs`), inject isolated content scripts when needed (`IBrowserScripting`), and perform DOM interactions.

---

## New Tab (`new_tab`)

1. **Description**: Opens a new browser tab at a specified static or `{{var}}`-interpolated URL.
2. **Purpose**: Starts multi-tab automation workflows without overwriting the user's current page unless desired.
3. **Inputs**: Handle `input`; supports `{{variable}}` in `url`.
4. **Configuration Options**:
   - `url`: Target `http://` or `https://` URL (or empty for blank tab)
   - `destinationMode`: `'url' | 'blank'`
   - `active`: Boolean (`true` focuses the new tab)
   - `inBackground`: Boolean (`true` opens tab without stealing focus)
5. **Outputs**: Handle `output`; binds new tab as active automation target.
6. **Example Usage**: `{ "url": "https://example.com/catalog", "destinationMode": "url", "active": true, "inBackground": false }`
7. **Workflow Example**: `Trigger → New Tab → Wait → Extract HTML Table`
8. **Common Errors**: `INVALID_URL` (`javascript:`, `data:`, `file:`, `vbscript:` blocked), `PERMISSION_DENIED` if optional `tabs` permission is missing.
9. **Limitations**: Cannot open or script restricted browser internal pages (`chrome://`, `about:`, `chrome-extension://`, `moz-extension://`).

---

## Navigate to URL (`navigate`)

1. **Description**: Navigates the active or target tab to a URL and waits for page load completion.
2. **Purpose**: Moves an existing automated tab to a detail page, search URL, or computed destination.
3. **Inputs**: Handle `input`; supports `{{variable}}` in `url`.
4. **Configuration Options**:
   - `url`: Destination `http://` or `https://` URL
   - `targetTab`: `'active' | 'workflow'`
   - `waitForLoad`: Boolean (waits for `status === 'complete'`)
   - `timeoutMs`: Load wait timeout (e.g. `15000`)
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "url": "https://example.com/item/{{sku}}", "targetTab": "workflow", "waitForLoad": true, "timeoutMs": 15000 }`
7. **Workflow Example**: `Loop [body] → Navigate to URL → Extract Element Information`
8. **Common Errors**: `NAVIGATION_TIMEOUT`, `INVALID_URL`, `TAB_CLOSED`.
9. **Limitations**: Single-page apps that push state asynchronously may finish `status: 'complete'` before UI components render—follow with `Wait` or `Wait for Page Change`.

---

## Click Element (`click_element`)

1. **Description**: Locates an HTML element via CSS selector or XPath and performs a DOM click.
2. **Purpose**: Submits forms, opens tabs/accordions, dismisses banners, or selects filters.
3. **Inputs**: Handle `input`; supports `{{variable}}` in `selector`.
4. **Configuration Options**:
   - `selector`: CSS or XPath expression
   - `selectorType`: `'css' | 'xpath'`
   - `clickType`: `'single' | 'double'`
   - `delayBeforeMs`: Pre-click settle delay in milliseconds
   - `timeoutMs`: Element wait timeout
   - `waitForElement`: Boolean
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "selector": "button[type='submit']", "selectorType": "css", "clickType": "single", "waitForElement": true, "timeoutMs": 8000 }`
7. **Workflow Example**: `Type Text → Click Element (Search) → Wait → Extract Multiple Elements`
8. **Common Errors**: `ELEMENT_NOT_FOUND`, `INVALID_SELECTOR`, `TIMEOUT`.
9. **Limitations**: Marked `unsafe` or `conditional` in `RetrySafetyManager` depending on context—automatic replay after worker crashes is blocked to prevent duplicate form submissions.

---

## Type Text (`type_text`)

1. **Description**: Focuses an `<input>`, `<textarea>`, or `contenteditable` element, optionally clears it, and types static or variable text.
2. **Purpose**: Fills search boxes, login/filter forms, or multi-field workflows.
3. **Inputs**: Handle `input`; `text` supports `{{variable}}` interpolation.
4. **Configuration Options**:
   - `selector`, `selectorType`: CSS or XPath target
   - `text`: Input string or `{{var}}` template
   - `clearExisting`: Boolean (`true` clears current value before typing)
   - `typingDelayMs`: Per-character / input event cadence in milliseconds
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "selector": "input[name='q']", "selectorType": "css", "text": "{{searchTerm}}", "clearExisting": true, "typingDelayMs": 20 }`
7. **Workflow Example**: `Trigger → Type Text → Click Element → Extract Repeating Records`
8. **Common Errors**: `ELEMENT_NOT_FOUND`, `INVALID_SELECTOR`, target is disabled or read-only.
9. **Limitations**: Sensitive variables (`sensitive: true`) are automatically masked as `[REDACTED]` in execution logs.

---

## Get Text (`get_text`)

1. **Description**: Reads element `innerText` (or optional attribute) into a workflow variable.
2. **Purpose**: Lightweight Phase 5 text capture for headings, labels, or assertions. *(For whitespace normalization and `textContent` modes, see Phase 11 [Extract Text](/nodes/data-extraction).)*
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `extractAttribute`, `trimWhitespace`, `timeoutMs`.
5. **Outputs**: Handle `output`; sets `$variableName`.
6. **Example Usage**: `{ "selector": ".order-status", "selectorType": "css", "variableName": "orderStatus", "trimWhitespace": true, "timeoutMs": 5000 }`
7. **Workflow Example**: `Navigate → Get Text → Condition`
8. **Common Errors**: `ELEMENT_NOT_FOUND`, `INVALID_SELECTOR`.
9. **Limitations**: Returns only the first matching DOM element.

---

## Get Attribute (`get_attribute`)

1. **Description**: Reads a specified HTML attribute (`href`, `src`, `data-id`, `aria-label`, etc.) from the first matching element.
2. **Purpose**: Captures raw link targets, IDs, or ARIA state attributes.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `attributeName`, `variableName`, `trimWhitespace`, `timeoutMs`.
5. **Outputs**: Handle `output`; writes `$variableName`.
6. **Example Usage**: `{ "selector": "a.download-btn", "selectorType": "css", "attributeName": "href", "variableName": "targetHref", "trimWhitespace": true }`
7. **Workflow Example**: `Get Attribute (href) → Download File`
8. **Common Errors**: Attribute missing (`null`), `ELEMENT_NOT_FOUND`.
9. **Limitations**: Returns raw attribute values; use Phase 11 **Extract Link** or **Extract Image URL** for automatic absolute URL resolution.

---

## Get Input Value (`get_input_value`)

1. **Description**: Reads the `.value` (or checked state) of an HTML form control (`input`, `select`, `textarea`).
2. **Purpose**: Inspects pre-filled form values or verifies user input state.
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `trimWhitespace`, `timeoutMs`.
5. **Outputs**: Handle `output`; writes `$variableName`.
6. **Example Usage**: `{ "selector": "#currency-select", "selectorType": "css", "variableName": "selectedCurrency", "trimWhitespace": true }`
7. **Workflow Example**: `New Tab → Get Input Value → Condition`
8. **Common Errors**: `ELEMENT_NOT_FOUND`.
9. **Limitations**: Password inputs (`<input type="password">`) are protected from automated reading.

---

## Get Element Count (`get_element_count`)

1. **Description**: Counts all DOM elements matching a CSS or XPath selector and stores the integer count.
2. **Purpose**: Guards conditional branches (e.g., checking whether an error banner or next-page button exists).
3. **Inputs**: Handle `input`.
4. **Configuration Options**: `selector`, `selectorType`, `variableName`, `timeoutMs`.
5. **Outputs**: Handle `output`; writes numeric `$variableName`.
6. **Example Usage**: `{ "selector": ".product-card", "selectorType": "css", "variableName": "cardCount", "timeoutMs": 3000 }`
7. **Workflow Example**: `Get Element Count ($cardCount) → Condition ($cardCount > 0)`
8. **Common Errors**: `INVALID_SELECTOR` syntax errors.
9. **Limitations**: Counts elements present in the DOM at execution time; combine with `Wait` if list items hydrate lazily.
