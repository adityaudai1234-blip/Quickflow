---
title: Introduction
description: Learn what QuickFlow is, how visual browser automation works without AI, supported browsers, and primary automation use cases.
---

# Introduction to QuickFlow

**QuickFlow** is a cross-browser WebExtensions Manifest V3 (MV3) automation studio that lets you design, debug, and run reusable browser automation workflows visually.

Instead of writing brittle automation scripts or relying on unpredictable cloud AI prompts, you connect typed visual nodes on a canvas—navigating pages, clicking elements, extracting structured tables, paginating across listings, transforming datasets, and downloading CSV or JSON reports cleanly on your own computer.

## What Browser Automation Means in QuickFlow

Browser automation executes deterministic sequences of browser and page interactions inside real browser tabs:

1. Opening or focusing tabs and navigating to `http://` or `https://` URLs.
2. Waiting for dynamic elements or DOM mutations to settle.
3. Clicking buttons, filling forms, and navigating across multi-page listings.
4. Reading text, links, images, HTML tables, JSON-LD, and Microdata into typed variables.
5. Cleaning, filtering, sorting, and exporting structured records locally.

## Why Visual Workflows?

- **Self-Documenting Flows**: Branching conditions (`True` / `False`), `Pagination Loop` cycles (`Body` / `Complete`), and `Wait` delays are visible at a glance.
- **Zero Dynamic Code Evaluation**: Conditions, formulas, and `{{variable}}` templates run through QuickFlow's deterministic `SafeExpressionEvaluator`—never `eval()` or `new Function()`.
- **Inspectable Execution**: Breakpoints, step-over execution, live variable snapshots, and per-node logs show exactly what happened at every block.
- **Reusability**: Export workflows as sanitized JSON files, organize them in folders and tags, or clone built-in templates.

## How QuickFlow Differs from AI-Dependent Automation Tools

| Aspect | QuickFlow | AI-Driven Browser Agents |
| :--- | :--- | :--- |
| **Execution Model** | Deterministic node graph & explicit CSS/XPath selectors | Probabilistic LLM actions |
| **Repeatability** | Same inputs produce identical actions & output schemas | Prompt sensitivity & step drift |
| **External Cloud Calls** | Zero—runs 100% locally in your browser | Requires remote LLM API keys & sends DOM snapshots |
| **Debugging** | Exact node breakpoints, I/O history, & checkpoints | Opaque prompt/response logs |
| **Cost** | Free, local browser compute only | Token & API billing per run |

## How QuickFlow Works

![QuickFlow Live Workflow Execution Canvas and Runtime Inspector](/diagrams/quickflow-live-workflow.svg)

Under the hood, QuickFlow separates responsibilities across four clean layers:

1. **Studio UI & Popup (`React 19` + `XYFlow` + `Zustand`)**: Canvas editor, properties panel, templates, logs, downloads dashboard, and file previews.
2. **Compatibility Adapter (`IBrowserCompatibilityAdapter`)**: Isolates browser differences between Chrome MV3 (`chrome.*`) and Firefox WebExtensions (`browser.*`).
3. **Background Script / Service Worker**: Executes the workflow graph (`WorkflowEngine`), tracks downloads, persists checkpoints, and routes messages.
4. **Content Script**: Injects on demand into allowed web tabs to click, type, observe DOM mutations, and extract structured page data safely.

## Supported Browsers

- **Google Chrome** `>= 116` (`chrome-dist/`, Manifest V3 ESM Service Worker)
- **Mozilla Firefox** `>= 128.0` (`firefox-dist/`, Manifest V3 `background.scripts` with Gecko ID `quickflow@automation.dev`)

::: info Security & Local-First Boundary
QuickFlow never collects telemetry, never phones external servers, and cannot bypass browser restrictions on internal pages (`chrome://`, `about:`, `moz-extension://`) or silently access arbitrary filesystem paths.
:::

## Main Use Cases

- **Product & Catalog Collection**: Paginate through listings, extract title/price/URL cards, deduplicate items, normalize currencies, and export RFC-4180 CSVs.
- **HTML Table & Metadata Harvesting**: Capture complex `colspan`/`rowspan` tables, `application/ld+json`, Microdata, and Open Graph tags cleanly.
- **Local CSV / JSON Processing**: Pick a local CSV or JSON file with the browser file picker, validate columns/keys, filter/clean rows, and export transformed reports.
- **Repeatable Form & QA Flows**: Fill inputs from variables (including masked `sensitive` fields), verify element counts, and assert multi-step UI state.
- **Download Organization**: Tag, categorize, search, deduplicate filenames, and clean history metadata cleanly in QuickFlow's **Downloads** view.

## Next Steps

- [Install QuickFlow in Chrome or Firefox](/getting-started/installation)
- [Build Your First Workflow](/getting-started/first-workflow)
- [Browse All 90 Automation Nodes](/nodes/)
