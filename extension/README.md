# QuickFlow Extension Architecture (Cross-Browser)

QuickFlow supports both **Google Chrome (Manifest V3)** and **Mozilla Firefox (WebExtensions MV3)** from a single shared TypeScript/React codebase.

## Browser Engine Matrix

| Feature | Google Chrome Target (`dist/chrome/`) | Mozilla Firefox Target (`dist/firefox/`) | Shared Layer Abstraction |
|---|---|---|---|
| Manifest Version | MV3 (`minimum_chrome_version: "116"`) | MV3 (`gecko.strict_min_version: "128.0"`) | `extension/<target>/manifest.json` |
| Background Context | Service Worker (`background/background.js`, ESM) | Event-driven Background Scripts (`background/background.js`, IIFE) | `IBrowserCompatibilityAdapter` |
| Storage Engine | `chrome.storage.local` | `browser.storage.local` | `IBrowserStorageArea` |
| Tabs & Navigation | `chrome.tabs.*` | `browser.tabs.*` | `IBrowserTabs` |
| Permissions | `chrome.permissions.*` (least-privilege + optional hosts) | `browser.permissions.*` (least-privilege + optional hosts) | `IBrowserPermissions` |
| Context Menus & Commands | `chrome.contextMenus` / `chrome.commands` | `browser.contextMenus` / `browser.commands` | `IBrowserContextMenus` / `IBrowserCommands` |
| Content Script | Isolated `content/content.js` (idempotent, restricted URL guard) | Isolated `content/content.js` (idempotent, restricted URL guard) | `messageTypes` + `messageValidation` |
| Web Preview (Dev) | `localStorage` fallback (privileged APIs unavailable) | `localStorage` fallback (privileged APIs unavailable) | `createPreviewAdapter()` |

## Build Commands

- `npm run build`: Standard web preview build (`dist/`)
- `npm run build:chrome`: Builds the unpacked Chrome MV3 extension (`dist/chrome/`)
- `npm run build:firefox`: Builds the unpacked Firefox WebExtensions MV3 build (`dist/firefox/`)
- `npm run build:all`: Builds web preview, Chrome, and Firefox targets

## Loading Unpacked Extensions

- **Chrome**: Open `chrome://extensions`, enable Developer Mode, click **Load unpacked**, and select `dist/chrome/`.
- **Firefox**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on...**, and select `dist/firefox/manifest.json`.
