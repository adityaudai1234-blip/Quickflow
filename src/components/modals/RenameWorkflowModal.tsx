import React, { useState, useEffect } from 'react';
import { Edit2, X, Check } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { notify } from '../../state/toastStore';

export const RenameWorkflowModal: React.FC = () => {
  const { isRenameModalOpen, renameTarget, setRenameModalOpen } = useUIStore();
  const { workflow: currentWorkflow, setWorkflowName } = useWorkflowStore();
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (renameTarget) {
      setNewName(renameTarget.name);
      setError(null);
    }
  }, [renameTarget]);

  useEffect(() => {
    if (!isRenameModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRenameModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isRenameModalOpen, setRenameModalOpen]);

  if (!isRenameModalOpen || !renameTarget) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) {
      setError('Workflow name cannot be empty.');
      return;
    }

    try {
      const targetWf = await workflowStorage.getWorkflow(renameTarget.id);
      if (targetWf) {
        await workflowStorage.saveWorkflow({
          ...targetWf,
          name: clean,
          updatedAt: Date.now(),
        });
      }
      if (currentWorkflow.id === renameTarget.id) {
        setWorkflowName(clean);
      }
      notify.success('Renamed', `Workflow renamed to "${clean}".`);
      setRenameModalOpen(false);
      window.dispatchEvent(new CustomEvent('quickflow:workflows-changed'));
    } catch {
      setError('Failed to update workflow name.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rename-workflow-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Edit2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h3
              id="rename-workflow-modal-title"
              className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider"
            >
              Rename Workflow
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close rename modal"
            onClick={() => setRenameModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
              New Name
            </label>
            <input
              type="text"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                if (error) setError(null);
              }}
              autoFocus
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
            {error && <p className="text-[11px] text-rose-500 mt-1">{error}</p>}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRenameModalOpen(false)}
              className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
