import React, { useState, useEffect } from 'react';
import { FolderPlus, X, Folder, Check } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { WorkflowFolder } from '../../core/workflow/schema';
import { notify } from '../../state/toastStore';

export const MoveFolderModal: React.FC = () => {
  const { isMoveFolderModalOpen, moveFolderTarget, setMoveFolderModalOpen } = useUIStore();
  const { workflow: currentWorkflow, setWorkflowFolder } = useWorkflowStore();
  const [folders, setFolders] = useState<WorkflowFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);

  useEffect(() => {
    if (moveFolderTarget) {
      setSelectedFolderId(moveFolderTarget.currentFolderId || null);
      workflowStorage.listFolders().then(setFolders).catch(console.error);
    }
  }, [moveFolderTarget]);

  useEffect(() => {
    if (!isMoveFolderModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoveFolderModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMoveFolderModalOpen, setMoveFolderModalOpen]);

  if (!isMoveFolderModalOpen || !moveFolderTarget) return null;

  const handleSave = async () => {
    try {
      await workflowStorage.assignWorkflowToFolder(moveFolderTarget.id, selectedFolderId);
      if (currentWorkflow.id === moveFolderTarget.id) {
        await setWorkflowFolder(selectedFolderId);
      }
      notify.success('Moved', `"${moveFolderTarget.name}" moved to folder.`);
      setMoveFolderModalOpen(false);
      window.dispatchEvent(new CustomEvent('quickflow:workflows-changed'));
    } catch {
      notify.error('Move Error', 'Failed to move workflow to folder.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="move-folder-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h3
              id="move-folder-modal-title"
              className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider"
            >
              Move to Folder
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close move folder modal"
            onClick={() => setMoveFolderModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-2">
          <p className="text-[11px] text-slate-500 mb-2">
            Select destination folder for{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              "{moveFolderTarget.name}"
            </span>
            :
          </p>

          <button
            onClick={() => setSelectedFolderId(null)}
            className={`w-full p-2.5 rounded-xl border text-left text-xs font-medium flex items-center justify-between transition ${
              selectedFolderId === null
                ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400'
                : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <div className="flex items-center gap-2">
              <Folder className="w-4 h-4 text-slate-400" />
              <span>Unfiled (No Folder)</span>
            </div>
            {selectedFolderId === null && <Check className="w-3.5 h-3.5" />}
          </button>

          {folders.map((folder) => {
            const isSelected = selectedFolderId === folder.id;
            return (
              <button
                key={folder.id}
                onClick={() => setSelectedFolderId(folder.id)}
                className={`w-full p-2.5 rounded-xl border text-left text-xs font-medium flex items-center justify-between transition ${
                  isSelected
                    ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400'
                    : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: folder.color || '#6366f1' }}
                  />
                  <span>{folder.name}</span>
                </div>
                {isSelected && <Check className="w-3.5 h-3.5" />}
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-slate-100 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/50 dark:bg-slate-950/40">
          <button
            onClick={() => setMoveFolderModalOpen(false)}
            className="px-3 py-1.5 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="px-4 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs"
          >
            Confirm Move
          </button>
        </div>
      </div>
    </div>
  );
};
