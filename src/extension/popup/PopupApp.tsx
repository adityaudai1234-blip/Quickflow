import React, { useEffect, useState, useCallback } from 'react';
import {
  Zap,
  ExternalLink,
  FolderKanban,
  Settings,
  ShieldCheck,
  ShieldAlert,
  Globe,
  Layers,
  Clock,
  ArrowUpRight,
  RefreshCw,
  AlertCircle,
  Cpu,
} from 'lucide-react';
import { browserAdapter } from '../../core/browser/adapter';
import { sendRuntimeMessage } from '../../core/browser/messaging/messageClient';
import { WorkflowSummaryItem } from '../../core/browser/messaging/messageTypes';
import {
  BrowserInfo,
  ExtensionStatus,
  NormalizedTab,
  PermissionStatusSummary,
} from '../../core/browser/types';
import { workflowStorage } from '../../core/storage/adapter';

function formatRelativeTime(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString();
}

export const PopupApp: React.FC = () => {
  const [browserInfo, setBrowserInfo] = useState<BrowserInfo>(() => browserAdapter.getBrowserInfo());
  const [extStatus, setExtStatus] = useState<ExtensionStatus | null>(null);
  const [permissions, setPermissions] = useState<PermissionStatusSummary | null>(null);
  const [activeTab, setActiveTab] = useState<NormalizedTab | null>(null);
  const [workflows, setWorkflows] = useState<WorkflowSummaryItem[]>([]);
  const [totalWorkflows, setTotalWorkflows] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadPopupState = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

    try {
      if (browserAdapter.isExtensionContext) {
        const [statusRes, infoRes, workflowsRes, permRes, tabRes] = await Promise.all([
          sendRuntimeMessage('GET_EXTENSION_STATUS'),
          sendRuntimeMessage('GET_BROWSER_INFO'),
          sendRuntimeMessage('GET_WORKFLOWS', { limit: 5 }),
          sendRuntimeMessage('PERMISSION_STATUS'),
          sendRuntimeMessage('GET_ACTIVE_TAB'),
        ]);

        if (statusRes.ok) setExtStatus(statusRes.data);
        if (infoRes.ok) setBrowserInfo(infoRes.data);
        if (workflowsRes.ok) {
          setWorkflows(workflowsRes.data.workflows);
          setTotalWorkflows(workflowsRes.data.totalCount);
        }
        if (permRes.ok) setPermissions(permRes.data);
        if (tabRes.ok) setActiveTab(tabRes.data.tab);

        if (!statusRes.ok && !workflowsRes.ok) {
          setErrorMsg(statusRes.ok === false ? statusRes.error.message : 'Background worker did not respond.');
        }
      } else {
        // Safe web preview initialization (outside extension runtime)
        const [list, permSummary, stats] = await Promise.all([
          workflowStorage.listWorkflows(),
          browserAdapter.permissions.getPermissionStatus(),
          workflowStorage.getStorageStats(),
        ]);
        setBrowserInfo(browserAdapter.getBrowserInfo());
        setPermissions(permSummary);
        setTotalWorkflows(list.length);
        setWorkflows(
          list.slice(0, 5).map((wf) => ({
            id: wf.id,
            name: wf.name,
            description: wf.description || '',
            nodeCount: wf.nodes.length,
            updatedAt: wf.updatedAt,
            targetBrowser: wf.metadata?.targetBrowser || 'universal',
          }))
        );
        setExtStatus({
          ready: true,
          phase: 4,
          platform: browserAdapter.platform,
          target: browserAdapter.target,
          version: '1.0.0',
          isExtensionContext: false,
          initializedAt: Date.now(),
          contextMenuRegistered: false,
          lastActiveTabId: null,
          storageBackend: stats.backendName,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to initialize popup state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPopupState();
  }, [loadPopupState]);

  const handleOpenEditor = async (view?: 'canvas' | 'workflows' | 'settings' | 'logs') => {
    if (browserAdapter.isExtensionContext) {
      const res = await sendRuntimeMessage('OPEN_EDITOR', { view });
      if (res.ok) {
        window.close();
        return;
      }
      setErrorMsg(res.error.message);
      return;
    }

    const query = view ? `?view=${encodeURIComponent(view)}` : '';
    window.location.href = `/${query}`;
  };

  const handleOpenWorkflow = async (workflowId: string) => {
    if (browserAdapter.isExtensionContext) {
      const res = await sendRuntimeMessage('OPEN_WORKFLOW', { workflowId });
      if (res.ok) {
        window.close();
        return;
      }
      setErrorMsg(res.error.message);
      return;
    }

    window.location.href = `/?workflowId=${encodeURIComponent(workflowId)}`;
  };

  const grantedRequiredCount = permissions ? permissions.required.filter((p) => p.granted).length : 0;
  const totalRequiredCount = permissions ? permissions.required.length : 3;
  const grantedOptionalCount = permissions ? permissions.optional.filter((p) => p.granted).length : 0;
  const totalOptionalCount = permissions ? permissions.optional.length : 3;

  return (
    <div className="w-[380px] min-h-[480px] max-h-[580px] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans select-none overflow-hidden mx-auto border border-slate-200 dark:border-slate-800 shadow-sm">
      {/* Header */}
      <header className="px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-xs shadow-indigo-500/30">
            <Zap className="w-4 h-4 fill-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                QuickFlow
              </h1>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 border border-indigo-200/60 dark:border-indigo-800/60">
                v{browserInfo.version}
              </span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Visual Browser Automation
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => void loadPopupState()}
            title="Refresh extension status"
            aria-label="Refresh extension status"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={() => void handleOpenEditor('settings')}
            title="Extension Settings"
            aria-label="Extension Settings"
            className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Primary Launch Actions */}
        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={() => void handleOpenEditor('canvas')}
            className="col-span-2 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs shadow-indigo-600/20 transition active:scale-[0.99]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Full Editor</span>
          </button>
          <button
            onClick={() => void handleOpenEditor('workflows')}
            className="flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium border border-slate-200 dark:border-slate-800 transition"
          >
            <FolderKanban className="w-3.5 h-3.5 text-indigo-500" />
            <span>Library</span>
          </button>
        </div>

        {/* Browser & Permissions Status Cards */}
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Runtime
              </span>
              <span
                className={`w-2 h-2 rounded-full ${
                  browserInfo.isExtensionContext ? 'bg-emerald-500' : 'bg-amber-500'
                }`}
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
              <Globe className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
              <span className="truncate">{browserInfo.name}</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 font-mono truncate">
              {browserInfo.platform}
            </div>
          </div>

          <button
            onClick={() => void handleOpenEditor('settings')}
            className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-indigo-300 dark:hover:border-indigo-800 transition"
          >
            <div className="flex items-center justify-between mb-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Permissions
              </span>
              {permissions?.allRequiredGranted ? (
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
              )}
            </div>
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              {browserInfo.isExtensionContext
                ? `${grantedRequiredCount}/${totalRequiredCount} Core`
                : 'Preview Mode'}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {grantedOptionalCount}/{totalOptionalCount} optional granted
            </div>
          </button>
        </div>

        {/* Active Tab Context */}
        <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Current Browser Tab
            </span>
            <span className="text-[10px] font-mono text-slate-400">
              {activeTab?.id !== null && activeTab?.id !== undefined ? `#${activeTab.id}` : 'N/A'}
            </span>
          </div>
          {activeTab ? (
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                {activeTab.title || 'Untitled Tab'}
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                {activeTab.url || 'URL hidden (grant "tabs" or invoke on page)'}
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-slate-500">
              {browserInfo.isExtensionContext
                ? 'Active tab info requires activeTab or optional tabs permission.'
                : 'Tab inspection activates when loaded in Chrome or Firefox.'}
            </div>
          )}
        </div>

        {/* Recent Workflows */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Recent Workflows ({totalWorkflows})
            </span>
            <button
              onClick={() => void handleOpenEditor('workflows')}
              className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              View All
            </button>
          </div>

          {workflows.length === 0 ? (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              {loading ? 'Loading saved workflows...' : 'No saved workflows yet.'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  onClick={() => void handleOpenWorkflow(wf.id)}
                  className="w-full p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-600 text-left transition flex items-center justify-between gap-2 group"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                      {wf.name}
                    </div>
                    <div className="flex items-center gap-2.5 mt-1 text-[10px] text-slate-500">
                      <span className="flex items-center gap-1">
                        <Layers className="w-3 h-3 text-slate-400" />
                        {wf.nodeCount} {wf.nodeCount === 1 ? 'block' : 'blocks'}
                      </span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {formatRelativeTime(wf.updatedAt)}
                      </span>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-indigo-500 shrink-0 transition" />
                </button>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Footer Notice */}
      <footer className="px-3.5 py-2 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-500">
        <span className="flex items-center gap-1.5 truncate">
          <Cpu className="w-3 h-3 text-indigo-500 shrink-0" />
          <span className="truncate">
            {extStatus?.storageBackend || 'Cross-Browser Extension Ready'}
          </span>
        </span>
        <span className="font-mono text-amber-600 dark:text-amber-400 shrink-0">
          Engine: Phase 5
        </span>
      </footer>
    </div>
  );
};
