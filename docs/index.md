---
layout: home
title: QuickFlow Documentation
description: Cross-browser visual node-based workflow automation for Google Chrome and Mozilla Firefox MV3.

hero:
  name: QuickFlow
  text: Automate your browser. Visually. Transparently. Your way.
  tagline: QuickFlow is a lightweight, cross-browser workflow automation extension that lets you build reusable browser automation workflows using a visual node-based editor.
  image:
    src: /icon-128.png
    alt: QuickFlow Logo
  actions:
    - theme: brand
      text: Get Started
      link: /getting-started/introduction
    - theme: alt
      text: Installation
      link: /getting-started/installation
    - theme: alt
      text: Explore Features (90 Nodes)
      link: /nodes/
    - theme: alt
      text: Developer Guide
      link: /developer-guide/setup

features:
  - title: Visual Workflow Builder
    details: Drag-and-drop React Flow canvas with typed ports, snap-to-grid layout, minimap, undo/redo, and real-time graph validation.
    link: /workflow-editor/canvas
  - title: Browser Automation
    details: Open tabs, navigate http/https URLs, click elements, type dynamic values, and wait for visibility across live browser tabs.
    link: /nodes/browser-automation
  - title: Variables & Logic
    details: Dynamic template interpolation, sensitive credential masking, nested AND/OR conditions, deterministic expressions, loops, break, and continue.
    link: /variables-and-logic/
  - title: Advanced Data Extraction
    details: Extract element text, repeating lists, links, lazy images, HTML attributes, and full element metadata without writing JavaScript.
    link: /nodes/data-extraction
  - title: Structured Data Extraction
    details: Parse HTML tables (with colspan/rowspan), JSON-LD, Microdata, Open Graph, meta tags, and repeating item cards cleanly.
    link: /data-extraction/
  - title: Multi-Page Pagination
    details: Automate next-button clicks, rel="next" URLs, dynamic URL patterns, and bounded infinite scroll with MutationObserver waiting.
    link: /nodes/pagination
  - title: Data Transformation
    details: Clean text & HTML, remove empty fields, filter/sort records, aggregate totals, format explicit dates/numbers, and map columns.
    link: /data-transformation/
  - title: CSV, JSON & TXT Export
    details: Generate RFC-4180 CSVs (BOM & custom delimiters), pretty/compact JSON, and formatted text reports locally in memory.
    link: /data-transformation/#csv-and-json-export-generation
  - title: File Operations
    details: Download remote URLs or generated files, manage bounded concurrent queues (1–5x), wait, cancel, and react to download events.
    link: /nodes/file-operations
  - title: File Reading & Processing
    details: Select local .txt, .csv, .tsv, and .json files via browser file pickers, validate schemas, and inspect bounded live previews.
    link: /nodes/file-reading
  - title: Download Management
    details: Build token filenames, resolve duplicate name conflicts, tag/categorize records, search history, and safely separate metadata from disk.
    link: /file-operations/
  - title: Chrome & Firefox Support
    details: Dedicated Chrome MV3 (ESM Service Worker, Chrome 116+) and Firefox MV3 (IIFE background scripts, Firefox 128.0+) distributions.
    link: /browser-compatibility/
---

<div class="qf-home-section">

## Live Workflow Execution Preview

![QuickFlow Live Workflow Execution Canvas and Runtime Inspector](/diagrams/quickflow-live-workflow.svg)

## Quick Start Workflow

Every QuickFlow automation composes discrete, inspectable blocks with predictable inputs and outputs:

```text
Start (Trigger)
  ↓
Open Website (New Tab / Navigate)
  ↓
Extract Data (Extract Repeating Records / HTML Table)
  ↓
Transform Results (Clean Text / Filter Records / Map Columns)
  ↓
Generate CSV (Generate CSV)
  ↓
Download File (Download Generated File)
  ↓
End
```

Ready to build this yourself? Follow [Your First Workflow](/getting-started/first-workflow) or browse ready-to-adapt blueprints in the [Example Workflow Library](/examples/).

---

## Why QuickFlow?

- **No AI Required to Build or Run**: Workflows execute deterministically from visual graphs, CSS/XPath selectors, and typed rules—fast, repeatable, and zero cloud dependency.
- **100% Local-First Privacy**: Workflows, folders, variables, execution logs, and recovery checkpoints live exclusively in your browser's local extension storage (`storage.local`).
- **Transparent Execution & Debugging**: Pause on breakpoints, step over blocks, inspect every variable mutation, and review checkpoint recovery snapshots cleanly.
- **Safe by Design**: Deterministic `SafeExpressionEvaluator` (zero `eval()` or `new Function()`), prototype-pollution sanitization on imports, and explicit URL scheme checks (`http://` / `https://` only).

---

## How It Works

![QuickFlow Cross-Browser MV3 Architecture and Messaging Flow](/diagrams/quickflow-architecture-flow.svg)

```mermaid
flowchart LR
    UI["QuickFlow Studio & Popup<br/>(React 19 + XYFlow + Zustand)"] --> Adapter["IBrowserCompatibilityAdapter<br/>(Unified Contract)"]
    Adapter --> Chrome["Chrome MV3<br/>(ESM Service Worker)"]
    Adapter --> Firefox["Firefox MV3<br/>(IIFE Background Script)"]
    Chrome --> Content["Isolated Content Script<br/>(DOM / Tables / Pagination)"]
    Firefox --> Content
    Content --> Tab["Active Web Tab DOM"]
    Adapter --> Local["Local Storage, Downloads<br/>& User File Picker"]
```

---

## Supported Browsers

<div class="qf-browser-grid">
  <div class="qf-card">
    <h3>Google Chrome (MV3 116+)</h3>
    <p>Runs via an ESM Service Worker (<code>chrome-dist/</code>), supports <code>tabs</code>, <code>scripting</code>, <code>notifications</code>, and <code>downloads</code> as optional permissions, and handles Base64 <code>data:</code> downloads cleanly inside service workers.</p>
  </div>
  <div class="qf-card">
    <h3>Mozilla Firefox (MV3 128.0+)</h3>
    <p>Runs via bundled background scripts (<code>firefox-dist/</code>) with Gecko ID <code>quickflow@automation.dev</code>, clean Firefox MV3 <code>optional_permissions</code>, and packaged <code>.zip</code> / <code>.xpi</code> archives.</p>
  </div>
</div>

See [Chrome & Firefox Compatibility](/browser-compatibility/) for permission behavior, manifest differences, and signed vs. unsigned `.xpi` rules.

---

## Example Workflows & Documentation Categories

<div class="qf-browser-grid">
  <div class="qf-card">
    <h3><a href="./getting-started/introduction.html">Getting Started</a></h3>
    <p>Understand visual browser automation, load Chrome/Firefox developer builds, and run your first scraping flow.</p>
  </div>
  <div class="qf-card">
    <h3><a href="./nodes/">90-Block Node Reference</a></h3>
    <p>Complete reference for Core, Browser, Data Extraction, Structured Data, Pagination, Transformation, and File nodes.</p>
  </div>
  <div class="qf-card">
    <h3><a href="./examples/">Example Workflow Library</a></h3>
    <p>End-to-end recipes for product collection, pagination, CSV/JSON local imports, and download organization.</p>
  </div>
  <div class="qf-card">
    <h3><a href="./developer-guide/setup.html">Developer Resources &amp; API</a></h3>
    <p>Explore architecture diagrams, add custom nodes in 10 steps, inspect TypeScript APIs, and run Vitest suites.</p>
  </div>
</div>

---

## Contributing & Release History

QuickFlow preserves strict separation between extension bundles (`chrome-dist/`, `firefox-dist/`), static documentation (`docs/.vitepress/dist/`), and automated Vitest verification (`npm test`). Review the [Contributing Guide](/contributing/) to uphold browser isolation rules or inspect the [Changelog](/changelog/) for Phases 1–18 milestones.

</div>
