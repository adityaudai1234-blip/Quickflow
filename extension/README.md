# QuickFlow Extension Architecture (Cross-Browser)

QuickFlow is designed from the ground up to support both **Google Chrome** and **Mozilla Firefox**.

## Browser Engine Matrix

| Feature | Google Chrome Target | Mozilla Firefox Target | Shared Layer Abstraction |
|---|---|---|---|
| Manifest Version | MV3 (`manifest_version: 3`) | MV3 / MV2 Compatible | Isolated JSON manifests |
| Background Context | Service Worker (`type: "module"`) | Background scripts / Event Page | `IBrowserCompatibilityAdapter` |
| Storage Engine | `chrome.storage.local` / `sync` | `browser.storage.local` / `sync` | `IBrowserStorageArea` |
| Script Injection | `chrome.scripting.executeScript` | `browser.scripting.executeScript` | `IBrowserScripting` |
| Tabs API | `chrome.tabs.*` (callback or promise) | `browser.tabs.*` (native promise) | `IBrowserTabs` |
| Development Mode | Local Web preview with localStorage fallback | Local Web preview with localStorage fallback | `browserAdapter` |

## Packaging Strategy

1. `npm run build`: Bundles the React application to `dist/`.
2. Chrome bundle: Copies `dist/` and layers `extension/chrome/manifest.json`.
3. Firefox bundle: Copies `dist/` and layers `extension/firefox/manifest.json`.
