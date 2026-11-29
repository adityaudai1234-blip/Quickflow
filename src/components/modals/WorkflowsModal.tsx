import React, { useEffect, useState } from 'react';
import {
  X,
  FolderKanban,
  Plus,
  Trash2,
  Check,
  Calendar,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { Workflow, SCHEMA_VERSION } from '../../core/workflow/schema';

export const WorkflowsModal: React.FC = () => {
  const { isWorkflowsModalOpen, setWorkflowsModalOpen } = useUIStore();
  const { workflow: currentWorkflow, loadWorkflow, saveCurrentWorkflow } = useWorkflowStore();

  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [newWorkflowName, setNewWorkflowName] = useState('');
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const fetchWorkflows = async () => {
    const list = await workflowStorage.listWorkflows();
    setWorkflows(list);
  };

  useEffect(() => {
    if (isWorkflowsModalOpen) {
      fetchWorkflows();
      setPendingDeleteId(null);
    }
  }, [isWorkflowsModalOpen]);

  if (!isWorkflowsModalOpen) return null;

  const handleSelectWorkflow = async (wf: Workflow) => {
    // Save current workflow before switching
    await saveCurrentWorkflow();
    loadWorkflow(wf);
    await workflowStorage.setActiveWorkflowId(wf.id);
    setWorkflowsModalOpen(false);
  };

  const handleCreateNew = async () => {
    const name = newWorkflowName.trim() || 'Untitled Workflow';
    const newWf: Workflow = {
      id: `wf_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name,
      description: 'Custom browser automation workflow',
      schemaVersion: SCHEMA_VERSION,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: {
        schemaVersion: SCHEMA_VERSION,
        targetBrowser: 'universal',
      },
      nodes: [
        {
          id: `node_trigger_${Date.now()}`,
          type: 'quickflowNode',
          position: { x: 150, y: 180 },
          data: {
            label: 'Trigger',
            description: 'Initiate workflow manually',
            nodeType: 'trigger',
            category: 'trigger',
            config: { triggerType: 'manual' },
          },
        },
      ],
      edges: [],
    };

    await workflowStorage.saveWorkflow(newWf);
    loadWorkflow(newWf);
    setNewWorkflowName('');
    setIsCreatingNew(false);
    setWorkflowsModalOpen(false);
  };

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (pendingDeleteId === id) {
      await workflowStorage.deleteWorkflow(id);
      setPendingDeleteId(null);
      fetchWorkflows();
    } else {
      setPendingDeleteId(id);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workflow Library"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <FolderKanban className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Workflow Library</h3>
              <p className="text-[11px] text-slate-400">Saved automation workflows in local storage</p>
            </div>
          </div>
          <button
            onClick={() => setWorkflowsModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action bar: Create new */}
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
          {isCreatingNew ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                autoFocus
                placeholder="Workflow name (e.g. Scrape Amazon Deals)"
                value={newWorkflowName}
                onChange={(e) => setNewWorkflowName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreateNew();
                  if (e.key === 'Escape') setIsCreatingNew(false);
                }}
                className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
              <button
                onClick={handleCreateNew}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-500 transition"
              >
                Create
              </button>
              <button
                onClick={() => setIsCreatingNew(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 transition"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsCreatingNew(true)}
              className="w-full py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 dark:hover:border-indigo-500 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 flex items-center justify-center gap-2 transition bg-white dark:bg-slate-900"
            >
              <Plus className="w-4 h-4" />
              Create New Blank Workflow
            </button>
          )}
        </div>

        {/* Workflow list */}
        <div className="p-4 overflow-y-auto space-y-2 flex-1">
          {workflows.map((wf) => {
            const isCurrent = wf.id === currentWorkflow.id;
            const isConfirming = pendingDeleteId === wf.id;
            return (
              <div
                key={wf.id}
                onClick={() => handleSelectWorkflow(wf)}
                className={`p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between group ${
                  isCurrent
                    ? 'border-indigo-500/80 bg-indigo-50/30 dark:bg-indigo-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="min-w-0 flex-1 pr-3">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {wf.name}
                    </h4>
                    {isCurrent && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 font-semibold shrink-0">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                    {wf.description || 'No description provided'}
                  </p>
                  <div className="flex items-center gap-3 mt-2 text-[10px] text-slate-400 tabular-nums">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3 h-3" />
                      {wf.nodes?.length || 0} blocks
                    </span>
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      {new Date(wf.updatedAt || wf.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {workflows.length > 1 && (
                    <button
                      onClick={(e) => handleDelete(e, wf.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition flex items-center gap-1 ${
                        isConfirming
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 opacity-0 group-hover:opacity-100'
                      }`}
                      title="Delete workflow"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {isConfirming && <span>Confirm</span>}
                    </button>
                  )}
                  <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 group-hover:bg-indigo-600 group-hover:text-white transition">
                    <ArrowRight className="w-3.5 h-3.5" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex items-center justify-between text-xs">
          <span className="text-[11px] text-slate-400">{workflows.length} workflows saved</span>
          <button
            onClick={() => {
              setWorkflowsModalOpen(false);
              useUIStore.getState().setActiveNav('workflows');
            }}
            className="text-indigo-600 dark:text-indigo-400 font-semibold hover:underline flex items-center gap-1"
          >
            <span>Open Workflows Dashboard</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
