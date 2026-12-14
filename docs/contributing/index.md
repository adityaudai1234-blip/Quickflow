---
title: Contributing & Project Info
description: Architectural boundaries, coding standards, PR verification commands, and project metadata for QuickFlow contributors.
---

# Contributing to QuickFlow

Contributions are welcome provided every change respects QuickFlow's cross-browser architecture, local-first security rules, and dual-target build hygiene.

---

## Core Architectural Rules

1. **Preserve Browser Isolation**: Shared modules inside `src/components/`, `src/features/`, `src/state/`, and `src/core/execution/` must **never** call `chrome.*` or `browser.*` directly. Route all platform APIs through `IBrowserCompatibilityAdapter` (`src/core/browser/`).
2. **Zero Dynamic Code Execution**: Never add `eval()`, `new Function()`, or unescaped HTML injection (`dangerouslySetInnerHTML` / raw `innerHTML`).
3. **Avoid Native Blocking Dialogs**: Never use `window.alert()`, `window.confirm()`, or `window.open()` inside extension panels or modals; use accessible React modals and `browserAdapter.tabs.createTab()`.
4. **Keep Chrome & Firefox in Sync**: Verify manifest permissions, adapters, and tests against both `extension/chrome/manifest.json` and `extension/firefox/manifest.json` (and keep `"alarms"` / `"storage"` out of Firefox `optional_permissions`).
5. **Keep Docs & Extension Builds Isolated**: Documentation changes under `docs/` must never interfere with `chrome-dist/` or `firefox-dist/` builds.

---

## Local Verification Before Opening a PR

Run the complete verification pipeline:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run package:all
npm run docs:build
```

All PRs should add or update Vitest coverage under `src/test/` (using mock adapters) and keep documentation under `docs/` up to date when node schemas or settings change.

---

## Reporting Bugs

When filing a bug report, include:
- Target browser & version (e.g., Chrome 120 or Firefox 128)
- Installation mode (`chrome-dist/` unpacked vs `firefox-dist/` temporary add-on vs `.xpi`)
- Minimal anonymized workflow JSON export (confirming sensitive tokens are stripped)
- Console output from Chrome Service Worker / Firefox Browser Console (`Ctrl+Shift+J`)

---

## Project Metadata & License Notice

- **Package Name**: `quickflow` (`v1.0.0` in `package.json`, marked `"private": true`)
- **Extension ID (Firefox Gecko)**: `quickflow@automation.dev`
- **Dedicated License File**: No standalone `LICENSE` file is currently included in the repository root; check repository ownership terms before redistributing forks.
