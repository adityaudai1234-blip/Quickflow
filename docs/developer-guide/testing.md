---
title: Testing & QA Guide
description: Automated Vitest unit/integration suite (29 files, 245 tests), mock browser adapter harnesses, build archive checks, and manual Chrome & Firefox QA checklists.
---

# Testing & QA Guide

QuickFlow uses **Vitest (`vitest run`)** for deterministic unit & end-to-end integration tests alongside dedicated build/archive verification scripts and browser-specific manual QA checklists.

---

## Running Automated Checks

```bash
# Strict TypeScript compiler checks
npm run typecheck
npm run lint

# Run all 29 Vitest test suites (245 tests)
npm test

# Build & verify Chrome + Firefox unpacked extensions & release archives
npm run build
npm run package:all
```

---

## Automated Test Suite Architecture (`src/test/`)

Rather than launching flaky headless browsers for core logic, QuickFlow tests execute real `WorkflowEngine`, `WorkflowRunner`, `DownloadManager`, `FileReaderService`, `FileManagementService`, and `StorageAdapter` modules against deterministic mock `IBrowserCompatibilityAdapter` test harnesses:

- **Core & Registry Parity**: `nodeRegistry.test.ts`, `validation.test.ts`, `editorOperations.test.ts`, `variablesAndConditions.test.ts`, `workflowEngine.test.ts`, `storage.test.ts`.
- **Browser Adapter & Manifests**: `browserAdapter.test.ts`, `messagingAndManifest.test.ts`, `phase10BuildSystem.test.ts`.
- **Phases 5–9 Execution & Security**: `domActions.test.ts`, `phase6Engine.test.ts`, `phase7Debugger.test.ts`, `phase7InspectorsLoggingHistoryRecovery.test.ts`, `phase8Templates.test.ts`, `phase8ShortcutsAndPreferences.test.ts`, `phase8OrganizationAndTransfer.test.ts`, `phase9SecurityAndImport.test.ts`, `phase9CrossBrowserAndLifecycle.test.ts`, `phase9EndToEndIntegration.test.ts`.
- **Phases 11–18 Features**: `phase11Extraction.test.ts`, `phase12StructuredExtraction.test.ts`, `phase13PaginationExtraction.test.ts`, `phase14TransformationExport.test.ts`, `phase15FileOperations.test.ts`, `phase16FileReading.test.ts`, `phase17FileManagement.test.ts`, and `phase18IntegrationAndOptimization.test.ts` (covering all 90 nodes + Scenarios 1–6 + 12 error/recovery conditions).

---

## Verifying Release Archives

After `npm run package:all`, confirm `manifest.json` sits at the root of each archive and zero `.map`, `.ts`, `.tsx`, test files, or `node_modules` exist:

```bash
unzip -t release/QuickFlow-Chrome.zip
unzip -t release/QuickFlow-Firefox.zip
unzip -t dist/quickflow-firefox-v1.0.0.xpi
```

---

## Manual Testing Checklists

### Chrome Manual Checklist (`chrome://extensions/`)
1. Load `chrome-dist/` unpacked with **0 errors**.
2. Test toolbar popup (`Ctrl+Shift+Q`), Full Editor (`Alt+Shift+Q`), and Dashboard (`Alt+Shift+W`).
3. Grant optional permissions (`tabs`, `scripting`, `notifications`, `downloads`, `https://*/*`) in Settings.
4. Run a multi-step extraction + CSV download workflow and confirm live **Downloads** view and disk `.csv` file.
5. Test breakpoint pause/step/resume, modal `Escape` dismissal, and Service Worker termination recovery.

### Firefox Manual Checklist (`about:debugging#/runtime/this-firefox`)
1. Load `firefox-dist/manifest.json` (or `dist/quickflow-firefox-v1.0.0.xpi`) cleanly with **zero manifest warnings** (especially checking Browser Console `Ctrl+Shift+J` for `optional_permissions`).
2. Verify Gecko ID `quickflow@automation.dev` and permissions toggle under `about:addons`.
3. Execute multi-page pagination, local file picker CSV/JSON parsing, and Blob URL download completion cleanly.
4. Close/reopen the extension tab to verify `browser.storage.local` persistence.
