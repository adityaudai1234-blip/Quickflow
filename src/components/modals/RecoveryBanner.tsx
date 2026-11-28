import React from 'react';
import { AlertTriangle, FileText, Play, RotateCcw, Trash2, X } from 'lucide-react';
import { workflowStorage } from '../../core/storage/adapter';
import { useDebugStore } from '../../state/debugStore';
import { useExecutionStore } from '../../state/executionStore';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';

export const RecoveryBanner: React.FC = () => {
  const {
    recoveryDetection,
    isRecoveryDismissed,
    dismissRecoveryPrompt,
    discardInterruptedExecution,
    resumeInterruptedExecution,
    setSelectedReportRecord,
    historyRecords,
  } = useDebugStore();
  const { restartExecution } = useExecutionStore();
  const { loadWorkflow } = useWorkflowStore();
  const { setActiveNav } = useUIStore();

  if (!recoveryDetection?.hasInterruptedRun || !recoveryDetection.snapshot || isRecoveryDismissed) {
    return null;
  }

  const snap = recoveryDetection.snapshot;

  const handleResume = async () => {
    const wf = await workflowStorage.getWorkflow(snap.workflowId);
    if (!wf) return;
    loadWorkflow(wf);
    await resumeInterruptedExecution(wf, snap.executionId);
  };

  const handleRestart = async () => {
    const wf = await workflowStorage.getWorkflow(snap.workflowId);
    if (!wf) return;
    loadWorkflow(wf);
    await discardInterruptedExecution(snap.executionId);
    await restartExecution(wf);
  };

  const handleViewReport = () => {
    const match = historyRecords.find((r) => r.executionId === snap.executionId);
    if (match) {
      setSelectedReportRecord(match);
    } else {
      setActiveNav('history');
    }
    dismissRecoveryPrompt();
  };

  return (
    <div className="px-4 py-2.5 bg-amber-50 dark:bg-amber-950/50 border-b border-amber-200 dark:border-amber-800/80 flex flex-wrap items-center justify-between gap-3 text-xs z-20">
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="font-semibold text-amber-900 dark:text-amber-100">
            Interrupted Execution Detected: &ldquo;{snap.workflowName}&rdquo; (Step {snap.currentStepIndex}/
            {snap.totalExecutableNodes})
          </div>
          <p className="text-[11px] text-amber-800 dark:text-amber-200/90 mt-0.5">
            {recoveryDetection.reason}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {recoveryDetection.canResumeSafely && (
          <button
            onClick={() => void handleResume()}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1 transition"
          >
            <Play className="w-3 h-3 fill-white" />
            Resume from Checkpoint
          </button>
        )}

        {recoveryDetection.workflowExists && (
          <button
            onClick={() => void handleRestart()}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-500 text-white flex items-center gap-1 transition"
          >
            <RotateCcw className="w-3 h-3" />
            Restart Workflow
          </button>
        )}

        <button
          onClick={handleViewReport}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-100 hover:bg-amber-100/60 flex items-center gap-1 transition"
        >
          <FileText className="w-3 h-3" />
          View Report
        </button>

        <button
          onClick={() => void discardInterruptedExecution(snap.executionId)}
          className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-100/70 dark:hover:bg-rose-950/50 flex items-center gap-1 transition"
        >
          <Trash2 className="w-3 h-3" />
          Discard
        </button>

        <button
          onClick={dismissRecoveryPrompt}
          aria-label="Dismiss recovery prompt"
          className="p-1 rounded text-amber-700 dark:text-amber-300 hover:bg-amber-200/50"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
