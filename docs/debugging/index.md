---
title: Debugger & Recovery
description: Use breakpoints, step-over execution, live variable inspection, execution logs, single-node retries, and MV3 Service Worker recovery checkpoints in QuickFlow.
---

# Debugging & Safe Recovery

QuickFlow includes an interactive debugger built directly into the extension studio (`DebugController`, `BreakpointManager`, `ExecutionSnapshotManager`, and `RecoveryManager`).

---

## Breakpoints & Step Execution (`Ctrl+Shift+D`)

1. Right-click any node on the canvas (or select it in the Debugger drawer) and toggle **Breakpoint**.
2. Click **Step / Debug** instead of standard **Run** (or enable `pauseOnEntry`).
3. Execution pauses cleanly right before executing a breakpointed node, displaying:
   - Live variable map (`VariableManager` state, with `sensitive: true` values masked as `[REDACTED]`).
   - Last completed node inputs/outputs and duration (`ms`).
   - Current loop/pagination indices (`$currentPage`, `$loopIndex`).
4. While paused you can:
   - **Step Over**: Execute the current block and pause on the next block.
   - **Step Into / Out**: Inspect iterations inside `Loop` or `Pagination Loop` bodies.
   - **Resume**: Run normally until the next breakpoint or workflow completion.
   - **Stop (`Escape`)**: Cancel cleanly and release the runner execution lock.

<div class="qf-screenshot-placeholder">
  <strong>Screenshot Placeholder:</strong> QuickFlow Debugger Drawer paused on a breakpoint showing live variables and Step / Resume controls.<br />
  <em>Recommended capture size: 1200×680px</em>
</div>

---

## Execution Logs & History Retention (`Ctrl+Shift+L`)

- **Logs View**: Filters step logs by level (`debug`, `info`, `success`, `warning`, `error`) and category (`workflow`, `browser`, `pagination`, `transformation`, `download`, `file_reading`, `recovery`, etc.).
- **Single-Node Retry (`RetrySafetyManager`)**: Read-only and deterministic nodes (`safe`) can be retried individually after transient errors; side-effect actions (`click_element`, `type_text`, `navigate`) are marked `conditional`/`unsafe` so accidental double-clicks or duplicate submissions are prevented.
- **Retention Controls (`RetentionSettings`)**: Configurable ceilings (`maxLogsPerExecution`, `maxHistoryRecords`, `maxSnapshots`) prevent unbounded `storage.local` growth.

---

## MV3 Worker Suspension & Safe Recovery (`RecoveryManager`)

Because Chrome MV3 suspends idle Service Workers, QuickFlow checkpoints run state to `storage.session` / `storage.local`:

- If a worker restarts mid-run, `WorkflowEngine.recoverInterruptedExecution()` transitions stale `running` runs cleanly to `failed` with clear recovery diagnostics instead of leaving hung UI locks.
- **Ambiguous Transition Guard (`AMBIGUOUS_RECOVERY_STATE`)**: If suspension happened while `paginationState.lastCheckpointPhase === 'navigating_next'`, automatic replay is explicitly blocked so QuickFlow never blindly replays a next-page click twice.

---

## Inspecting Browser Extension Consoles

### Google Chrome (`chrome://extensions/`)
1. Open `chrome://extensions/` with Developer Mode ON.
2. Click **Inspect views: service worker** on the QuickFlow card to view background execution logs and runtime errors.
3. Right-click inside the QuickFlow popup or studio tab → **Inspect** for UI console and React logs.

### Mozilla Firefox (`about:debugging`)
1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Inspect** next to **QuickFlow** (`quickflow@automation.dev`) to attach Firefox Add-on DevTools to `background/background.js` and `storage.local`.
3. Press **`Ctrl+Shift+J`** (`Cmd+Shift+J` on macOS) to open the **Browser Console** for extension-level manifest diagnostics.
