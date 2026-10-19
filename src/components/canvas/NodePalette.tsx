import React, { useState } from 'react';
import * as LucideIcons from 'lucide-react';
import {
  CATEGORY_METADATA,
  NODE_REGISTRY,
  getAllNodeDefinitions,
} from '../../core/workflow/nodeRegistry';
import { NodeCategory, NodeType } from '../../core/workflow/schema';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';

function ResolveIcon({ name, className }: { name: string; className?: string }) {
  const IconComponent = (LucideIcons as Record<string, any>)[name] || LucideIcons.Activity;
  return <IconComponent className={className || 'w-4 h-4'} />;
}

export const NodePalette: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const addNode = useWorkflowStore((s) => s.addNode);
  const { isNodePaletteOpen, setNodePaletteOpen } = useUIStore();

  if (!isNodePaletteOpen) return null;

  const allDefinitions = getAllNodeDefinitions();

  const filteredNodes = allDefinitions.filter((def) => {
    const matchesSearch =
      def.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
      def.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      def.type.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat = selectedCategory === 'all' || def.category === selectedCategory;
    return matchesSearch && matchesCat;
  });

  const handleAdd = (type: NodeType) => {
    addNode(type);
  };

  return (
    <div className="absolute top-4 left-4 z-30 w-80 max-h-[calc(100vh-140px)] flex flex-col bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
      {/* Palette Header */}
      <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div>
          <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
            Block Catalog
          </h3>
          <p className="text-[11px] text-slate-400">Click a block to add it to canvas</p>
        </div>
        <button
          onClick={() => setNodePaletteOpen(false)}
          className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <LucideIcons.X className="w-4 h-4" />
        </button>
      </div>

      {/* Search Input */}
      <div className="p-2.5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
        <div className="relative">
          <LucideIcons.Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search blocks (e.g., Click, Wait, Tab)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-indigo-500"
          />
        </div>

        {/* Category Pills */}
        <div className="flex items-center gap-1 mt-2 overflow-x-auto pb-1 scrollbar-none">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-2 py-0.5 text-[10px] rounded-full whitespace-nowrap transition ${
              selectedCategory === 'all'
                ? 'bg-indigo-600 text-white font-medium'
                : 'bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
            }`}
          >
            All
          </button>
          {Object.entries(CATEGORY_METADATA).map(([catKey, catMeta]) => (
            <button
              key={catKey}
              onClick={() => setSelectedCategory(catKey)}
              className={`px-2 py-0.5 text-[10px] rounded-full whitespace-nowrap transition ${
                selectedCategory === catKey
                  ? 'bg-indigo-600 text-white font-medium'
                  : 'bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
              }`}
            >
              {catMeta.label}
            </button>
          ))}
        </div>
      </div>

      {/* Block List */}
      <div className="p-2 overflow-y-auto space-y-1.5 flex-1 max-h-[380px]">
        {filteredNodes.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            No automation blocks matching &ldquo;{searchTerm}&rdquo;
          </div>
        ) : (
          filteredNodes.map((node) => (
            <button
              key={node.type}
              onClick={() => handleAdd(node.type)}
              className="w-full text-left p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800/80 hover:border-indigo-400 dark:hover:border-indigo-500 bg-white dark:bg-slate-900 hover:shadow-xs transition flex items-start gap-3 group"
            >
              <div
                className={`p-2 rounded-lg shrink-0 ${node.color.bg} ${node.color.accent} group-hover:scale-105 transition-transform`}
              >
                <ResolveIcon name={node.icon} className="w-4 h-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                    {node.label}
                  </h4>
                  <span className="text-[9px] px-1.5 py-0.2 rounded font-mono text-slate-400 bg-slate-100 dark:bg-slate-800">
                    {node.shortLabel}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                  {node.description}
                </p>
              </div>
              <LucideIcons.Plus className="w-4 h-4 text-slate-300 group-hover:text-indigo-600 self-center shrink-0" />
            </button>
          ))
        )}
      </div>
    </div>
  );
};
