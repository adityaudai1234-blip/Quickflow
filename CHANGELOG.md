# Changelog

All notable releases of QuickFlow are documented in this file.

## [1.0.0] — Cross-Browser Production Release

### Highlights
- **Phases 1–2**: Project foundation, React Flow visual canvas, node registry, edge connections, properties panel, undo/redo, and graph validation.
- **Phase 3**: Workflow dashboard, folders, persistence adapter, autosave, duplication, search, and JSON export/import.
- **Phase 4**: Cross-browser WebExtensions MV3 architecture (`chromeAdapter`, `firefoxAdapter`, `previewAdapter`), background router, context menus, commands, optional permissions, and dual Chrome/Firefox build scripts.
- **Phase 5**: Browser automation engine (`WorkflowEngine`, `WorkflowRunner`, `BrowserActionService`, `ContentScriptBridge`) with tab navigation, clicks, typing, waits, and extraction.
- **Phase 6**: Variables, `{{dynamic}}` interpolation, nested AND/OR condition groups, safe expression evaluator, loops (`count`, `for_each`, `while`, `elements`), and `break`/`continue`.
- **Phase 7**: Debugging, breakpoints, Pause/Resume/Step controls, live variable inspection, execution history, retention controls, single-node retry safety, and MV3 recovery snapshots.
- **Phase 8**: Curated templates gallery, tags, favorites, bulk organization, customizable in-app shortcuts, preferences persistence, and interactive tutorial.
- **Phase 9 (Release Hardening & Packaging)**:
  - Synchronized optional `notifications` permission across manifests, `permissionCatalog`, `SettingsModal`, and adapters; fixed notification icon path (`icons/icon-48.png`).
  - Added MV3 `runtime.onStartup` lifecycle re-initialization and bounded execution ID tracking in the background script.
  - Hardened JSON import inspection and ingestion against oversized payloads (>5 MB), >200-workflow bundles, excessive node/edge counts, and prototype-pollution keys; blocked unsafe URL schemes (`javascript:`, `data:`, `vbscript:`, `file:`) during workflow validation; redacted sensitive variable references in `type_text` logs.
  - Memoized `QuickFlowEdge`, converted `BottomStatusBar` to granular Zustand selectors, and added Escape-key & ARIA dialog accessibility across modals.
  - Added pure-Node release packaging (`npm run package:chrome`, `npm run package:firefox`, `npm run package:all`), CI workflow, documentation suite, and Phase 9 security/parity/E2E automated tests.
