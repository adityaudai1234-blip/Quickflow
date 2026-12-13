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
- Chrome Web Store archive: `dist/quickflow-chrome-v1.0.0.zip`
- Firefox Add-ons (AMO) archive: `dist/quickflow-firefox-v1.0.0.zip` (and `dist/quickflow-firefox-v1.0.0.xpi`)

---

## 2. Loading Unpacked Extensions

### Google Chrome
1. Open `chrome://extensions`.
2. Toggle **Developer mode** ON (top right).
3. Click **Load unpacked** and select `<repo>/chrome-dist`.
4. Confirm QuickFlow `1.0.0` loads with zero manifest or Service Worker errors.

### Mozilla Firefox
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...**.
3. Select `<repo>/firefox-dist/manifest.json`.
4. Confirm QuickFlow `1.0.0` loads and note the temporary extension UUID.

---

## 3. Manual Verification Checklists

### Chrome MV3 Checklist
- [ ] Toolbar icon opens popup (`popup/index.html`) cleanly with no console errors.
- [ ] Clicking **Open Full Editor** opens `index.html` in a tab; keyboard shortcuts (`Alt+Shift+Q`, `Alt+Shift+W`) work.
- [ ] Right-clicking any HTTPS webpage shows QuickFlow context menu items (`Open with QuickFlow`, `Create Workflow for Current Page`, `Run Workflow`, etc.).
- [ ] Right-clicking a restricted page (`chrome://extensions`) safely notifies rather than attempting injection.
- [ ] Settings -> Permissions requests and revokes optional `tabs`, `scripting`, `notifications`, and `https://*/*` permissions cleanly.
- [ ] Creating, saving, reloading the extension, and reopening preserves workflows, folders, tags, and preferences.
- [ ] Running a live workflow (New Tab -> Navigate -> Type Text -> Click -> Get Text -> Condition -> Loop) executes against a real webpage.
- [ ] Running multi-page extraction (`extract_across_pages` / `pagination_loop`), infinite scroll, result combining, and duplicate removal completes within `maxPages`/`maxRecords` limits cleanly.
- [ ] Running a Phase 14 template (**Product Data Cleaner**, **Product Data Mapping**, **Filter and Sort Products**, **Generate CSV Export**, or **Generate JSON Report**) cleans/transforms records without mutating raw extracted variables and produces valid `GeneratedFileData` payloads (`csvContent`, `jsonContent`, `generatedFile`) cleanly in local memory.
- [ ] Requesting optional `downloads` permission in Settings -> Permissions or the **Downloads** dashboard succeeds and unlocks Phase 15 templates (**Extract Products & Download CSV**, **Download URL & Wait for Completion**, **Batch Download Images**), verifying files save cleanly inside `Downloads/quickflow/*` via Base64 `data:` fallback in Chrome SW without deleting disk files on **Clear History**.
- [ ] Phase 16 local file workflows (**Import and Read CSV Workflow**, **Import and Process JSON Data**, **Read and Process Text File**, **Re-import and Verify Downloaded File**) prompt for explicit user file selection, display bounded live previews (CSV table, collapsible JSON tree, text preview, metadata), verify downloaded files against records without touching disk automatically, and leave workflow variables intact on validation errors or picker cancel.
- [ ] Phase 17 advanced file management (**Downloads** categories/tags/pins/search/cleanup dry-run preview, **Generate Dynamic Filename** live template preview, honest MV3 `rename_download` notice, and explicit confirmation modal before `remove_downloaded_file`) works reliably without deleting disk files on history cleanup.
- [ ] Clicking **Stop** mid-run cancels cleanly; breakpoints & Step Over pause and inspect live variables.
- [ ] Terminating the Service Worker mid-run in `chrome://extensions` ("Inspect views: service worker" -> close/restart) marks the interrupted run as `failed` cleanly on restart without auto-replaying clicks.
- [ ] Exporting a workflow containing a `sensitive: true` variable replaces its value with `""`; importing previews collisions and rejects malformed JSON.

### Firefox WebExtensions MV3 Checklist
- [ ] Toolbar icon opens popup (`popup/index.html`) cleanly with no console errors.
- [ ] `Open Full Editor` and global commands work cleanly.
- [ ] Context menu entries appear and launch workflows/editor cleanly.
- [ ] Optional permissions prompt appears when granting `tabs` / `scripting` / `notifications` / `downloads` / host permissions in Settings -> Permissions.
- [ ] Live DOM automation, structured extraction, multi-page pagination, and Phase 15 file downloads (`download_file`, `download_generated_file`, `download_multiple_files`, `on_download_completed`) complete cleanly on `https://` pages and report clear errors on `about:*` restricted pages.
- [ ] Phase 16 `<input type="file">` picker, CSV/JSON/TXT parsing (`read_csv_file`, `read_json_file`, `read_text_file`, `parse_csv_content`, `parse_json_content`), **File Preview** table/JSON tree, and **Downloads -> Verify & Preview Local File** work smoothly in Firefox without File System Access API dependency.
- [ ] Phase 17 browser download actions (`show`, `open`, `removeFile` with confirmation) and metadata organization/search/cleanup behave consistently across Chrome and Firefox WebExtensions APIs.
- [ ] Desktop notifications display `icons/icon-48.png` properly when `notifications` permission is granted.
- [ ] Exporting and importing `.json` files works via file picker and drag-and-drop.

---

## 4. Store Submission Checklists

### Chrome Web Store
- Upload `dist/quickflow-chrome-v1.0.0.zip`.
- Verify `manifest.json` contains no unused permissions (`storage`, `activeTab`, `contextMenus` required; others optional).
- Provide single-purpose description, privacy disclosure (100% local storage, zero remote telemetry), and justification for optional `scripting` / host permissions.
- Confirm zero remote code execution or external script loading.

### Firefox Add-ons (AMO)
- Upload `dist/quickflow-firefox-v1.0.0.zip` alongside clean source archive (`git archive`) if requested for AMO review because Vite/esbuild bundle JS output.
- Verify `browser_specific_settings.gecko.id` (`quickflow@automation.dev`) and `strict_min_version` (`128.0`) are set in `firefox-dist/manifest.json`.
- Confirm zero `eval()` / `new Function()` or unbundled dev artifacts.
