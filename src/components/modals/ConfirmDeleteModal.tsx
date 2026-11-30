import React, { useState, useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { notify } from '../../state/toastStore';

export const ConfirmDeleteModal: React.FC = () => {
  const { isConfirmDeleteModalOpen, confirmDeleteTarget, setConfirmDeleteModalOpen } = useUIStore();
  const { workflow: currentWorkflow, resetToSample } = useWorkflowStore();
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    if (!isConfirmDeleteModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isDeleting) {
        setConfirmDeleteModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isConfirmDeleteModalOpen, isDeleting, setConfirmDeleteModalOpen]);

  if (!isConfirmDeleteModalOpen || !confirmDeleteTarget) return null;

  const isBatch = Array.isArray(confirmDeleteTarget.ids) && confirmDeleteTarget.ids.length > 0;
  const targetIds = isBatch ? confirmDeleteTarget.ids! : [confirmDeleteTarget.id];

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      if (isBatch) {
        const count = await workflowStorage.bulkDeleteWorkflows(targetIds);
        notify.success('Workflows Deleted', `Removed ${count} selected workflows.`);
      } else {
        await workflowStorage.deleteWorkflow(confirmDeleteTarget.id);
        notify.success('Deleted', `"${confirmDeleteTarget.name}" has been permanently removed.`);
      }

      if (targetIds.includes(currentWorkflow.id)) {
        resetToSample();
      }
      setConfirmDeleteModalOpen(false);
      window.dispatchEvent(new CustomEvent('quickflow:workflows-changed'));
    } catch {
      notify.error('Delete Failed', 'Could not delete the workflow from storage.');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-delete-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-rose-200 dark:border-rose-950 overflow-hidden">
        <div className="p-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto mb-3">
            <Trash2 className="w-6 h-6" />
          </div>
          <h3 id="confirm-delete-title" className="text-sm font-bold text-slate-900 dark:text-white">
            {isBatch ? `Delete ${targetIds.length} Workflows?` : 'Delete Workflow?'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
            Are you sure you want to permanently delete{' '}
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {isBatch ? `${targetIds.length} selected workflows` : `"${confirmDeleteTarget.name}"`}
            </span>
            ? This action cannot be undone.
          </p>

          <div className="mt-5 flex items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setConfirmDeleteModalOpen(false)}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition disabled:opacity-50 flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isDeleting ? 'Deleting...' : 'Delete Permanently'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
