import { create } from 'zustand';
import { browserAdapter } from '../core/browser/adapter';
import { sendRuntimeMessage } from '../core/browser/messaging/messageClient';
import { BreakpointManager } from '../core/execution/BreakpointManager';
import { ExecutionHistoryManager } from '../core/execution/ExecutionHistoryManager';
import { ExecutionSnapshotManager } from '../core/execution/ExecutionSnapshotManager';
import { RecoveryManager } from '../core/execution/RecoveryManager';
import {
  DEFAULT_RETENTION_SETTINGS,
  ExecutionHistoryRecord,
  NodeBreakpoint,
  RecoveryDetectionResult,
  RetentionSettings,
} from '../core/execution/types';
import { workflowStorage } from '../core/storage/adapter';
import { Workflow } from '../core/workflow/schema';
import { notify } from './toastStore';

export type DebuggerTab = 'inspector' | 'variables' | 'breakpoints' | 'timeline';

const PANEL_LAYOUT_PREFS_KEY = 'quickflow:ui:debugger_layout';
const RETENTION_LOCAL_KEY = 'quickflow:debug:retention';

interface DebuggerLayoutPrefs {
  isDebuggerOpen: boolean;
  debuggerTab: DebuggerTab;
  debuggerHeight: number;
}

function loadLayoutPrefs(): DebuggerLayoutPrefs {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(PANEL_LAYOUT_PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          isDebuggerOpen: Boolean(parsed.isDebuggerOpen),
          debuggerTab: ['inspector', 'variables', 'breakpoints', 'timeline'].includes(
            parsed.debuggerTab
          )
            ? parsed.debuggerTab
            : 'inspector',
          debuggerHeight:
            typeof parsed.debuggerHeight === 'number'
              ? Math.max(180, Math.min(520, parsed.debuggerHeight))
              : 270,
        };
      }
    }
  } catch {
    // Fallback
  }
  return {
    isDebuggerOpen: false,
    debuggerTab: 'inspector',
    debuggerHeight: 270,
  };
}

function saveLayoutPrefs(prefs: DebuggerLayoutPrefs): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PANEL_LAYOUT_PREFS_KEY, JSON.stringify(prefs));
    }
  } catch {
    // Non-fatal
  }
}

const breakpointManager = new BreakpointManager(browserAdapter.storage.local);
const historyManager = new ExecutionHistoryManager(browserAdapter.storage.local);
const snapshotManager = new ExecutionSnapshotManager(browserAdapter.storage.local);

export interface DebugUIState {
  // Breakpoints keyed by workflowId -> nodeId
  breakpointsByWorkflow: Record<string, Record<string, NodeBreakpoint>>;
  skipBreakpointsOnce: boolean;

  // Integrated Debugger Panel layout
  isDebuggerOpen: boolean;
  debuggerTab: DebuggerTab;
  debuggerHeight: number;

  // Execution History & Report Modal
  historyRecords: ExecutionHistoryRecord[];
  selectedReportRecord: ExecutionHistoryRecord | null;
  isLoadingHistory: boolean;

  // Recovery detection on startup
  recoveryDetection: RecoveryDetectionResult | null;
  isRecoveryDismissed: boolean;

  // Retention Settings
  retentionSettings: RetentionSettings;

  // Actions
  initDebugState: () => Promise<void>;
  toggleDebuggerPanel: () => void;
  setDebuggerOpen: (open: boolean) => void;
  setDebuggerTab: (tab: DebuggerTab) => void;
  setDebuggerHeight: (height: number) => void;
  setSkipBreakpointsOnce: (skip: boolean) => void;

  toggleBreakpoint: (workflowId: string, nodeId: string, label?: string) => Promise<void>;
  setBreakpointEnabled: (
    workflowId: string,
    nodeId: string,
    enabled: boolean
  ) => Promise<void>;
  clearWorkflowBreakpoints: (workflowId: string) => Promise<void>;
  syncWorkflowBreakpoints: (workflowId: string) => Promise<void>;

  loadHistory: () => Promise<void>;
  deleteHistoryRecord: (executionId: string) => Promise<void>;
  clearOldHistory: (keepCount?: number) => Promise<void>;
  setSelectedReportRecord: (record: ExecutionHistoryRecord | null) => void;

  checkRecoveryOnStartup: () => Promise<void>;
  dismissRecoveryPrompt: () => void;
  discardInterruptedExecution: (executionId: string) => Promise<void>;
  resumeInterruptedExecution: (workflow: Workflow, executionId?: string) => Promise<boolean>;

  updateRetentionSettings: (patch: Partial<RetentionSettings>) => Promise<void>;
}

export const useDebugStore = create<DebugUIState>((set, get) => {
  const initialLayout = loadLayoutPrefs();

  return {
    breakpointsByWorkflow: {},
    skipBreakpointsOnce: false,

    isDebuggerOpen: initialLayout.isDebuggerOpen,
    debuggerTab: initialLayout.debuggerTab,
    debuggerHeight: initialLayout.debuggerHeight,

    historyRecords: [],
    selectedReportRecord: null,
    isLoadingHistory: false,

    recoveryDetection: null,
    isRecoveryDismissed: false,

    retentionSettings: { ...DEFAULT_RETENTION_SETTINGS },

    initDebugState: async () => {
      const bps = await breakpointManager.loadFromStorage();
      try {
        const retData = await browserAdapter.storage.local.get<Partial<RetentionSettings>>(
          RETENTION_LOCAL_KEY
        );
        const savedRet = retData[RETENTION_LOCAL_KEY];
        if (savedRet && typeof savedRet === 'object') {
          set({
            retentionSettings: {
              ...DEFAULT_RETENTION_SETTINGS,
              ...savedRet,
            },
          });
        }
      } catch {
        // Ignore
      }
      set({ breakpointsByWorkflow: bps });
      await get().loadHistory();
      await get().checkRecoveryOnStartup();
    },

    toggleDebuggerPanel: () =>
      set((s) => {
        const next = {
          isDebuggerOpen: !s.isDebuggerOpen,
          debuggerTab: s.debuggerTab,
          debuggerHeight: s.debuggerHeight,
        };
        saveLayoutPrefs(next);
        return { isDebuggerOpen: next.isDebuggerOpen };
      }),

    setDebuggerOpen: (open) =>
      set((s) => {
        saveLayoutPrefs({
          isDebuggerOpen: open,
          debuggerTab: s.debuggerTab,
          debuggerHeight: s.debuggerHeight,
        });
        return { isDebuggerOpen: open };
      }),

    setDebuggerTab: (tab) =>
      set((s) => {
        saveLayoutPrefs({
          isDebuggerOpen: s.isDebuggerOpen,
          debuggerTab: tab,
          debuggerHeight: s.debuggerHeight,
        });
        return { debuggerTab: tab };
      }),

    setDebuggerHeight: (height) =>
      set((s) => {
        const clamped = Math.max(180, Math.min(520, height));
        saveLayoutPrefs({
          isDebuggerOpen: s.isDebuggerOpen,
          debuggerTab: s.debuggerTab,
          debuggerHeight: clamped,
        });
        return { debuggerHeight: clamped };
      }),

    setSkipBreakpointsOnce: (skip) => set({ skipBreakpointsOnce: skip }),

    toggleBreakpoint: async (workflowId, nodeId, label) => {
      await breakpointManager.toggleBreakpoint(workflowId, nodeId, label);
      const updated = breakpointManager.getAllBreakpoints();
      set({ breakpointsByWorkflow: updated });
      await get().syncWorkflowBreakpoints(workflowId);
    },

    setBreakpointEnabled: async (workflowId, nodeId, enabled) => {
      await breakpointManager.setBreakpointEnabled(workflowId, nodeId, enabled);
      const updated = breakpointManager.getAllBreakpoints();
      set({ breakpointsByWorkflow: updated });
      await get().syncWorkflowBreakpoints(workflowId);
    },

    clearWorkflowBreakpoints: async (workflowId) => {
      await breakpointManager.clearWorkflowBreakpoints(workflowId);
      const updated = breakpointManager.getAllBreakpoints();
      set({ breakpointsByWorkflow: updated });
      await get().syncWorkflowBreakpoints(workflowId);
    },

    syncWorkflowBreakpoints: async (workflowId) => {
      if (!browserAdapter.isExtensionContext) return;
      const list = Object.values(get().breakpointsByWorkflow[workflowId] || {});
      await sendRuntimeMessage(
        'SYNC_BREAKPOINTS',
        { workflowId, breakpoints: list },
        4000
      );
    },

    loadHistory: async () => {
      set({ isLoadingHistory: true });
      try {
        if (browserAdapter.isExtensionContext) {
          const res = await sendRuntimeMessage('GET_EXECUTION_HISTORY', undefined, 5000);
          if (res.ok) {
            set({ historyRecords: res.data.records });
            return;
          }
        }
        const localRecords = await historyManager.listRecords();
        set({ historyRecords: localRecords });
      } finally {
        set({ isLoadingHistory: false });
      }
    },

    deleteHistoryRecord: async (executionId) => {
      if (browserAdapter.isExtensionContext) {
        await sendRuntimeMessage('DELETE_EXECUTION_HISTORY', { executionId }, 4000);
      } else {
        await historyManager.deleteRecord(executionId);
      }
      set((s) => ({
        historyRecords: s.historyRecords.filter((r) => r.executionId !== executionId),
        selectedReportRecord:
          s.selectedReportRecord?.executionId === executionId
            ? null
            : s.selectedReportRecord,
      }));
    },

    clearOldHistory: async (keepCount = 0) => {
      if (browserAdapter.isExtensionContext) {
        await sendRuntimeMessage('CLEAR_EXECUTION_HISTORY', { keepCount }, 4000);
      } else {
        await historyManager.clearOldRecords(keepCount);
      }
      await get().loadHistory();
      notify.info(
        'History Cleared',
        keepCount > 0 ? `Kept newest ${keepCount} execution records.` : 'Cleared execution history.'
      );
    },

    setSelectedReportRecord: (record) => set({ selectedReportRecord: record }),

    checkRecoveryOnStartup: async () => {
      if (browserAdapter.isExtensionContext) {
        const res = await sendRuntimeMessage('CHECK_EXECUTION_RECOVERY', undefined, 4000);
        if (res.ok && res.data.hasInterruptedRun) {
          set({ recoveryDetection: res.data, isRecoveryDismissed: false });
          return;
        }
      }

      const localRecovery = new RecoveryManager({
        adapter: browserAdapter,
        snapshotManager,
        getWorkflowById: (id) => workflowStorage.getWorkflow(id),
      });
      const detected = await localRecovery.detectInterruptedExecution();
      if (detected.hasInterruptedRun) {
        set({ recoveryDetection: detected, isRecoveryDismissed: false });
      }
    },

    dismissRecoveryPrompt: () => set({ isRecoveryDismissed: true }),

    discardInterruptedExecution: async (executionId) => {
      if (browserAdapter.isExtensionContext) {
        await sendRuntimeMessage('DISCARD_INTERRUPTED_EXECUTION', { executionId }, 4000);
      } else {
        await snapshotManager.removeSnapshot(executionId);
      }
      set({ recoveryDetection: null, isRecoveryDismissed: true });
      notify.info('Checkpoint Discarded', 'Interrupted execution snapshot was removed.');
    },

    resumeInterruptedExecution: async (workflow, executionId) => {
      if (!browserAdapter.isExtensionContext) {
        notify.error(
          'Extension Runtime Required',
          'Resuming browser execution checkpoints requires the Chrome or Firefox extension runtime.'
        );
        return false;
      }
      const res = await sendRuntimeMessage(
        'RESUME_INTERRUPTED_EXECUTION',
        { workflow, executionId },
        8000
      );
      if (!res.ok) {
        notify.error('Cannot Resume Safely', res.error.message);
        return false;
      }
      set({ recoveryDetection: null, isRecoveryDismissed: true });
      notify.info('Resumed from Checkpoint', `Resuming "${workflow.name}" cleanly.`);
      return res.data.accepted;
    },

    updateRetentionSettings: async (patch) => {
      const next: RetentionSettings = {
        ...get().retentionSettings,
        ...patch,
      };
      set({ retentionSettings: next });
      historyManager.setMaxRecords(next.maxHistoryRecords);
      snapshotManager.setMaxSnapshots(next.maxSnapshots);
      try {
        await browserAdapter.storage.local.set({ [RETENTION_LOCAL_KEY]: next });
      } catch {
        // Non-fatal
      }
      if (browserAdapter.isExtensionContext) {
        await sendRuntimeMessage('UPDATE_RETENTION_SETTINGS', next, 4000);
      }
    },
  };
});
