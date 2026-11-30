# QuickFlow User Guide

## 1. Getting Started

Open QuickFlow from the browser toolbar popup (`Open Full Editor`) or via keyboard shortcut (`Alt+Shift+Q` for Editor, `Alt+Shift+W` for Workflows Dashboard).

- **Canvas View**: Build workflows visually by dragging blocks from the left palette or pressing the node search shortcut (`Ctrl+K` / `Cmd+K` by default).
- **Workflows View**: Organize saved workflows into folders and tags, mark favorites, search/filter, duplicate, or export/import JSON backups.
- **Templates View**: Start quickly from curated scraping, form automation, or multi-step logic templates.
- **Logs & History View**: Inspect execution step logs, variable timelines, run history, and safe recovery checkpoints.

## 2. Building Workflows

1. **Trigger**: Every runnable workflow begins with a **Manual Trigger** block.
2. **Browser Actions**:
   - **New Tab**: Open an `http://` or `https://` tab (or blank tab).
   - **Navigate**: Load a URL in the active tab or a new tab and optionally wait for page load completion.
   - **Click Element / Type Text**: Target page elements with CSS or XPath selectors.
   - **Wait**: Pause for a fixed duration (`ms` or `s`) or wait until a selector becomes visible.
3. **Data Extraction**:
   - **Get Text**, **Get Attribute**, **Get Input Value**, and **Get Element Count** save extracted results into workflow variables.

## 3. Variables, Conditions & Loops

- **Variables**: Define initial workflow variables (including marking secrets as **Sensitive**) or update them dynamically with **Set Variable**.
- **Dynamic Values**: Reference variables inside URLs, selectors, typed text, or messages using `{{variableName}}` (supports nested property paths like `{{item.title}}`).
- **Conditions**: Connect `true` and `false` output handles using simple comparisons, nested AND/OR rule groups, or safe arithmetic/boolean expressions.
- **Loops**: Repeat actions via **Count**, **For Each** (over arrays), **While**, or **DOM Elements** loops. Use **Break** and **Continue** inside loop bodies to control iteration flow.

## 4. Debugging & Safe Recovery

- Click **Step / Debug** or toggle breakpoints on individual blocks to inspect runtime variables, step over/into/out of loops, or edit variable values while paused.
- If a run fails on a safe read-only or deterministic block, you can use single-node retry from the logs/inspector view.
- If the browser closes or the MV3 background worker suspends mid-run, QuickFlow marks the interrupted run cleanly instead of blindly re-clicking buttons or resubmitting forms.

## 5. Exporting, Importing & Permissions

- **Export**: Sensitive variable values and temporary UI selection flags are automatically stripped from exported JSON files.
- **Import Preview**: Before saving an imported `.json` file, QuickFlow previews its schema version, required permissions, validation status, and ID collisions, allowing you to copy or explicitly confirm overwriting.
- **Permissions**: Optional permissions (`tabs`, `scripting`, `alarms`, `notifications`, and `http/https` host access) can be requested or revoked anytime in **Settings -> Permissions**.
