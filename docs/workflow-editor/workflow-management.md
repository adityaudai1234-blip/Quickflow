---
title: Workflow Management
description: Create, rename, duplicate, delete, organize into folders/tags, autosave, and securely import/export QuickFlow workflows.
---

# Workflow Management

QuickFlow stores all workflows locally in browser extension storage (`chrome.storage.local` / `browser.storage.local`, with `localStorage` fallback in web preview) and provides a full **Workflows Dashboard** (`Alt+Shift+W`) to keep large libraries organized.

---

## Creating, Renaming, Duplicating & Deleting

- **Create**: Click **New Workflow** to start from a blank `Trigger` canvas, or launch from the **Templates** gallery.
- **Rename**: Click **Rename** from the workflow card menu or editor header to update title and description safely (`Escape` dismisses the dialog).
- **Duplicate**: Creates an independent copy with fresh workflow ID, timestamps, and preserved node/edge layout.
- **Delete**: Prompts confirmation before permanently removing a workflow record from local storage.

---

## Folders, Tags, Favorites, Search & Sorting

- **Folders**: Group workflows into color-coded folders (default folders include General, Data Extraction, QA & Testing, plus custom folders via **Move to Folder**).
- **Tags**: Attach multiple searchable labels (trimmed and length-bounded) to workflows.
- **Favorites**: Star critical workflows to filter or pin them quickly.
- **Search & Filter**: Filter live across workflow names, descriptions, tags, and folder assignments.
- **Sorting**: Sort the dashboard by recently updated, name, execution count, or favorite status.

---

## Autosaving & Unsaved Changes Protection

- QuickFlow supports configurable **Autosave** in **Settings** (`autoSave` preference) as well as manual immediate saves via **`Ctrl+S` / `Cmd+S`**.
- If you attempt to switch workflows or navigate away with unsaved canvas edits when autosave is off, QuickFlow opens an accessible **Unsaved Changes** modal (`Save & Continue`, `Discard`, or `Cancel`).

---

## Exporting & Importing JSON Workflows Safely

### Exporting

You can export a single workflow or a workspace bundle as `.json`:
- Sensitive variables (`sensitive: true`) are automatically **cleared to empty strings** (`""`) before writing the JSON file so secrets are never leaked in backups.
- Temporary runtime selection flags and live file handles are omitted cleanly.

### Importing (`Safe Import Sanitization`)

When importing a `.json` workflow file, QuickFlow enforces strict security and integrity checks before writing to storage:

1. **Size Ceiling**: Rejects JSON payloads exceeding `5 MB` (`MAX_IMPORT_JSON_BYTES`).
2. **Bundle Bounds**: Rejects bulk imports exceeding `200` workflows or excessive node/edge counts.
3. **Prototype Pollution Protection**: Recursively blocks and strips `__proto__`, `constructor`, and `prototype` keys.
4. **Schema Migration (`migrateWorkflow`)**: Automatically upgrades `v1.0.0` schemas to `v1.1.0`, clamps non-finite viewport coordinates, strips dangling edges, and assigns missing edge IDs cleanly.
5. **Import Preview Modal**: Displays schema version, node count, required optional permissions, ID collision status (*Create Copy* vs *Overwrite*), and validation warnings before saving. Imported workflows never auto-execute or auto-grant permissions.
