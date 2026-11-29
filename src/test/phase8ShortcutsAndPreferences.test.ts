import { describe, it, expect, beforeEach } from 'vitest';
import {
  DEFAULT_SHORTCUT_BINDINGS,
  SHORTCUT_DEFINITIONS,
  detectShortcutConflicts,
  eventToShortcutCombo,
  formatShortcutCombo,
  matchesShortcutEvent,
  validateShortcutCombo,
} from '../core/shortcuts/shortcutRegistry';
import {
  PreferencesManager,
  createDefaultPreferences,
  mergePreferences,
} from '../core/settings/preferences';

describe('QuickFlow Phase 8 - Keyboard Shortcuts & User Preferences', () => {
  let manager: PreferencesManager;

  beforeEach(async () => {
    manager = new PreferencesManager();
    await manager.reset('light');
  });

  it('provides complete default bindings for all registered shortcut actions', () => {
    for (const def of SHORTCUT_DEFINITIONS) {
      expect(DEFAULT_SHORTCUT_BINDINGS[def.id]).toBeTruthy();
    }
    const conflicts = detectShortcutConflicts(DEFAULT_SHORTCUT_BINDINGS);
    expect(Object.values(conflicts).every((c) => c === null)).toBe(true);
  });

  it('normalizes keyboard events, matches cross-platform Mod combos, and formats labels', () => {
    expect(eventToShortcutCombo({ key: 's', ctrlKey: true })).toBe('Mod+S');
    expect(eventToShortcutCombo({ key: 'z', metaKey: true, shiftKey: true })).toBe('Mod+Shift+Z');
    expect(eventToShortcutCombo({ key: 'Control', ctrlKey: true })).toBeNull();

    expect(matchesShortcutEvent({ key: 'k', metaKey: true }, 'Mod+K')).toBe(true);
    expect(matchesShortcutEvent({ key: 'k', ctrlKey: true }, 'Mod+K')).toBe(true);
    expect(matchesShortcutEvent({ key: 'Backspace' }, 'Delete')).toBe(true);
    expect(matchesShortcutEvent({ key: 'a', ctrlKey: true }, 'Mod+K')).toBe(false);

    expect(formatShortcutCombo('Mod+Shift+Z', true)).toBe('Cmd + Shift + Z');
    expect(formatShortcutCombo('Mod+Shift+Z', false)).toBe('Ctrl + Shift + Z');
  });

  it('rejects browser-reserved shortcuts and duplicate action bindings', () => {
    const reserved = validateShortcutCombo('save_workflow', 'Mod+W', DEFAULT_SHORTCUT_BINDINGS);
    expect(reserved.valid).toBe(false);
    expect(reserved.error).toContain('reserved');

    const conflict = validateShortcutCombo('duplicate_node', 'Mod+S', DEFAULT_SHORTCUT_BINDINGS);
    expect(conflict.valid).toBe(false);
    expect(conflict.conflictWith).toBe('save_workflow');

    const valid = validateShortcutCombo('duplicate_node', 'Mod+Shift+C', DEFAULT_SHORTCUT_BINDINGS);
    expect(valid.valid).toBe(true);
  });

  it('persists, merges partial updates, and resets user preferences cleanly', async () => {
    const defaults = createDefaultPreferences('light');
    expect(defaults.editor.gridEnabled).toBe(true);
    expect(defaults.privacy.redactSensitiveLogs).toBe(true);

    const updated = mergePreferences(defaults, {
      general: { theme: 'dark', autoSave: false },
      editor: { snapToGrid: true, snapGridSize: 25, gridEnabled: true, showMinimap: false },
      onboarding: { completed: true, dismissed: true, currentStep: 9, completedAt: 123456 },
    });

    await manager.save(updated);
    const loaded = await manager.load('light');

    expect(loaded.general.theme).toBe('dark');
    expect(loaded.general.autoSave).toBe(false);
    expect(loaded.editor.snapToGrid).toBe(true);
    expect(loaded.editor.snapGridSize).toBe(25);
    expect(loaded.editor.showMinimap).toBe(false);
    expect(loaded.onboarding.completed).toBe(true);
    expect(loaded.onboarding.currentStep).toBe(9);
    expect(loaded.shortcuts.save_workflow).toBe(DEFAULT_SHORTCUT_BINDINGS.save_workflow);

    const reset = await manager.reset('light');
    expect(reset.general.theme).toBe('light');
    expect(reset.general.autoSave).toBe(true);
    expect(reset.onboarding.completed).toBe(false);
  });
});
