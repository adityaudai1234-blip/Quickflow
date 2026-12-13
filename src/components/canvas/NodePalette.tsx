import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as LucideIcons from 'lucide-react';
import { useReactFlow } from '@xyflow/react';
import {
  CATEGORY_METADATA,
  getAllNodeDefinitions,
  normalizeCategory,
} from '../../core/workflow/nodeRegistry';
import { NodeType } from '../../core/workflow/schema';
import { usePreferencesStore } from '../../state/preferencesStore';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';

function ResolveIcon({ name, className }: { name: string; className?: string }) {
  const IconComponent = (LucideIcons as Record<string, any>)[name] || LucideIcons.Activity;
  return <IconComponent className={className || 'w-4 h-4'} />;
}

type PaletteFilter =
  | 'all'
  | 'triggers'
  | 'browser'
  | 'navigation'
  | 'interaction'
  | 'extraction'
  | 'structured_data'
  | 'pagination'
  | 'data_transformation'
  | 'file_operations'
  | 'file_reading'
  | 'advanced_file_management'
  | 'variables'
  | 'logic'
  | 'loops'
  | 'utilities';

const PALETTE_FILTERS: Array<{ id: PaletteFilter; label: string; types?: NodeType[] }> = [
  { id: 'all', label: 'All' },
  { id: 'triggers', label: 'Triggers', types: ['trigger'] },
  { id: 'browser', label: 'Browser', types: ['new_tab'] },
  { id: 'navigation', label: 'Navigation', types: ['navigate'] },
  { id: 'interaction', label: 'Interaction', types: ['click_element', 'type_text'] },
  {
    id: 'extraction',
    label: 'Data Extraction',
    types: [
      'extract_text',
      'extract_multiple',
      'extract_link',
      'extract_image_url',
      'extract_attribute',
      'extract_element_info',
      'get_text',
      'get_attribute',
      'get_input_value',
      'get_element_count',
    ],
  },
  {
    id: 'structured_data',
    label: 'Structured Data',
    types: [
      'extract_html_table',
      'extract_table_rows',
      'extract_table_columns',
      'extract_json_ld',
      'extract_microdata',
      'extract_open_graph',
      'extract_meta_tags',
      'extract_repeating_records',
      'build_structured_object',
    ],
  },
  {
    id: 'pagination',
    label: 'Pagination',
    types: [
      'pagination_loop',
      'click_next_page',
      'navigate_next_page',
      'wait_for_page_change',
      'detect_pagination',
      'extract_across_pages',
      'combine_extracted_results',
      'remove_duplicate_records',
    ],
  },
  {
    id: 'data_transformation',
    label: 'Data Transformation',
    types: [
      'clean_text',
      'remove_empty_values',
      'remove_empty_records',
      'normalize_data',
      'remove_duplicate_records',
      'filter_records',
      'sort_records',
      'select_fields',
      'rename_fields',
      'merge_objects',
      'split_data',
      'group_records',
      'aggregate_data',
      'format_numbers',
      'format_dates',
      'replace_text',
      'extract_text_patterns',
      'convert_data_types',
      'map_columns',
      'generate_csv',
      'generate_json',
      'generate_text_file',
    ],
  },
  {
    id: 'file_operations',
    label: 'File Operations',
    types: [
      'download_file',
      'download_generated_file',
      'download_multiple_files',
      'wait_for_download',
      'cancel_download',
      'get_download_info',
      'list_recent_downloads',
      'delete_download_history',
      'on_download_started',
      'on_download_completed',
      'on_download_failed',
    ],
  },
  {
    id: 'file_reading',
    label: 'File Reading',
    types: [
      'select_file',
      'read_text_file',
      'read_csv_file',
      'read_json_file',
      'parse_csv_content',
      'parse_json_content',
      'get_file_metadata',
      'validate_file',
      'read_downloaded_file',
    ],
  },
  {
    id: 'advanced_file_management',
    label: 'File Management',
    types: [
      'rename_download',
      'generate_filename',
      'resolve_filename_conflict',
      'organize_download_records',
      'search_downloads',
      'delete_download_history_entry',
      'remove_downloaded_file',
      'clean_download_history',
      'get_download_statistics',
      'batch_manage_downloads',
    ],
  },
  { id: 'variables', label: 'Variables', types: ['set_variable'] },
  { id: 'logic', label: 'Logic', types: ['condition'] },
  { id: 'loops', label: 'Loops', types: ['loop', 'break', 'continue'] },
  { id: 'utilities', label: 'Utilities', types: ['wait', 'end'] },
];

export const NodePalette: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PaletteFilter>('all');
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const addNode = useWorkflowStore((s) => s.addNode);
  const addNodeRelativeToSelected = useWorkflowStore((s) => s.addNodeRelativeToSelected);
  const selectedNodeId = useWorkflowStore((s) => s.selectedNodeId);

  const { isNodePaletteOpen, setNodePaletteOpen } = useUIStore();
  const {
    preferences,
    toggleFavoriteNode,
  } = usePreferencesStore();
  const reactFlowInstance = useReactFlow();
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isNodePaletteOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 20);
      setHighlightedIndex(0);
    }
  }, [isNodePaletteOpen]);

  const allDefinitions = useMemo(() => getAllNodeDefinitions(), []);

  const filteredNodes = useMemo(() => {
    const activeFilter = PALETTE_FILTERS.find((f) => f.id === selectedCategory);
    const q = searchTerm.trim().toLowerCase();
    return allDefinitions.filter((def) => {
      const matchesCat =
        !activeFilter?.types || activeFilter.types.includes(def.type);
      const matchesSearch =
        !q ||
        def.label.toLowerCase().includes(q) ||
        def.description.toLowerCase().includes(q) ||
        def.type.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [allDefinitions, selectedCategory, searchTerm]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [searchTerm, selectedCategory]);

  if (!isNodePaletteOpen) return null;

  const favoriteDefs = preferences.palette.favoriteNodeTypes
    .map((t) => allDefinitions.find((d) => d.type === t))
    .filter((d): d is NonNullable<typeof d> => Boolean(d));

  const recentDefs = preferences.palette.recentNodeTypes
    .map((t) => allDefinitions.find((d) => d.type === t))
    .filter((d): d is NonNullable<typeof d> => Boolean(d))
    .slice(0, 4);

  const handleAddAtCenter = (type: NodeType) => {
    const windowCenterX = window.innerWidth / 2;
    const windowCenterY = window.innerHeight / 2;
    const flowPosition = reactFlowInstance.screenToFlowPosition({
      x: windowCenterX - 120 + (Math.random() * 40 - 20),
      y: windowCenterY - 60 + (Math.random() * 40 - 20),
    });
    addNode(type, flowPosition);
  };

  const handleInsertConnected = (e: React.MouseEvent, type: NodeType) => {
    e.stopPropagation();
    addNodeRelativeToSelected(type);
  };

  const onDragStart = (event: React.DragEvent, type: NodeType) => {
    event.dataTransfer.setData('application/quickflow-node-type', type);
    event.dataTransfer.effectAllowed = 'move';
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((i) => Math.min(i + 1, Math.max(0, filteredNodes.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && filteredNodes[highlightedIndex]) {
      e.preventDefault();
      const target = filteredNodes[highlightedIndex];
      if (selectedNodeId) {
        addNodeRelativeToSelected(target.type);
      } else {
        handleAddAtCenter(target.type);
      }
    } else if (e.key === 'Escape') {
      setNodePaletteOpen(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="Action Block Palette"
      className="absolute top-4 left-4 z-30 w-88 max-h-[calc(100vh-140px)] flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Header */}
      <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
            <LucideIcons.Layers className="w-3.5 h-3.5 text-indigo-500" />
            Action Palette
          </h3>
          <p className="text-[11px] text-slate-400">
            {selectedNodeId ? 'Click, drag, or Insert Next after selected' : 'Click or drag blocks onto the canvas'}
          </p>
        </div>
        <button
          type="button"
          aria-label="Close action palette"
          onClick={() => setNodePaletteOpen(false)}
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <LucideIcons.X className="w-4 h-4" />
        </button>
      </div>

      {/* Search & Category Filters */}
      <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-2">
        <div className="relative">
          <LucideIcons.Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Search blocks (Up/Down + Enter)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <LucideIcons.X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
          {PALETTE_FILTERS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-2 py-0.5 text-[10px] rounded-md whitespace-nowrap font-medium transition ${
                selectedCategory === cat.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Sections (Favorites & Recently Used when unfiltered) */}
      {!searchTerm.trim() && selectedCategory === 'all' && (favoriteDefs.length > 0 || recentDefs.length > 0) && (
        <div className="px-2.5 py-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/20 space-y-2">
          {favoriteDefs.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                <LucideIcons.Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                <span>Favorites</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {favoriteDefs.map((def) => (
                  <button
                    key={`fav-node-${def.type}`}
                    type="button"
                    onClick={() =>
                      selectedNodeId
                        ? addNodeRelativeToSelected(def.type)
                        : handleAddAtCenter(def.type)
                    }
                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 text-[10px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1"
                  >
                    <ResolveIcon name={def.icon} className="w-3 h-3 text-indigo-500" />
                    <span>{def.label}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {recentDefs.length > 0 && (
            <div>
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1 flex items-center gap-1">
                <LucideIcons.Clock className="w-3 h-3 text-slate-400" />
                <span>Recently Used</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {recentDefs.map((def) => (
                  <button
                    key={`rec-node-${def.type}`}
                    type="button"
                    onClick={() =>
                      selectedNodeId
                        ? addNodeRelativeToSelected(def.type)
                        : handleAddAtCenter(def.type)
                    }
                    className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-400 text-[10px] font-medium text-slate-600 dark:text-slate-300"
                  >
                    {def.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Block List */}
      <div className="p-2 overflow-y-auto space-y-1.5 flex-1 max-h-[370px]">
        {filteredNodes.length === 0 ? (
          <div className="py-8 px-4 text-center">
            <LucideIcons.SearchX className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">No actions found</p>
            <p className="text-[11px] text-slate-400 mt-0.5">
              No blocks matching &ldquo;{searchTerm}&rdquo;
            </p>
          </div>
        ) : (
          filteredNodes.map((node, index) => {
            const cat = normalizeCategory(node.category);
            const catMeta = CATEGORY_METADATA[cat];
            const isFav = preferences.palette.favoriteNodeTypes.includes(node.type);
            const isHighlighted = index === highlightedIndex;

            return (
              <div
                key={node.type}
                draggable
                onDragStart={(e) => onDragStart(e, node.type)}
                onClick={() => handleAddAtCenter(node.type)}
                className={`w-full text-left p-2.5 rounded-xl border transition cursor-grab active:cursor-grabbing flex items-start gap-2.5 group ${
                  isHighlighted
                    ? 'border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30'
                    : 'border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 bg-white dark:bg-slate-900'
                }`}
              >
                <div
                  className={`p-2 rounded-lg shrink-0 ${node.color.bg} ${node.color.accent}`}
                >
                  <ResolveIcon name={node.icon} className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {node.label}
                    </h4>
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-mono text-slate-400 bg-slate-100 dark:bg-slate-800 shrink-0">
                      {catMeta.label}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                    {node.description}
                  </p>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={isFav ? `Unfavorite ${node.label}` : `Favorite ${node.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleFavoriteNode(node.type);
                    }}
                    className="p-0.5 text-slate-300 hover:text-amber-500"
                  >
                    <LucideIcons.Star
                      className={`w-3.5 h-3.5 ${isFav ? 'text-amber-500 fill-amber-500' : ''}`}
                    />
                  </button>
                  {selectedNodeId && node.type !== 'trigger' && (
                    <button
                      type="button"
                      onClick={(e) => handleInsertConnected(e, node.type)}
                      title="Insert & Connect after selected node"
                      className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950 text-[9px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-600 hover:text-white transition"
                    >
                      +Next
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer hint */}
      <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 text-[10px] text-slate-400 flex items-center justify-between px-3">
        <span>Drag or click to add</span>
        <span className="font-mono">↑ ↓ Enter</span>
      </div>
    </div>
  );
};
