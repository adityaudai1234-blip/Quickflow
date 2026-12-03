# QuickFlow Extension Architecture (Cross-Browser)

QuickFlow supports both **Google Chrome (Manifest V3)** and **Mozilla Firefox (WebExtensions MV3)** from a single shared TypeScript/React codebase.

## Browser Engine Matrix

| Feature | Google Chrome Target (`chrome-dist/`) | Mozilla Firefox Target (`firefox-dist/`) | Shared Layer Abstraction |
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

- `npm run clean`: Safely cleans `chrome-dist/` and `firefox-dist/`
- `npm run build:chrome`: Builds and verifies the Chrome MV3 extension (`chrome-dist/`) without modifying `firefox-dist/`
- `npm run build:firefox`: Builds and verifies the Firefox WebExtensions MV3 build (`firefox-dist/`) without modifying `chrome-dist/`
- `npm run build`: Cleans both distribution folders, builds Chrome and Firefox targets, and verifies all manifest/asset references
- `npm run build:web`: Builds the standalone Vite web preview (`dist/`)

## Loading Unpacked Extensions

- **Chrome**: Open `chrome://extensions`, enable Developer Mode, click **Load unpacked**, and select `chrome-dist/`.
- **Firefox**: Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on...**, and select `firefox-dist/manifest.json`.
