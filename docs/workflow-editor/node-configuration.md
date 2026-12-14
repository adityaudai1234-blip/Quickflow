---
title: Node Configuration
description: How to configure workflow node properties, dynamic variables, outputs, validation errors, and selector testing in QuickFlow.
---

# Node Configuration

Clicking any block on the QuickFlow canvas opens the **Properties Panel**, where you configure inputs, timeouts, output variable names, and node-specific options.

---

## Selecting Nodes & Editing Properties

1. Click a single node on the canvas to display its configuration form.
2. Update fields directly—changes synchronize immediately with the active workflow store and mark unsaved edits cleanly.
3. For specialized blocks, dedicated sub-editors appear automatically:
   - **Data Extraction / Structured Data**: **Test Selector** and **Preview Extraction** (read-only live tab inspection).
   - **Pagination**: **Detect Pagination** read-only probe.
   - **Map Columns**: Interactive drag-and-drop column reordering, aliasing, and inline transforms.
   - **Generate Dynamic Filename**: Real-time token preview (`{{filename}}`, `{{date}}`, `{{counter:3}}`).
   - **File Reading**: Test file picker + bounded CSV table / JSON tree / text preview.

---

## Input & Output Variables

### Dynamic Inputs

Fields that accept text, URLs, selectors, or filenames support dynamic interpolation using double curly braces:

```text
https://shop.example.com/search?page={{currentPage}}&q={{query}}
```

Nested object paths and arrays are supported:

```text
{{product.pricing.currency}}
{{records.0.title}}
```

### Output Variable Names

Nearly every extraction, transformation, pagination, and file block exposes a `variableName` (plus optional secondary outputs such as `fileVariableName`, `headersVariableName`, or `idVariableName`):

- **Allowed Identifiers**: Letters, numbers, and underscores (`a-zA-Z0-9_`).
- **Reserved Keys Blocked**: Prototype keys (`__proto__`, `constructor`, `prototype`) are rejected everywhere.
- **Variable Chaining**: Downstream blocks reference upstream variables simply by typing the variable name (e.g. `sourceVariable: "extractedRows"`) or `{{extractedRows}}`.

---

## Validation Errors & Required Fields

QuickFlow performs **two layers of validation** before running:

1. **Structural Graph Validation (`src/core/workflow/validation.ts`)**:
   - Missing or multiple `Trigger` nodes.
   - Disconnected edges pointing to missing handles or deleted nodes.
   - Infinite cycle checks outside explicit `Loop` / `Pagination Loop` bodies.
   - `Break` or `Continue` placed outside any enclosing loop.
   - Excessive nested loop depth.
2. **Configuration & Security Validation (`WorkflowInterpreter`)**:
   - Required selectors, variable names, or URLs left empty.
   - Unsafe URL schemes (`javascript:`, `data:`, `vbscript:`, `file:`) in navigation/download nodes.
   - Unsupported or catastrophic regex patterns (`ReDoS` check) in transformation nodes.
   - Path traversal (`..`), drive prefixes, or invalid characters in generated filenames.
   - Oversized loop/pagination bounds (`maxPages > 1000`, `maxRecords > 10000`).

Validation issues appear both inline in the **Properties Panel** and in the pre-run **Validation Summary** if you click **Run** with invalid configuration.
