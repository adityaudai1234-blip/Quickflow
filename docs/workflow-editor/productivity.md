---
title: Productivity & Shortcuts
description: Global browser shortcuts, customizable in-app editor keybindings, context menus, undo/redo, templates, and debugging shortcuts.
---

# Productivity & Shortcuts

QuickFlow is built for fast keyboard-driven editing alongside visual drag-and-drop workflows.

---

## Global Extension Shortcuts (Chrome & Firefox)

Declared natively in both `extension/chrome/manifest.json` and `extension/firefox/manifest.json`:

| Default Shortcut | Command ID | Action |
| :--- | :--- | :--- |
| `Ctrl+Shift+Q` *(Mac: `Cmd+Shift+Q`)* | `_execute_action` | Open the QuickFlow toolbar popup |
| `Alt+Shift+Q` | `open-quickflow-editor` | Open the Full Visual Workflow Editor in a tab |
| `Alt+Shift+W` | `open-workflow-dashboard` | Open the QuickFlow Workflow Dashboard in a tab |

You can customize global extension shortcuts inside your browser:
- **Chrome**: `chrome://extensions/shortcuts`
- **Firefox**: `about:addons` → Gear Icon → **Manage Extension Shortcuts**

---

## Customizable In-App Shortcuts (`src/core/shortcuts/shortcutRegistry.ts`)

QuickFlow persists custom keybindings in local settings and detects conflicts automatically (while blocking browser-reserved combos like `Ctrl+W`, `Ctrl+T`, `Ctrl+R`, `F5`, and `F12`):

| Action ID | Label | Default (`Win/Linux`) | Default (`macOS`) | Category |
| :--- | :--- | :--- | :--- | :--- |
| `save_workflow` | Save Workflow | `Ctrl+S` | `Cmd+S` | Workflow |
| `run_workflow` | Run Workflow | `Ctrl+Enter` | `Cmd+Enter` | Workflow |
| `stop_execution` | Stop Execution / Deselect | `Escape` | `Escape` | Workflow |
| `undo` | Undo Canvas Edit | `Ctrl+Z` | `Cmd+Z` | Editor |
| `redo` | Redo Canvas Edit | `Ctrl+Shift+Z` | `Cmd+Shift+Z` | Editor |
| `copy_nodes` | Copy Selected Blocks | `Ctrl+C` | `Cmd+C` | Editor |
| `paste_nodes` | Paste Blocks | `Ctrl+V` | `Cmd+V` | Editor |
| `duplicate_node` | Duplicate Block | `Ctrl+D` | `Cmd+D` | Editor |
| `delete_selected` | Delete Selected | `Delete` / `Backspace` | `Delete` / `Backspace` | Editor |
| `select_all` | Select All Blocks | `Ctrl+A` | `Cmd+A` | Editor |
| `search_nodes` | Open / Search Block Palette | `Ctrl+K` | `Cmd+K` | Navigation |
| `toggle_logs` | Toggle Logs View | `Ctrl+Shift+L` | `Cmd+Shift+L` | Navigation |
| `toggle_debugger` | Toggle Debugger Panel | `Ctrl+Shift+D` | `Cmd+Shift+D` | Navigation |
| `fit_canvas` | Fit Canvas to View | `Ctrl+Shift+F` | `Cmd+Shift+F` | Navigation |

---

## Undo & Redo History

- Canvas edits (adding, moving, deleting, connecting, and editing node configurations) push states onto QuickFlow's undo/redo history stack.
- Press `Ctrl/Cmd + Z` to undo and `Ctrl/Cmd + Shift + Z` to redo without losing node layout.

---

## Right-Click Browser Context Menus

When loaded as a Chrome or Firefox extension, QuickFlow registers right-click context menus on standard webpages (`http://` / `https://`) allowing you to jump straight to the QuickFlow editor or inspect page automation actions.

---

## Reusable Templates Gallery

Open the **Templates** tab from the sidebar to clone starter workflows across categories (Extraction, Pagination, Transformation, File Operations, QA). Cloned templates become editable local workflows immediately with zero side effects on the template catalog.

---

## Debugging & Modal Accessibility

- **Debugger Panel**: Press `Ctrl+Shift+D` / `Cmd+Shift+D` to inspect paused breakpoints, step over nodes, and monitor live variable mutations.
- **Modals & Drawers**: Press **`Escape`** to dismiss open modals (`ExecutionReportModal`, `MoveFolderModal`, `RenameWorkflowModal`, `RunNoticeModal`, `UnsavedChangesModal`) or canvas context menus cleanly.
- **Help Reference**: Click the **Keyboard Shortcuts** icon in the header anytime to view active bindings.
