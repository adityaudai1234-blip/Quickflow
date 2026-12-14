---
title: Development Setup & Builds
description: Prerequisites, package.json scripts, independent extension vs documentation commands, and build verification pipeline.
---

# Development Setup & Builds

QuickFlow enforces strict isolation between **extension builds** (`chrome-dist/`, `firefox-dist/`), **automated tests** (`vitest`), and **static GitHub Pages documentation** (`docs/.vitepress/dist/`).

---

## Prerequisites

| Dependency | Version / Requirement | Purpose |
| :--- | :--- | :--- |
| **Node.js** | `>= 20.x` (CI uses `22`) | Vite, esbuild, Vitest, VitePress, and pure-Node ZIP/XPI packager |
| **npm** | `>= 10.x` | Dependency management and scripts |
| **Google Chrome** | `>= 116` | Loading/testing `chrome-dist/` |
| **Mozilla Firefox** | `>= 128.0` | Loading/testing `firefox-dist/` |

Install all project dependencies:

```bash
npm install
```

---

## Complete `package.json` Scripts Reference

### Extension Development & Preview
- `npm run dev` — Starts the interactive Vite dev server on `http://localhost:3000` (uses `previewAdapter` outside extension host).
- `npm run preview` — Previews standalone `dist/` web build.
- `npm run build:web` — Builds standalone web preview into `dist/`.

### Chrome & Firefox Extension Builds
- `npm run clean` — Safely removes `chrome-dist/` and `firefox-dist/` without touching source files.
- `npm run clean:all` — Removes `chrome-dist/`, `firefox-dist/`, and `dist/`.
- `npm run build:chrome` — Cleans `chrome-dist/`, runs Vite (`mode: chrome`), bundles ESM service worker + IIFE content script via `esbuild`, copies manifest & icons, and runs `verifyExtensionBuild('chrome')`.
- `npm run build:firefox` — Cleans `firefox-dist/`, runs Vite (`mode: firefox`), bundles IIFE background + IIFE content script (`target: firefox128`), copies Gecko manifest & icons, and runs `verifyExtensionBuild('firefox')`.
- `npm run build` — Runs `clean && build:chrome && build:firefox && verify:builds`.
- `npm run verify:builds` — Validates both `chrome-dist/` and `firefox-dist/` manifests, relative HTML asset refs, icons, and zero `.map`/`.ts`/`.tsx`/`node_modules` leaks.
- `npm run package:chrome` — Verifies & packages Chrome into `release/QuickFlow-Chrome.zip` & `dist/quickflow-chrome-v1.0.0.zip`.
- `npm run package:firefox` / `npm run package:xpi` — Verifies & packages Firefox into `release/QuickFlow-Firefox.zip`, `dist/quickflow-firefox-v1.0.0.zip`, and `dist/quickflow-firefox-v1.0.0.xpi`.
- `npm run package:all` — Runs both `package:chrome` and `package:firefox`.

### Documentation Portal (Independent)
- `npm run docs:dev` — Starts VitePress documentation dev server (`vitepress dev docs --port=4174`).
- `npm run docs:build` — Generates static GitHub Pages documentation inside `docs/.vitepress/dist/` without touching `chrome-dist/` or `firefox-dist/`.
- `npm run docs:preview` — Previews the built static documentation site locally (`vitepress preview docs --port=4175`).

### Code Quality & Automated Tests
- `npm run typecheck` / `npm run lint` — Runs strict TypeScript compiler checks (`tsc --noEmit`).
- `npm test` — Runs all 29 Vitest suites (`vitest run`).

---

## Build Isolation Guarantees

- Running `npm run docs:build` never deletes or modifies `chrome-dist/` or `firefox-dist/`.
- Running `npm run clean`, `npm run build`, or `npm run package:all` never touches `docs/` or `docs/.vitepress/dist/`.
- `tsconfig.json` excludes `docs`, `dist`, `chrome-dist`, and `firefox-dist` cleanly.
