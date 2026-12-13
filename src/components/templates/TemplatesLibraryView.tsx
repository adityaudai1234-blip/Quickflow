import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  Search,
  Star,
  LayoutTemplate,
  ArrowRight,
  Copy,
  Trash2,
  Download,
  Upload,
  Shield,
  Layers,
  Sparkles,
  CheckCircle2,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { TEMPLATE_CATEGORIES, WorkflowTemplate } from '../../core/templates/types';
import { TemplateCategoryFilter, useTemplateStore } from '../../state/templateStore';
import { notify } from '../../state/toastStore';

interface TemplatesLibraryViewProps {
  compactModal?: boolean;
}

export const TemplatesLibraryView: React.FC<TemplatesLibraryViewProps> = ({
  compactModal = false,
}) => {
  const {
    builtInTemplates,
    customTemplates,
    favoriteTemplateIds,
    recentTemplateIds,
    selectedCategory,
    searchQuery,
    previewTemplateId,
    setSelectedCategory,
    setSearchQuery,
    setPreviewTemplateId,
    useTemplate,
    duplicateTemplate,
    deleteCustomTemplate,
    toggleFavoriteTemplate,
    importTemplateJson,
    exportTemplateJson,
  } = useTemplateStore();

  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const allTemplates = useMemo(
    () => [...customTemplates, ...builtInTemplates],
    [customTemplates, builtInTemplates]
  );

  const selectedTemplate = useMemo<WorkflowTemplate | null>(
    () => allTemplates.find((t) => t.id === previewTemplateId) || allTemplates[0] || null,
    [allTemplates, previewTemplateId]
  );

  useEffect(() => {
    if (!selectedTemplate) {
      setCustomValues({});
      return;
    }
    const defaults: Record<string, string> = {};
    for (const f of selectedTemplate.customizableFields || []) {
      defaults[f.key] = f.defaultValue;
    }
    setCustomValues(defaults);
    setConfirmDeleteId(null);
  }, [selectedTemplate?.id]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allTemplates.filter((t) => {
      if (selectedCategory === 'Favorites' && !favoriteTemplateIds.includes(t.id)) {
        return false;
      }
      if (selectedCategory === 'Custom' && t.builtIn) {
        return false;
      }
      if (
        selectedCategory !== 'All' &&
        selectedCategory !== 'Favorites' &&
        selectedCategory !== 'Custom' &&
        t.category !== selectedCategory
      ) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        t.name,
        t.description,
        t.category,
        ...t.tags,
        ...t.requiredNodeTypes,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allTemplates, selectedCategory, searchQuery, favoriteTemplateIds]);

  const recentTemplates = useMemo(
    () =>
      recentTemplateIds
        .map((id) => allTemplates.find((t) => t.id === id))
        .filter((t): t is WorkflowTemplate => Boolean(t))
        .slice(0, 4),
    [recentTemplateIds, allTemplates]
  );

  const handleExportTemplate = (tmpl: WorkflowTemplate) => {
    const json = exportTemplateJson(tmpl.id);
    if (!json) return;
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tmpl.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}.template.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify.success('Template Exported', `Downloaded "${tmpl.name}" JSON.`);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const content = String(ev.target?.result || '');
      const res = await importTemplateJson(content);
      if (res.ok && res.template) {
        notify.success('Template Imported', `"${res.template.name}" added to Custom Templates.`);
      } else {
        notify.error('Import Failed', res.error || 'Could not import template file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const filterTabs: TemplateCategoryFilter[] = [
    'All',
    'Favorites',
    'Custom',
    ...TEMPLATE_CATEGORIES,
  ];

  return (
    <div className="flex flex-col h-full bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Top Bar */}
      <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <LayoutTemplate className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Workflow Templates Library
            </h2>
            <span className="text-[11px] text-slate-400 tabular-nums">
              {allTemplates.length} templates
            </span>
          </div>
          {!compactModal && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Preview blueprints, customize URLs or selectors, and instantiate directly onto the canvas without running automatically.
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search templates..."
              aria-label="Search templates"
              className="pl-8 pr-3 py-1.5 w-52 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 transition"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Template</span>
          </button>
        </div>
      </div>

      {/* Category Strip */}
      <div className="px-5 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center gap-1.5 overflow-x-auto">
        {filterTabs.map((cat) => {
          const active = selectedCategory === cat;
          return (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition ${
                active
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {cat}
            </button>
          );
        })}
      </div>

      {/* Main Split Workspace: List + Preview Pane */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
        {/* Left List */}
        <div className="lg:col-span-7 overflow-y-auto p-4 space-y-4">
          {recentTemplates.length > 0 && selectedCategory === 'All' && !searchQuery.trim() && (
            <div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                <Clock className="w-3.5 h-3.5" />
                <span>Recently Used</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {recentTemplates.map((tmpl) => (
                  <button
                    key={`recent-${tmpl.id}`}
                    onClick={() => setPreviewTemplateId(tmpl.id)}
                    className={`p-2.5 rounded-lg border text-left transition ${
                      selectedTemplate?.id === tmpl.id
                        ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {tmpl.name}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                      {tmpl.category} · {tmpl.workflowData.nodes.length} blocks
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredTemplates.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-center">
              <LayoutTemplate className="w-7 h-7 text-slate-300 dark:text-slate-700 mx-auto mb-2" />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                No matching templates found
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Try clearing your search filter or save a workflow as a custom template.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {filteredTemplates.map((tmpl) => {
                const isSelected = selectedTemplate?.id === tmpl.id;
                const isFav = favoriteTemplateIds.includes(tmpl.id);
                return (
                  <div
                    key={tmpl.id}
                    onClick={() => setPreviewTemplateId(tmpl.id)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition flex flex-col justify-between ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/30 dark:bg-indigo-950/30'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            {tmpl.featured && (
                              <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                            <h3 className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {tmpl.name}
                            </h3>
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                            {tmpl.category} · {tmpl.workflowData.nodes.length} blocks ·{' '}
                            {tmpl.builtIn ? 'Built-in' : 'Custom'}
                          </div>
                        </div>

                        <button
                          type="button"
                          aria-label={isFav ? 'Remove template from favorites' : 'Favorite template'}
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleFavoriteTemplate(tmpl.id);
                          }}
                          className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-amber-500 transition shrink-0"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              isFav ? 'text-amber-500 fill-amber-500' : ''
                            }`}
                          />
                        </button>
                      </div>

                      <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 leading-relaxed">
                        {tmpl.description}
                      </p>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="truncate font-mono">
                        {tmpl.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void useTemplate(
                            tmpl.id,
                            selectedTemplate?.id === tmpl.id ? customValues : {}
                          );
                        }}
                        className="font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 shrink-0"
                      >
                        <span>Use</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Preview & Customize Pane */}
        <aside className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto p-4">
          {selectedTemplate ? (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                    {selectedTemplate.category} ·{' '}
                    {selectedTemplate.builtIn ? 'Built-in Blueprint' : 'Custom Template'}
                  </span>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                    {selectedTemplate.name}
                  </h3>
                </div>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {selectedTemplate.description}
              </p>

              {selectedTemplate.expectedBehavior && (
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-400">
                  <div className="font-semibold text-slate-800 dark:text-slate-200 mb-0.5 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Expected Behavior</span>
                  </div>
                  <p>{selectedTemplate.expectedBehavior}</p>
                </div>
              )}

              {/* Customizable Fields */}
              {selectedTemplate.customizableFields &&
                selectedTemplate.customizableFields.length > 0 && (
                  <div className="space-y-2.5 p-3 rounded-lg border border-indigo-200/70 dark:border-indigo-900/60 bg-indigo-50/30 dark:bg-indigo-950/20">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-indigo-900 dark:text-indigo-200">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      <span>Customize Before Creating</span>
                    </div>
                    {selectedTemplate.customizableFields.map((field) => (
                      <div key={field.key}>
                        <label className="block text-[11px] font-medium text-slate-700 dark:text-slate-300 mb-1">
                          {field.label}
                        </label>
                        <input
                          type="text"
                          value={customValues[field.key] ?? field.defaultValue}
                          placeholder={field.placeholder || field.defaultValue}
                          onChange={(e) =>
                            setCustomValues((prev) => ({
                              ...prev,
                              [field.key]: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-md text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                        />
                      </div>
                    ))}
                  </div>
                )}

              {/* Workflow Structure Preview */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5" />
                  <span>Workflow Steps ({selectedTemplate.workflowData.nodes.length})</span>
                </div>
                <ol className="space-y-1 text-[11px] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 bg-slate-50 dark:bg-slate-950 max-h-40 overflow-y-auto">
                  {selectedTemplate.workflowData.nodes.map((node, i) => (
                    <li
                      key={node.id}
                      className="flex items-center justify-between gap-2 py-0.5 text-slate-700 dark:text-slate-300"
                    >
                      <span className="truncate">
                        <span className="font-mono text-slate-400 mr-1.5 tabular-nums">
                          {i + 1}.
                        </span>
                        {node.data.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {node.data.nodeType}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* Required Permissions */}
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" />
                  <span>Required Permissions</span>
                </div>
                <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                  {selectedTemplate.requiredPermissions.join(', ')}
                </p>
              </div>

              {/* Primary & Secondary Actions */}
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <button
                  type="button"
                  onClick={() => void useTemplate(selectedTemplate.id, customValues)}
                  className="w-full py-2.5 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center justify-center gap-2 transition"
                >
                  <span>Use Template in Editor</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void duplicateTemplate(selectedTemplate.id)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Duplicate</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportTemplate(selectedTemplate)}
                    className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center justify-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                  {!selectedTemplate.builtIn && (
                    <button
                      type="button"
                      onClick={() => {
                        if (confirmDeleteId === selectedTemplate.id) {
                          void deleteCustomTemplate(selectedTemplate.id);
                          setConfirmDeleteId(null);
                        } else {
                          setConfirmDeleteId(selectedTemplate.id);
                        }
                      }}
                      className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1 transition ${
                        confirmDeleteId === selectedTemplate.id
                          ? 'border-rose-600 bg-rose-600 text-white'
                          : 'border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{confirmDeleteId === selectedTemplate.id ? 'Confirm' : 'Delete'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-xs text-slate-400">
              Select a template to preview its workflow steps and permissions.
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
