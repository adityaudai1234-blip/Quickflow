---
title: Core & Logic Nodes
description: Detailed reference for Trigger, Wait, End, Set Variable, Condition, Loop, Break Loop, and Continue Loop blocks.
---

# Core & Logic Nodes (8 Blocks)

Core workflow control blocks manage entrypoints, delays, variables, branching, loops, and clean termination.

---

## Trigger (`trigger`)

1. **Description**: Workflow entrypoint node starting execution manually, on URL match, via shortcut, or interval configuration.
2. **Purpose**: Defines the single required root node of an executable workflow graph.
3. **Inputs**: Graph inputs: none.
4. **Configuration Options**:
   - `triggerType`: `'manual' | 'page_load' | 'shortcut' | 'interval'`
   - `urlMatchPattern`: URL pattern string (for `page_load`)
   - `shortcutKey`: Optional hotkey reference
   - `intervalMinutes`: Interval minutes for scheduled runs
5. **Outputs**: Handle `output` → downstream workflow block.
6. **Example Usage**: `{ "triggerType": "manual" }`
7. **Workflow Example**: `Trigger → New Tab → Extract Text → End`
8. **Common Errors**: `MISSING_TRIGGER`, or `INVALID_WORKFLOW` if more than one root trigger exists.
9. **Limitations**: Interval/event automation depends on browser lifecycle and granted permissions; Chrome MV3 service workers may suspend between idle intervals.

---

## Wait / Delay (`wait`)

1. **Description**: Pauses execution for a fixed time interval or until an optional condition/selector settles.
2. **Purpose**: Allows single-page apps, transitions, or animations to finish before interacting or extracting.
3. **Inputs**: Handle `input`. Supports `{{variable}}` in numeric fields where evaluated.
4. **Configuration Options**:
   - `waitType`: `'fixed' | 'element'`
   - `duration`: Numeric duration value
   - `unit`: `'ms' | 's'`
   - `durationMs`: Normalized millisecond delay
   - `jitterMs`: Optional random variance in milliseconds (`0–5000`)
5. **Outputs**: Handle `output`.
6. **Example Usage**: `{ "waitType": "fixed", "duration": 750, "unit": "ms", "jitterMs": 150 }`
7. **Workflow Example**: `Navigate → Wait (750ms) → Extract Repeating Records`
8. **Common Errors**: `EXECUTION_CANCELLED` if stopped mid-wait; negative or absurdly long durations clamped by execution limits (`maxDurationMs`).
9. **Limitations**: Long sleeps risk MV3 Chrome Service Worker suspension after ~30 seconds of pure inactivity; keep waits practical (`<= 30s`) or use DOM change watchers like `wait_for_page_change`.

---

## End (`end`)

1. **Description**: Explicitly finishes a workflow branch, logs a completion summary, and optionally closes the active tab.
2. **Purpose**: Marks clean terminal status (`success` or custom message) and closes temporary scraping tabs automatically.
3. **Inputs**: Handle `input`; supports `{{variable}}` interpolation inside `completionMessage`.
4. **Configuration Options**:
   - `status`: `'success' | 'warning' | 'failure'`
   - `completionMessage`: Log summary (`"Collected {{items.length}} records"`)
   - `completionLabel`: Optional badge label
   - `closeTab`: Boolean (`true` closes the current automated tab)
5. **Outputs**: Terminal block (no outgoing handles).
6. **Example Usage**: `{ "status": "success", "completionMessage": "Done: {{csvFile.filename}}", "closeTab": false }`
7. **Workflow Example**: `... → Download Generated File → End`
8. **Common Errors**: Attempting `closeTab: true` on restricted or already-closed tabs logs cleanly without crashing data exports.
9. **Limitations**: Workflows without an `End` block can still terminate when reaching leaf nodes, though explicit `End` blocks make branched flows easier to read.

---

## Set Variable (`set_variable`)

1. **Description**: Creates or updates a typed workflow variable at runtime.
2. **Purpose**: Initializes counters, base URLs, tokens, arrays, JSON objects, or masked credentials (`sensitive: true`).
3. **Inputs**: Handle `input`; accepts static literals or `{{otherVar}}` templates.
4. **Configuration Options**:
   - `variableName`: Target variable identifier
   - `variableType`: `'string' | 'number' | 'boolean' | 'array' | 'json'`
   - `valueSource`: `'static' | 'expression' | 'variable'`
   - `value`: Assigned value or expression
   - `sensitive`: Boolean — masks value as `[REDACTED]` in logs, snapshots, and JSON exports
5. **Outputs**: Handle `output`; writes `$variableName`.
6. **Example Usage**: `{ "variableName": "baseUrl", "variableType": "string", "valueSource": "static", "value": "https://example.com" }`
7. **Workflow Example**: `Trigger → Set Variable ($page = 1) → Navigate`
8. **Common Errors**: `INVALID_JSON` when `variableType: "json"` receives malformed JSON; `VALIDATION_ERROR` if naming `__proto__` or empty identifier.
9. **Limitations**: Non-serializable browser handles (like raw `File` objects) cannot be constructed via `set_variable`.

---

## Condition (`condition`)

1. **Description**: Evaluates a single rule, nested `AND`/`OR` condition group, or deterministic expression to branch execution.
2. **Purpose**: Routes workflows cleanly down `True` or `False` paths based on extracted values, counts, or runtime variables.
3. **Inputs**: Handle `input`; reads variables configured in rules/expressions.
4. **Configuration Options**:
   - `conditionMode`: `'simple' | 'group' | 'expression'`
   - `variableName`, `operator`, `compareValue` (for `simple`)
   - `logicOperator`: `'AND' | 'OR'`
   - `conditions`: Array of `{ variableName, operator, compareValue }` rules (for `group`)
5. **Outputs**: Handles `true` (`True`) and `false` (`False`).
6. **Example Usage**: `{ "conditionMode": "simple", "variableName": "itemCount", "operator": "greater_than", "compareValue": "0" }`
7. **Workflow Example**: `Get Element Count ($count) → Condition ($count > 0) → [True: Extract | False: End]`
8. **Common Errors**: Invalid expression syntax flagged by `SafeExpressionEvaluator` before execution.
9. **Limitations**: Expressions are strictly side-effect free (no `eval()`, assignments, or arbitrary JS functions).

---

## Loop (`loop`)

1. **Description**: Repeats a connected `body` subgraph across fixed counts, arrays (`for_each`), boolean `while` rules, or matching DOM elements.
2. **Purpose**: Automates repetitive iteration over extracted URLs, product IDs, form submissions, or table rows.
3. **Inputs**: Handle `input`; `arrayVariableName` (for `for_each`) or `elementsSelector` (for `elements`).
4. **Configuration Options**:
   - `loopType`: `'count' | 'for_each' | 'while' | 'elements'`
   - `count`: Iteration count (for `count`)
   - `arrayVariableName`: Variable holding an array (for `for_each`)
   - `elementsSelector`: CSS/XPath selector (for `elements`)
   - `whileCondition`: Condition evaluated before each pass (for `while`)
   - `maxIterations`: Hard safety ceiling (prevents infinite loops)
   - `itemVariableName`, `indexVariableName`: Loop scope variables (defaults `loopItem`, `loopIndex`)
5. **Outputs**: Handle `body` (runs each iteration) and handle `complete` (runs after loop finishes or `break`).
6. **Example Usage**: `{ "loopType": "for_each", "arrayVariableName": "productUrls", "itemVariableName": "currentUrl", "indexVariableName": "idx", "maxIterations": 100 }`
7. **Workflow Example**: `Extract Multiple → Loop (for_each) ─body→ Navigate ({{currentUrl}}) → Extract Text`
8. **Common Errors**: `LOOP_LIMIT_EXCEEDED` if `while` stays true past `maxIterations`; non-array passed to `for_each`.
9. **Limitations**: Maximum nested loop depth is bounded to prevent stack overflow (`WorkflowInterpreter`).

---

## Break Loop (`break`)

1. **Description**: Immediately exits the nearest enclosing `Loop` or `Pagination Loop` and resumes at its `complete` handle.
2. **Purpose**: Stops iteration early when a target record is found or an error condition occurs inside a loop body.
3. **Inputs**: Handle `input`.
4. **Configuration Options**:
   - `reason`: Optional human-readable log note (`"Target item reached"`)
5. **Outputs**: None (transfers control directly to enclosing loop's `complete` branch).
6. **Example Usage**: `{ "reason": "Found matching SKU" }`
7. **Workflow Example**: `Loop [body] → Condition (found) ─true→ Break Loop`
8. **Common Errors**: `INVALID_CONNECTION` / validation error if placed outside any `loop` or `pagination_loop` body.
9. **Limitations**: Breaks only the innermost enclosing loop.

---

## Continue Loop (`continue`)

1. **Description**: Skips the rest of the current iteration and advances immediately to the next iteration of the enclosing loop.
2. **Purpose**: Skips invalid or already-processed records cleanly without aborting the entire batch.
3. **Inputs**: Handle `input`.
4. **Configuration Options**:
   - `reason`: Optional log note (`"Skipping out-of-stock item"`)
5. **Outputs**: None (advances loop index/iterator).
6. **Example Usage**: `{ "reason": "Empty row skipped" }`
7. **Workflow Example**: `Loop [body] → Condition (price empty) ─true→ Continue Loop`
8. **Common Errors**: Validation error if placed outside a loop body.
9. **Limitations**: Applies only to the innermost enclosing loop.
