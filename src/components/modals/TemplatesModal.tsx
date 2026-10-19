import React from 'react';
import { X, LayoutTemplate, Sparkles, Check, ArrowRight } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { TEMPLATE_WORKFLOWS } from '../../core/workflow/sampleWorkflow';
import { Workflow } from '../../core/workflow/schema';

export const TemplatesModal: React.FC = () => {
  const { isTemplatesModalOpen, setTemplatesModalOpen } = useUIStore();
  const { loadWorkflow } = useWorkflowStore();

  if (!isTemplatesModalOpen) return null;

  const handleUseTemplate = (tmpl: Workflow) => {
    // Clone template with new unique ID and current timestamp
    const cloned: Workflow = {
      ...JSON.parse(JSON.stringify(tmpl)),
      id: `wf_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: `${tmpl.name} (Copy)`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    loadWorkflow(cloned);
    setTemplatesModalOpen(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[80vh]">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
              <LayoutTemplate className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Workflow Templates</h3>
              <p className="text-[11px] text-slate-400">Pre-built automation blueprints to get started quickly</p>
            </div>
          </div>
          <button
            onClick={() => setTemplatesModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Templates list */}
        <div className="p-4 overflow-y-auto space-y-3 flex-1">
          {TEMPLATE_WORKFLOWS.map((tmpl) => (
            <div
              key={tmpl.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 hover:border-indigo-400 dark:hover:border-indigo-500 hover:shadow-xs transition group"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-white">
                      {tmpl.name}
                    </h4>
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-mono bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400">
                      {tmpl.nodes.length} blocks
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    {tmpl.description}
                  </p>

                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {tmpl.metadata.tags?.map((tag) => (
                      <span
                        key={tag}
                        className="text-[9px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </div>

                <button
                  onClick={() => handleUseTemplate(tmpl)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shrink-0 flex items-center gap-1.5 shadow-xs transition"
                >
                  <span>Use Template</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
