import React, { useEffect } from 'react';
import { AlertCircle, Save } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { notify } from '../../state/toastStore';

export const UnsavedChangesModal: React.FC = () => {
  const {
    isUnsavedChangesModalOpen,
    unsavedPendingWorkflow,
    setUnsavedChangesModalOpen,
    setActiveNav,
    setActiveTab,
  } = useUIStore();

  const {
    workflow: currentWorkflow,
    saveCurrentWorkflow,
    loadWorkflow,
  } = useWorkflowStore();

  useEffect(() => {
    if (!isUnsavedChangesModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUnsavedChangesModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isUnsavedChangesModalOpen, setUnsavedChangesModalOpen]);

  if (!isUnsavedChangesModalOpen || !unsavedPendingWorkflow) return null;

  const handleSaveAndSwitch = async () => {
    try {
      await saveCurrentWorkflow(true);
      loadWorkflow(unsavedPendingWorkflow);
      await workflowStorage.setActiveWorkflowId(unsavedPendingWorkflow.id);
      setUnsavedChangesModalOpen(false);
      setActiveNav('canvas');
      setActiveTab('editor');
      notify.success('Switched', `Saved previous and opened "${unsavedPendingWorkflow.name}".`);
    } catch {
      notify.error('Save Error', 'Could not save current changes.');
    }
  };

  const handleDiscardAndSwitch = async () => {
    loadWorkflow(unsavedPendingWorkflow);
    await workflowStorage.setActiveWorkflowId(unsavedPendingWorkflow.id);
    setUnsavedChangesModalOpen(false);
    setActiveNav('canvas');
    setActiveTab('editor');
    notify.info('Switched', `Discarded unsaved changes and opened "${unsavedPendingWorkflow.name}".`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="unsaved-changes-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-amber-200 dark:border-amber-900/60 overflow-hidden">
        <div className="p-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-3 shadow-xs">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h3 id="unsaved-changes-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
            Unsaved Changes
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            You have unsaved changes in{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              "{currentWorkflow.name}"
            </span>
            . What would you like to do before opening{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              "{unsavedPendingWorkflow.name}"
            </span>
            ?
          </p>

          <div className="mt-5 flex flex-col gap-2">
            <button
              onClick={handleSaveAndSwitch}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Changes &amp; Open</span>
            </button>

            <button
              onClick={handleDiscardAndSwitch}
              className="w-full py-2 px-4 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
            >
              Discard Changes &amp; Open
            </button>

            <button
              onClick={() => setUnsavedChangesModalOpen(false)}
              className="w-full py-1.5 px-4 text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
