import React, { useEffect, useState, useCallback } from 'react';
import {
  X,
  Sliders,
  Globe,
  Moon,
  Sun,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Database,
  Keyboard,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Grid,
  Timer,
  Lock,
  Bell,
  Compass,
  RotateCcw,
  Download,
} from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { usePreferencesStore } from '../../state/preferencesStore';
import { browserAdapter } from '../../core/browser/adapter';
import {
  BrowserAdapterError,
  BrowserCommandInfo,
  BrowserInfo,
  PermissionInfo,
  PermissionStatusSummary,
} from '../../core/browser/types';
import { workflowStorage } from '../../core/storage/adapter';
import { StorageStats } from '../../core/storage/types';
import { SCHEMA_VERSION } from '../../core/workflow/schema';
import { DEFAULT_RETENTION_SETTINGS } from '../../core/execution/types';
import {
  SHORTCUT_DEFINITIONS,
  ShortcutActionId,
  detectShortcutConflicts,
  eventToShortcutCombo,
  formatShortcutCombo,
} from '../../core/shortcuts/shortcutRegistry';
import { useDebugStore } from '../../state/debugStore';
import { notify } from '../../state/toastStore';

type SettingsTab =
  | 'general'
  | 'editor'
  | 'shortcuts'
  | 'defaults'
  | 'privacy'
  | 'permissions'
  | 'system';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const SettingsModal: React.FC = () => {
  const {
    isSettingsModalOpen,
    setSettingsModalOpen,
    browserTarget,
    setBrowserTarget,
    theme,
    autoSave,
    setGuidedTutorialActive,
  } = useUIStore();

  const {
    preferences,
    setTheme,
    setAutoSave,
    updateEditorPrefs,
    updateWorkflowDefaults,
    updatePrivacyPrefs,
    updateNotificationPrefs,
    setShortcut,
    resetShortcuts,
    resetAllPreferences,
    restartOnboarding,
    exportPreferencesJson,
  } = usePreferencesStore();

  const {
    retentionSettings,
    updateRetentionSettings,
    clearOldHistory,
    historyRecords,
  } = useDebugStore();

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [browserInfo, setBrowserInfo] = useState<BrowserInfo>(() => browserAdapter.getBrowserInfo());
  const [permStatus, setPermStatus] = useState<PermissionStatusSummary | null>(null);
  const [commands, setCommands] = useState<BrowserCommandInfo[]>([]);
  const [storageStats, setStorageStats] = useState<StorageStats | null>(null);
  const [requestingKey, setRequestingKey] = useState<string | null>(null);
  const [permMessage, setPermMessage] = useState<{ type: 'info' | 'error'; text: string } | null>(null);

  const [capturingActionId, setCapturingActionId] = useState<ShortcutActionId | null>(null);
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  const loadDiagnostics = useCallback(async () => {
    setBrowserInfo(browserAdapter.getBrowserInfo());
    try {
      const [perms, cmds, stats] = await Promise.all([
        browserAdapter.permissions.getPermissionStatus(),
        browserAdapter.commands.getAll(),
        workflowStorage.getStorageStats(),
      ]);
      setPermStatus(perms);
      setCommands(cmds);
      setStorageStats(stats);
    } catch (err) {
      console.error('Failed to load extension diagnostics:', err);
    }
  }, []);

  useEffect(() => {
    if (isSettingsModalOpen) {
      setPermMessage(null);
      setCapturingActionId(null);
      setShortcutError(null);
      void loadDiagnostics();
    }
  }, [isSettingsModalOpen, loadDiagnostics]);

  useEffect(() => {
    if (!capturingActionId) return;
    const handleCapture = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const combo = eventToShortcutCombo(e);
      if (!combo) return;
      const res = await setShortcut(capturingActionId, combo);
      if (res.ok) {
        setCapturingActionId(null);
        setShortcutError(null);
        notify.success('Shortcut Updated', `Assigned ${formatShortcutCombo(combo)}.`);
      } else {
        setShortcutError(res.error || 'Invalid shortcut combination.');
      }
    };
    window.addEventListener('keydown', handleCapture, true);
    return () => window.removeEventListener('keydown', handleCapture, true);
  }, [capturingActionId, setShortcut]);

  useEffect(() => {
    if (!isSettingsModalOpen || capturingActionId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isSettingsModalOpen, capturingActionId, setSettingsModalOpen]);

  if (!isSettingsModalOpen) return null;

  const shortcutConflicts = detectShortcutConflicts(preferences.shortcuts);

  const handleRequestPermission = async (item: PermissionInfo) => {
    setPermMessage(null);
    setRequestingKey(item.name);

    try {
      const payload =
        item.kind === 'api' ? { permissions: [item.name] } : { origins: [item.name] };
      const granted = await browserAdapter.permissions.request(payload);

      if (granted) {
        notify.success(`Permission "${item.name}" granted.`);
        setPermMessage({
          type: 'info',
          text: `Permission "${item.name}" was granted by the browser.`,
        });
      } else {
        setPermMessage({
          type: 'error',
          text: `Permission request for "${item.name}" was declined by the user.`,
        });
      }
      await loadDiagnostics();
    } catch (err) {
      const message =
        err instanceof BrowserAdapterError
          ? err.message
          : 'Unable to request permissions outside an extension context.';
      setPermMessage({ type: 'error', text: message });
    } finally {
      setRequestingKey(null);
    }
  };

  const handleRevokePermission = async (item: PermissionInfo) => {
    if (item.required) return;
    setPermMessage(null);
    setRequestingKey(item.name);

    try {
      const payload =
        item.kind === 'api' ? { permissions: [item.name] } : { origins: [item.name] };
      const removed = await browserAdapter.permissions.remove(payload);
      if (removed) {
        notify.info(`Optional permission "${item.name}" revoked.`);
      }
      await loadDiagnostics();
    } catch (err) {
      const message =
        err instanceof BrowserAdapterError ? err.message : 'Unable to revoke permission.';
      setPermMessage({ type: 'error', text: message });
    } finally {
      setRequestingKey(null);
    }
  };

  const handleExportPrefs = () => {
    const json = exportPreferencesJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quickflow_preferences_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify.success('Preferences Exported', 'Settings backup downloaded.');
  };

  const renderPermissionRow = (item: PermissionInfo) => (
    <div
      key={item.name}
      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-start justify-between gap-3"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono font-bold text-slate-900 dark:text-white text-[11px]">
            {item.name}
          </span>
          <span className="text-[10px] text-slate-500">
            {item.required ? 'Required' : item.kind === 'host' ? 'Optional Host' : 'Optional API'} ·{' '}
            {browserInfo.isExtensionContext
              ? item.granted
                ? 'Granted'
                : 'Not Granted'
              : 'Extension Only'}
          </span>
        </div>
        <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">{item.description}</p>
        <p className="text-[10px] text-slate-400 mt-0.5">{item.featureImpact}</p>
      </div>

      {!item.required && browserInfo.isExtensionContext && (
        <div className="shrink-0">
          {!item.granted ? (
            <button
              onClick={() => void handleRequestPermission(item)}
              disabled={requestingKey === item.name || !permStatus?.canRequestPermissions}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition"
            >
              {requestingKey === item.name ? 'Requesting...' : 'Request'}
            </button>
          ) : (
            <button
              onClick={() => void handleRevokePermission(item)}
              disabled={requestingKey === item.name}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 transition"
            >
              Revoke
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 id="settings-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                QuickFlow Settings &amp; Preferences
              </h3>
              <p className="text-[11px] text-slate-400">
                Customize appearance, editor canvas, keyboard shortcuts, execution defaults, and permissions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            aria-label="Close settings"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-4 pt-2 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1 overflow-x-auto bg-slate-50/60 dark:bg-slate-950/30">
          {(
            [
              { id: 'general', label: 'General', icon: Sliders },
              { id: 'editor', label: 'Editor', icon: Grid },
              { id: 'shortcuts', label: 'Shortcuts', icon: Keyboard },
              { id: 'defaults', label: 'Defaults', icon: Timer },
              { id: 'privacy', label: 'Privacy', icon: Lock },
              { id: 'permissions', label: 'Permissions', icon: Shield },
              { id: 'system', label: 'Browser & Storage', icon: Database },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 text-xs font-medium border-b-2 whitespace-nowrap transition flex items-center gap-1.5 ${
                  active
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5 text-xs text-slate-700 dark:text-slate-300">
          {activeTab === 'general' && (
            <>
              <div>
                <label className="font-semibold block mb-1.5 text-slate-900 dark:text-white">
                  Appearance Theme
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void setTheme('light')}
                    className={`px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-medium flex-1 justify-center transition ${
                      theme === 'light'
                        ? 'border-indigo-600 bg-indigo-50/50 text-indigo-600 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5" />
                    Light Theme
                  </button>
                  <button
                    type="button"
                    onClick={() => void setTheme('dark')}
                    className={`px-3 py-2 rounded-xl border flex items-center gap-2 text-xs font-medium flex-1 justify-center transition ${
                      theme === 'dark'
                        ? 'border-indigo-600 bg-indigo-950/60 text-indigo-400 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-400'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5" />
                    Dark Theme
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
                <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Bell className="w-4 h-4 text-indigo-500" />
                  <span>Notifications</span>
                </div>

                {[
                  {
                    key: 'toastEnabled' as const,
                    label: 'In-App Toast Alerts',
                    desc: 'Show toast banners inside the editor for saves and execution outcomes',
                  },
                  {
                    key: 'browserNotificationsEnabled' as const,
                    label: 'Browser Desktop Notifications',
                    desc: 'Show extension notifications when background runs finish (never displays sensitive data)',
                  },
                  {
                    key: 'notifyOnSuccess' as const,
                    label: 'Notify on Workflow Completion',
                    desc: 'Alert when a workflow finishes all steps successfully',
                  },
                  {
                    key: 'notifyOnFailure' as const,
                    label: 'Notify on Workflow Errors',
                    desc: 'Alert when an action block fails or times out',
                  },
                  {
                    key: 'notifyOnDownloadStarted' as const,
                    label: 'Notify on Download Started',
                    desc: 'Alert when a workflow starts a file download',
                  },
                  {
                    key: 'notifyOnDownloadCompleted' as const,
                    label: 'Notify on Download Completed',
                    desc: 'Alert when a workflow download completes successfully',
                  },
                  {
                    key: 'notifyOnDownloadFailed' as const,
                    label: 'Notify on Download Failed',
                    desc: 'Alert when a file download is interrupted or fails',
                  },
                  {
                    key: 'downloadSummaryNotifications' as const,
                    label: 'Batch Download Summary Alerts',
                    desc: 'Show a consolidated summary notification for multi-file batches',
                  },
                ].map((item) => (
                  <label key={item.key} className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">{item.label}</div>
                      <div className="text-[11px] text-slate-500">{item.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferences.notifications[item.key]}
                      onChange={async (e) => {
                        const checked = e.target.checked;
                        if (item.key === 'browserNotificationsEnabled' && checked) {
                          if (!browserInfo.isExtensionContext) {
                            notify.info(
                              'Extension Feature',
                              'Desktop browser notifications trigger when running inside the installed Chrome or Firefox extension.'
                            );
                          } else {
                            try {
                              const already = await browserAdapter.permissions.contains({
                                permissions: ['notifications'],
                              });
                              if (!already) {
                                const granted = await browserAdapter.permissions.request({
                                  permissions: ['notifications'],
                                });
                                if (!granted) {
                                  notify.error(
                                    'Permission Declined',
                                    'Browser notifications permission was not granted.'
                                  );
                                  return;
                                }
                                await loadDiagnostics();
                              }
                            } catch {
                              // Keep preference update resilient if API is unavailable
                            }
                          }
                        }
                        await updateNotificationPrefs({ [item.key]: checked });
                      }}
                    />
                  </label>
                ))}
              </div>
            </>
          )}

          {activeTab === 'editor' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                <div>
                  <span className="font-semibold block text-slate-900 dark:text-white">
                    Auto-Save Workflows
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Automatically persist edits 2 seconds after canvas interaction
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void setAutoSave(!autoSave)}
                  aria-label="Toggle auto-save"
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition ${
                    autoSave ? 'bg-indigo-600 justify-end' : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white" />
                </button>
              </div>

              {[
                {
                  key: 'gridEnabled' as const,
                  label: 'Show Canvas Background Grid',
                  desc: 'Display subtle dot grid behind workflow nodes',
                },
                {
                  key: 'snapToGrid' as const,
                  label: 'Snap Nodes to Grid',
                  desc: 'Align dragged workflow blocks to regular grid coordinates',
                },
                {
                  key: 'showMinimap' as const,
                  label: 'Show Canvas Minimap',
                  desc: 'Display miniature overview map in the bottom-right canvas corner',
                },
              ].map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 cursor-pointer"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{opt.label}</div>
                    <div className="text-[11px] text-slate-500">{opt.desc}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={preferences.editor[opt.key]}
                    onChange={(e) => void updateEditorPrefs({ [opt.key]: e.target.checked })}
                  />
                </label>
              ))}

              <label className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                <div>
                  <div className="font-semibold text-slate-900 dark:text-white">Snap Grid Size (px)</div>
                  <div className="text-[11px] text-slate-500">Spacing used when Snap to Grid is enabled</div>
                </div>
                <input
                  type="number"
                  min={8}
                  max={64}
                  step={4}
                  value={preferences.editor.snapGridSize}
                  onChange={(e) =>
                    void updateEditorPrefs({
                      snapGridSize: Math.max(8, Math.min(64, Number(e.target.value) || 20)),
                    })
                  }
                  className="w-20 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
              </label>
            </div>
          )}

          {activeTab === 'shortcuts' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-[11px] text-slate-500">
                  Click any shortcut button, then press a new key combination. Browser-reserved keys are blocked automatically.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    void resetShortcuts();
                    setCapturingActionId(null);
                    setShortcutError(null);
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Restore Defaults</span>
                </button>
              </div>

              {shortcutError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[11px] text-rose-700 dark:text-rose-300">
                  {shortcutError}
                </div>
              )}

              <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
                {SHORTCUT_DEFINITIONS.map((def) => {
                  const isCapturing = capturingActionId === def.id;
                  const conflict = shortcutConflicts[def.id];
                  return (
                    <div
                      key={def.id}
                      className="px-3.5 py-2.5 bg-white dark:bg-slate-900 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <span>{def.label}</span>
                          <span className="text-[10px] text-slate-400 font-normal">{def.category}</span>
                        </div>
                        <div className="text-[11px] text-slate-500">{def.description}</div>
                        {conflict && (
                          <div className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                            {conflict}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setShortcutError(null);
                          setCapturingActionId(isCapturing ? null : def.id);
                        }}
                        className={`px-2.5 py-1 rounded-md border font-mono text-[11px] shrink-0 transition ${
                          isCapturing
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:border-indigo-400'
                        }`}
                      >
                        {isCapturing
                          ? 'Press keys...'
                          : formatShortcutCombo(preferences.shortcuts[def.id])}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    Global Browser Extension Commands
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Manage in chrome://extensions/shortcuts or Firefox Extension Shortcuts
                  </span>
                </div>
                <div className="space-y-1">
                  {commands.map((cmd) => (
                    <div key={cmd.name} className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-600 dark:text-slate-300">
                        {cmd.description || cmd.name}
                      </span>
                      <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                        {cmd.shortcut || 'Not assigned'}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'defaults' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
                <h4 className="font-semibold text-slate-900 dark:text-white text-xs">
                  New Block Execution Defaults
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                      Navigation Timeout (ms)
                    </span>
                    <input
                      type="number"
                      min={1000}
                      max={120000}
                      step={500}
                      value={preferences.workflowDefaults.defaultNavigationTimeoutMs}
                      onChange={(e) =>
                        void updateWorkflowDefaults({
                          defaultNavigationTimeoutMs: Math.max(1000, Number(e.target.value) || 15000),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                      Default Wait Delay (ms)
                    </span>
                    <input
                      type="number"
                      min={100}
                      max={60000}
                      step={100}
                      value={preferences.workflowDefaults.defaultWaitMs}
                      onChange={(e) =>
                        void updateWorkflowDefaults({
                          defaultWaitMs: Math.max(100, Number(e.target.value) || 1000),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                      Typing Delay (ms/char)
                    </span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      step={10}
                      value={preferences.workflowDefaults.defaultTypingDelayMs}
                      onChange={(e) =>
                        void updateWorkflowDefaults({
                          defaultTypingDelayMs: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.workflowDefaults.waitForElementByDefault}
                    onChange={(e) =>
                      void updateWorkflowDefaults({ waitForElementByDefault: e.target.checked })
                    }
                  />
                  <span className="text-xs">Wait for DOM element visibility by default on Click &amp; Type blocks</span>
                </label>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-white text-xs">
                      Logs, History &amp; Recovery Retention
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Bounded local retention keeps extension storage lightweight.
                    </p>
                  </div>
                  <button
                    onClick={() => void updateRetentionSettings({ ...DEFAULT_RETENTION_SETTINGS })}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Reset Defaults
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                      Max Logs / Run
                    </span>
                    <input
                      type="number"
                      min={50}
                      max={5000}
                      step={50}
                      value={retentionSettings.maxLogsPerExecution}
                      onChange={(e) =>
                        void updateRetentionSettings({
                          maxLogsPerExecution: Math.max(50, Number(e.target.value) || 500),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                      Max History Runs
                    </span>
                    <input
                      type="number"
                      min={5}
                      max={500}
                      step={5}
                      value={retentionSettings.maxHistoryRecords}
                      onChange={(e) =>
                        void updateRetentionSettings({
                          maxHistoryRecords: Math.max(5, Number(e.target.value) || 50),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                      Max Recovery Snapshots
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={retentionSettings.maxSnapshots}
                      onChange={(e) =>
                        void updateRetentionSettings({
                          maxSnapshots: Math.max(1, Number(e.target.value) || 10),
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                  </label>
                </div>

                <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="text-[11px] text-slate-500">
                    Stored History Records: <strong className="font-mono">{historyRecords.length}</strong>
                  </span>
                  <button
                    onClick={() => void clearOldHistory(0)}
                    disabled={historyRecords.length === 0}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-rose-600 border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-40 transition"
                  >
                    Clear Execution History
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'privacy' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-900 dark:text-emerald-200 space-y-1">
                <div>
                  QuickFlow operates strictly locally inside your browser storage—no external analytics, telemetry, or cloud sync.
                </div>
                <div>
                  File operations use only the optional <code className="font-mono">downloads</code> permission inside your Downloads folder and never delete files from disk.
                </div>
              </div>

              <div className="space-y-2.5">
                {[
                  {
                    key: 'redactSensitiveLogs' as const,
                    label: 'Redact Sensitive Variables in Logs & Notifications',
                    desc: 'Mask values for variables marked sensitive before writing logs or firing notifications',
                  },
                  {
                    key: 'confirmBeforeDelete' as const,
                    label: 'Confirm Before Deleting Workflows',
                    desc: 'Show an in-app confirmation modal before permanent deletion',
                  },
                  {
                    key: 'confirmBeforeOverwrite' as const,
                    label: 'Confirm Before Overwriting on Import',
                    desc: 'Require explicit confirmation when importing workflows with colliding IDs',
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 cursor-pointer"
                  >
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">{opt.label}</div>
                      <div className="text-[11px] text-slate-500">{opt.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={preferences.privacy[opt.key]}
                      onChange={(e) => void updatePrivacyPrefs({ [opt.key]: e.target.checked })}
                    />
                  </label>
                ))}
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void restartOnboarding();
                    setSettingsModalOpen(false);
                    setGuidedTutorialActive(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Restart Guided Tutorial</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleExportPrefs}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Preferences</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void resetAllPreferences();
                      notify.info('Preferences Reset', 'All preferences restored to defaults.');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 text-xs font-medium"
                  >
                    Reset All Preferences
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'permissions' && (
            <div className="space-y-4">
              <div className="p-3 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 flex items-start gap-2.5">
                {permStatus?.allRequiredGranted ? (
                  <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                )}
                <div className="text-[11px]">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    Least-Privilege Permission Policy
                  </p>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                    QuickFlow only requires core extension storage and active-tab invocation at install time. Tab enumeration, script injection, and website hosts are requested optionally when needed.
                  </p>
                </div>
              </div>

              {permMessage && (
                <div
                  className={`p-2.5 rounded-xl border text-[11px] ${
                    permMessage.type === 'error'
                      ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300'
                      : 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {permMessage.text}
                </div>
              )}

              <div className="space-y-2">{permStatus?.required.map(renderPermissionRow)}</div>
              <div className="space-y-2">{permStatus?.optional.map(renderPermissionRow)}</div>
              <div className="space-y-2">{permStatus?.hostPermissions.map(renderPermissionRow)}</div>
            </div>
          )}

          {activeTab === 'system' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Detected Browser:</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {browserInfo.name} ({browserInfo.vendor})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Adapter Platform / Manifest:</span>
                  <span className="font-mono font-semibold">
                    {browserInfo.platform} · MV{browserInfo.manifestVersion} ({browserInfo.backgroundType})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Active Storage Backend:</span>
                  <span className="font-mono font-semibold">{storageStats?.backendName || 'Loading...'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Stored Workflows / Usage:</span>
                  <span className="font-mono tabular-nums">
                    {storageStats?.workflowCount ?? 0} workflows · {formatBytes(storageStats?.usedBytes ?? 0)} /{' '}
                    {storageStats?.quotaEstimate ?? 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Workflow Schema Version:</span>
                  <span className="font-mono font-semibold">{SCHEMA_VERSION}</span>
                </div>
              </div>

              {!browserInfo.isExtensionContext && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setBrowserTarget('chrome')}
                    className={`p-3 rounded-xl border text-left transition ${
                      browserTarget === 'chrome'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Google Chrome (MV3)
                    </div>
                  </button>
                  <button
                    onClick={() => setBrowserTarget('firefox')}
                    className={`p-3 rounded-xl border text-left transition ${
                      browserTarget === 'firefox'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      Mozilla Firefox (WebExt)
                    </div>
                  </button>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  onClick={() => void loadDiagnostics()}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh Diagnostics
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex justify-end">
          <button
            type="button"
            onClick={() => setSettingsModalOpen(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
