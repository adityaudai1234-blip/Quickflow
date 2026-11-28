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
} from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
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
import { useDebugStore } from '../../state/debugStore';
import { notify } from '../../state/toastStore';

type SettingsTab = 'general' | 'permissions' | 'browser' | 'storage';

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
    setTheme,
    autoSave,
    setAutoSave,
  } = useUIStore();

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
      void loadDiagnostics();
    }
  }, [isSettingsModalOpen, loadDiagnostics]);

  if (!isSettingsModalOpen) return null;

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

  const renderPermissionRow = (item: PermissionInfo) => (
    <div
      key={item.name}
      className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-start justify-between gap-3"
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-mono font-bold text-slate-900 dark:text-white text-[11px]">
            {item.name}
          </span>
          <span
            className={`text-[9px] px-1.5 py-0.5 rounded font-semibold uppercase ${
              item.required
                ? 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            {item.required ? 'Required' : item.kind === 'host' ? 'Optional Host' : 'Optional API'}
          </span>
          {browserInfo.isExtensionContext ? (
            item.granted ? (
              <span className="text-[9px] px-1.5 py-0.5 rounded font-semibold bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                <CheckCircle2 className="w-2.5 h-2.5" />
                Granted
              </span>
            ) : (
              <span className="text-[9px] px-1.5 py-0.5 rounded font-semibold bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center gap-1">
                <AlertCircle className="w-2.5 h-2.5" />
                Not Granted
              </span>
            )
          ) : (
            <span className="text-[9px] px-1.5 py-0.5 rounded font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-500">
              Extension Only
            </span>
          )}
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
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 transition"
            >
              Revoke
            </button>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Extension Settings &amp; Architecture
              </h3>
              <p className="text-[11px] text-slate-400">
                Cross-browser configuration, permissions, diagnostics, and storage
              </p>
            </div>
          </div>
          <button
            onClick={() => setSettingsModalOpen(false)}
            aria-label="Close settings"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 pt-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-1 bg-slate-50/60 dark:bg-slate-950/30">
          {(
            [
              { id: 'general', label: 'General', icon: Sliders },
              { id: 'permissions', label: 'Permissions', icon: Shield },
              { id: 'browser', label: 'Browser Info', icon: Globe },
              { id: 'storage', label: 'Storage', icon: Database },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 text-xs font-medium border-b-2 transition flex items-center gap-1.5 ${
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
              {/* Summary Status Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Extension Version
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 block">
                    v{browserInfo.version}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Active Browser
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-white mt-0.5 block truncate">
                    {browserInfo.name}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block">
                    Extension Status
                  </span>
                  <span
                    className={`font-semibold mt-0.5 block ${
                      browserInfo.isExtensionContext
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {browserInfo.isExtensionContext ? 'Active Runtime' : 'Web Dev Preview'}
                  </span>
                </div>
              </div>

              {/* Theme Mode */}
              <div>
                <label className="font-semibold block mb-1.5 text-slate-900 dark:text-white">
                  Appearance Theme
                </label>
                <div className="flex gap-2">
                  <button
                    onClick={() => setTheme('light')}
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
                    onClick={() => setTheme('dark')}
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

              {/* Auto-Save Workflows */}
              <div className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
                <div>
                  <span className="font-semibold block text-slate-900 dark:text-white">
                    Auto-Save Workflows
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Automatically persist edits to storage 2 seconds after canvas interaction
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAutoSave(!autoSave)}
                  aria-label="Toggle auto-save workflows"
                  className={`w-11 h-6 flex items-center rounded-full p-1 transition ${
                    autoSave
                      ? 'bg-indigo-600 justify-end'
                      : 'bg-slate-300 dark:bg-slate-700 justify-start'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                </button>
              </div>

              {/* Keyboard Commands Preparation */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Keyboard className="w-3.5 h-3.5 text-indigo-500" />
                    Extension Keyboard Commands
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Customizable in Browser Extensions Shortcuts
                  </span>
                </div>
                <div className="space-y-1.5">
                  {commands.map((cmd) => (
                    <div
                      key={cmd.name}
                      className="flex items-center justify-between py-1 border-t border-slate-200/50 dark:border-slate-800/60 first:border-t-0"
                    >
                      <span className="text-[11px] text-slate-600 dark:text-slate-300">
                        {cmd.description || cmd.name}
                      </span>
                      <kbd className="px-2 py-0.5 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[10px]">
                        {cmd.shortcut || 'Not assigned'}
                      </kbd>
                    </div>
                  ))}
                </div>
              </div>
            </>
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

              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Required Core Permissions
                </h4>
                <div className="space-y-2">
                  {permStatus?.required.map(renderPermissionRow)}
                </div>
              </div>

              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Optional API Permissions
                </h4>
                <div className="space-y-2">
                  {permStatus?.optional.map(renderPermissionRow)}
                </div>
              </div>

              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Optional Host Permissions
                </h4>
                <div className="space-y-2">
                  {permStatus?.hostPermissions.map(renderPermissionRow)}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'browser' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 space-y-2 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Detected Browser:</span>
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {browserInfo.name} ({browserInfo.vendor})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Adapter Platform:</span>
                  <span className="font-mono font-semibold">{browserInfo.platform}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Manifest &amp; Background Model:</span>
                  <span className="font-mono font-semibold">
                    MV{browserInfo.manifestVersion} / {browserInfo.backgroundType}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Detection Source:</span>
                  <span className="font-mono">{browserInfo.detectionSource}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Extension ID:</span>
                  <span className="font-mono truncate max-w-[220px]">
                    {browserInfo.extensionId || 'N/A (Web Preview)'}
                  </span>
                </div>
              </div>

              {/* Supported API Matrix */}
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                  Detected Browser Extension APIs
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Object.entries(browserInfo.features).map(([feature, available]) => (
                    <div
                      key={feature}
                      className="px-2.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex items-center justify-between"
                    >
                      <span className="font-mono text-[10px] text-slate-700 dark:text-slate-300 truncate">
                        {feature}
                      </span>
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          available ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                        }`}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Web Preview Simulation Target */}
              {!browserInfo.isExtensionContext && (
                <div>
                  <label className="font-semibold block mb-1 text-slate-900 dark:text-white">
                    Target Browser Build Preview
                  </label>
                  <p className="text-[11px] text-slate-500 mb-2">
                    Running outside an extension package. Preview target architecture metadata:
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      onClick={() => setBrowserTarget('chrome')}
                      className={`p-3 rounded-xl border text-left transition ${
                        browserTarget === 'chrome'
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Google Chrome (MV3)
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Service Worker background (`chrome.*` adapter)
                      </p>
                    </button>

                    <button
                      onClick={() => setBrowserTarget('firefox')}
                      className={`p-3 rounded-xl border text-left transition ${
                        browserTarget === 'firefox'
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mb-1">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Mozilla Firefox (WebExt)
                      </div>
                      <p className="text-[10px] text-slate-500 leading-tight">
                        Event-driven background scripts (`browser.*` Promise APIs)
                      </p>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'storage' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 space-y-2 text-[11px]">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Active Storage Adapter:</span>
                  <span className="font-mono font-semibold text-slate-900 dark:text-white">
                    {storageStats?.backendName || 'Loading...'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Storage Availability:</span>
                  <span
                    className={`font-semibold ${
                      storageStats?.available !== false
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {storageStats?.available !== false ? 'Available & Healthy' : 'Unavailable'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Stored Workflows:</span>
                  <span className="font-mono font-semibold">{storageStats?.workflowCount ?? 0}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Estimated Usage / Quota:</span>
                  <span className="font-mono">
                    {formatBytes(storageStats?.usedBytes ?? 0)} / {storageStats?.quotaEstimate ?? 'N/A'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Workflow Schema Version:</span>
                  <span className="font-mono font-semibold">{SCHEMA_VERSION}</span>
                </div>
              </div>

              {storageStats?.error && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[11px] text-rose-700 dark:text-rose-300">
                  <strong>Storage Error:</strong> {storageStats.error}
                </div>
              )}

              <div className="flex items-center justify-between">
                <p className="text-[11px] text-slate-500">
                  All workflows remain strictly local to your browser profile by default.
                </p>
                <button
                  onClick={() => void loadDiagnostics()}
                  className="px-3 py-1.5 rounded-lg text-[11px] font-medium bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh Stats
                </button>
              </div>

              {/* Phase 7 Logs, History & Snapshot Retention Settings */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-white text-xs">
                      Logs, History &amp; Recovery Retention
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Control bounded local retention limits to keep extension storage lightweight.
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
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex justify-end">
          <button
            onClick={() => setSettingsModalOpen(false)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition shadow-xs"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
