import React, { useRef, useState } from 'react';
import {
  Braces,
  Bug,
  ChevronDown,
  CircleDot,
  Clock,
  CornerDownRight,
  CornerUpLeft,
  Cpu,
  Pause,
  Play,
  RotateCcw,
  Square,
  StepForward,
  X,
} from 'lucide-react';
import { DebuggerTab, useDebugStore } from '../../state/debugStore';
import { useExecutionStore } from '../../state/executionStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { BreakpointsTab } from './BreakpointsTab';
import { ExecutionTimeline } from './ExecutionTimeline';
import { NodeInspector } from './NodeInspector';
import { VariableInspector } from './VariableInspector';

export const DebuggerPanel: React.FC = () => {
  const {
    isDebuggerOpen,
    setDebuggerOpen,
    debuggerTab,
    setDebuggerTab,
    debuggerHeight,
    setDebuggerHeight,
    breakpointsByWorkflow,
  } = useDebugStore();

  const { workflow, selectedNodeId, selectNode } = useWorkflowStore();
  const {
    snapshot,
    isRunning,
    isPaused,
    startExecution,
    pauseExecution,
    resumeExecution,
    stepOver,
    stepInto,
    stepOut,
    stopExecution,
    restartExecution,
  } = useExecutionStore();

  const [confirmRestart, setConfirmRestart] = useState(false);
  const draggingRef = useRef(false);

  if (!isDebuggerOpen) return null;

  const selectedNode = selectedNodeId
    ? workflow.nodes.find((n) => n.id === selectedNodeId) ?? null
    : null;
  const activeBreakpointCount = Object.values(
    breakpointsByWorkflow[workflow.id] || {}
  ).filter((b) => b.enabled).length;
  const varCount = snapshot?.variableEntries
    ? Object.keys(snapshot.variableEntries).length
    : Object.keys(snapshot?.variables || {}).length;
  const timelineCount = snapshot?.timelineEvents?.length ?? 0;

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    const startY = e.clientY;
    const startHeight = debuggerHeight;

    const onMove = (ev: MouseEvent) => {
      if (!draggingRef.current) return;
      const delta = startY - ev.clientY;
      setDebuggerHeight(startHeight + delta);
    };

    const onUp = () => {
      draggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleRestartClick = async () => {
    if (isRunning && !confirmRestart) {
      setConfirmRestart(true);
      return;
    }
    setConfirmRestart(false);
    await restartExecution(workflow, { mode: 'debug' });
  };

  const tabs: Array<{
    id: DebuggerTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'inspector', label: 'Node Inspector', icon: Cpu },
    { id: 'variables', label: 'Variables', icon: Braces, badge: varCount },
    {
      id: 'breakpoints',
      label: 'Breakpoints',
      icon: CircleDot,
      badge: activeBreakpointCount,
    },
    { id: 'timeline', label: 'Timeline', icon: Clock, badge: timelineCount },
  ];

  return (
    <section
      aria-label="Workflow Debugger Panel"
      style={{ height: `${debuggerHeight}px` }}
      className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col shrink-0 z-20 select-none"
    >
      {/* Top Resize Handle */}
      <div
        onMouseDown={startResize}
        title="Drag to resize debugger panel"
        className="h-1.5 cursor-ns-resize bg-slate-100 dark:bg-slate-800/80 hover:bg-indigo-400/60 transition-colors"
      />

      {/* Debugger Control Strip & Tabs */}
      <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Tabs */}
        <div className="flex items-center gap-1">
          <span className="flex items-center gap-1.5 pr-2 mr-1 border-r border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            <Bug className="w-3.5 h-3.5 text-indigo-500" />
            Debugger
          </span>

          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = debuggerTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setDebuggerTab(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition ${
                  active
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 border border-slate-200 dark:border-slate-700 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{tab.label}</span>
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full text-[9px] font-mono tabular-nums bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Step & Execution Debug Controls */}
        <div className="flex items-center gap-1.5">
          {!isRunning ? (
            <button
              onClick={() => void startExecution(workflow, { mode: 'debug', pauseOnEntry: true })}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-500 text-white flex items-center gap-1 transition"
              title="Start workflow in step-by-step Debug Mode"
            >
              <Bug className="w-3 h-3" />
              Debug Run
            </button>
          ) : (
            <>
              {isPaused ? (
                <button
                  onClick={() => void resumeExecution('debug')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 transition"
                  title="Resume execution until completion or next breakpoint"
                >
                  <Play className="w-3 h-3 fill-white" />
                  Resume
                </button>
              ) : (
                <button
                  onClick={() => void pauseExecution()}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1 transition"
                  title="Pause safely before the next block"
                >
                  <Pause className="w-3 h-3" />
                  Pause
                </button>
              )}

              <button
                onClick={() => void stepOver()}
                disabled={!isPaused}
                className="px-2 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1 transition"
                title="Step Over (execute current block / loop without entering child body)"
              >
                <StepForward className="w-3 h-3" />
                Over
              </button>

              <button
                onClick={() => void stepInto()}
                disabled={!isPaused}
                className="px-2 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1 transition"
                title="Step Into (enter loop body or next block)"
              >
                <CornerDownRight className="w-3 h-3" />
                Into
              </button>

              <button
                onClick={() => void stepOut()}
                disabled={!isPaused}
                className="px-2 py-1 rounded-lg text-[11px] font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 disabled:opacity-40 flex items-center gap-1 transition"
                title="Step Out (finish current loop scope and pause outside)"
              >
                <CornerUpLeft className="w-3 h-3" />
                Out
              </button>

              <button
                onClick={() => void stopExecution()}
                className="px-2 py-1 rounded-lg text-[11px] font-semibold bg-rose-600 hover:bg-rose-500 text-white flex items-center gap-1 transition"
                title="Stop execution cleanly"
              >
                <Square className="w-3 h-3 fill-white" />
                Stop
              </button>
            </>
          )}

          {confirmRestart ? (
            <div className="flex items-center gap-1 bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 rounded-lg px-2 py-0.5 text-[10px]">
              <span className="text-amber-800 dark:text-amber-200 font-medium">Restart?</span>
              <button
                onClick={() => void handleRestartClick()}
                className="px-1.5 py-0.5 rounded bg-amber-600 text-white font-semibold"
              >
                Yes
              </button>
              <button
                onClick={() => setConfirmRestart(false)}
                className="px-1.5 py-0.5 rounded text-slate-500 hover:text-slate-800"
              >
                No
              </button>
            </div>
          ) : (
            <button
              onClick={() => void handleRestartClick()}
              className="p-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              title="Restart debug execution from Trigger"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            onClick={() => setDebuggerOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Collapse Debugger Panel"
            aria-label="Close Debugger Panel"
          >
            {debuggerHeight > 220 ? (
              <ChevronDown className="w-4 h-4" />
            ) : (
              <X className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Debugger Tab Content */}
      <div className="flex-1 min-h-0 overflow-hidden bg-white dark:bg-slate-900">
        {debuggerTab === 'inspector' && (
          <NodeInspector
            workflow={workflow}
            selectedNode={selectedNode}
            snapshot={snapshot}
            onSelectNode={(nodeId) => selectNode(nodeId)}
          />
        )}
        {debuggerTab === 'variables' && (
          <VariableInspector snapshot={snapshot} selectedNode={selectedNode} />
        )}
        {debuggerTab === 'breakpoints' && (
          <BreakpointsTab
            workflow={workflow}
            onFocusNode={(nodeId) => {
              selectNode(nodeId);
              setDebuggerTab('inspector');
            }}
          />
        )}
        {debuggerTab === 'timeline' && (
          <ExecutionTimeline
            events={snapshot?.timelineEvents || []}
            onSelectNode={(nodeId) => {
              selectNode(nodeId);
              setDebuggerTab('inspector');
            }}
          />
        )}
      </div>
    </section>
  );
};
