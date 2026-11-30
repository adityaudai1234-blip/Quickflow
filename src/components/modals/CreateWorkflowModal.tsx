import React, { useState, useEffect } from 'react';
import {
  X,
  Plus,
  Layers,
  Sparkles,
  FileCode,
  Globe,
  Laptop,
  Check,
  Folder,
  MousePointer,
  Database,
  ArrowRight,
} from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { WorkflowFolder, BrowserTarget } from '../../core/workflow/schema';

export const CreateWorkflowModal: React.FC = () => {
  const {
    isCreateWorkflowModalOpen,
    setCreateWorkflowModalOpen,
    setActiveTab,
    setActiveNav,
  } = useUIStore();

  const { createNewWorkflow } = useWorkflowStore();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [templateType, setTemplateType] = useState<'standard' | 'blank' | 'scraper' | 'form'>('standard');
  const [targetBrowser, setTargetBrowser] = useState<BrowserTarget>('universal');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [folders, setFolders] = useState<WorkflowFolder[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  useEffect(() => {
    if (isCreateWorkflowModalOpen) {
      workflowStorage.listFolders().then(setFolders).catch(console.error);
      setName('');
      setDescription('');
      setTemplateType('standard');
      setNameError(null);
    }
  }, [isCreateWorkflowModalOpen]);

  useEffect(() => {
    if (!isCreateWorkflowModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCreateWorkflowModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCreateWorkflowModalOpen, setCreateWorkflowModalOpen]);

  if (!isCreateWorkflowModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setNameError('Workflow name is required.');
      return;
    }
    if (cleanName.length > 60) {
      setNameError('Name cannot exceed 60 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      await createNewWorkflow(cleanName, description.trim(), templateType, selectedFolderId);
      setCreateWorkflowModalOpen(false);
      setActiveNav('canvas');
      setActiveTab('editor');
    } catch (err: any) {
      setNameError(err?.message || 'Failed to create workflow.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const templates = [
    {
      id: 'standard',
      title: 'Standard Flow',
      desc: 'Starts with Trigger connected to a New Browser Tab.',
      badge: 'Recommended',
      icon: <Layers className="w-4 h-4 text-indigo-500" />,
    },
    {
      id: 'scraper',
      title: 'Web Scraper Starter',
      desc: 'Trigger → Navigate → Wait → Extract Text → End.',
      badge: 'Data Extraction',
      icon: <Database className="w-4 h-4 text-cyan-500" />,
    },
    {
      id: 'form',
      title: 'Form Auto-Filler',
      desc: 'Trigger → Navigate → Type Text → Click Submit.',
      badge: 'Form Automation',
      icon: <MousePointer className="w-4 h-4 text-emerald-500" />,
    },
    {
      id: 'blank',
      title: 'Blank Canvas',
      desc: 'Trigger block only for complete custom designs.',
      badge: 'Clean Slate',
      icon: <Sparkles className="w-4 h-4 text-amber-500" />,
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-workflow-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150"
    >
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h3 id="create-workflow-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                Create New Workflow
              </h3>
              <p className="text-[11px] text-slate-400">Initialize a new browser automation graph</p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={() => setCreateWorkflowModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4">
          {/* Workflow Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1">
              Workflow Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="e.g. Scrape Top Stories, Daily Form Submission"
              autoFocus
              className={`w-full px-3 py-2 rounded-xl text-xs border bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition ${
                nameError
                  ? 'border-rose-400 dark:border-rose-700 ring-1 ring-rose-400'
                  : 'border-slate-200 dark:border-slate-800'
              }`}
            />
            {nameError && <p className="text-[11px] text-rose-500 mt-1">{nameError}</p>}
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1">
              Description <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What does this automation perform?"
              rows={2}
              className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition resize-none"
            />
          </div>

          {/* Starter Template Selection */}
          <div>
            <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
              Starter Architecture Template
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {templates.map((tpl) => {
                const isSelected = templateType === tpl.id;
                return (
                  <div
                    key={tpl.id}
                    onClick={() => setTemplateType(tpl.id as any)}
                    className={`p-3 rounded-2xl border cursor-pointer transition text-left flex flex-col justify-between ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <div className="flex items-center gap-2">
                          {tpl.icon}
                          <span className="text-xs font-bold text-slate-900 dark:text-white">
                            {tpl.title}
                          </span>
                        </div>
                        {isSelected && <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0" />}
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                        {tpl.desc}
                      </p>
                    </div>
                    <span className="mt-2 text-[9px] font-semibold text-indigo-600 dark:text-indigo-400 uppercase tracking-wider">
                      {tpl.badge}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Folder Assignment */}
          <div>
            <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1">
              Organize into Folder
            </label>
            <select
              value={selectedFolderId || ''}
              onChange={(e) => setSelectedFolderId(e.target.value ? e.target.value : null)}
              className="w-full px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            >
              <option value="">No Folder (Unfiled)</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  📁 {f.name}
                </option>
              ))}
            </select>
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={() => setCreateWorkflowModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-xs transition flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
            >
              <span>Create &amp; Open</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
