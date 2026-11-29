import { create } from 'zustand';
import { workflowStorage } from '../core/storage/adapter';
import { BUILT_IN_TEMPLATES } from '../core/templates/builtInTemplates';
import {
  buildTemplateFromWorkflow,
  exportTemplateToJson,
  instantiateWorkflowFromTemplate,
  parseImportedTemplateJson,
  templateManager,
} from '../core/templates/templateManager';
import { TemplateCategory, WorkflowTemplate } from '../core/templates/types';
import { Workflow } from '../core/workflow/schema';
import { notify } from './toastStore';
import { useUIStore } from './uiStore';
import { useWorkflowStore } from './workflowStore';

export type TemplateCategoryFilter = TemplateCategory | 'All' | 'Favorites' | 'Custom';

export interface TemplateStoreState {
  builtInTemplates: WorkflowTemplate[];
  customTemplates: WorkflowTemplate[];
  favoriteTemplateIds: string[];
  recentTemplateIds: string[];
  selectedCategory: TemplateCategoryFilter;
  searchQuery: string;
  previewTemplateId: string | null;
  loaded: boolean;

  initTemplates: () => Promise<void>;
  setSelectedCategory: (category: TemplateCategoryFilter) => void;
  setSearchQuery: (query: string) => void;
  setPreviewTemplateId: (id: string | null) => void;

  useTemplate: (
    templateId: string,
    customValues?: Record<string, string>,
    options?: { nameOverride?: string; folderId?: string | null }
  ) => Promise<Workflow | null>;
  saveWorkflowAsTemplate: (
    workflow: Workflow,
    details: {
      name: string;
      description: string;
      category: TemplateCategory;
      tags?: string[];
      icon?: string;
      expectedBehavior?: string;
    }
  ) => Promise<WorkflowTemplate>;
  duplicateTemplate: (templateId: string) => Promise<WorkflowTemplate | null>;
  deleteCustomTemplate: (templateId: string) => Promise<boolean>;
  toggleFavoriteTemplate: (templateId: string) => Promise<void>;
  importTemplateJson: (
    jsonString: string
  ) => Promise<{ ok: boolean; template?: WorkflowTemplate; error?: string }>;
  exportTemplateJson: (templateId: string) => string | null;
}

export const useTemplateStore = create<TemplateStoreState>((set, get) => ({
  builtInTemplates: BUILT_IN_TEMPLATES,
  customTemplates: [],
  favoriteTemplateIds: [],
  recentTemplateIds: [],
  selectedCategory: 'All',
  searchQuery: '',
  previewTemplateId: BUILT_IN_TEMPLATES[0]?.id ?? null,
  loaded: false,

  initTemplates: async () => {
    const [custom, prefs] = await Promise.all([
      templateManager.listCustomTemplates(),
      templateManager.getTemplatePrefs(),
    ]);
    set({
      builtInTemplates: BUILT_IN_TEMPLATES,
      customTemplates: custom,
      favoriteTemplateIds: prefs.favoriteTemplateIds,
      recentTemplateIds: prefs.recentTemplateIds,
      loaded: true,
    });
  },

  setSelectedCategory: (selectedCategory) => set({ selectedCategory }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setPreviewTemplateId: (previewTemplateId) => set({ previewTemplateId }),

  useTemplate: async (templateId, customValues = {}, options = {}) => {
    const all = [...get().customTemplates, ...get().builtInTemplates];
    const template = all.find((t) => t.id === templateId);
    if (!template) return null;

    const { workflow, validation } = instantiateWorkflowFromTemplate(
      template,
      customValues,
      options
    );
    await workflowStorage.saveWorkflow(workflow);
    await workflowStorage.setActiveWorkflowId(workflow.id);
    const prefs = await templateManager.recordTemplateUsed(template.id);
    set({ recentTemplateIds: prefs.recentTemplateIds });

    useWorkflowStore.getState().loadWorkflow(workflow);
    useUIStore.getState().setTemplatesModalOpen(false);
    useUIStore.getState().setActiveNav('canvas');
    useUIStore.getState().setActiveTab('editor');

    if (validation.isValid) {
      notify.success('Workflow Created from Template', `"${workflow.name}" is ready in the editor.`);
    } else {
      notify.warning(
        'Template Loaded with Warnings',
        `"${workflow.name}" loaded. Review validation notices before running.`
      );
    }

    return workflow;
  },

  saveWorkflowAsTemplate: async (workflow, details) => {
    const created = buildTemplateFromWorkflow(workflow, details);
    const saved = await templateManager.saveCustomTemplate(created);
    const custom = await templateManager.listCustomTemplates();
    set({
      customTemplates: custom,
      previewTemplateId: saved.id,
    });
    notify.success('Template Saved', `"${saved.name}" added to your Custom Templates.`);
    return saved;
  },

  duplicateTemplate: async (templateId) => {
    const all = [...get().customTemplates, ...get().builtInTemplates];
    const source = all.find((t) => t.id === templateId);
    if (!source) return null;

    const copy = await templateManager.duplicateTemplateAsCustom(source);
    const custom = await templateManager.listCustomTemplates();
    set({
      customTemplates: custom,
      previewTemplateId: copy.id,
    });
    notify.success('Template Duplicated', `Saved "${copy.name}" to your custom templates.`);
    return copy;
  },

  deleteCustomTemplate: async (templateId) => {
    const deleted = await templateManager.deleteCustomTemplate(templateId);
    if (!deleted) return false;
    const custom = await templateManager.listCustomTemplates();
    set((s) => ({
      customTemplates: custom,
      previewTemplateId:
        s.previewTemplateId === templateId
          ? custom[0]?.id ?? s.builtInTemplates[0]?.id ?? null
          : s.previewTemplateId,
    }));
    notify.info('Template Deleted', 'Custom template removed from library.');
    return true;
  },

  toggleFavoriteTemplate: async (templateId) => {
    const prefs = await templateManager.toggleFavoriteTemplate(templateId);
    set({ favoriteTemplateIds: prefs.favoriteTemplateIds });
  },

  importTemplateJson: async (jsonString) => {
    const parsed = parseImportedTemplateJson(jsonString);
    if (!parsed.valid || !parsed.template) {
      return { ok: false, error: parsed.error || 'Invalid template JSON.' };
    }
    const saved = await templateManager.saveCustomTemplate(parsed.template);
    const custom = await templateManager.listCustomTemplates();
    set({
      customTemplates: custom,
      previewTemplateId: saved.id,
    });
    return { ok: true, template: saved };
  },

  exportTemplateJson: (templateId) => {
    const all = [...get().customTemplates, ...get().builtInTemplates];
    const target = all.find((t) => t.id === templateId);
    if (!target) return null;
    return exportTemplateToJson(target);
  },
}));
