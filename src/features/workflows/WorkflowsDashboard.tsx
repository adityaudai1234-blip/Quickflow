import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  FolderKanban,
  Plus,
  Search,
  Grid3X3,
  List,
  MoreVertical,
  Play,
  Copy,
  Trash2,
  Download,
  Upload,
  Edit2,
  FolderPlus,
  Folder,
  Tag,
  Check,
  CheckSquare,
  Square,
  Clock,
  Layers,
  ArrowUpDown,
  Sparkles,
  Star,
  LayoutTemplate,
  X,
  Activity,
} from 'lucide-react';
import { Workflow, WorkflowFolder, WorkflowTag } from '../../core/workflow/schema';
import { WorkflowSortOption } from '../../core/storage/types';
import { workflowStorage } from '../../core/storage/adapter';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { useTemplateStore } from '../../state/templateStore';
import { notify } from '../../state/toastStore';

export const WorkflowsDashboard: React.FC = () => {
  const { workflow: currentWorkflow, loadWorkflow, saveStatus } = useWorkflowStore();

  const {
    setActiveTab,
    setActiveNav,
    setCreateWorkflowModalOpen,
    setExportImportModalOpen,
    setConfirmDeleteModalOpen,
    setRenameModalOpen,
    setMoveFolderModalOpen,
    setUnsavedChangesModalOpen,
    setSaveAsTemplateModalOpen,
  } = useUIStore();

  const { builtInTemplates, useTemplate } = useTemplateStore();

  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [folders, setFolders] = useState<WorkflowFolder[]>([]);
  const [tags, setTags] = useState<WorkflowTag[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | 'all' | 'favorites' | 'unfiled'>('all');
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOptionLocal>('updated_desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedWorkflowIds, setSelectedWorkflowIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [storageStats, setStorageStats] = useState<{
    usedBytes: number;
    quotaEstimate: string;
    backendName: string;
  }>({ usedBytes: 0, quotaEstimate: '', backendName: '' });

  // Folder creation & inline rename/delete
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renamingFolderValue, setRenamingFolderValue] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  // Tag manager modal/popover
  const [isTagManagerOpen, setIsTagManagerOpen] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [tagTargetWorkflowId, setTagTargetWorkflowId] = useState<string | null>(null);

  // Active dropdown menu state
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as HTMLElement)) {
        setActiveMenuId(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const fetchDashboardData = async () => {
    setIsLoading(true);
    try {
      const [wfs, fldrs, tagList, stats] = await Promise.all([
        workflowStorage.listWorkflows(),
        workflowStorage.listFolders(),
        workflowStorage.listTags(),
        workflowStorage.getStorageStats(),
      ]);
      setWorkflows(wfs);
      setFolders(fldrs);
      setTags(tagList);
      setStorageStats(stats);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
      notify.error('Load Error', 'Failed to retrieve stored workflows.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchDashboardData();
    const onChanged = () => {
      setSelectedWorkflowIds([]);
      void fetchDashboardData();
    };
    window.addEventListener('quickflow:workflows-changed', onChanged);
    return () => window.removeEventListener('quickflow:workflows-changed', onChanged);
  }, []);

  type SortOptionLocal = WorkflowSortOption;

  const favoriteWorkflows = useMemo(
    () => workflows.filter((w) => Boolean(w.isFavorite)).slice(0, 4),
    [workflows]
  );

  const featuredTemplates = useMemo(
    () => builtInTemplates.filter((t) => t.featured).slice(0, 3),
    [builtInTemplates]
  );

  const filteredWorkflows = useMemo(() => {
    return workflows
      .filter((wf) => {
        if (selectedFolderId === 'favorites') {
          if (!wf.isFavorite) return false;
        } else if (selectedFolderId === 'unfiled') {
          if (wf.folderId) return false;
        } else if (selectedFolderId !== 'all') {
          if (wf.folderId !== selectedFolderId) return false;
        }

        const wfTags = wf.tags || wf.metadata?.tags || [];
        if (selectedTagFilter && !wfTags.includes(selectedTagFilter)) {
          return false;
        }

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const folderName = folders.find((f) => f.id === wf.folderId)?.name || '';
          const matchName = wf.name.toLowerCase().includes(q);
          const matchDesc = wf.description?.toLowerCase().includes(q);
          const matchFolder = folderName.toLowerCase().includes(q);
          const matchTags = wfTags.some((t) => t.toLowerCase().includes(q));
          const matchNodes = wf.nodes?.some(
            (n) =>
              n.data?.label?.toLowerCase().includes(q) ||
              n.data?.nodeType?.toLowerCase().includes(q)
          );
          if (!matchName && !matchDesc && !matchTags && !matchNodes && !matchFolder) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        switch (sortBy) {
          case 'updated_desc':
            return (b.updatedAt || 0) - (a.updatedAt || 0);
          case 'updated_asc':
            return (a.updatedAt || 0) - (b.updatedAt || 0);
          case 'created_desc':
            return (b.createdAt || 0) - (a.createdAt || 0);
          case 'name_asc':
            return a.name.localeCompare(b.name);
          case 'name_desc':
            return b.name.localeCompare(a.name);
          case 'most_executed':
            return (b.executionCount ?? 0) - (a.executionCount ?? 0);
          case 'last_executed':
            return (b.lastExecutedAt ?? 0) - (a.lastExecutedAt ?? 0);
          case 'nodes_desc':
            return (b.nodes?.length || 0) - (a.nodes?.length || 0);
          case 'nodes_asc':
            return (a.nodes?.length || 0) - (b.nodes?.length || 0);
          default:
            return 0;
        }
      });
  }, [workflows, folders, selectedFolderId, selectedTagFilter, searchQuery, sortBy]);

  const handleOpenWorkflow = (targetWf: Workflow) => {
    if (targetWf.id === currentWorkflow.id) {
      setActiveNav('canvas');
      setActiveTab('editor');
      return;
    }

    if (saveStatus === 'unsaved_changes') {
      setUnsavedChangesModalOpen(true, targetWf);
    } else {
      loadWorkflow(targetWf);
      void workflowStorage.setActiveWorkflowId(targetWf.id);
      setActiveNav('canvas');
      setActiveTab('editor');
      notify.info('Workflow Loaded', `"${targetWf.name}" opened in editor.`);
    }
  };

  const handleToggleFavorite = async (e: React.MouseEvent, wfId: string) => {
    e.stopPropagation();
    const nextFav = await workflowStorage.toggleFavorite(wfId);
    setWorkflows((prev) =>
      prev.map((w) => (w.id === wfId ? { ...w, isFavorite: nextFav } : w))
    );
    if (currentWorkflow.id === wfId) {
      loadWorkflow({ ...currentWorkflow, isFavorite: nextFav });
    }
  };

  const handleDuplicate = async (wf: Workflow) => {
    try {
      const duplicated = await workflowStorage.duplicateWorkflow(wf.id);
      notify.success('Duplicated', `Created "${duplicated.name}".`);
      await fetchDashboardData();
    } catch {
      notify.error('Error', 'Failed to duplicate workflow.');
    }
  };

  const handleSaveAsTemplateFromCard = (wf: Workflow) => {
    loadWorkflow(wf);
    setSaveAsTemplateModalOpen(true);
  };

  const handleExportSingle = (wf: Workflow) => {
    const jsonStr = workflowStorage.exportWorkflowJson(wf);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${wf.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}.quickflow.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify.success('Export Complete', `Exported "${wf.name}".`);
  };

  const handleBatchExport = () => {
    const ids =
      selectedWorkflowIds.length > 0 ? selectedWorkflowIds : workflows.map((w) => w.id);
    setExportImportModalOpen(true, { tab: 'export', workflowIds: ids });
  };

  const handleBatchDelete = () => {
    if (selectedWorkflowIds.length === 0) return;
    setConfirmDeleteModalOpen(true, {
      id: selectedWorkflowIds[0],
      name: `${selectedWorkflowIds.length} selected workflows`,
      ids: [...selectedWorkflowIds],
    });
  };

  const handleBulkMoveFolder = async (folderId: string | null) => {
    if (selectedWorkflowIds.length === 0) return;
    await workflowStorage.bulkMoveToFolder(selectedWorkflowIds, folderId);
    notify.success('Moved', `Updated folder for ${selectedWorkflowIds.length} workflows.`);
    setSelectedWorkflowIds([]);
    await fetchDashboardData();
  };

  const handleBulkAddTag = async (tagName: string) => {
    if (!tagName || selectedWorkflowIds.length === 0) return;
    await workflowStorage.bulkUpdateTags(selectedWorkflowIds, [tagName], []);
    notify.success('Tag Applied', `Added "#${tagName}" to ${selectedWorkflowIds.length} workflows.`);
    await fetchDashboardData();
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      const created = await workflowStorage.createFolder(newFolderName.trim());
      setFolders((prev) => [...prev, created]);
      setSelectedFolderId(created.id);
      setNewFolderName('');
      setIsAddingFolder(false);
      notify.success('Folder Created', `Folder "${created.name}" created.`);
    } catch {
      notify.error('Folder Error', 'Could not create folder.');
    }
  };

  const handleRenameFolder = async (folderId: string) => {
    if (!renamingFolderValue.trim()) {
      setRenamingFolderId(null);
      return;
    }
    await workflowStorage.renameFolder(folderId, renamingFolderValue.trim());
    setRenamingFolderId(null);
    await fetchDashboardData();
  };

  const handleDeleteFolder = async (folderId: string) => {
    await workflowStorage.deleteFolder(folderId);
    setConfirmDeleteFolderId(null);
    if (selectedFolderId === folderId) setSelectedFolderId('all');
    notify.info('Folder Deleted', 'Workflows moved to Unfiled.');
    await fetchDashboardData();
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    await workflowStorage.createTag(newTagName.trim());
    setNewTagName('');
    await fetchDashboardData();
  };

  const handleToggleWorkflowTag = async (wf: Workflow, tagName: string) => {
    const existing = wf.tags || wf.metadata?.tags || [];
    const next = existing.includes(tagName)
      ? existing.filter((t) => t !== tagName)
      : [...existing, tagName];
    await workflowStorage.assignTagsToWorkflow(wf.id, next);
    await fetchDashboardData();
  };

  const toggleSelectWorkflow = (id: string) => {
    setSelectedWorkflowIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const formatRelativeTime = (timestamp?: number) => {
    if (!timestamp) return 'Never';
    const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
    return new Date(timestamp).toLocaleDateString();
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const activeFolderObj = folders.find((f) => f.id === selectedFolderId);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50 dark:bg-slate-950 overflow-hidden select-none">
      {/* Top Header */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-6 py-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <FolderKanban className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                Workflows Dashboard
              </h1>
              <span className="text-xs text-slate-400 tabular-nums">
                {workflows.length} {workflows.length === 1 ? 'workflow' : 'workflows'} ·{' '}
                {formatBytes(storageStats.usedBytes)}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Organize, favorite, tag, run, and back up your cross-browser automation routines.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setActiveNav('templates')}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              <LayoutTemplate className="w-3.5 h-3.5 text-violet-500" />
              <span>Browse Templates</span>
            </button>
            <button
              onClick={() => setExportImportModalOpen(true, { tab: 'import' })}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>
            <button
              onClick={handleBatchExport}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Backup All</span>
            </button>
            <button
              onClick={() => setCreateWorkflowModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
            >
              <Plus className="w-4 h-4" />
              <span>Create Workflow</span>
            </button>
          </div>
        </div>

        {/* Folder & Favorites Tabs */}
        <div className="flex items-center gap-1.5 mt-4 overflow-x-auto pb-1">
          <button
            onClick={() => setSelectedFolderId('all')}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 shrink-0 ${
              selectedFolderId === 'all'
                ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Folder className="w-3.5 h-3.5" />
            <span>All ({workflows.length})</span>
          </button>

          <button
            onClick={() => setSelectedFolderId('favorites')}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 shrink-0 ${
              selectedFolderId === 'favorites'
                ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Star className="w-3.5 h-3.5 text-amber-500" />
            <span>Favorites ({workflows.filter((w) => w.isFavorite).length})</span>
          </button>

          {folders.map((folder) => {
            const count = workflows.filter((w) => w.folderId === folder.id).length;
            const isSelected = selectedFolderId === folder.id;
            return (
              <div key={folder.id} className="flex items-center shrink-0">
                {renamingFolderId === folder.id ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleRenameFolder(folder.id);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      autoFocus
                      value={renamingFolderValue}
                      onChange={(e) => setRenamingFolderValue(e.target.value)}
                      onBlur={() => void handleRenameFolder(folder.id)}
                      className="px-2 py-0.5 text-xs rounded border border-indigo-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white w-28"
                    />
                  </form>
                ) : (
                  <button
                    onClick={() => setSelectedFolderId(folder.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 ${
                      isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: folder.color || '#6366f1' }}
                    />
                    <span>{folder.name} ({count})</span>
                  </button>
                )}
              </div>
            );
          })}

          <button
            onClick={() => setSelectedFolderId('unfiled')}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition shrink-0 ${
              selectedFolderId === 'unfiled'
                ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Unfiled
          </button>

          {activeFolderObj && (
            <div className="flex items-center gap-1 ml-1 pl-2 border-l border-slate-200 dark:border-slate-700 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setRenamingFolderId(activeFolderObj.id);
                  setRenamingFolderValue(activeFolderObj.name);
                }}
                title="Rename selected folder"
                className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Edit2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  confirmDeleteFolderId === activeFolderObj.id
                    ? void handleDeleteFolder(activeFolderObj.id)
                    : setConfirmDeleteFolderId(activeFolderObj.id)
                }
                title="Delete selected folder"
                className={`px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-1 ${
                  confirmDeleteFolderId === activeFolderObj.id
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-400 hover:text-rose-600'
                }`}
              >
                <Trash2 className="w-3 h-3" />
                {confirmDeleteFolderId === activeFolderObj.id && <span>Confirm</span>}
              </button>
            </div>
          )}

          {isAddingFolder ? (
            <form onSubmit={handleCreateFolder} className="flex items-center gap-1 shrink-0">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Folder name"
                autoFocus
                className="px-2 py-0.5 text-xs rounded border border-indigo-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none"
              />
              <button type="submit" className="p-1 rounded bg-indigo-600 text-white" title="Save">
                <Check className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => setIsAddingFolder(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 text-[11px]"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              onClick={() => setIsAddingFolder(true)}
              className="px-2 py-1 rounded-lg text-xs text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 flex items-center gap-1 shrink-0 transition"
            >
              <Plus className="w-3 h-3" />
              <span>New Folder</span>
            </button>
          )}
        </div>

        {/* Tag Filter Strip */}
        <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 overflow-x-auto">
          <span className="text-[11px] text-slate-400 flex items-center gap-1 shrink-0">
            <Tag className="w-3 h-3" />
            Tags:
          </span>
          <button
            onClick={() => setSelectedTagFilter(null)}
            className={`px-2 py-0.5 rounded text-[11px] font-medium shrink-0 transition ${
              selectedTagFilter === null
                ? 'bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            All
          </button>
          {tags.map((t) => (
            <button
              key={t.id}
              onClick={() =>
                setSelectedTagFilter(selectedTagFilter === t.name ? null : t.name)
              }
              className={`px-2 py-0.5 rounded text-[11px] font-mono shrink-0 transition ${
                selectedTagFilter === t.name
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              #{t.name}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setIsTagManagerOpen((v) => !v)}
            className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline ml-auto shrink-0"
          >
            {isTagManagerOpen ? 'Done Managing Tags' : 'Manage Tags'}
          </button>
        </div>

        {isTagManagerOpen && (
          <div className="mt-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
            <form onSubmit={handleCreateTag} className="flex items-center gap-1.5">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="New tag name..."
                className="px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-xs font-medium"
              >
                Add Tag
              </button>
            </form>
            <div className="flex flex-wrap items-center gap-1.5">
              {tags.map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] font-mono"
                >
                  #{t.name}
                  <button
                    type="button"
                    aria-label={`Delete tag ${t.name}`}
                    onClick={() => void workflowStorage.deleteTag(t.id).then(fetchDashboardData)}
                    className="text-slate-400 hover:text-rose-500"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Control Bar */}
      <div className="px-6 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-white/70 dark:bg-slate-900/60">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, folder, tag, or block..."
            className="w-full pl-9 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600"
            >
              ×
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedWorkflowIds.length > 0 && (
            <div className="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 rounded-lg border border-indigo-200 dark:border-indigo-800">
              <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300 tabular-nums">
                {selectedWorkflowIds.length} selected
              </span>
              <select
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__unfiled__') void handleBulkMoveFolder(null);
                  else if (val) void handleBulkMoveFolder(val);
                  e.target.value = '';
                }}
                aria-label="Bulk move selected workflows to folder"
                className="text-[11px] bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded px-1.5 py-0.5 text-slate-700 dark:text-slate-200"
              >
                <option value="" disabled>
                  Move to Folder...
                </option>
                <option value="__unfiled__">Unfiled</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
              {tags.length > 0 && (
                <select
                  defaultValue=""
                  onChange={(e) => {
                    if (e.target.value) void handleBulkAddTag(e.target.value);
                    e.target.value = '';
                  }}
                  aria-label="Bulk add tag to selected workflows"
                  className="text-[11px] bg-white dark:bg-slate-900 border border-indigo-200 dark:border-indigo-800 rounded px-1.5 py-0.5 text-slate-700 dark:text-slate-200"
                >
                  <option value="" disabled>
                    Add Tag...
                  </option>
                  {tags.map((t) => (
                    <option key={t.id} value={t.name}>
                      #{t.name}
                    </option>
                  ))}
                </select>
              )}
              <button
                onClick={handleBatchExport}
                className="p-1 rounded text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900"
                title="Export Selected"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleBatchDelete}
                className="p-1 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950"
                title="Delete Selected"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => setSelectedWorkflowIds([])}
                className="text-[11px] text-slate-500 hover:text-slate-700 underline"
              >
                Clear
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 text-xs text-slate-500">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOptionLocal)}
              aria-label="Sort workflows"
              className="bg-transparent text-xs text-slate-700 dark:text-slate-300 font-medium focus:outline-none cursor-pointer py-1"
            >
              <option value="updated_desc">Recently Modified</option>
              <option value="updated_asc">Oldest Modified</option>
              <option value="last_executed">Last Executed</option>
              <option value="most_executed">Most Executed</option>
              <option value="name_asc">Name (A-Z)</option>
              <option value="name_desc">Name (Z-A)</option>
              <option value="nodes_desc">Most Blocks</option>
              <option value="nodes_asc">Fewest Blocks</option>
              <option value="created_desc">Creation Date</option>
            </select>
          </div>

          <div className="flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1 rounded-md transition ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500'
              }`}
              title="Grid View"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1 rounded-md transition ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-500'
              }`}
              title="List View"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {/* Highlighted Quick-Start Templates + Favorites Strip (only on clean All view) */}
        {selectedFolderId === 'all' && !searchQuery.trim() && !selectedTagFilter && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {favoriteWorkflows.length > 0 && (
              <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
                <div className="flex items-center justify-between mb-2.5">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                    <span>Pinned Favorites</span>
                  </h2>
                  <button
                    onClick={() => setSelectedFolderId('favorites')}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    View all
                  </button>
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {favoriteWorkflows.map((fav) => (
                    <button
                      key={`fav-${fav.id}`}
                      onClick={() => handleOpenWorkflow(fav)}
                      className="w-full py-2 flex items-center justify-between text-left hover:text-indigo-600 dark:hover:text-indigo-400 transition"
                    >
                      <span className="text-xs font-semibold truncate">{fav.name}</span>
                      <span className="text-[11px] text-slate-400 tabular-nums shrink-0 ml-2">
                        {fav.nodes.length} blocks · {fav.executionCount ?? 0} runs
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section
              className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 ${
                favoriteWorkflows.length === 0 ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                  <span>Quick-Start Templates</span>
                </h2>
                <button
                  onClick={() => setActiveNav('templates')}
                  className="text-[11px] text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Open library
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {featuredTemplates.map((tmpl) => (
                  <div
                    key={tmpl.id}
                    className="py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {tmpl.name}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {tmpl.category} · {tmpl.workflowData.nodes.length} blocks
                      </div>
                    </div>
                    <button
                      onClick={() => void useTemplate(tmpl.id)}
                      className="px-2.5 py-1 rounded-md bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white text-[11px] font-semibold shrink-0 transition"
                    >
                      Use
                    </button>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {isLoading ? (
          <div className="h-64 flex flex-col items-center justify-center text-slate-400">
            <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-xs">Loading stored workflows...</p>
          </div>
        ) : filteredWorkflows.length === 0 ? (
          <div className="h-72 flex flex-col items-center justify-center text-center p-8 max-w-md mx-auto">
            <Sparkles className="w-8 h-8 text-indigo-400 mb-3" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {searchQuery
                ? 'No matching workflows'
                : selectedFolderId === 'favorites'
                ? 'No favorite workflows yet'
                : selectedFolderId !== 'all'
                ? 'This folder is empty'
                : 'No workflows created yet'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
              {searchQuery
                ? `No workflows match "${searchQuery}". Try clearing filters.`
                : selectedFolderId === 'favorites'
                ? 'Click the star icon on any workflow to pin it to Favorites.'
                : 'Create a workflow from scratch, choose a template, or import a JSON definition.'}
            </p>
            <div className="flex items-center gap-2 mt-4">
              {searchQuery || selectedTagFilter ? (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedTagFilter(null);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-200 dark:bg-slate-800 text-xs font-semibold"
                >
                  Clear Filters
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setCreateWorkflowModalOpen(true)}
                    className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
                  >
                    Create Workflow
                  </button>
                  <button
                    onClick={() => setActiveNav('templates')}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    Browse Templates
                  </button>
                </>
              )}
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredWorkflows.map((wf) => {
              const isSelected = selectedWorkflowIds.includes(wf.id);
              const isActiveCurrent = wf.id === currentWorkflow.id;
              const folder = folders.find((f) => f.id === wf.folderId);
              const wfTags = wf.tags || wf.metadata?.tags || [];

              return (
                <div
                  key={wf.id}
                  onClick={() => handleOpenWorkflow(wf)}
                  className={`group relative rounded-xl border p-4 bg-white dark:bg-slate-900 transition cursor-pointer flex flex-col justify-between hover:border-indigo-400 dark:hover:border-indigo-700 ${
                    isActiveCurrent
                      ? 'ring-2 ring-indigo-500/80 border-transparent'
                      : isSelected
                      ? 'border-indigo-500'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectWorkflow(wf.id);
                          }}
                          aria-label={`Select ${wf.name}`}
                          className="text-slate-400 hover:text-indigo-600 transition shrink-0"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                        <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                          {wf.name}
                        </h3>
                      </div>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={wf.isFavorite ? 'Remove favorite' : 'Favorite workflow'}
                          onClick={(e) => void handleToggleFavorite(e, wf.id)}
                          className="p-1 rounded text-slate-400 hover:text-amber-500"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${
                              wf.isFavorite ? 'text-amber-500 fill-amber-500' : ''
                            }`}
                          />
                        </button>

                        <div className="relative">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuId(activeMenuId === wf.id ? null : wf.id);
                            }}
                            aria-label="Workflow options"
                            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <MoreVertical className="w-4 h-4" />
                          </button>

                          {activeMenuId === wf.id && (
                            <div
                              ref={menuRef}
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-full mt-1 w-48 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-30"
                            >
                              <button
                                onClick={() => {
                                  handleOpenWorkflow(wf);
                                  setActiveMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Play className="w-3.5 h-3.5 text-emerald-500" />
                                <span>Open in Editor</span>
                              </button>
                              <button
                                onClick={() => {
                                  setRenameModalOpen(true, { id: wf.id, name: wf.name });
                                  setActiveMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Edit2 className="w-3.5 h-3.5 text-slate-400" />
                                <span>Rename</span>
                              </button>
                              <button
                                onClick={() => {
                                  void handleDuplicate(wf);
                                  setActiveMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Copy className="w-3.5 h-3.5 text-slate-400" />
                                <span>Duplicate</span>
                              </button>
                              <button
                                onClick={() => {
                                  handleSaveAsTemplateFromCard(wf);
                                  setActiveMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <LayoutTemplate className="w-3.5 h-3.5 text-indigo-500" />
                                <span>Save as Template</span>
                              </button>
                              <button
                                onClick={() => {
                                  setTagTargetWorkflowId(
                                    tagTargetWorkflowId === wf.id ? null : wf.id
                                  );
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Tag className="w-3.5 h-3.5 text-slate-400" />
                                <span>Assign Tags</span>
                              </button>
                              {tagTargetWorkflowId === wf.id && tags.length > 0 && (
                                <div className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border-y border-slate-100 dark:border-slate-800 space-y-1">
                                  {tags.map((t) => (
                                    <label
                                      key={t.id}
                                      className="flex items-center gap-1.5 text-[11px] cursor-pointer"
                                    >
                                      <input
                                        type="checkbox"
                                        checked={wfTags.includes(t.name)}
                                        onChange={() => void handleToggleWorkflowTag(wf, t.name)}
                                      />
                                      <span>#{t.name}</span>
                                    </label>
                                  ))}
                                </div>
                              )}
                              <button
                                onClick={() => {
                                  handleExportSingle(wf);
                                  setActiveMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <Download className="w-3.5 h-3.5 text-slate-400" />
                                <span>Export JSON</span>
                              </button>
                              <button
                                onClick={() => {
                                  setMoveFolderModalOpen(true, {
                                    id: wf.id,
                                    name: wf.name,
                                    currentFolderId: wf.folderId,
                                  });
                                  setActiveMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                              >
                                <FolderPlus className="w-3.5 h-3.5 text-slate-400" />
                                <span>Move to Folder</span>
                              </button>
                              <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                              <button
                                onClick={() => {
                                  setConfirmDeleteModalOpen(true, { id: wf.id, name: wf.name });
                                  setActiveMenuId(null);
                                }}
                                className="w-full text-left px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 min-h-[32px]">
                      {wf.description || 'No description provided.'}
                    </p>

                    <div className="mt-2.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {[
                        folder?.name,
                        wfTags.slice(0, 2).map((t) => `#${t}`).join(' '),
                        isActiveCurrent ? 'Active' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Unfiled'}
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                    <span className="flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5" />
                      {wf.nodes?.length || 0} blocks · {wf.executionCount ?? 0} runs
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatRelativeTime(wf.updatedAt)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4 w-10">
                    <button
                      onClick={() =>
                        selectedWorkflowIds.length === filteredWorkflows.length
                          ? setSelectedWorkflowIds([])
                          : setSelectedWorkflowIds(filteredWorkflows.map((w) => w.id))
                      }
                      className="text-slate-400 hover:text-indigo-600"
                    >
                      {selectedWorkflowIds.length > 0 &&
                      selectedWorkflowIds.length === filteredWorkflows.length ? (
                        <CheckSquare className="w-4 h-4 text-indigo-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                    </button>
                  </th>
                  <th className="py-3 px-4">Workflow</th>
                  <th className="py-3 px-4">Folder / Tags</th>
                  <th className="py-3 px-4">Blocks</th>
                  <th className="py-3 px-4">Runs</th>
                  <th className="py-3 px-4">Modified</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredWorkflows.map((wf) => {
                  const isSelected = selectedWorkflowIds.includes(wf.id);
                  const folder = folders.find((f) => f.id === wf.folderId);
                  const wfTags = wf.tags || wf.metadata?.tags || [];

                  return (
                    <tr
                      key={wf.id}
                      onClick={() => handleOpenWorkflow(wf)}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition"
                    >
                      <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => toggleSelectWorkflow(wf.id)}
                          className="text-slate-400 hover:text-indigo-600"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                          {wf.isFavorite && (
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                          )}
                          <span>{wf.name}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-500">
                        {[folder?.name, ...wfTags.map((t) => `#${t}`)].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums">{wf.nodes?.length || 0}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500">
                        {wf.executionCount ?? 0}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-400 tabular-nums">
                        {formatRelativeTime(wf.updatedAt)}
                      </td>
                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleOpenWorkflow(wf)}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600"
                            title="Open in Editor"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => void handleDuplicate(wf)}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600"
                            title="Duplicate"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleExportSingle(wf)}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600"
                            title="Export JSON"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              setConfirmDeleteModalOpen(true, { id: wf.id, name: wf.name })
                            }
                            className="p-1 rounded text-slate-400 hover:text-rose-600"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
