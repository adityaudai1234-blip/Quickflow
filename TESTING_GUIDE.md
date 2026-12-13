# QuickFlow Real-Browser Testing & Release Guide

Automated Vitest suites verify logic, validation, security hardening, and mocked Chrome/Firefox adapter contracts. Real browser behavior, DOM timing, permission prompts, and extension packaging **must be manually verified** in actual Google Chrome and Mozilla Firefox builds before store submission.

---

## 1. Preparing Release Builds

```bash
npm run typecheck
npm test
npm run package:all
```

Expected outputs:
- Unpacked Chrome MV3 extension: `chrome-dist/`
- Unpacked Firefox MV3 extension: `firefox-dist/`
- Clean Chrome release archive: `release/QuickFlow-Chrome.zip` (and `dist/quickflow-chrome-v1.0.0.zip`)
- Clean Firefox release archive: `release/QuickFlow-Firefox.zip` (and `dist/quickflow-firefox-v1.0.0.zip` + `.xpi`)

Verify archive integrity and clean packaging (confirming `manifest.json` at root and zero `.map`, `.ts`, `.tsx`, test files, or `node_modules/`):
```bash
unzip -l release/QuickFlow-Chrome.zip
unzip -l release/QuickFlow-Firefox.zip
```

---

## 2. Loading Unpacked Extensions

### Google Chrome
1. Open `chrome://extensions`.
2. Toggle **Developer mode** ON (top right).
3. Click **Load unpacked** and select `<repo>/chrome-dist`.
4. Confirm QuickFlow `1.0.0` loads with **zero manifest or Service Worker errors**.

### Mozilla Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Select `<repo>/firefox-dist/manifest.json`.
4. Confirm QuickFlow `1.0.0` loads cleanly with ID `quickflow@automation.dev` and **zero `optional_permissions` or manifest validation warnings** in Browser Console (`Ctrl/Cmd+Shift+J`).

---

## 3. Chrome Manual Testing Checklist

- [ ] Load `chrome-dist/` unpacked at `chrome://extensions` with **Developer mode** enabled -> 0 errors, no `"Service worker registration failed"`.
- [ ] Toolbar icon opens popup (`popup/index.html`) cleanly with zero console errors.
- [ ] Clicking **Open Full Editor** opens `index.html` in a tab; keyboard shortcuts (`Alt+Shift+Q`, `Alt+Shift+W`) work.
- [ ] Right-clicking any HTTPS webpage shows QuickFlow context menu items (`Open with QuickFlow`, `Create Workflow for Current Page`, `Run Workflow`).
- [ ] Right-clicking a restricted page (`chrome://extensions`) safely notifies rather than attempting injection.
- [ ] Settings -> Permissions requests and revokes optional `tabs`, `scripting`, `notifications`, `downloads`, and `https://*/*` permissions cleanly.
- [ ] Creating, saving, reloading the extension, and reopening preserves workflows, folders, tags, and preferences.
- [ ] Running a live workflow (New Tab -> Navigate -> Type Text -> Click -> Get Text -> Condition -> Loop) executes against a real webpage.
- [ ] Running multi-page extraction (`extract_across_pages` / `pagination_loop`), infinite scroll, result combining, and duplicate removal completes within `maxPages`/`maxRecords` limits cleanly.
- [ ] Running a Phase 14 template (**Product Data Cleaner**, **Product Data Mapping**, **Filter and Sort Products**, **Generate CSV Export**, or **Generate JSON Report**) transforms records non-mutatively and produces valid `GeneratedFileData` (`csvContent`, `jsonContent`, `generatedFile`) in memory.
- [ ] With optional `downloads` granted, Phase 15 templates (**Extract Products & Download CSV**, **Download URL & Wait for Completion**, **Batch Download Images**) save files inside `Downloads/quickflow/*` via Base64 `data:` fallback in Chrome SW without deleting disk files on **Clear History**.
- [ ] Phase 16 local file workflows (**Import and Read CSV Workflow**, **Import and Process JSON Data**, **Read and Process Text File**, **Re-import and Verify Downloaded File**) prompt user file selection, display bounded live previews, and preserve prior variables if validation fails or selection is cancelled.
- [ ] Phase 17 advanced file management (categories, tags, pins, search, cleanup dry-run preview, dynamic filename preview, honest MV3 `rename_download` notice, explicit confirmation modal before `remove_downloaded_file`) executes cleanly.
- [ ] Clicking **Stop** mid-run cancels cleanly; breakpoints & Step Over pause and inspect live variables; Escape dismisses open modals/menus.
- [ ] Terminating the Service Worker mid-run in `chrome://extensions` ("Inspect views: service worker" -> terminate) marks the interrupted run as `failed` cleanly on restart without auto-replaying clicks.
- [ ] Exporting a workflow containing `sensitive: true` replaces its secret value with `""`; importing previews collisions and rejects malformed JSON.

---

## 4. Firefox Manual Testing Checklist

- [ ] Load `firefox-dist/manifest.json` via `about:debugging#/runtime/this-firefox` -> **Load Temporary Add-on...** -> 0 manifest or `optional_permissions` warnings (`"alarms"` absent).
- [ ] Inspect Add-on Console (`Ctrl/Cmd+Shift+J`) -> zero CSP errors or unhandled rejections.
- [ ] Toolbar icon opens popup (`popup/index.html`) cleanly; **Open Full Editor** and shortcuts (`Ctrl+Shift+Q`, `Alt+Shift+Q`, `Alt+Shift+W`) function properly.
- [ ] Context menu entries appear and launch workflows/editor cleanly on normal webpages.
- [ ] Settings -> Permissions triggers native Firefox optional permission prompts for `tabs`, `scripting`, `notifications`, `downloads`, and `https://*/*`.
- [ ] Live DOM automation, structured extraction, multi-page pagination, and Phase 15 file downloads (`download_file`, `download_generated_file`, `download_multiple_files`, `on_download_completed`) complete cleanly on `https://` pages and report clear errors on `about:*` restricted pages.
- [ ] Phase 16 `<input type="file">` picker, CSV/JSON/TXT parsing (`read_csv_file`, `read_json_file`, `read_text_file`, `parse_csv_content`, `parse_json_content`), **File Preview** table/JSON tree, and **Downloads -> Verify & Preview Local File** work smoothly in Firefox.
- [ ] Phase 17 browser download actions (`show`, `open`, `removeFile` with confirmation) and metadata organization/search/cleanup behave identically to Chrome.
- [ ] Desktop notifications display `icons/icon-48.png` cleanly when `notifications` permission is granted.
- [ ] Exporting/importing `.json` workflow files and restoring persisted workflows/folders/settings after closing the dashboard tab work cleanly via `browser.storage.local`.

---

## 5. Store Submission Checklists

### Chrome Web Store
- Upload `release/QuickFlow-Chrome.zip` (or `dist/quickflow-chrome-v1.0.0.zip`).
- Verify `manifest.json` contains no unused permissions (`storage`, `activeTab`, `contextMenus` required; others optional).
- Provide single-purpose description, privacy disclosure (100% local storage, zero remote telemetry), and justification for optional permissions.
- Confirm zero remote code execution or external script loading.

### Firefox Add-ons (AMO)
- Upload `release/QuickFlow-Firefox.zip` (or `dist/quickflow-firefox-v1.0.0.zip`) alongside clean source archive (`git archive`) if requested for AMO review because Vite/esbuild bundle JS output.
- Verify `browser_specific_settings.gecko.id` (`quickflow@automation.dev`) and `strict_min_version` (`128.0`) are set in `firefox-dist/manifest.json`.
- Confirm zero `eval()` / `new Function()` or unbundled dev artifacts.

