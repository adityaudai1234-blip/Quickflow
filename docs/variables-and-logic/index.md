---
title: Variables & Logic
description: Create, reference, interpolate, mask, persist, and branch over variables with deterministic expressions, condition groups, and bounded loops.
---

# Variables & Logic

QuickFlow manages workflow data through `VariableManager`, `DynamicValueResolver`, `ConditionEvaluator`, and `SafeExpressionEvaluator`—providing rich runtime state without `eval()` or dynamic script injection.

---

## Creating & Updating Variables

1. **Initial Workflow Variables**: Pre-declare inputs (such as `baseUrl`, `maxItems`, or `apiToken`) in workflow variables before execution.
2. **Set Variable (`set_variable`)**: Create or overwrite typed values (`string`, `number`, `boolean`, `array`, `json`) dynamically at any step.
3. **Node Output Variables**: Every extraction, transformation, pagination, download, or file-reading block accepts a `variableName` (and optional secondary outputs like `fileVariableName` or `headersVariableName`).

### Sensitive Variables (`sensitive: true`)

Marking a variable as `sensitive: true`:
- Redacts values to `[REDACTED]` in `Type Text`, `Set Variable`, execution history snapshots, and logs.
- Strips sensitive variable values to `""` whenever exporting a workflow JSON file.

---

## Referencing & String Interpolation

Use double-curly braces anywhere a field supports dynamic interpolation:

| Pattern | Meaning | Example Output |
| :--- | :--- | :--- |
| `{{query}}` | Simple scalar variable | `"wireless mouse"` |
| `https://shop.example.com/s?q={{query}}&p={{page}}` | String template interpolation | `"https://shop.example.com/s?q=wireless mouse&p=2"` |
| `{{product.pricing.amount}}` | Nested object dot traversal | `49.99` |
| `{{records.0.title}}` | Zero-based array index access | `"Solar Charger"` |
| `{{loopIndex}}` | Built-in index inside active loops | `0`, `1`, `2` |

When a field contains **only** a single reference (e.g. `{{items}}`), `resolveDynamicValue(..., { preserveSingleReferenceType: true })` preserves its native array, number, boolean, or object type instead of converting it to a string.

---

## Variable Scope & Persistence

- **Execution-Scoped Runtime State**: Variables created during a run are live inside that execution's `VariableManager` and visible in the **Debugger** and **Execution History**.
- **Checkpointing**: Non-sensitive variable snapshots persist to `storage.local` / `storage.session` alongside execution checkpoints.
- **Non-Serializable Exclusion**: Live DOM elements and raw browser `File` handles are **never** persisted into storage—file inputs store serializable `SelectedFileReference` metadata (`runtimeFileId`), raising `FILE_REFERENCE_EXPIRED` cleanly if an extension worker restarts.

---

## Conditions (`condition`)

The **Condition** node evaluates rules and routes execution down `true` or `false` handles.

### Supported Condition Modes

1. **Simple Mode (`simple`)**: Single rule comparing `leftOperand` with `rightOperand`.
2. **Rule Group Mode (`group`)**: Nested `AND` / `OR` group evaluating arrays of rules cleanly.
3. **Expression Mode (`expression`)**: Safe deterministic expression parsed by `SafeExpressionEvaluator` (supports arithmetic `+`, `-`, `*`, `/`, comparisons `==`, `!=`, `>`, `>=`, `<`, `<=`, boolean logic `&&`, `||`, `!`, and parentheses—zero `eval()`).

### Built-In Operators (`ConditionOperator`)

| Category | Operators |
| :--- | :--- |
| **Existence / Empty** | `exists`, `not_exists`, `is_empty`, `is_not_empty` |
| **Boolean** | `is_true`, `is_false` |
| **Equality** | `equals`, `not_equals` |
| **Numeric** | `greater_than`, `less_than`, `greater_than_or_equal`, `less_than_or_equal` (supports currency strings like `$49.99` via `coerceNumeric`) |
| **Substring / Collection** | `contains`, `not_contains`, `starts_with`, `ends_with`, `matches_regex` |

---

## Loops (`loop` & `pagination_loop`)

```mermaid
flowchart LR
    Start["Loop Node"] -->|body handle| Step1["Action / Extract"]
    Step1 --> Check{"Condition?"}
    Check -->|Skip item| Cont["Continue Loop"]
    Check -->|Done early| Brk["Break Loop"]
    Cont -.-> Start
    Brk --> Exit["complete handle"]
    Start -->|complete handle| Exit
```

### Loop Types

| Loop Type | Behavior | Default Scope Variables |
| :--- | :--- | :--- |
| `count` | Repeats `N` fixed iterations | `loopIndex` |
| `for_each` | Iterates every element of `arrayVariableName` | `loopItem`, `loopIndex` |
| `while` | Re-evaluates `whileCondition` before each pass | `loopIndex` |
| `elements` | Queries matching DOM nodes (`elementsSelector`) and iterates matches | `loopItem`, `loopIndex` |
| `pagination_loop` | Traverses next buttons, `rel="next"`, URL patterns, or infinite scroll | `currentPage`, `pageIndex` |

- **Loop Limits & Depth Guards**: Both `maxIterations` (on `Loop`) and `maxPages` / `maxDurationMs` (on `Pagination Loop`) prevent accidental infinite loops, while nested loop depth is capped in `WorkflowInterpreter`.
- **Flow Control**: Place **Continue Loop (`continue`)** to advance immediately to the next iteration, or **Break Loop (`break`)** to exit immediately through the enclosing loop's `complete` handle.
