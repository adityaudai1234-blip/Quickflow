import React, { useEffect, useState, useMemo, useRef } from 'react';
import {
  FolderKanban,
  Plus,
  Search,
  Filter,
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
  ExternalLink,
  ChevronDown,
  Globe,
  Laptop,
  AlertTriangle,
  RotateCcw,
  Eye,
} from 'lucide-react';
import { Workflow, WorkflowFolder } from '../../core/workflow/schema';
import { workflowStorage } from '../../core/storage/adapter';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { notify } from '../../state/toastStore';
import { getNodeDefinition } from '../../core/workflow/nodeRegistry';

type SortOption =
  | 'updated_desc'
  | 'updated_asc'
  | 'name_asc'
  | 'name_desc'
  | 'nodes_desc'
  | 'nodes_asc'
  | 'created_desc';

export const WorkflowsDashboard: React.FC = () => {
  const {
    workflow: currentWorkflow,
    loadWorkflow,
    saveStatus,
  } = useWorkflowStore();

  const {
    setActiveTab,
    setActiveNav,
    setCreateWorkflowModalOpen,
    setExportImportModalOpen,
    setConfirmDeleteModalOpen,
    setRenameModalOpen,
    setMoveFolderModalOpen,
    setUnsavedChangesModalOpen,
  } = useUIStore();

  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [folders, setFolders] = useState<WorkflowFolder[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useState<string | 'all' | 'unfiled'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('updated_desc');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedWorkflowIds, setSelectedWorkflowIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [storageStats, setStorageStats] = useState<{
    usedBytes: number;
    quotaEstimate: string;
    backendName: string;
  }>({ usedBytes: 0, quotaEstimate: '', backendName: '' });

  // New folder inline creation
  const [isAddingFolder, setIsAddingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Active dropdown menu state
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close menus on outside click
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
      const [wfs, fldrs, stats] = await Promise.all([
        workflowStorage.listWorkflows(),
        workflowStorage.listFolders(),
        workflowStorage.getStorageStats(),
      ]);
      setWorkflows(wfs);
      setFolders(fldrs);
      setStorageStats(stats);
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
      notify.error('Load Error', 'Failed to retrieve stored workflows.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
  }, []);

  // Filter & Sort workflows
  const filteredWorkflows = useMemo(() => {
    return workflows
      .filter((wf) => {
        // Folder filter
        if (selectedFolderId === 'unfiled') {
          if (wf.folderId) return false;
        } else if (selectedFolderId !== 'all') {
          if (wf.folderId !== selectedFolderId) return false;
        }

        // Search query filter (matches name, description, tags, or block types)
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchName = wf.name.toLowerCase().includes(q);
          const matchDesc = wf.description?.toLowerCase().includes(q);
          const matchTags = wf.tags?.some((t) => t.toLowerCase().includes(q));
          const matchNodes = wf.nodes?.some((n) =>
            n.data?.label?.toLowerCase().includes(q) ||
            n.data?.nodeType?.toLowerCase().includes(q)
          );
          if (!matchName && !matchDesc && !matchTags && !matchNodes) {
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
          case 'name_asc':
            return a.name.localeCompare(b.name);
          case 'name_desc':
            return b.name.localeCompare(a.name);
          case 'nodes_desc':
            return (b.nodes?.length || 0) - (a.nodes?.length || 0);
          case 'nodes_asc':
            return (a.nodes?.length || 0) - (b.nodes?.length || 0);
          case 'created_desc':
            return (b.createdAt || 0) - (a.createdAt || 0);
          default:
            return 0;
        }
      });
  }, [workflows, selectedFolderId, searchQuery, sortBy]);

  // Open workflow in editor safely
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
      workflowStorage.setActiveWorkflowId(targetWf.id);
      setActiveNav('canvas');
      setActiveTab('editor');
      notify.info('Workflow Loaded', `"${targetWf.name}" opened in editor.`);
    }
  };

  // Duplicate workflow
  const handleDuplicate = async (wf: Workflow) => {
    try {
      const duplicated = await workflowStorage.duplicateWorkflow(wf.id);
      notify.success('Duplicated', `Created "${duplicated.name}".`);
      await fetchDashboardData();
    } catch {
      notify.error('Error', 'Failed to duplicate workflow.');
    }
  };

  // Export single workflow
  const handleExportSingle = (wf: Workflow) => {
    const jsonStr = workflowStorage.exportWorkflowJson(wf);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${wf.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}.quickflow.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify.success('Export Complete', `Exported "${wf.name}".`);
  };

  // Batch Export
  const handleBatchExport = async () => {
    try {
      const ids = selectedWorkflowIds.length > 0 ? selectedWorkflowIds : workflows.map((w) => w.id);
      const jsonStr = await workflowStorage.exportBatchJson(ids);
      const blob = new Blob([jsonStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `quickflow_backup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notify.success(
        'Batch Export Complete',
        `Exported ${ids.length} workflow${ids.length === 1 ? '' : 's'} as backup bundle.`
      );
    } catch {
      notify.error('Export Failed', 'Could not export backup bundle.');
    }
  };

  // Batch Delete
  const handleBatchDelete = async () => {
    if (selectedWorkflowIds.length === 0) return;
    if (
      confirm(
        `Are you sure you want to permanently delete ${selectedWorkflowIds.length} selected workflow(s)?`
      )
    ) {
      for (const id of selectedWorkflowIds) {
        await workflowStorage.deleteWorkflow(id);
      }
      setSelectedWorkflowIds([]);
      notify.success('Deleted', `Removed ${selectedWorkflowIds.length} workflows.`);
      await fetchDashboardData();
    }
  };

  // Create new folder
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

  // Selection toggle
  const toggleSelectWorkflow = (id: string) => {
    setSelectedWorkflowIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    setSelectedWorkflowIds(filteredWorkflows.map((w) => w.id));
  };

  const deselectAll = () => {
    setSelectedWorkflowIds([]);
  };

  const formatRelativeTime = (timestamp?: number) => {
    if (!timestamp) return 'Unknown';
    const diffSec = Math.floor((Date.now() - timestamp) / 1000);
    if (diffSec < 60) return 'Just now';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
    return new Date(timestamp).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/70 dark:bg-slate-950 overflow-hidden select-none">
      {/* Top Banner / Page Header */}
      <div className="border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur px-6 py-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs">
                <FolderKanban className="w-4 h-4" />
              </div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                Workflows Dashboard
              </h1>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 border border-indigo-200/50 dark:border-indigo-800/50">
                {workflows.length} {workflows.length === 1 ? 'Workflow' : 'Workflows'}
              </span>
              <span className="hidden sm:inline-block text-[11px] font-mono text-slate-400">
                {formatBytes(storageStats.usedBytes)} used • {storageStats.quotaEstimate}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Create, organize, test, and export your cross-browser automated routines.
            </p>
          </div>

          {/* Top Actions */}
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => setExportImportModalOpen(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 transition"
              title="Import QuickFlow JSON workflows"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import</span>
            </button>

            <button
              onClick={handleBatchExport}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 transition"
              title="Backup all workflows as JSON bundle"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Backup All</span>
            </button>

            <button
              onClick={() => setCreateWorkflowModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs shadow-indigo-600/30 transition active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Create Workflow</span>
            </button>
          </div>
        </div>

        {/* Folder Tabs */}
        <div className="flex items-center gap-1.5 mt-4 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setSelectedFolderId('all')}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 shrink-0 ${
              selectedFolderId === 'all'
                ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Folder className="w-3.5 h-3.5" />
            <span>All Workflows</span>
            <span className="text-[10px] px-1 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
              {workflows.length}
            </span>
          </button>

          {folders.map((folder) => {
            const count = workflows.filter((w) => w.folderId === folder.id).length;
            const isSelected = selectedFolderId === folder.id;
            return (
              <button
                key={folder.id}
                onClick={() => setSelectedFolderId(folder.id)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 shrink-0 ${
                  isSelected
                    ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: folder.color || '#6366f1' }}
                />
                <span>{folder.name}</span>
                <span className="text-[10px] px-1 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                  {count}
                </span>
              </button>
            );
          })}

          <button
            onClick={() => setSelectedFolderId('unfiled')}
            className={`px-3 py-1 rounded-lg text-xs font-medium transition flex items-center gap-1.5 shrink-0 ${
              selectedFolderId === 'unfiled'
                ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>Unfiled</span>
          </button>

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
              <button
                type="submit"
                className="p-1 rounded bg-indigo-600 text-white text-[11px]"
                title="Save Folder"
              >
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
              title="Create new workflow folder"
            >
              <Plus className="w-3 h-3" />
              <span>New Folder</span>
            </button>
          )}
        </div>
      </div>

      {/* Control bar: Search, Sort, View Switcher & Bulk actions */}
      <div className="px-6 py-3 border-b border-slate-200/60 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-white/40 dark:bg-slate-900/40">
        <div className="flex items-center gap-3 flex-1 max-w-md">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search workflows by name, block, or tags..."
              className="w-full pl-9 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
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
        </div>

        <div className="flex items-center gap-3">
          {/* Bulk toolbar when items selected */}
          {selectedWorkflowIds.length > 0 && (
            <div className="flex items-center gap-2 bg-indigo-50 dark:bg-indigo-950/60 px-3 py-1 rounded-xl border border-indigo-200 dark:border-indigo-800">
              <span className="text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                {selectedWorkflowIds.length} selected
              </span>
              <button
                onClick={handleBatchExport}
                className="p-1 rounded text-indigo-600 dark:text-indigo-400 hover:bg-indigo-100 dark:hover:bg-indigo-900 transition"
                title="Export Selected"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={handleBatchDelete}
                className="p-1 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 transition"
                title="Delete Selected"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={deselectAll}
                className="text-[11px] text-slate-500 hover:text-slate-700 underline ml-1"
              >
                Deselect
              </button>
            </div>
          )}

          {/* Sort dropdown */}
          <div className="flex items-center gap-1 text-xs text-slate-500">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="bg-transparent text-xs text-slate-700 dark:text-slate-300 font-medium focus:outline-none cursor-pointer py-1"
            >
              <option value="updated_desc">Recently Modified</option>
              <option value="updated_asc">Oldest Modified</option>
              <option value="name_asc">Name (A-Z)</option>
              <option value="name_desc">Name (Z-A)</option>
              <option value="nodes_desc">Most Blocks</option>
              <option value="nodes_asc">Fewest Blocks</option>
              <option value="created_desc">Creation Date</option>
            </select>
          </div>

          <div className="h-4 w-px bg-slate-200 dark:bg-slate-700" />

          {/* View Mode Toggle: Grid vs List */}
          <div className="flex items-center p-0.5 rounded-lg bg-slate-200/60 dark:bg-slate-800">
            <button
              onClick={() => setViewMode('grid')}
              className={`p-1 rounded-md transition ${
                viewMode === 'grid'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title="Grid View"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setViewMode('list')}
              className={`p-1 rounded-md transition ${
                viewMode === 'list'
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title="List View"
            >
              <List className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-6">
        {isLoading ? (
          <div className="h-64 flex flex-col items-center justify-center text-slate-400">
            <div className="w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mb-3" />
            <p className="text-xs">Loading stored workflows...</p>
          </div>
        ) : filteredWorkflows.length === 0 ? (
          /* Empty State */
          <div className="h-96 flex flex-col items-center justify-center text-center p-8 max-w-md mx-auto">
            <div className="w-16 h-16 rounded-3xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-4 shadow-sm">
              <Sparkles className="w-8 h-8" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {searchQuery ? 'No matching workflows' : 'No workflows found'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
              {searchQuery
                ? `No workflows match "${searchQuery}". Try a different keyword or clear your search.`
                : 'Get started by creating your first browser workflow, importing a template, or loading a sample.'}
            </p>
            <div className="flex items-center gap-2.5 mt-5">
              {searchQuery ? (
                <button
                  onClick={() => setSearchQuery('')}
                  className="px-3.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-300 dark:hover:bg-slate-700 transition"
                >
                  Clear Search
                </button>
              ) : (
                <>
                  <button
                    onClick={() => setCreateWorkflowModalOpen(true)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs transition"
                  >
                    Create Workflow
                  </button>
                  <button
                    onClick={() => setExportImportModalOpen(true)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                  >
                    Import JSON
                  </button>
                </>
              )}
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          /* Grid View Cards */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredWorkflows.map((wf) => {
              const isSelected = selectedWorkflowIds.includes(wf.id);
              const isActiveCurrent = wf.id === currentWorkflow.id;
              const folder = folders.find((f) => f.id === wf.folderId);

              // Distinct block types preview
              const blockTypes = Array.from(
                new Set((wf.nodes || []).map((n) => n.data?.nodeType).filter(Boolean))
              ).slice(0, 4);

              return (
                <div
                  key={wf.id}
                  onClick={() => handleOpenWorkflow(wf)}
                  className={`group relative rounded-2xl border p-4 bg-white dark:bg-slate-900 transition-all duration-150 cursor-pointer flex flex-col justify-between hover:shadow-md hover:border-indigo-300 dark:hover:border-indigo-800 ${
                    isActiveCurrent
                      ? 'ring-2 ring-indigo-500/80 border-transparent bg-indigo-50/10 dark:bg-indigo-950/20'
                      : isSelected
                      ? 'border-indigo-500 bg-indigo-50/20'
                      : 'border-slate-200/80 dark:border-slate-800'
                  }`}
                >
                  {/* Top Header of Card */}
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {/* Checkbox for multi-select */}
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectWorkflow(wf.id);
                          }}
                          className="text-slate-400 hover:text-indigo-600 transition"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-indigo-600 fill-indigo-50 dark:fill-indigo-950" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>

                        <h3 className="font-bold text-sm text-slate-900 dark:text-white truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition">
                          {wf.name}
                        </h3>
                      </div>

                      {/* Card Action Menu Trigger */}
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(activeMenuId === wf.id ? null : wf.id);
                          }}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {/* Menu Dropdown */}
                        {activeMenuId === wf.id && (
                          <div
                            ref={menuRef}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-full mt-1 w-44 bg-white dark:bg-slate-900 rounded-xl shadow-xl border border-slate-200 dark:border-slate-800 py-1.5 z-30"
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
                                handleDuplicate(wf);
                                setActiveMenuId(null);
                              }}
                              className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2"
                            >
                              <Copy className="w-3.5 h-3.5 text-slate-400" />
                              <span>Duplicate</span>
                            </button>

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

                    {/* Description */}
                    <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 min-h-[32px] leading-relaxed">
                      {wf.description || 'No description provided.'}
                    </p>

                    {/* Folder Badge & Browser Target */}
                    <div className="flex flex-wrap items-center gap-1.5 mt-3">
                      {folder ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200/50 dark:border-slate-700">
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: folder.color || '#6366f1' }}
                          />
                          {folder.name}
                        </span>
                      ) : null}

                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono text-slate-500 bg-slate-100 dark:bg-slate-800/80">
                        {wf.metadata?.targetBrowser === 'chrome' ? (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Chrome
                          </>
                        ) : wf.metadata?.targetBrowser === 'firefox' ? (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Firefox
                          </>
                        ) : (
                          <>
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500" />
                            Universal
                          </>
                        )}
                      </span>

                      {isActiveCurrent && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800">
                          Active in Editor
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Bottom Footer of Card: Block previews + Time */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
                    <div className="flex items-center gap-1">
                      <Layers className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {wf.nodes?.length || 0}
                      </span>
                      <span>blocks</span>
                    </div>

                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      <Clock className="w-3 h-3" />
                      <span>{formatRelativeTime(wf.updatedAt)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* Table / List View */
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/75 dark:bg-slate-950/50 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4 w-10">
                    <button
                      onClick={() =>
                        selectedWorkflowIds.length === filteredWorkflows.length
                          ? deselectAll()
                          : selectAll()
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
                  <th className="py-3 px-4">Workflow Name</th>
                  <th className="py-3 px-4">Folder</th>
                  <th className="py-3 px-4">Blocks</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Last Modified</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                {filteredWorkflows.map((wf) => {
                  const isSelected = selectedWorkflowIds.includes(wf.id);
                  const isActiveCurrent = wf.id === currentWorkflow.id;
                  const folder = folders.find((f) => f.id === wf.folderId);

                  return (
                    <tr
                      key={wf.id}
                      onClick={() => handleOpenWorkflow(wf)}
                      className={`hover:bg-slate-50 dark:hover:bg-slate-850 cursor-pointer transition ${
                        isActiveCurrent ? 'bg-indigo-50/20 dark:bg-indigo-950/20' : ''
                      }`}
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
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                          <span>{wf.name}</span>
                          {isActiveCurrent && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded bg-indigo-50 dark:bg-indigo-950 text-indigo-600 font-bold uppercase">
                              Active
                            </span>
                          )}
                        </div>
                        {wf.description && (
                          <div className="text-[11px] text-slate-400 truncate max-w-sm">
                            {wf.description}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        {folder ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: folder.color || '#6366f1' }}
                            />
                            {folder.name}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono text-slate-700 dark:text-slate-300">
                        {wf.nodes?.length || 0}
                      </td>

                      <td className="py-3 px-4 text-[11px] font-mono text-slate-500">
                        {wf.metadata?.targetBrowser || 'universal'}
                      </td>

                      <td className="py-3 px-4 text-[11px] text-slate-400">
                        {formatRelativeTime(wf.updatedAt)}
                      </td>

                      <td className="py-3 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => handleOpenWorkflow(wf)}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                            title="Open in Editor"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleDuplicate(wf)}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                            title="Duplicate"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => handleExportSingle(wf)}
                            className="p-1 rounded text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                            title="Export JSON"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              setConfirmDeleteModalOpen(true, { id: wf.id, name: wf.name })
                            }
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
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
