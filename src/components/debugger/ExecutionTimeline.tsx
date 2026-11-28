import React from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CircleDot,
  GitBranch,
  PauseCircle,
  Play,
  Repeat,
  SkipForward,
} from 'lucide-react';
import { TimelineEvent } from '../../core/execution/types';

interface ExecutionTimelineProps {
  events: TimelineEvent[];
  onSelectNode: (nodeId: string) => void;
}

function eventIcon(type: TimelineEvent['type']) {
  switch (type) {
    case 'node_completed':
    case 'workflow_completed':
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    case 'node_failed':
    case 'workflow_failed':
      return <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
    case 'breakpoint_hit':
      return <CircleDot className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
    case 'paused':
      return <PauseCircle className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    case 'branch_evaluated':
      return <GitBranch className="w-3.5 h-3.5 text-indigo-500 shrink-0" />;
    case 'loop_iteration':
      return <Repeat className="w-3.5 h-3.5 text-purple-500 shrink-0" />;
    case 'node_skipped':
      return <SkipForward className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    default:
      return <Play className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  }
}

export const ExecutionTimeline: React.FC<ExecutionTimelineProps> = ({
  events,
  onSelectNode,
}) => {
  if (!events || events.length === 0) {
    return (
      <div className="h-full flex items-center justify-center p-6 text-xs text-slate-400">
        No execution timeline events recorded yet.
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
      {events.map((ev) => {
        const ts = new Date(ev.timestamp);
        const timeStr = `${ts.toLocaleTimeString([], { hour12: false })}.${String(
          ts.getMilliseconds()
        ).padStart(3, '0')}`;

        return (
          <div
            key={ev.id}
            onClick={() => ev.nodeId && onSelectNode(ev.nodeId)}
            className={`px-3.5 py-2 flex items-center justify-between gap-3 ${
              ev.nodeId
                ? 'cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40'
                : ''
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {eventIcon(ev.type)}
              <div className="min-w-0">
                <div className="text-slate-800 dark:text-slate-200 truncate font-medium">
                  {ev.summary}
                </div>
                <div className="text-[10px] font-mono text-slate-400 flex items-center gap-2">
                  <span>{ev.type}</span>
                  {ev.stepIndex !== undefined && <span>Step #{ev.stepIndex}</span>}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums text-[11px]">
              {ev.durationMs !== undefined && (
                <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {ev.durationMs}ms
                </span>
              )}
              <span className="text-slate-400">{timeStr}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};
