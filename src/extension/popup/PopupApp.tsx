import React, { useEffect, useState, useCallback, useMemo } from 'react';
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
  Play,
  Square,
  Star,
  LayoutTemplate,
  CheckCircle2,
  XCircle,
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
import { ExecutionSnapshot } from '../../core/execution/types';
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
  const [activeSnapshot, setActiveSnapshot] = useState<ExecutionSnapshot | null>(null);
  const [activeListTab, setActiveListTab] = useState<'recent' | 'favorites'>('recent');
  const [loading, setLoading] = useState(true);
  const [runningId, setRunningId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const loadPopupState = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

    try {
      if (browserAdapter.isExtensionContext) {
        const [statusRes, infoRes, workflowsRes, permRes, tabRes, execRes] = await Promise.all([
          sendRuntimeMessage('GET_EXTENSION_STATUS'),
          sendRuntimeMessage('GET_BROWSER_INFO'),
          sendRuntimeMessage('GET_WORKFLOWS', { limit: 20 }),
          sendRuntimeMessage('PERMISSION_STATUS'),
          sendRuntimeMessage('GET_ACTIVE_TAB'),
          sendRuntimeMessage('GET_EXECUTION_STATE'),
        ]);

        if (statusRes.ok) setExtStatus(statusRes.data);
        if (infoRes.ok) setBrowserInfo(infoRes.data);
        if (workflowsRes.ok) {
          setWorkflows(workflowsRes.data.workflows);
          setTotalWorkflows(workflowsRes.data.totalCount);
        }
        if (permRes.ok) setPermissions(permRes.data);
        if (tabRes.ok) setActiveTab(tabRes.data.tab);
        if (execRes.ok) setActiveSnapshot(execRes.data.snapshot);

        if (!statusRes.ok && !workflowsRes.ok) {
          setErrorMsg(
            statusRes.ok === false ? statusRes.error.message : 'Background worker did not respond.'
          );
        }
      } else {
        const [list, permSummary, stats] = await Promise.all([
          workflowStorage.listWorkflows(),
          browserAdapter.permissions.getPermissionStatus(),
          workflowStorage.getStorageStats(),
        ]);
        setBrowserInfo(browserAdapter.getBrowserInfo());
        setPermissions(permSummary);
        setTotalWorkflows(list.length);
        setWorkflows(
          list.map((wf) => ({
            id: wf.id,
            name: wf.name,
            description: wf.description || '',
            nodeCount: wf.nodes.length,
            updatedAt: wf.updatedAt,
            targetBrowser: wf.metadata?.targetBrowser || 'universal',
            isFavorite: Boolean(wf.isFavorite),
            executionCount: wf.executionCount ?? 0,
            lastExecutedAt: wf.lastExecutedAt,
            lastExecutionStatus: wf.lastExecutionStatus,
            tags: wf.metadata?.tags ?? [],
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

    if (!browserAdapter.isExtensionContext) return;
    const unsubscribe = browserAdapter.runtime.onMessage((msg: any) => {
      if (msg?.channel === 'quickflow' && msg?.type === 'EXECUTION_STATE_UPDATED' && msg?.payload?.snapshot) {
        setActiveSnapshot(msg.payload.snapshot as ExecutionSnapshot);
      }
    });
    return unsubscribe;
  }, [loadPopupState]);

  const handleOpenEditor = async (
    view?: 'canvas' | 'workflows' | 'templates' | 'settings' | 'logs'
  ) => {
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

  const handleQuickRun = async (workflowId: string, workflowName: string) => {
    setErrorMsg(null);
    setInfoMsg(null);

    if (!browserAdapter.isExtensionContext) {
      setErrorMsg('Quick Run requires the Chrome or Firefox extension runtime. Open the editor to inspect or simulate.');
      return;
    }

    setRunningId(workflowId);
    try {
      const res = await sendRuntimeMessage('RUN_WORKFLOW_BY_ID', { workflowId, mode: 'normal' });
      if (res.ok) {
        setActiveSnapshot(res.data.snapshot);
        setInfoMsg(`Started "${workflowName}" in background.`);
      } else {
        setErrorMsg(res.error.message);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to start workflow.');
    } finally {
      setRunningId(null);
    }
  };

  const handleStopRun = async () => {
    if (!browserAdapter.isExtensionContext) return;
    const res = await sendRuntimeMessage('STOP_WORKFLOW_EXECUTION', {
      executionId: activeSnapshot?.executionId,
    });
    if (!res.ok) {
      setErrorMsg(res.error.message);
    } else {
      setInfoMsg('Stopping workflow execution...');
    }
  };

  const isExecutionActive =
    activeSnapshot?.status === 'running' ||
    activeSnapshot?.status === 'paused' ||
    activeSnapshot?.status === 'cancelling';

  const favoriteWorkflows = useMemo(
    () => workflows.filter((w) => w.isFavorite),
    [workflows]
  );

  const displayedWorkflows = useMemo(() => {
    const base = activeListTab === 'favorites' ? favoriteWorkflows : workflows;
    return base.slice(0, 6);
  }, [activeListTab, favoriteWorkflows, workflows]);

  const primaryQuickRunTarget = useMemo(() => {
    return favoriteWorkflows[0] || workflows[0] || null;
  }, [favoriteWorkflows, workflows]);

  const grantedRequiredCount = permissions ? permissions.required.filter((p) => p.granted).length : 0;
  const totalRequiredCount = permissions ? permissions.required.length : 3;
  const grantedOptionalCount = permissions ? permissions.optional.filter((p) => p.granted).length : 0;
  const totalOptionalCount = permissions ? permissions.optional.length : 3;

  return (
    <div className="w-[380px] min-h-[500px] max-h-[600px] flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans select-none overflow-hidden mx-auto border border-slate-200 dark:border-slate-800 shadow-sm">
      {/* Header */}
      <header className="px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center text-white">
            <Zap className="w-4 h-4 fill-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h1 className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                QuickFlow
              </h1>
              <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                v{browserInfo.version}
              </span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Visual Browser Automation
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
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
          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{infoMsg}</span>
          </div>
        )}

        {/* Active Execution Banner */}
        {isExecutionActive && activeSnapshot && (
          <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-600 animate-pulse shrink-0" />
                <span className="text-[11px] font-semibold text-indigo-900 dark:text-indigo-200 truncate">
                  {activeSnapshot.workflowName}
                </span>
              </div>
              <p className="text-[10px] text-indigo-700 dark:text-indigo-400 mt-0.5 tabular-nums">
                Status: {activeSnapshot.status} · Step {activeSnapshot.currentStepIndex}/
                {activeSnapshot.totalExecutableNodes}
              </p>
            </div>
            <button
              onClick={() => void handleStopRun()}
              className="px-2.5 py-1.5 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold flex items-center gap-1 shrink-0 transition"
            >
              <Square className="w-3 h-3 fill-white" />
              Stop
            </button>
          </div>
        )}

        {/* Primary Launch & Quick Run Actions */}
        <div className="grid grid-cols-2 gap-2">
          <button
            onClick={() => void handleOpenEditor('canvas')}
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Editor</span>
          </button>
          <button
            disabled={!primaryQuickRunTarget || isExecutionActive || runningId !== null}
            onClick={() =>
              primaryQuickRunTarget &&
              void handleQuickRun(primaryQuickRunTarget.id, primaryQuickRunTarget.name)
            }
            className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold transition"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            <span>Quick Run</span>
          </button>
        </div>

        {/* Navigation Strip */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            onClick={() => void handleOpenEditor('workflows')}
            className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-medium border border-slate-200 dark:border-slate-800 transition"
          >
            <FolderKanban className="w-3.5 h-3.5 text-indigo-500" />
            <span>Dashboard</span>
          </button>
          <button
            onClick={() => void handleOpenEditor('templates')}
            className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-medium border border-slate-200 dark:border-slate-800 transition"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-violet-500" />
            <span>Templates</span>
          </button>
          <button
            onClick={() => void handleOpenEditor('settings')}
            className="flex items-center justify-center gap-1.5 px-2 py-2 rounded-lg bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-medium border border-slate-200 dark:border-slate-800 transition"
          >
            <Settings className="w-3.5 h-3.5 text-slate-500" />
            <span>Settings</span>
          </button>
        </div>

        {/* Runtime & Permissions Summary */}
        <div className="grid grid-cols-2 gap-2">
          <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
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
              {activeTab?.title ? activeTab.title : browserInfo.platform}
            </div>
          </div>

          <button
            onClick={() => void handleOpenEditor('settings')}
            className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-indigo-300 dark:hover:border-indigo-700 transition"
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
            <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
              {browserInfo.isExtensionContext
                ? `${grantedRequiredCount}/${totalRequiredCount} Core`
                : 'Preview Mode'}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
              {grantedOptionalCount}/{totalOptionalCount} optional granted
            </div>
          </button>
        </div>

        {/* Recent & Favorites Workflows */}
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-1">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setActiveListTab('recent')}
                className={`text-[11px] font-semibold pb-1 -mb-[5px] border-b-2 transition ${
                  activeListTab === 'recent'
                    ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                Recent ({totalWorkflows})
              </button>
              <button
                onClick={() => setActiveListTab('favorites')}
                className={`text-[11px] font-semibold pb-1 -mb-[5px] border-b-2 flex items-center gap-1 transition ${
                  activeListTab === 'favorites'
                    ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Star className="w-3 h-3" />
                Favorites ({favoriteWorkflows.length})
              </button>
            </div>
            <button
              onClick={() => void handleOpenEditor('workflows')}
              className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              View All
            </button>
          </div>

          {displayedWorkflows.length === 0 ? (
            <div className="p-4 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-xs text-slate-500">
              {loading
                ? 'Loading saved workflows...'
                : activeListTab === 'favorites'
                ? 'No favorite workflows pinned yet.'
                : 'No saved workflows yet.'}
            </div>
          ) : (
            <div className="space-y-1.5">
              {displayedWorkflows.map((wf) => (
                <div
                  key={wf.id}
                  className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition flex items-center justify-between gap-2"
                >
                  <button
                    onClick={() => void handleOpenWorkflow(wf.id)}
                    className="min-w-0 flex-1 text-left group"
                  >
                    <div className="flex items-center gap-1.5">
                      {wf.isFavorite && (
                        <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                      )}
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                        {wf.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500 tabular-nums">
                      <span className="flex items-center gap-1">
                        <Layers className="w-3 h-3 text-slate-400" />
                        {wf.nodeCount}
                      </span>
                      <span>·</span>
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {formatRelativeTime(wf.lastExecutedAt || wf.updatedAt)}
                      </span>
                      {wf.lastExecutionStatus && (
                        <>
                          <span>·</span>
                          <span
                            className={`flex items-center gap-0.5 ${
                              wf.lastExecutionStatus === 'completed'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : wf.lastExecutionStatus === 'failed'
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-slate-500'
                            }`}
                          >
                            {wf.lastExecutionStatus === 'completed' ? (
                              <CheckCircle2 className="w-2.5 h-2.5" />
                            ) : wf.lastExecutionStatus === 'failed' ? (
                              <XCircle className="w-2.5 h-2.5" />
                            ) : null}
                            {wf.lastExecutionStatus}
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => void handleQuickRun(wf.id, wf.name)}
                      disabled={isExecutionActive || runningId === wf.id}
                      title="Quick Run Workflow"
                      aria-label={`Quick run ${wf.name}`}
                      className="p-1.5 rounded-md bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600 hover:text-white disabled:opacity-40 transition"
                    >
                      <Play className="w-3 h-3 fill-current" />
                    </button>
                    <button
                      onClick={() => void handleOpenWorkflow(wf.id)}
                      title="Open in Editor"
                      aria-label={`Open ${wf.name} in editor`}
                      className="p-1.5 rounded-md text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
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
        <span className="font-mono text-slate-400 shrink-0">
          {browserInfo.isExtensionContext ? 'Background Ready' : 'Preview'}
        </span>
      </footer>
    </div>
  );
};
