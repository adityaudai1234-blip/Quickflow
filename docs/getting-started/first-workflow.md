---
title: Your First Workflow
description: Beginner tutorial walking through creating, configuring, connecting, saving, executing, and inspecting your first QuickFlow automation workflow.
---

# Your First Workflow

In this beginner tutorial, you will build a complete, safe automation workflow that opens `https://example.com`, waits for the main heading, extracts its text into a workflow variable, and records the result cleanly.

## Goal Pipeline

```text
Manual Trigger → New Tab (https://example.com) → Wait (DOM Visible: h1) → Extract Text (h1 → $pageTitle) → End (Success)
```

---

## Step-by-Step Tutorial

### 1. Open QuickFlow

Click the **QuickFlow** toolbar icon and click **Open Full Editor**, or press the global shortcut **`Alt+Shift+Q`**.

### 2. Create a New Workflow

1. Switch to **Workflows** in the left navigation rail (or click **New Workflow** in the editor toolbar).
2. Click **+ New Workflow** to initialize a clean canvas.

### 3. Name the Workflow

Click the workflow title in the top bar (or use **Rename**) and name it:
```text
Example Heading Extractor
```

### 4. Open the Node Library

On the left side of the **Canvas View**, open the **Node Library / Block Palette** (or press **`Ctrl+K` / `Cmd+K`** to focus the node search bar).

### 5. Add a Trigger Node

Every executable workflow begins with one trigger block:
1. Drag **Trigger** (`trigger`) from the **Flow** category onto the canvas (new workflows often include one by default).
2. Leave `triggerType` set to `manual`.

### 6. Add a Navigation Node (`New Tab`)

1. Drag **New Tab** (`new_tab`) from **Browser Automation** to the right of **Trigger**.
2. Place it around `(x: 280, y: 120)`.

### 7. Add a Waiting Node (`Wait / Delay`)

1. Drag **Wait / Delay** (`wait`) from **Flow** onto the canvas to the right of **New Tab**.
2. Wait ensures asynchronous page content is rendered before extraction runs.

### 8. Add a Data Extraction Node (`Extract Text`)

1. Drag **Extract Text** (`extract_text`) from **Data Extraction** onto the canvas.
2. Optionally drag an **End** (`end`) node after **Extract Text** to explicitly mark completion status.

<div class="qf-screenshot-placeholder">
  <strong>Screenshot Placeholder:</strong> QuickFlow Canvas showing Trigger, New Tab, Wait, Extract Text, and End nodes arranged left-to-right.<br />
  <em>Recommended capture size: 1280×720px</em>
</div>

### 9. Connect the Nodes

Drag from each node's right-side **output handle** (`source`) to the next node's left-side **input handle** (`target`):

1. `Trigger [output]` → `New Tab [input]`
2. `New Tab [output]` → `Wait [input]`
3. `Wait [output]` → `Extract Text [input]`
4. `Extract Text [output]` → `End [input]`

::: tip Validation Guard
QuickFlow's structural validator checks for missing triggers, disconnected edges, invalid selectors, and cycles automatically before allowing execution.
:::

### 10. Configure Node Properties

Click each block to edit its settings in the right **Properties Panel**:

| Node | Field | Value |
| :--- | :--- | :--- |
| **New Tab** | `url` | `https://example.com` |
| **New Tab** | `active` | `true` |
| **Wait / Delay** | `waitType` | `fixed` |
| **Wait / Delay** | `duration` / `unit` | `500` `ms` |
| **Extract Text** | `selector` | `h1` |
| **Extract Text** | `selectorType` | `css` |
| **Extract Text** | `mode` | `innerText` |
| **Extract Text** | `variableName` | `pageTitle` |
| **Extract Text** | `trimWhitespace` | `true` |
| **End** | `status` | `success` |
| **End** | `completionMessage` | `Extracted: {{pageTitle}}` |

### 11. Save the Workflow

Press **`Ctrl+S` / `Cmd+S`** (or click **Save**). QuickFlow also autosaves changes locally when enabled in Settings.

### 12. Execute the Workflow

1. Ensure optional permissions (`tabs`, `scripting`, and `https://*/*`) are granted in **Settings** if running inside Chrome or Firefox.
2. Click **Run** in the top toolbar (or press **`Ctrl+Enter` / `Cmd+Enter`**).
3. Watch the live execution badges progress across `Trigger` → `New Tab` → `Wait` → `Extract Text` → `End`.

### 13. Inspect Execution Logs & Variables

1. Click **Logs** in the sidebar (or press **`Ctrl+Shift+L` / `Cmd+Shift+L`**) or open the **Debugger** drawer (**`Ctrl+Shift+D`**).
2. Verify:
   - Status is `completed`.
   - Variable `$pageTitle` contains `"Example Domain"`.
   - Each node log records start timestamp, duration (`ms`), and captured inputs/outputs.

<div class="qf-screenshot-placeholder">
  <strong>Screenshot Placeholder:</strong> QuickFlow Logs &amp; Variable Inspector showing <code>$pageTitle = "Example Domain"</code> and green step completion badges.<br />
  <em>Recommended capture size: 1280×720px</em>
</div>

---

## Next Steps

- Learn how to pan, zoom, and wire conditional branches in [Visual Canvas](/workflow-editor/canvas)
- Extract repeating item cards and multi-page lists in [Advanced Data Extraction](/data-extraction/)
- Export extracted data to CSV or JSON in [Data Transformation](/data-transformation/)
