export type ShortcutActionId =
  | 'save_workflow'
  | 'undo'
  | 'redo'
  | 'copy_nodes'
  | 'paste_nodes'
  | 'duplicate_node'
  | 'delete_selected'
  | 'select_all'
  | 'search_nodes'
  | 'run_workflow'
  | 'stop_execution'
  | 'toggle_logs'
  | 'toggle_debugger'
  | 'fit_canvas';

export interface ShortcutDefinition {
  id: ShortcutActionId;
  label: string;
  description: string;
  category: 'Editor' | 'Workflow' | 'Navigation';
  defaultCombo: string;
  allowInInput?: boolean;
}

export type ShortcutBindings = Record<ShortcutActionId, string>;

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  {
    id: 'save_workflow',
    label: 'Save Workflow',
    description: 'Persist current workflow changes to local storage',
    category: 'Workflow',
    defaultCombo: 'Mod+S',
    allowInInput: true,
  },
  {
    id: 'undo',
    label: 'Undo',
    description: 'Revert the previous canvas edit',
    category: 'Editor',
    defaultCombo: 'Mod+Z',
  },
  {
    id: 'redo',
    label: 'Redo',
    description: 'Reapply the last undone edit',
    category: 'Editor',
    defaultCombo: 'Mod+Shift+Z',
  },
  {
    id: 'copy_nodes',
    label: 'Copy Selected',
    description: 'Copy selected workflow blocks to clipboard',
    category: 'Editor',
    defaultCombo: 'Mod+C',
  },
  {
    id: 'paste_nodes',
    label: 'Paste Blocks',
    description: 'Paste copied blocks onto the canvas',
    category: 'Editor',
    defaultCombo: 'Mod+V',
  },
  {
    id: 'duplicate_node',
    label: 'Duplicate Block',
    description: 'Duplicate the currently selected block',
    category: 'Editor',
    defaultCombo: 'Mod+D',
  },
  {
    id: 'delete_selected',
    label: 'Delete Selected',
    description: 'Delete selected blocks or connections',
    category: 'Editor',
    defaultCombo: 'Delete',
  },
  {
    id: 'select_all',
    label: 'Select All Blocks',
    description: 'Select all blocks on the active canvas',
    category: 'Editor',
    defaultCombo: 'Mod+A',
  },
  {
    id: 'search_nodes',
    label: 'Open / Search Block Palette',
    description: 'Toggle and focus the action block palette',
    category: 'Navigation',
    defaultCombo: 'Mod+K',
  },
  {
    id: 'run_workflow',
    label: 'Run Workflow',
    description: 'Validate and start running the active workflow',
    category: 'Workflow',
    defaultCombo: 'Mod+Enter',
    allowInInput: true,
  },
  {
    id: 'stop_execution',
    label: 'Stop Execution / Deselect',
    description: 'Stop running execution or clear canvas selection',
    category: 'Workflow',
    defaultCombo: 'Escape',
    allowInInput: true,
  },
  {
    id: 'toggle_logs',
    label: 'Toggle Logs View',
    description: 'Switch between Editor canvas and Execution Logs',
    category: 'Navigation',
    defaultCombo: 'Mod+Shift+L',
  },
  {
    id: 'toggle_debugger',
    label: 'Toggle Debugger Panel',
    description: 'Open or collapse the step-by-step debugger drawer',
    category: 'Navigation',
    defaultCombo: 'Mod+Shift+D',
  },
  {
    id: 'fit_canvas',
    label: 'Fit Canvas to View',
    description: 'Center and zoom to fit all workflow blocks',
    category: 'Navigation',
    defaultCombo: 'Mod+Shift+F',
  },
];

export const DEFAULT_SHORTCUT_BINDINGS: ShortcutBindings = SHORTCUT_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.id] = def.defaultCombo;
    return acc;
  },
  {} as ShortcutBindings
);

const BROWSER_RESERVED_COMBOS = new Set([
  'Mod+W',
  'Mod+T',
  'Mod+N',
  'Mod+Q',
  'Mod+R',
  'Mod+Shift+I',
  'F5',
  'F12',
]);

export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
}

/**
 * Formats a normalized combo (e.g. "Mod+Shift+Z") for UI display using Cmd on macOS and Ctrl elsewhere.
 */
export function formatShortcutCombo(combo: string, isMac = isMacPlatform()): string {
  if (!combo) return 'Unassigned';
  return combo
    .split('+')
    .map((part) => {
      if (part === 'Mod') return isMac ? 'Cmd' : 'Ctrl';
      if (part === 'Alt') return isMac ? 'Option' : 'Alt';
      return part;
    })
    .join(' + ');
}

function normalizeKeyName(key: string): string {
  if (key === ' ') return 'Space';
  if (key === 'Esc') return 'Escape';
  if (key.length === 1) return key.toUpperCase();
  return key;
}

export interface KeyEventLike {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

/**
 * Converts a keyboard event into a normalized cross-platform combo string (using `Mod` for Ctrl/Cmd).
 */
export function eventToShortcutCombo(e: KeyEventLike): string | null {
  const rawKey = e.key;
  if (!rawKey) return null;
  if (['Control', 'Meta', 'Shift', 'Alt'].includes(rawKey)) {
    return null;
  }

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Mod');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(normalizeKeyName(rawKey));
  return parts.join('+');
}

export function matchesShortcutEvent(e: KeyEventLike, combo: string): boolean {
  if (!combo) return false;
  const eventCombo = eventToShortcutCombo(e);
  if (!eventCombo) return false;

  // Allow Backspace as fallback for default Delete shortcut
  if (combo === 'Delete' && eventCombo === 'Backspace') {
    return true;
  }

  return eventCombo.toLowerCase() === combo.toLowerCase();
}

export function validateShortcutCombo(
  actionId: ShortcutActionId,
  combo: string,
  currentBindings: ShortcutBindings
): { valid: boolean; error?: string; conflictWith?: ShortcutActionId } {
  const clean = combo.trim();
  if (!clean) {
    return { valid: false, error: 'Shortcut cannot be empty.' };
  }

  if (BROWSER_RESERVED_COMBOS.has(clean)) {
    return {
      valid: false,
      error: `"${formatShortcutCombo(clean)}" is reserved by the browser.`,
    };
  }

  const conflictEntry = Object.entries(currentBindings).find(
    ([id, existing]) => id !== actionId && existing.toLowerCase() === clean.toLowerCase()
  );

  if (conflictEntry) {
    const conflictDef = SHORTCUT_DEFINITIONS.find((d) => d.id === conflictEntry[0]);
    return {
      valid: false,
      conflictWith: conflictEntry[0] as ShortcutActionId,
      error: `Conflicts with "${conflictDef?.label || conflictEntry[0]}".`,
    };
  }

  return { valid: true };
}

export function detectShortcutConflicts(
  bindings: ShortcutBindings
): Record<ShortcutActionId, string | null> {
  const seen = new Map<string, ShortcutActionId[]>();
  for (const [id, combo] of Object.entries(bindings)) {
    const key = combo.trim().toLowerCase();
    if (!key) continue;
    const list = seen.get(key) || [];
    list.push(id as ShortcutActionId);
    seen.set(key, list);
  }

  const result = {} as Record<ShortcutActionId, string | null>;
  for (const def of SHORTCUT_DEFINITIONS) {
    const combo = bindings[def.id] || '';
    const key = combo.trim().toLowerCase();
    const list = seen.get(key) || [];
    result[def.id] =
      list.length > 1
        ? `Duplicate binding shared with ${list.filter((x) => x !== def.id).join(', ')}`
        : null;
  }
  return result;
}
