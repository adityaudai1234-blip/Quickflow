---
title: Chrome & Firefox Compatibility
description: Architecture, manifest differences, permission models, download encoding, and packaging guarantees across Google Chrome MV3 and Mozilla Firefox WebExtensions.
---

# Chrome & Firefox Compatibility

QuickFlow compiles from **one shared TypeScript codebase** into two verified Manifest V3 distributions via `IBrowserCompatibilityAdapter`.

---

## Side-by-Side Target Comparison

| Feature / Property | Google Chrome (`chrome-dist/`) | Mozilla Firefox (`firefox-dist/`) |
| :--- | :--- | :--- |
| **Manifest Version** | Manifest V3 (`manifest_version: 3`) | Manifest V3 (`manifest_version: 3`) |
| **Minimum Version** | Chrome `116` (`minimum_chrome_version`) | Firefox `128.0` (`strict_min_version`) |
| **Extension ID** | Assigned by Chrome / Web Store | `quickflow@automation.dev` (`browser_specific_settings.gecko.id`) |
| **Background Runtime** | ESM Service Worker (`"service_worker": "background/background.js"`, `"type": "module"`) | IIFE Background Script (`"scripts": ["background/background.js"]`) |
| **Required Permissions** | `storage`, `activeTab`, `contextMenus` | `storage`, `activeTab`, `contextMenus` |
| **Optional Permissions** | `tabs`, `scripting`, `notifications`, `downloads` | `tabs`, `scripting`, `notifications`, `downloads` |
| **Optional Host Access** | `https://*/*`, `http://*/*` | `https://*/*`, `http://*/*` |
| **Content Script Bundle** | IIFE `content/content.js` (`chrome116` target) | IIFE `content/content.js` (`firefox128` target) |
| **Generated Download URL** | Base64 `data:` encoding (`<= 10 MB`, no SW `URL.createObjectURL`) | Tracked Blob URL (`URL.createObjectURL`, revoked on settle) |
| **Local File Picker** | Standard `<input type="file">` (runtime-only `File` handles) | Standard `<input type="file">` (runtime-only `File` handles) |
| **Completed Download Rename** | **Unsupported** by MV3 API | **Unsupported** by MV3 API |
| **Release Artifacts** | `release/QuickFlow-Chrome.zip`, `dist/quickflow-chrome-v1.0.0.zip` | `release/QuickFlow-Firefox.zip`, `dist/quickflow-firefox-v1.0.0.{zip,xpi}` |

---

## Firefox MV3 Permission Hygiene

Firefox MV3 strictly rejects `"alarms"`, `"storage"`, and `"unlimitedStorage"` inside `optional_permissions` (emitting manifest validation warnings). QuickFlow's `scripts/verify-builds.mjs` automatically enforces this rule on every build so `firefox-dist/manifest.json` passes Firefox validation with zero warnings.

---

## Browser Feature Detection Matrix

- **Extension UI & Canvas**: Identical React 19 + XYFlow 12 + Tailwind v4 interface.
- **DOM Extraction, Structured Data & Pagination**: Identical isolated content-script engines (`chrome.scripting` / `browser.scripting`).
- **Transformation & File Reading**: Identical pure TypeScript services (`TextDecoder`, RFC-4180 CSV, `JSON.parse()`).
- **Web Preview (`npm run dev` / `npm run build:web`)**: Runs UI, editor, transformation previews, and local file pickers cleanly via `createPreviewAdapter()` while multi-tab live browser actions require Chrome or Firefox extension builds.

---

## Signing & Distributing `.xpi` Packages

Standard **Firefox Release** requires Mozilla cryptographic signing for permanent `.xpi` installation:
- **Development / QA (All Firefox editions)**: Load `firefox-dist/manifest.json` or `dist/quickflow-firefox-v1.0.0.xpi` temporarily in `about:debugging#/runtime/this-firefox`.
- **Signed Distribution**: Submit via AMO or run `web-ext sign` with your Mozilla Add-ons JWT credentials (`npm run build:firefox` first).
- **Unsigned Permanent Install**: Works only on Firefox Developer Edition, Nightly, or ESR when `xpinstall.signatures.required` is toggled `false` in `about:config`.
