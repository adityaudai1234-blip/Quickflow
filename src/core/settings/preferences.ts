import { browserAdapter } from '../browser/adapter';
import {
  DEFAULT_SHORTCUT_BINDINGS,
  ShortcutActionId,
  ShortcutBindings,
} from '../shortcuts/shortcutRegistry';
import { NodeType } from '../workflow/schema';

export const PREFERENCES_STORAGE_KEY = 'quickflow:user_preferences';

export interface QuickFlowPreferences {
  schemaVersion: number;
  general: {
    theme: 'light' | 'dark';
    autoSave: boolean;
  };
  editor: {
    gridEnabled: boolean;
    snapToGrid: boolean;
    snapGridSize: number;
    showMinimap: boolean;
  };
  workflowDefaults: {
    defaultNavigationTimeoutMs: number;
    defaultWaitMs: number;
    defaultTypingDelayMs: number;
    waitForElementByDefault: boolean;
  };
  privacy: {
    redactSensitiveLogs: boolean;
    confirmBeforeDelete: boolean;
    confirmBeforeOverwrite: boolean;
  };
  notifications: {
    toastEnabled: boolean;
    browserNotificationsEnabled: boolean;
    notifyOnSuccess: boolean;
    notifyOnFailure: boolean;
    notifyOnPermissionNeeded: boolean;
    notifyOnDownloadStarted: boolean;
    notifyOnDownloadCompleted: boolean;
    notifyOnDownloadFailed: boolean;
    downloadSummaryNotifications: boolean;
  };
  onboarding: {
    completed: boolean;
    dismissed: boolean;
    currentStep: number;
    completedAt: number | null;
  };
  shortcuts: ShortcutBindings;
  palette: {
    recentNodeTypes: NodeType[];
    favoriteNodeTypes: NodeType[];
  };
}

export function createDefaultPreferences(
  initialTheme: 'light' | 'dark' = 'light'
): QuickFlowPreferences {
  return {
    schemaVersion: 1,
    general: {
      theme: initialTheme,
      autoSave: true,
    },
    editor: {
      gridEnabled: true,
      snapToGrid: false,
      snapGridSize: 20,
      showMinimap: true,
    },
    workflowDefaults: {
      defaultNavigationTimeoutMs: 15000,
      defaultWaitMs: 1000,
      defaultTypingDelayMs: 40,
      waitForElementByDefault: true,
    },
    privacy: {
      redactSensitiveLogs: true,
      confirmBeforeDelete: true,
      confirmBeforeOverwrite: true,
    },
    notifications: {
      toastEnabled: true,
      browserNotificationsEnabled: false,
      notifyOnSuccess: true,
      notifyOnFailure: true,
      notifyOnPermissionNeeded: true,
      notifyOnDownloadStarted: false,
      notifyOnDownloadCompleted: true,
      notifyOnDownloadFailed: true,
      downloadSummaryNotifications: true,
    },
    onboarding: {
      completed: false,
      dismissed: false,
      currentStep: 0,
      completedAt: null,
    },
    shortcuts: { ...DEFAULT_SHORTCUT_BINDINGS },
    palette: {
      recentNodeTypes: [],
      favoriteNodeTypes: ['navigate', 'click_element', 'get_text', 'condition'],
    },
  };
}

export function mergePreferences(
  base: QuickFlowPreferences,
  partial: Partial<QuickFlowPreferences> | Record<string, any>
): QuickFlowPreferences {
  const p = partial || {};
  return {
    schemaVersion: 1,
    general: { ...base.general, ...(p.general || {}) },
    editor: { ...base.editor, ...(p.editor || {}) },
    workflowDefaults: { ...base.workflowDefaults, ...(p.workflowDefaults || {}) },
    privacy: { ...base.privacy, ...(p.privacy || {}) },
    notifications: { ...base.notifications, ...(p.notifications || {}) },
    onboarding: { ...base.onboarding, ...(p.onboarding || {}) },
    shortcuts: {
      ...base.shortcuts,
      ...Object.fromEntries(
        Object.entries(p.shortcuts || {}).filter(
          ([k, v]) => k in DEFAULT_SHORTCUT_BINDINGS && typeof v === 'string'
        )
      ),
    } as Record<ShortcutActionId, string>,
    palette: {
      recentNodeTypes: Array.isArray(p.palette?.recentNodeTypes)
        ? p.palette.recentNodeTypes
        : base.palette.recentNodeTypes,
      favoriteNodeTypes: Array.isArray(p.palette?.favoriteNodeTypes)
        ? p.palette.favoriteNodeTypes
        : base.palette.favoriteNodeTypes,
    },
  };
}

export class PreferencesManager {
  private storage = browserAdapter.storage.local;

  async load(initialTheme: 'light' | 'dark' = 'light'): Promise<QuickFlowPreferences> {
    const defaults = createDefaultPreferences(initialTheme);
    try {
      const data = await this.storage.get<QuickFlowPreferences>(PREFERENCES_STORAGE_KEY);
      const raw = data[PREFERENCES_STORAGE_KEY];
      if (!raw || typeof raw !== 'object') {
        return defaults;
      }
      return mergePreferences(defaults, raw);
    } catch {
      return defaults;
    }
  }

  async save(prefs: QuickFlowPreferences): Promise<void> {
    await this.storage.set({ [PREFERENCES_STORAGE_KEY]: prefs });
  }

  async reset(initialTheme: 'light' | 'dark' = 'light'): Promise<QuickFlowPreferences> {
    const defaults = createDefaultPreferences(initialTheme);
    await this.save(defaults);
    return defaults;
  }
}

export const preferencesManager = new PreferencesManager();
