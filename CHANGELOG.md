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
- **Phase 10**: Dedicated dual-target build pipeline (`build:chrome`, `build:firefox`), manifest verification, Firefox MV3 `optional_permissions` fix (removed invalid `"alarms"` entry), and zero-sourcemap packaging.
- **Phase 11 (Advanced Data Extraction Foundation)**: Added `extract_text`, `extract_multiple`, `extract_link`, `extract_image_url`, `extract_attribute`, and `extract_element_info` nodes with content-script DOM extraction services and live selector testing.
- **Phase 12 (Structured Data & Table Extraction)**: Added `extract_html_table`, `extract_table_rows`, `extract_table_columns`, `extract_json_ld`, `extract_microdata`, `extract_open_graph`, `extract_meta_tags`, `extract_repeating_records`, and `build_structured_object` with read-only extraction previews and prototype-pollution guards.
- **Phase 13 (Advanced Extraction & Pagination)**: Added `pagination_loop`, `click_next_page`, `navigate_next_page`, `wait_for_page_change`, `detect_pagination`, `extract_across_pages`, `combine_extracted_results`, and `remove_duplicate_records` supporting next buttons, next URLs, URL patterns, and infinite scroll with safe recovery checkpoints.
- **Phase 14 (Data Transformation & Export)**: Added 21 local transformation and export nodes (`clean_text`, `remove_empty_values`, `remove_empty_records`, `normalize_data`, `filter_records`, `sort_records`, `select_fields`, `rename_fields`, `merge_objects`, `split_data`, `group_records`, `aggregate_data`, `format_numbers`, `format_dates`, `replace_text`, `extract_text_patterns`, `convert_data_types`, `map_columns`, `generate_csv`, `generate_json`, `generate_text_file`) plus interactive column mapping and bounded previews.
- **Phase 15 (File Operations Foundation)**: Added 11 download & event nodes (`download_file`, `download_generated_file`, `download_multiple_files`, `wait_for_download`, `cancel_download`, `get_download_info`, `list_recent_downloads`, `delete_download_history`, `on_download_started`, `on_download_completed`, `on_download_failed`), **Downloads** dashboard, Chrome SW Base64 fallback, and queue controls.
- **Phase 16 (File Reading & Processing)**: Added 9 local file reading & validation nodes (`select_file`, `read_text_file`, `read_csv_file`, `read_json_file`, `parse_csv_content`, `parse_json_content`, `get_file_metadata`, `validate_file`, `read_downloaded_file`), non-persistent runtime `File` handles, BOM/UTF-16 decoding, and bounded table/JSON tree previews.
- **Phase 17 (Advanced File Management)**: Added 10 file management nodes (`rename_download`, `generate_filename`, `resolve_filename_conflict`, `organize_download_records`, `search_downloads`, `delete_download_history_entry`, `remove_downloaded_file`, `clean_download_history`, `get_download_statistics`, `batch_manage_downloads`), filename templates, categories/tags/pins, and confirmation-gated disk actions.
- **Phase 18 (Integration, Testing & Optimization)**:
  - Audited 100% parity across all 90 nodes (schema, `NODE_REGISTRY`, `NodeExecutorRegistry`, `RetrySafetyManager`, palette, and properties UI).
  - Hardened resource cleanup (`DownloadResourceManager`, deferred Blob URL revocation on UI exports, abort-aware DOM wait observers, guaranteed pagination state teardown in `WorkflowRunner`, and `ExecutionLimits` pass-through in `WorkflowEngine`).
  - Hardened `migrateWorkflow` against corrupted nodes, dangling edges, non-finite coordinates, and prototype-pollution payloads.
  - Added Escape dismissal and ARIA dialog accessibility across all modals (`ExecutionReportModal`, `MoveFolderModal`, `RenameWorkflowModal`, `RunNoticeModal`, `UnsavedChangesModal`) and `aria-label` controls in panels/logs.
  - Updated packaging (`release/QuickFlow-Chrome.zip` & `release/QuickFlow-Firefox.zip`), documentation, Chrome/Firefox manual checklists, and comprehensive Phase 18 end-to-end integration tests.

