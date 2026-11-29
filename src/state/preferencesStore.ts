import { create } from 'zustand';
import {
  QuickFlowPreferences,
  createDefaultPreferences,
  mergePreferences,
  preferencesManager,
} from '../core/settings/preferences';
import {
  DEFAULT_SHORTCUT_BINDINGS,
  ShortcutActionId,
  validateShortcutCombo,
} from '../core/shortcuts/shortcutRegistry';
import { NodeType } from '../core/workflow/schema';
import { useUIStore } from './uiStore';

export interface PreferencesState {
  preferences: QuickFlowPreferences;
  loaded: boolean;

  initPreferences: () => Promise<void>;
  setTheme: (theme: 'light' | 'dark') => Promise<void>;
  setAutoSave: (enabled: boolean) => Promise<void>;
  updateEditorPrefs: (patch: Partial<QuickFlowPreferences['editor']>) => Promise<void>;
  updateWorkflowDefaults: (
    patch: Partial<QuickFlowPreferences['workflowDefaults']>
  ) => Promise<void>;
  updatePrivacyPrefs: (patch: Partial<QuickFlowPreferences['privacy']>) => Promise<void>;
  updateNotificationPrefs: (
    patch: Partial<QuickFlowPreferences['notifications']>
  ) => Promise<void>;

  setShortcut: (
    actionId: ShortcutActionId,
    combo: string
  ) => Promise<{ ok: boolean; error?: string }>;
  resetShortcuts: () => Promise<void>;

  completeOnboarding: () => Promise<void>;
  dismissOnboarding: () => Promise<void>;
  restartOnboarding: () => Promise<void>;
  setOnboardingStep: (step: number) => Promise<void>;

  recordRecentNode: (nodeType: NodeType) => Promise<void>;
  toggleFavoriteNode: (nodeType: NodeType) => Promise<void>;

  resetAllPreferences: () => Promise<void>;
  exportPreferencesJson: () => string;
  importPreferencesJson: (jsonString: string) => Promise<{ ok: boolean; error?: string }>;
}

export const usePreferencesStore = create<PreferencesState>((set, get) => ({
  preferences: createDefaultPreferences(useUIStore.getState().theme),
  loaded: false,

  initPreferences: async () => {
    const systemTheme = useUIStore.getState().theme;
    const loaded = await preferencesManager.load(systemTheme);
    set({ preferences: loaded, loaded: true });
    useUIStore.getState().setTheme(loaded.general.theme);
    useUIStore.getState().setAutoSave(loaded.general.autoSave);

    // Show welcome modal on first launch if onboarding has neither been completed nor dismissed
    if (!loaded.onboarding.completed && !loaded.onboarding.dismissed) {
      useUIStore.getState().setOnboardingWelcomeOpen(true);
    }
  },

  setTheme: async (theme) => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      general: { ...get().preferences.general, theme },
    };
    set({ preferences: next });
    useUIStore.getState().setTheme(theme);
    await preferencesManager.save(next);
  },

  setAutoSave: async (autoSave) => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      general: { ...get().preferences.general, autoSave },
    };
    set({ preferences: next });
    useUIStore.getState().setAutoSave(autoSave);
    await preferencesManager.save(next);
  },

  updateEditorPrefs: async (patch) => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      editor: { ...get().preferences.editor, ...patch },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  updateWorkflowDefaults: async (patch) => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      workflowDefaults: { ...get().preferences.workflowDefaults, ...patch },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  updatePrivacyPrefs: async (patch) => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      privacy: { ...get().preferences.privacy, ...patch },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  updateNotificationPrefs: async (patch) => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      notifications: { ...get().preferences.notifications, ...patch },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  setShortcut: async (actionId, combo) => {
    const current = get().preferences.shortcuts;
    const validation = validateShortcutCombo(actionId, combo, current);
    if (!validation.valid) {
      return { ok: false, error: validation.error };
    }
    const next: QuickFlowPreferences = {
      ...get().preferences,
      shortcuts: {
        ...current,
        [actionId]: combo,
      },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
    return { ok: true };
  },

  resetShortcuts: async () => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      shortcuts: { ...DEFAULT_SHORTCUT_BINDINGS },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  completeOnboarding: async () => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      onboarding: {
        ...get().preferences.onboarding,
        completed: true,
        dismissed: true,
        completedAt: Date.now(),
      },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  dismissOnboarding: async () => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      onboarding: {
        ...get().preferences.onboarding,
        dismissed: true,
      },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  restartOnboarding: async () => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      onboarding: {
        completed: false,
        dismissed: false,
        currentStep: 0,
        completedAt: null,
      },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  setOnboardingStep: async (currentStep) => {
    const next: QuickFlowPreferences = {
      ...get().preferences,
      onboarding: {
        ...get().preferences.onboarding,
        currentStep,
      },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  recordRecentNode: async (nodeType) => {
    const current = get().preferences.palette.recentNodeTypes;
    const updated = [nodeType, ...current.filter((t) => t !== nodeType)].slice(0, 6);
    const next: QuickFlowPreferences = {
      ...get().preferences,
      palette: {
        ...get().preferences.palette,
        recentNodeTypes: updated,
      },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  toggleFavoriteNode: async (nodeType) => {
    const current = get().preferences.palette.favoriteNodeTypes;
    const exists = current.includes(nodeType);
    const updated = exists
      ? current.filter((t) => t !== nodeType)
      : [...current, nodeType];
    const next: QuickFlowPreferences = {
      ...get().preferences,
      palette: {
        ...get().preferences.palette,
        favoriteNodeTypes: updated,
      },
    };
    set({ preferences: next });
    await preferencesManager.save(next);
  },

  resetAllPreferences: async () => {
    const systemTheme = useUIStore.getState().theme;
    const defaults = await preferencesManager.reset(systemTheme);
    set({ preferences: defaults });
    useUIStore.getState().setTheme(defaults.general.theme);
    useUIStore.getState().setAutoSave(defaults.general.autoSave);
  },

  exportPreferencesJson: () => {
    return JSON.stringify(
      {
        type: 'quickflow_preferences',
        exportedAt: new Date().toISOString(),
        preferences: get().preferences,
      },
      null,
      2
    );
  },

  importPreferencesJson: async (jsonString) => {
    try {
      const parsed = JSON.parse(jsonString);
      const raw = parsed?.type === 'quickflow_preferences' ? parsed.preferences : parsed;
      if (!raw || typeof raw !== 'object') {
        return { ok: false, error: 'Invalid preferences JSON structure.' };
      }
      const merged = mergePreferences(createDefaultPreferences(), raw);
      set({ preferences: merged });
      await preferencesManager.save(merged);
      useUIStore.getState().setTheme(merged.general.theme);
      useUIStore.getState().setAutoSave(merged.general.autoSave);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Malformed JSON in preferences file.' };
    }
  },
}));
