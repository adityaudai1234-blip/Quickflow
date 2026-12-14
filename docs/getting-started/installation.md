---
title: Installation (Chrome & Firefox)
description: Step-by-step instructions to build, verify, and load QuickFlow in Google Chrome and Mozilla Firefox, including permanent vs temporary installation notes.
---

# Installation (Chrome & Firefox)

QuickFlow compiles separate Manifest V3 distributions for **Google Chrome** (`chrome-dist/`) and **Mozilla Firefox** (`firefox-dist/`), plus release ZIP and `.xpi` archives.

::: tip Prerequisites for Building from Source
To build the extension locally, you need **Node.js `>= 20.x`** (tested on `v22.x`) and **npm `>= 10.x`**:
```bash
npm install
npm run build
```
`npm run build` cleans and creates both `chrome-dist/` and `firefox-dist/` and runs `scripts/verify-builds.mjs`.
:::

---

## Installing in Google Chrome

1. Obtain the Chrome distribution (`chrome-dist/` via `npm run build:chrome`, or extract `release/QuickFlow-Chrome.zip` / `dist/quickflow-chrome-v1.0.0.zip` into a dedicated folder containing `manifest.json` at its root).
2. Open Google Chrome and navigate to:
   ```text
   chrome://extensions/
   ```
3. Enable **Developer mode** using the toggle in the top-right corner.
4. Click **Load unpacked**.
5. Select the **`chrome-dist/`** directory (or the extracted archive directory containing `manifest.json`).
6. Confirm **QuickFlow — Visual Workflow Automation (1.0.0)** appears with **0 errors**.
7. *(Optional)* Click the Chrome Extensions puzzle icon and **Pin** QuickFlow to your toolbar.

<div class="qf-screenshot-placeholder">
  <strong>Screenshot Placeholder:</strong> Chrome Extensions Page (<code>chrome://extensions/</code>) showing Developer Mode enabled and QuickFlow loaded from <code>chrome-dist/</code> with zero manifest errors.<br />
  <em>Recommended capture size: 1200×700px</em>
</div>

### Granting Optional Chrome Permissions

By default, QuickFlow requests only `storage`, `activeTab`, and `contextMenus` at install time. To unlock multi-tab navigation, cross-tab scripting, desktop notifications, or downloads:

1. Open QuickFlow **Settings** (`Alt+Shift+Q` -> Settings icon, or extension details -> **Extension options**).
2. Open the **Permissions** panel and grant the optional permissions you need (`tabs`, `scripting`, `notifications`, `downloads`, and `https://*/*` / `http://*/*`).
3. Approve Chrome's native permission dialog.

---

## Installing in Mozilla Firefox

### Option A: Load Temporary Add-on (Standard Release, Dev, or Nightly)

Temporary loading works on **all editions of Mozilla Firefox (`>= 128.0`)** without signing:

1. Build or obtain the Firefox bundle:
   ```bash
   npm run build:firefox
   # Optional: also package .zip and .xpi
   npm run package:xpi
   ```
2. Open Mozilla Firefox and navigate to:
   ```text
   about:debugging#/runtime/this-firefox
   ```
3. Click **Load Temporary Add-on...**.
4. Navigate into **`firefox-dist/`** and select **`manifest.json`** *(or choose `dist/quickflow-firefox-v1.0.0.xpi`)*.
5. Confirm **QuickFlow — Visual Workflow Automation** appears under **Temporary Extensions** with Gecko ID `quickflow@automation.dev`.

::: warning Temporary Add-on Lifecycle
Temporary add-ons loaded through `about:debugging` are automatically unloaded when Firefox closes or restarts. After rebuilding `firefox-dist/`, click **Reload** on the QuickFlow card inside `about:debugging`.
:::

### Option B: Packaged `.xpi` & Store Distribution Limitations

Mozilla requires cryptographic add-on signing for permanent installation in **standard Firefox Release**:

| Firefox Edition | Unsigned `.xpi` via `about:addons` | Temporary Load (`about:debugging`) | Signed `.xpi` (AMO) |
| :--- | :--- | :--- | :--- |
| **Firefox Release (Standard)** | **Blocked** by Mozilla signing policy | Supported (until browser restart) | Permanent install supported |
| **Firefox Developer Edition / Nightly / ESR** | Supported only if `xpinstall.signatures.required` = `false` in `about:config` | Supported | Permanent install supported |

::: warning Important Distribution Notice
Do **not** expect an unsigned local build (`dist/quickflow-firefox-v1.0.0.xpi`) to stay permanently installed in standard Firefox Release. Permanent installation in standard Firefox requires signing the `.xpi` through Mozilla Add-ons (AMO) (`web-ext sign`) or installing from the official extension store listing.
:::

---

## Next Steps

- [Build Your First Workflow](/getting-started/first-workflow)
- [Review Chrome & Firefox Manifest Differences](/browser-compatibility/)
- [Troubleshoot Loading or Permission Issues](/debugging/troubleshooting)
