---
title: Changelog
description: Complete Phase 1 through Phase 18 release history for QuickFlow v1.0.0.
---

# Changelog

All notable engineering milestones of **QuickFlow (`v1.0.0`)** from Phase 1 through Phase 18.

---

## [1.0.0] — Cross-Browser Production Release

### Phase 18 — Integration, Testing & Optimization
- Audited 100% parity across all **90 nodes** (`schema.ts`, `NODE_REGISTRY`, `NodeExecutorRegistry`, `RetrySafetyManager`, palette, and properties UI).
- Hardened resource cleanup (`DownloadResourceManager`, deferred `URL.revokeObjectURL` on UI exports, abort-aware DOM wait observers, `try/finally` pagination state teardown in `WorkflowRunner`, and `limits` forwarding in `WorkflowEngine`).
- Hardened `migrateWorkflow` against corrupted records, prototype-pollution keys, dangling edges, and non-finite viewport coordinates while remaining compatible with v1.0.0 schemas.
- Added Escape dismissal and ARIA dialog attributes across modals (`ExecutionReportModal`, `MoveFolderModal`, `RenameWorkflowModal`, `RunNoticeModal`, `UnsavedChangesModal`) plus `aria-label` controls in panels and logs.
- Added release archives (`release/QuickFlow-Chrome.zip`, `release/QuickFlow-Firefox.zip`), comprehensive Phase 18 end-to-end tests (`src/test/phase18IntegrationAndOptimization.test.ts`), and the VitePress GitHub Pages documentation portal.

### Phase 17 — Advanced File Management
- Added 10 file management nodes (`rename_download`, `generate_filename`, `resolve_filename_conflict`, `organize_download_records`, `search_downloads`, `delete_download_history_entry`, `remove_downloaded_file`, `clean_download_history`, `get_download_statistics`, `batch_manage_downloads`).
- Built `FilenameTemplateEngine`, conflict detection, categories/tags/pins, known vs unknown byte totals, and explicit confirmation gates for disk actions.

### Phase 16 — File Reading & Processing
- Added 9 local reading & validation nodes (`select_file`, `read_text_file`, `read_csv_file`, `read_json_file`, `parse_csv_content`, `parse_json_content`, `get_file_metadata`, `validate_file`, `read_downloaded_file`).
- Implemented user-only `<input type="file">` picking, non-persistent runtime `File` handles (`FILE_REFERENCE_EXPIRED` safe), strict UTF-8/UTF-16 decoding, RFC-4180 CSV parsing, native `JSON.parse()` depth caps, and bounded table/JSON previews.

### Phase 15 — File Operations Foundation
- Added 11 download & event nodes (`download_file`, `download_generated_file`, `download_multiple_files`, `wait_for_download`, `cancel_download`, `get_download_info`, `list_recent_downloads`, `delete_download_history`, `on_download_started`, `on_download_completed`, `on_download_failed`).
- Added the **Downloads** dashboard, bounded queue (`1–5x`), Chrome SW Base64 `data:` download encoding, and metadata-only history cleanup.

### Phase 14 — Data Transformation & Export
- Added 21 local transformation & export nodes (`clean_text` through `generate_text_file`), `SafePathAndRegex` ReDoS protection, interactive **Map Columns** editor, and live bounded transformation previews.

### Phase 13 — Advanced Extraction & Pagination
- Added 8 pagination & aggregation nodes (`pagination_loop`, `click_next_page`, `navigate_next_page`, `wait_for_page_change`, `detect_pagination`, `extract_across_pages`, `combine_extracted_results`, `remove_duplicate_records`) with `MutationObserver` waits and `AMBIGUOUS_RECOVERY_STATE` checkpoint protection.

### Phase 12 — Structured Data & Table Extraction
- Added 9 structured nodes (`extract_html_table`, `extract_table_rows`, `extract_table_columns`, `extract_json_ld`, `extract_microdata`, `extract_open_graph`, `extract_meta_tags`, `extract_repeating_records`, `build_structured_object`) with `colspan`/`rowspan` expansion, nested-table isolation, and read-only previews.

### Phase 11 — Advanced Data Extraction Foundation
- Added 6 DOM extraction nodes (`extract_text`, `extract_multiple`, `extract_link`, `extract_image_url`, `extract_attribute`, `extract_element_info`) and live selector testing.

### Phases 1–10 — Studio Foundation, Engine, Debugger, Security & Dual MV3 Builds
- Built the React 19 + XYFlow 12 + Zustand studio, local-first storage, `IBrowserCompatibilityAdapter` (Chrome MV3 ESM SW + Firefox MV3 IIFE scripts), `SafeExpressionEvaluator`, breakpoints/step debugger, curated templates, customizable shortcuts, pure-Node `.zip`/`.xpi` packager, and Firefox `optional_permissions` fix.
