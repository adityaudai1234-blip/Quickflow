import { create } from 'zustand';
import { BrowserTarget, Workflow } from '../core/workflow/schema';

export type MainTab = 'editor' | 'logs' | 'running';
export type NavItem = 'canvas' | 'workflows' | 'templates' | 'history' | 'downloads' | 'settings' | 'help';
export type ThemeMode = 'light' | 'dark';

export interface UIState {
  activeTab: MainTab;
  activeNav: NavItem;
  isLeftSidebarCollapsed: boolean;
  isPropertiesPanelOpen: boolean;
  isNodePaletteOpen: boolean;
  theme: ThemeMode;
  browserTarget: BrowserTarget;
  autoSave: boolean;

  // Modals & Dialogs
  isRunNoticeOpen: boolean;
  isWorkflowsModalOpen: boolean;
  isTemplatesModalOpen: boolean;
  isSettingsModalOpen: boolean;
  isHelpModalOpen: boolean;
  isExportImportModalOpen: boolean;

  // Phase 3 & Phase 8 Workflow Management Modals
  isCreateWorkflowModalOpen: boolean;
  isSaveAsTemplateModalOpen: boolean;
  isConfirmDeleteModalOpen: boolean;
  confirmDeleteTarget: { id: string; name: string; ids?: string[] } | null;
  isRenameModalOpen: boolean;
  renameTarget: { id: string; name: string } | null;
  isMoveFolderModalOpen: boolean;
  moveFolderTarget: { id: string; name: string; currentFolderId?: string | null } | null;
  isUnsavedChangesModalOpen: boolean;
  unsavedPendingWorkflow: Workflow | null;
  exportImportInitialTab: 'export' | 'import';
  exportImportWorkflowIds: string[] | null;

  // Phase 8 Onboarding & Guided Tutorial
  isOnboardingWelcomeOpen: boolean;
  isGuidedTutorialActive: boolean;

  // Actions
  setActiveTab: (tab: MainTab) => void;
  setActiveNav: (nav: NavItem) => void;
  toggleLeftSidebar: () => void;
  setLeftSidebarCollapsed: (collapsed: boolean) => void;
  togglePropertiesPanel: () => void;
  setPropertiesPanelOpen: (open: boolean) => void;
  toggleNodePalette: () => void;
  setNodePaletteOpen: (open: boolean) => void;
  toggleTheme: () => void;
  setTheme: (theme: ThemeMode) => void;
  setBrowserTarget: (target: BrowserTarget) => void;
  setAutoSave: (enabled: boolean) => void;

  // Modal actions
  setRunNoticeOpen: (open: boolean) => void;
  setWorkflowsModalOpen: (open: boolean) => void;
  setTemplatesModalOpen: (open: boolean) => void;
  setSaveAsTemplateModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  setHelpModalOpen: (open: boolean) => void;
  setExportImportModalOpen: (
    open: boolean,
    options?: { tab?: 'export' | 'import'; workflowIds?: string[] | null }
  ) => void;

  // Phase 3 & 8 Modal triggers
  setCreateWorkflowModalOpen: (open: boolean) => void;
  setConfirmDeleteModalOpen: (
    open: boolean,
    target?: { id: string; name: string; ids?: string[] } | null
  ) => void;
  setRenameModalOpen: (open: boolean, target?: { id: string; name: string } | null) => void;
  setMoveFolderModalOpen: (
    open: boolean,
    target?: { id: string; name: string; currentFolderId?: string | null } | null
  ) => void;
  setUnsavedChangesModalOpen: (open: boolean, pendingWorkflow?: Workflow | null) => void;
  setOnboardingWelcomeOpen: (open: boolean) => void;
  setGuidedTutorialActive: (active: boolean) => void;
}

export const useUIStore = create<UIState>((set) => {
  // Initialize theme from system preference
  const initialTheme: ThemeMode =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';

  return {
    activeTab: 'editor',
    activeNav: 'canvas',
    isLeftSidebarCollapsed: false,
    isPropertiesPanelOpen: true,
    isNodePaletteOpen: false,
    theme: initialTheme,
    browserTarget: 'chrome',
    autoSave: true,

    isRunNoticeOpen: false,
    isWorkflowsModalOpen: false,
    isTemplatesModalOpen: false,
    isSettingsModalOpen: false,
    isHelpModalOpen: false,
    isExportImportModalOpen: false,

    isCreateWorkflowModalOpen: false,
    isSaveAsTemplateModalOpen: false,
    isConfirmDeleteModalOpen: false,
    confirmDeleteTarget: null,
    isRenameModalOpen: false,
    renameTarget: null,
    isMoveFolderModalOpen: false,
    moveFolderTarget: null,
    isUnsavedChangesModalOpen: false,
    unsavedPendingWorkflow: null,
    exportImportInitialTab: 'export',
    exportImportWorkflowIds: null,
    isOnboardingWelcomeOpen: false,
    isGuidedTutorialActive: false,

    setActiveTab: (tab) => set({ activeTab: tab }),
    setActiveNav: (nav) => set({ activeNav: nav }),
    toggleLeftSidebar: () => set((s) => ({ isLeftSidebarCollapsed: !s.isLeftSidebarCollapsed })),
    setLeftSidebarCollapsed: (collapsed) => set({ isLeftSidebarCollapsed: collapsed }),
    togglePropertiesPanel: () => set((s) => ({ isPropertiesPanelOpen: !s.isPropertiesPanelOpen })),
    setPropertiesPanelOpen: (open) => set({ isPropertiesPanelOpen: open }),
    toggleNodePalette: () => set((s) => ({ isNodePaletteOpen: !s.isNodePaletteOpen })),
    setNodePaletteOpen: (open) => set({ isNodePaletteOpen: open }),

    toggleTheme: () =>
      set((s) => {
        const nextTheme = s.theme === 'light' ? 'dark' : 'light';
        if (typeof document !== 'undefined') {
          if (nextTheme === 'dark') {
            document.documentElement.classList.add('dark');
          } else {
            document.documentElement.classList.remove('dark');
          }
        }
        return { theme: nextTheme };
      }),

    setTheme: (theme) => {
      if (typeof document !== 'undefined') {
        if (theme === 'dark') {
          document.documentElement.classList.add('dark');
        } else {
          document.documentElement.classList.remove('dark');
        }
      }
      set({ theme });
    },

    setBrowserTarget: (target) => set({ browserTarget: target }),
    setAutoSave: (enabled) => set({ autoSave: enabled }),

    setRunNoticeOpen: (open) => set({ isRunNoticeOpen: open }),
    setWorkflowsModalOpen: (open) => set({ isWorkflowsModalOpen: open }),
    setTemplatesModalOpen: (open) => set({ isTemplatesModalOpen: open }),
    setSaveAsTemplateModalOpen: (open) => set({ isSaveAsTemplateModalOpen: open }),
    setSettingsModalOpen: (open) => set({ isSettingsModalOpen: open }),
    setHelpModalOpen: (open) => set({ isHelpModalOpen: open }),
    setExportImportModalOpen: (open, options) =>
      set({
        isExportImportModalOpen: open,
        exportImportInitialTab: options?.tab ?? 'export',
        exportImportWorkflowIds: options?.workflowIds ?? null,
      }),

    setCreateWorkflowModalOpen: (open) => set({ isCreateWorkflowModalOpen: open }),
    setConfirmDeleteModalOpen: (open, target = null) =>
      set({ isConfirmDeleteModalOpen: open, confirmDeleteTarget: target }),
    setRenameModalOpen: (open, target = null) =>
      set({ isRenameModalOpen: open, renameTarget: target }),
    setMoveFolderModalOpen: (open, target = null) =>
      set({ isMoveFolderModalOpen: open, moveFolderTarget: target }),
    setUnsavedChangesModalOpen: (open, pendingWorkflow = null) =>
      set({ isUnsavedChangesModalOpen: open, unsavedPendingWorkflow: pendingWorkflow }),
    setOnboardingWelcomeOpen: (open) => set({ isOnboardingWelcomeOpen: open }),
    setGuidedTutorialActive: (active) => set({ isGuidedTutorialActive: active }),
  };
});
