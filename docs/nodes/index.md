---
title: Workflow Node Reference (90 Blocks)
description: Complete catalog of all 90 implemented QuickFlow workflow nodes across 11 categories, handles, and automation phases.
---

# Workflow Node Reference

QuickFlow ships with **90 verified workflow blocks** registered across `src/core/workflow/nodeRegistry.ts`, `src/core/workflow/schema.ts`, `src/core/execution/NodeExecutorRegistry.ts`, and `src/core/execution/RetrySafetyManager.ts`.

Every node documented here corresponds directly to an implemented node executor in QuickFlow.

## Categories at a Glance

| Reference Page | Registry Categories | Node Count | Phases |
| :--- | :--- | :---: | :--- |
| [Core & Logic](/nodes/core) | `flow`, `logic`, `data` (`set_variable`) | 8 | Phases 1–7 |
| [Browser Automation](/nodes/browser-automation) | `browser`, `data` (`get_*`) | 8 | Phases 4–5 |
| [Data Extraction](/nodes/data-extraction) | `data_extraction` | 6 | Phase 11 |
| [Structured Data](/nodes/structured-data) | `structured_data` | 9 | Phase 12 |
| [Pagination](/nodes/pagination) | `pagination` | 8 | Phase 13 |
| [Data Transformation & Export](/nodes/data-transformation) | `data_transformation` | 21 | Phase 14 |
| [File Operations & Events](/nodes/file-operations) | `file_operations` | 11 | Phase 15 |
| [File Reading & Validation](/nodes/file-reading) | `file_reading` | 9 | Phase 16 |
| [Advanced File Management](/nodes/file-management) | `advanced_file_management` | 10 | Phase 17 |
| **Total** | **11 Categories** | **90 Nodes** | **Phases 1–18** |

---

## Standard Documentation Structure

Each node entry documents:
1. **Node Name & Key** — Exact display label and `NodeType` identifier.
2. **Description & Purpose** — What it executes and when to use it.
3. **Inputs & Outputs** — Graph handles (`input`, `output`, `true`/`false`, `body`/`complete`) and consumed/written workflow variables.
4. **Configuration Options** — Real keys defined in `src/core/workflow/schema.ts`.
5. **Example Usage & Workflow Example** — Concrete configuration and pipeline placement.
6. **Common Errors & Limitations** — Bounds, error codes, and browser/MV3 constraints.

---

## Browser Capability Boundaries Notice

- **Notifications**: Desktop notifications are configured via QuickFlow **Settings** and `IBrowserCompatibilityAdapter.notifications` (optional permission `notifications`), rather than a standalone workflow node.
- **Clipboard / Native OS File Rename**: Arbitrary OS clipboard write nodes and post-completion disk `downloads.rename()` are **not** supported in cross-browser MV3 WebExtensions; see [File Operations Limitations](/file-operations/#understanding-browser-file-access-limitations).
