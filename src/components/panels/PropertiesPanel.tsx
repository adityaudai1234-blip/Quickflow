import React, { useState } from 'react';
import {
  X,
  Trash2,
  Copy,
  AlertTriangle,
  AlertCircle,
  Sliders,
  RotateCcw,
  Layers,
  Plus,
  Braces,
  Lock,
  Repeat,
  SquareSlash,
  CornerDownRight,
} from 'lucide-react';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { getNodeDefinition, normalizeCategory, CATEGORY_METADATA } from '../../core/workflow/nodeRegistry';
import { NodeType, VariableDefinition, VariableType } from '../../core/workflow/schema';
import { VariablePickerInput } from './VariablePickerInput';
import { ConditionBuilder } from './ConditionBuilder';
import { DataExtractionProperties, isDataExtractionNodeType } from './DataExtractionProperties';
import {
  StructuredDataProperties,
  isStructuredDataNodeType,
} from './StructuredDataProperties';
import {
  PaginationProperties,
  isPaginationNodeType,
} from './PaginationProperties';
import {
  DataTransformationProperties,
  isDataTransformationNodeType,
} from './DataTransformationProperties';
import {
  FileOperationsProperties,
  isFileOperationsNodeType,
} from './FileOperationsProperties';
import {
  FileReadingProperties,
  isFileReadingNodeType,
} from './FileReadingProperties';
import {
  AdvancedFileManagementProperties,
  isAdvancedFileManagementNodeType,
} from './AdvancedFileManagementProperties';

export const PropertiesPanel: React.FC = () => {
  const {
    workflow,
    selectedNodeId,
    selectedNodeIds,
    selectNode,
    updateNodeData,
    updateNodeConfig,
    resetNodeToDefault,
    removeNode,
    duplicateNode,
    setWorkflowVariables,
    validation,
  } = useWorkflowStore();

  const { isPropertiesPanelOpen, setPropertiesPanelOpen } = useUIStore();

  const [newVarName, setNewVarName] = useState('');
  const [newVarType, setNewVarType] = useState<VariableType>('string');
  const [newVarValue, setNewVarValue] = useState('');
  const [newVarSensitive, setNewVarSensitive] = useState(false);

  if (!isPropertiesPanelOpen) {
    return (
      <div className="absolute top-16 right-4 z-20">
        <button
          onClick={() => setPropertiesPanelOpen(true)}
          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition"
          title="Open Properties Panel"
          aria-label="Open Properties Panel"
        >
          <Sliders className="w-4 h-4" />
        </button>
      </div>
    );
  }

  // Handle multi-selection info panel
  if (selectedNodeIds.length > 1) {
    return (
      <aside className="w-84 border-l border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur p-5 flex flex-col justify-between z-20 select-none">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-indigo-500" />
              Multiple Selection
            </h3>
            <button
              onClick={() => setPropertiesPanelOpen(false)}
              aria-label="Close Properties Panel"
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="py-8 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 mb-3">
              <Layers className="w-6 h-6" />
            </div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white mb-1">
              {selectedNodeIds.length} Blocks Selected
            </h4>
            <p className="text-[11px] text-slate-400 max-w-[200px] mx-auto leading-relaxed">
              You can drag to reposition them together, press <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[10px]">Delete</kbd> to remove all, or <kbd className="px-1 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border text-[10px]">Ctrl+C</kbd> to copy.
            </p>
          </div>
        </div>

        <button
          onClick={() => selectNode(null)}
          className="w-full py-2 rounded-xl text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          Clear Selection
        </button>
      </aside>
    );
  }

  const selectedNode = workflow.nodes.find((n) => n.id === selectedNodeId);
  const initialVariables = workflow.variables || [];

  const handleAddWorkflowVariable = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newVarName.trim();
    if (!trimmed) return;
    const nextEntry: VariableDefinition = {
      name: trimmed,
      type: newVarType,
      value: newVarType === 'null' ? null : newVarValue,
      sensitive: newVarSensitive,
    };
    const filtered = initialVariables.filter((v) => v.name !== trimmed);
    setWorkflowVariables([...filtered, nextEntry]);
    setNewVarName('');
    setNewVarValue('');
    setNewVarSensitive(false);
  };

  const handleRemoveWorkflowVariable = (varName: string) => {
    setWorkflowVariables(initialVariables.filter((v) => v.name !== varName));
  };

  if (!selectedNode) {
    return (
      <aside className="w-84 border-l border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur flex flex-col h-[calc(100vh-56px-28px)] z-20 select-none">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-2">
            <Sliders className="w-3.5 h-3.5 text-indigo-500" />
            Workflow &amp; Variables
          </h3>
          <button
            onClick={() => setPropertiesPanelOpen(false)}
            className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Close panel"
            aria-label="Close Properties Panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-5">
          <div className="py-4 text-center border-b border-slate-100 dark:border-slate-800">
            <div className="w-10 h-10 mx-auto rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-2">
              <Sliders className="w-5 h-5" />
            </div>
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              No Block Selected
            </h4>
            <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
              Click any block on the canvas to configure it, or manage initial workflow variables below.
            </p>
          </div>

          {/* Workflow Initial Variables Editor */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Braces className="w-3.5 h-3.5 text-indigo-500" />
                Initial Variables ({initialVariables.length})
              </h4>
            </div>

            {initialVariables.length > 0 && (
              <div className="space-y-1.5">
                {initialVariables.map((v) => (
                  <div
                    key={v.name}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {v.name}
                        </span>
                        <span className="text-[9px] px-1 py-0.2 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono">
                          {v.type}
                        </span>
                        {v.sensitive && (
                          <span title="Sensitive variable masked in logs" className="inline-flex">
                            <Lock className="w-3 h-3 text-amber-500" />
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                        {v.sensitive ? '••••••••' : String(v.value ?? 'null')}
                      </div>
                    </div>
                    <button
                      onClick={() => handleRemoveWorkflowVariable(v.name)}
                      className="p-1 text-slate-400 hover:text-rose-600 transition shrink-0"
                      title="Remove variable"
                      aria-label={`Remove variable ${v.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <form
              onSubmit={handleAddWorkflowVariable}
              className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-2 text-xs"
            >
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Add Initial Variable
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={newVarName}
                  onChange={(e) => setNewVarName(e.target.value)}
                  placeholder="name (e.g. query)"
                  className="px-2 py-1 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <select
                  value={newVarType}
                  onChange={(e) => setNewVarType(e.target.value as VariableType)}
                  className="px-2 py-1 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="string">string</option>
                  <option value="number">number</option>
                  <option value="boolean">boolean</option>
                  <option value="array">array</option>
                  <option value="object">object</option>
                  <option value="null">null</option>
                </select>
              </div>
              {newVarType !== 'null' && (
                <input
                  type="text"
                  value={newVarValue}
                  onChange={(e) => setNewVarValue(e.target.value)}
                  placeholder={newVarType === 'array' ? '["a", "b"]' : 'Initial value'}
                  className="w-full px-2 py-1 text-xs font-mono rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              )}
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                  <input
                    type="checkbox"
                    checked={newVarSensitive}
                    onChange={(e) => setNewVarSensitive(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  Sensitive
                </label>
                <button
                  type="submit"
                  disabled={!newVarName.trim()}
                  className="px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-[11px] font-medium flex items-center gap-1"
                >
                  <Plus className="w-3 h-3" />
                  Add
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Workflow Overview Card */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800">
          <div className="p-3 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200/70 dark:border-slate-800/80 text-[11px] space-y-1.5">
            <div className="flex justify-between text-slate-500">
              <span>Blocks in graph</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {workflow.nodes.length}
              </span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Active connections</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300">
                {workflow.edges.length}
              </span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Target Runtime</span>
              <span className="font-semibold text-slate-700 dark:text-slate-300 uppercase">
                {workflow.metadata.targetBrowser}
              </span>
            </div>
          </div>
        </div>
      </aside>
    );
  }

  const nodeDef = getNodeDefinition(selectedNode.data.nodeType as NodeType);
  const config = selectedNode.data.config || {};
  const category = normalizeCategory(selectedNode.data.category || nodeDef.category);
  const categoryMeta = CATEGORY_METADATA[category];

  const nodeErrors = validation.errors.filter((e) => e.nodeId === selectedNode.id);
  const nodeWarnings = validation.warnings.filter((w) => w.nodeId === selectedNode.id);

  return (
    <aside className="w-84 border-l border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur flex flex-col h-[calc(100vh-56px-28px)] z-20 select-none">
      {/* Panel Header */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${nodeDef.color.bg} ${nodeDef.color.accent}`}>
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
                {nodeDef.label}
              </h3>
              <span className={`text-[9px] px-1.5 py-0.2 rounded font-semibold ${categoryMeta.badge}`}>
                {categoryMeta.label}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 font-mono">ID: {selectedNode.id}</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => resetNodeToDefault(selectedNode.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Reset configuration to defaults"
            aria-label="Reset configuration to defaults"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => duplicateNode(selectedNode.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Duplicate Block (Ctrl+C / Ctrl+V)"
            aria-label="Duplicate block"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => removeNode(selectedNode.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
            title="Delete Block (Delete / Backspace)"
            aria-label="Delete block"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => {
              selectNode(null);
              setPropertiesPanelOpen(false);
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="Close Panel"
            aria-label="Close Properties Panel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Validation notice banner */}
      {(nodeErrors.length > 0 || nodeWarnings.length > 0) && (
        <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-amber-50/50 dark:bg-amber-950/20 space-y-1">
          {nodeErrors.map((err, i) => (
            <div key={`err-${i}`} className="flex items-center gap-1.5 text-[10px] text-rose-600 dark:text-rose-400">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span>{err.message}</span>
            </div>
          ))}
          {nodeWarnings.map((warn, i) => (
            <div key={`warn-${i}`} className="flex items-center gap-1.5 text-[10px] text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>{warn.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Scrollable Content Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Basic Information */}
        <div className="space-y-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Block Name / Label
            </label>
            <input
              type="text"
              value={selectedNode.data.label || ''}
              onChange={(e) => updateNodeData(selectedNode.id, { label: e.target.value })}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              placeholder={nodeDef.label}
            />
          </div>

          <div>
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Description / Notes
            </label>
            <input
              type="text"
              value={selectedNode.data.description || ''}
              onChange={(e) => updateNodeData(selectedNode.id, { description: e.target.value })}
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              placeholder="Brief note describing purpose of this step"
            />
          </div>
        </div>

        <div className="h-px bg-slate-100 dark:bg-slate-800" />

        {/* Node Type Specific Configuration Fields */}
        <div className="space-y-3.5">
          <div className="flex items-center justify-between">
            <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {nodeDef.label} Parameters
            </h4>
            <span className="text-[10px] text-indigo-500 font-mono">Real-time update</span>
          </div>

          {/* Trigger Node */}
          {selectedNode.data.nodeType === 'trigger' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Trigger Mechanism
                </label>
                <select
                  value={(config.triggerType as string) || 'manual'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { triggerType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="manual">Manual Click (Extension Action)</option>
                  <option value="page_load">On Target Web Page Load</option>
                  <option value="shortcut">Keyboard Shortcut Key</option>
                  <option value="interval">Periodic Scheduled Interval</option>
                </select>
              </div>
              {config.triggerType === 'page_load' && (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    URL Pattern Match
                  </label>
                  <input
                    type="text"
                    value={(config.urlMatchPattern as string) || ''}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { urlMatchPattern: e.target.value })}
                    placeholder="https://example.com/*"
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
              {config.triggerType === 'shortcut' && (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Shortcut Key Combination
                  </label>
                  <input
                    type="text"
                    value={(config.shortcutKey as string) || 'Ctrl+Shift+U'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { shortcutKey: e.target.value })}
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
              {config.triggerType === 'interval' && (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Interval Frequency (minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    value={(config.intervalMinutes as number) || 10}
                    onChange={(e) =>
                      updateNodeConfig(selectedNode.id, {
                        intervalMinutes: Math.max(1, parseInt(e.target.value, 10) || 1),
                      })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
            </div>
          )}

          {/* New Tab Node */}
          {selectedNode.data.nodeType === 'new_tab' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Destination Mode
                </label>
                <select
                  value={(config.destinationMode as string) || (config.inBackground ? 'background' : 'foreground')}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, {
                      destinationMode: e.target.value,
                      active: e.target.value === 'foreground',
                      inBackground: e.target.value === 'background',
                    })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="foreground">Foreground Tab (Active Focus)</option>
                  <option value="background">Background Tab (Silent Open)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Initial URL (optional, supports {'{{var}}'})
                </label>
                <VariablePickerInput
                  value={(config.url as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { url: val })}
                  workflow={workflow}
                  placeholder="https://example.com or https://.../{{path}}"
                  className="font-mono"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="tab-active"
                  checked={config.active !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { active: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-0"
                />
                <label htmlFor="tab-active" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Switch to newly opened tab immediately
                </label>
              </div>
            </div>
          )}

          {/* Navigate Node */}
          {selectedNode.data.nodeType === 'navigate' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target URL (supports {'{{var}}'}) <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.url as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { url: val })}
                  workflow={workflow}
                  placeholder="https://example.com/search?q={{searchQuery}}"
                  className="font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target Tab Selection
                </label>
                <select
                  value={(config.targetTab as string) || 'current'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { targetTab: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="current">Current Active Tab</option>
                  <option value="new">Create &amp; Navigate New Tab</option>
                </select>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="nav-wait"
                  checked={config.waitForLoad !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { waitForLoad: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-0"
                />
                <label htmlFor="nav-wait" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Wait for DOM completion before continuing
                </label>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Page Load Timeout (ms)
                </label>
                <input
                  type="number"
                  min="500"
                  step="500"
                  max="120000"
                  value={(config.timeoutMs as number) || 15000}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, {
                      timeoutMs: Math.max(500, parseInt(e.target.value, 10) || 500),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* Wait Node */}
          {selectedNode.data.nodeType === 'wait' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Wait Strategy
                </label>
                <select
                  value={(config.waitType as string) || 'fixed'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { waitType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="fixed">Fixed Duration</option>
                  <option value="random">Random Delay with Jitter</option>
                  <option value="element_visible">Wait for Element Presence</option>
                </select>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Duration
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={config.unit === 's' ? 300 : 300000}
                    value={
                      config.duration !== undefined
                        ? (config.duration as number)
                        : (config.durationMs as number) || 1000
                    }
                    onChange={(e) => {
                      const val = Math.max(0, parseInt(e.target.value, 10) || 0);
                      const unit = (config.unit as string) || 'ms';
                      const ms = unit === 's' ? val * 1000 : val;
                      updateNodeConfig(selectedNode.id, { duration: val, durationMs: ms, unit });
                    }}
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Unit
                  </label>
                  <select
                    value={(config.unit as string) || 'ms'}
                    onChange={(e) => {
                      const newUnit = e.target.value as 'ms' | 's';
                      const currentVal =
                        config.duration !== undefined
                          ? (config.duration as number)
                          : ((config.durationMs as number) || 1000);
                      const ms = newUnit === 's' ? currentVal * 1000 : currentVal;
                      updateNodeConfig(selectedNode.id, { unit: newUnit, durationMs: ms });
                    }}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="ms">ms</option>
                    <option value="s">sec</option>
                  </select>
                </div>
              </div>

              {config.waitType === 'element_visible' && (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Wait for Selector <span className="text-rose-500">*</span>
                  </label>
                  <VariablePickerInput
                    value={(config.selector as string) || ''}
                    onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                    workflow={workflow}
                    placeholder="#main-content"
                    className="font-mono"
                  />
                </div>
              )}
            </div>
          )}

          {/* Click Element Node */}
          {selectedNode.data.nodeType === 'click_element' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target Selector <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.selector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                  workflow={workflow}
                  placeholder="button.submit-button"
                  className="font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Locator Strategy
                  </label>
                  <select
                    value={(config.selectorType as string) || 'css'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { selectorType: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="css">CSS Selector</option>
                    <option value="xpath">XPath Expression</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Click Type
                  </label>
                  <select
                    value={(config.clickType as string) || 'single'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { clickType: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="single">Single Click</option>
                    <option value="double">Double Click</option>
                    <option value="right">Right Click</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="click-wait"
                  checked={config.waitForElement !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { waitForElement: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-0"
                />
                <label htmlFor="click-wait" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Wait for element to appear before clicking
                </label>
              </div>
            </div>
          )}

          {/* Type Text Node */}
          {selectedNode.data.nodeType === 'type_text' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target Selector <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.selector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                  workflow={workflow}
                  placeholder="input#search-box"
                  className="font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Text to Type (supports {'{{var}}'})
                </label>
                <VariablePickerInput
                  value={(config.text as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { text: val })}
                  workflow={workflow}
                  multiline
                  rows={2}
                  placeholder="Hello {{username}}"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="type-clear"
                  checked={config.clearExisting !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { clearExisting: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-0"
                />
                <label htmlFor="type-clear" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Clear existing input text before typing
                </label>
              </div>
            </div>
          )}

          {/* Get Text Node */}
          {selectedNode.data.nodeType === 'get_text' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Source Element Selector <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.selector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                  workflow={workflow}
                  placeholder=".product-price, h1"
                  className="font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Store in Variable <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="extractedText"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Locator Strategy
                  </label>
                  <select
                    value={(config.selectorType as string) || 'css'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { selectorType: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="css">CSS</option>
                    <option value="xpath">XPath</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Property
                  </label>
                  <input
                    type="text"
                    value={(config.extractAttribute as string) || 'innerText'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { extractAttribute: e.target.value })}
                    className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="trim-ws"
                  checked={config.trimWhitespace !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { trimWhitespace: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-0"
                />
                <label htmlFor="trim-ws" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Trim whitespace
                </label>
              </div>
            </div>
          )}

          {/* Get Attribute Node */}
          {selectedNode.data.nodeType === 'get_attribute' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target Element Selector <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.selector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                  workflow={workflow}
                  placeholder="a.primary-link, img.hero"
                  className="font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Attribute Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.attributeName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { attributeName: e.target.value })}
                  placeholder="href, src, title, data-id"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {['href', 'src', 'value', 'title', 'alt'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateNodeConfig(selectedNode.id, { attributeName: preset })}
                      className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 text-slate-600 dark:text-slate-300"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Store in Variable <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="linkHref"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* Get Input Value Node */}
          {selectedNode.data.nodeType === 'get_input_value' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Input / Select Selector <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.selector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                  workflow={workflow}
                  placeholder="input[name='email']"
                  className="font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Store in Variable <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="inputValue"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200/60 dark:border-amber-900/50 text-[10px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Password input fields are automatically blocked for user privacy.</span>
              </div>
            </div>
          )}

          {/* Get Element Count Node */}
          {selectedNode.data.nodeType === 'get_element_count' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Elements Selector <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.selector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                  workflow={workflow}
                  placeholder=".product-card, ul > li"
                  className="font-mono"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Store Count Variable (number) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="resultCount"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* Phase 11 Data Extraction Nodes */}
          {isDataExtractionNodeType(selectedNode.data.nodeType) && (
            <DataExtractionProperties
              selectedNode={selectedNode}
              workflow={workflow}
              updateNodeConfig={updateNodeConfig}
            />
          )}

          {/* Phase 12 Structured Data Nodes */}
          {isStructuredDataNodeType(selectedNode.data.nodeType) && (
            <StructuredDataProperties
              selectedNode={selectedNode}
              workflow={workflow}
              updateNodeConfig={updateNodeConfig}
            />
          )}

          {/* Phase 13 Pagination & Multi-Page Extraction Nodes */}
          {isPaginationNodeType(selectedNode.data.nodeType) && (
            <PaginationProperties
              selectedNode={selectedNode}
              workflow={workflow}
              updateNodeConfig={updateNodeConfig}
            />
          )}

          {/* Phase 14 Data Transformation & Export Nodes */}
          {isDataTransformationNodeType(selectedNode.data.nodeType) && (
            <DataTransformationProperties
              selectedNode={selectedNode}
              workflow={workflow}
              updateNodeConfig={updateNodeConfig}
            />
          )}

          {/* Phase 15 File Operations Nodes */}
          {isFileOperationsNodeType(selectedNode.data.nodeType) && (
            <FileOperationsProperties
              selectedNode={selectedNode}
              workflow={workflow}
              updateNodeConfig={updateNodeConfig}
            />
          )}

          {/* Phase 16 File Reading & Processing Nodes */}
          {isFileReadingNodeType(selectedNode.data.nodeType) && (
            <FileReadingProperties
              selectedNode={selectedNode}
              workflow={workflow}
              updateNodeConfig={updateNodeConfig}
            />
          )}

          {/* Phase 17 Advanced File Management Nodes */}
          {isAdvancedFileManagementNodeType(selectedNode.data.nodeType) && (
            <AdvancedFileManagementProperties
              selectedNode={selectedNode}
              workflow={workflow}
              updateNodeConfig={updateNodeConfig}
            />
          )}

          {/* Set Variable Node */}
          {selectedNode.data.nodeType === 'set_variable' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Variable Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="counter or searchQuery"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Target Type
                  </label>
                  <select
                    value={(config.variableType as string) || 'string'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { variableType: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="string">string</option>
                    <option value="number">number</option>
                    <option value="boolean">boolean</option>
                    <option value="array">array (JSON)</option>
                    <option value="object">object (JSON)</option>
                    <option value="null">null</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Value Source
                  </label>
                  <select
                    value={(config.valueSource as string) || 'literal'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { valueSource: e.target.value })}
                    className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="literal">Literal / Template</option>
                    <option value="variable">Copy Variable</option>
                    <option value="expression">Safe Expression</option>
                    <option value="action_result">Last Action Output</option>
                  </select>
                </div>
              </div>

              {config.variableType !== 'null' && config.valueSource !== 'action_result' && (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    {config.valueSource === 'expression'
                      ? 'Expression (e.g. counter + 1)'
                      : config.valueSource === 'variable'
                      ? 'Source Variable Path'
                      : 'Value / Template'}
                  </label>
                  <VariablePickerInput
                    value={(config.value as string) || ''}
                    onChange={(val) => updateNodeConfig(selectedNode.id, { value: val })}
                    workflow={workflow}
                    wrapWithBraces={config.valueSource === 'literal' || !config.valueSource}
                    multiline={config.variableType === 'array' || config.variableType === 'object'}
                    rows={2}
                    placeholder={
                      config.valueSource === 'expression'
                        ? 'counter + 1'
                        : config.variableType === 'array'
                        ? '["item1", "item2"]'
                        : 'Value or {{variable}}'
                    }
                    className="font-mono"
                  />
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="sv-sensitive"
                  checked={Boolean(config.sensitive)}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { sensitive: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-0"
                />
                <label htmlFor="sv-sensitive" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Sensitive value (mask in logs &amp; inspector)
                </label>
              </div>
            </div>
          )}

          {/* Condition Node */}
          {selectedNode.data.nodeType === 'condition' && (
            <ConditionBuilder
              config={config}
              workflow={workflow}
              onChange={(patch) => updateNodeConfig(selectedNode.id, patch)}
            />
          )}

          {/* Loop Node */}
          {selectedNode.data.nodeType === 'loop' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Loop Mode
                </label>
                <select
                  value={(config.loopType as string) || 'count'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { loopType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="count">Repeat Count (Fixed / Variable)</option>
                  <option value="for_each">For Each Array Item</option>
                  <option value="elements">For Each Matching DOM Element</option>
                  <option value="while">While Condition is True</option>
                </select>
              </div>

              {config.loopType === 'elements' ? (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Elements Selector <span className="text-rose-500">*</span>
                  </label>
                  <VariablePickerInput
                    value={(config.elementsSelector as string) || ''}
                    onChange={(val) => updateNodeConfig(selectedNode.id, { elementsSelector: val })}
                    workflow={workflow}
                    placeholder="table tr, .product-card"
                    className="font-mono"
                  />
                </div>
              ) : config.loopType === 'for_each' ? (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Array Variable Name <span className="text-rose-500">*</span>
                  </label>
                  <VariablePickerInput
                    value={(config.arrayVariableName as string) || ''}
                    onChange={(val) => updateNodeConfig(selectedNode.id, { arrayVariableName: val })}
                    workflow={workflow}
                    wrapWithBraces={false}
                    placeholder="searchTerms"
                    className="font-mono"
                  />
                </div>
              ) : config.loopType === 'while' ? (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    While Condition Expression <span className="text-rose-500">*</span>
                  </label>
                  <VariablePickerInput
                    value={(config.whileCondition as string) || ''}
                    onChange={(val) => updateNodeConfig(selectedNode.id, { whileCondition: val })}
                    workflow={workflow}
                    wrapWithBraces={false}
                    placeholder="counter < 5"
                    className="font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Repeat Count (number or {'{{var}}'})
                  </label>
                  <VariablePickerInput
                    value={String(config.count ?? 3)}
                    onChange={(val) => {
                      const trimmed = val.trim();
                      const asNum = Number(trimmed);
                      updateNodeConfig(selectedNode.id, {
                        count: trimmed !== '' && !Number.isNaN(asNum) && !trimmed.includes('{') ? asNum : val,
                      });
                    }}
                    workflow={workflow}
                    placeholder="3 or {{maxRetries}}"
                    className="font-mono"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Item Variable
                  </label>
                  <input
                    type="text"
                    value={(config.itemVariableName as string) || 'item'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { itemVariableName: e.target.value })}
                    placeholder="item"
                    className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Index Variable
                  </label>
                  <input
                    type="text"
                    value={(config.indexVariableName as string) || 'index'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { indexVariableName: e.target.value })}
                    placeholder="index"
                    className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Safety Max Iterations
                </label>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={(config.maxIterations as number) || 50}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, {
                      maxIterations: Math.max(1, parseInt(e.target.value, 10) || 50),
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="p-2 rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200/60 dark:border-purple-900/50 text-[10px] text-purple-700 dark:text-purple-300 flex items-center gap-1.5">
                <Repeat className="w-3.5 h-3.5 shrink-0" />
                <span>Connect Bottom handle (Body) for loop actions and Right handle (Done) to continue after loop.</span>
              </div>
            </div>
          )}

          {/* Break Node */}
          {selectedNode.data.nodeType === 'break' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Break Reason (optional)
                </label>
                <input
                  type="text"
                  value={(config.reason as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { reason: e.target.value })}
                  placeholder="Found target match"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-900/50 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-2">
                <SquareSlash className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Exits the enclosing Loop immediately and resumes at its Done connection.</span>
              </div>
            </div>
          )}

          {/* Continue Node */}
          {selectedNode.data.nodeType === 'continue' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Skip Reason (optional)
                </label>
                <input
                  type="text"
                  value={(config.reason as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { reason: e.target.value })}
                  placeholder="Skip current item"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
              <div className="p-2.5 rounded-lg bg-purple-50 dark:bg-purple-950/30 border border-purple-200/60 dark:border-purple-900/50 text-[11px] text-purple-700 dark:text-purple-300 flex items-start gap-2">
                <CornerDownRight className="w-4 h-4 shrink-0 mt-0.5" />
                <span>Skips remaining blocks in the current iteration and jumps to the next Loop iteration.</span>
              </div>
            </div>
          )}

          {/* End Node */}
          {selectedNode.data.nodeType === 'end' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Completion Label
                </label>
                <input
                  type="text"
                  value={(config.completionLabel as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { completionLabel: e.target.value })}
                  placeholder="Success / Finish"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Final Status Code
                </label>
                <select
                  value={(config.status as string) || 'success'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { status: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="success">Success (Completed)</option>
                  <option value="warning">Warning (Completed with alerts)</option>
                  <option value="error">Error (Halt execution)</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Completion Message (supports {'{{var}}'})
                </label>
                <VariablePickerInput
                  value={(config.completionMessage as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { completionMessage: val })}
                  workflow={workflow}
                  placeholder="Finished processing {{item}}"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="close-tab"
                  checked={Boolean(config.closeTab)}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { closeTab: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-0"
                />
                <label htmlFor="close-tab" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Close active tab upon workflow completion
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex items-center justify-between">
        <button
          onClick={() => resetNodeToDefault(selectedNode.id)}
          className="px-2.5 py-1 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition flex items-center gap-1.5"
        >
          <RotateCcw className="w-3 h-3" />
          Reset Defaults
        </button>
        <button
          onClick={() => removeNode(selectedNode.id)}
          className="px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition flex items-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Delete Block
        </button>
      </div>
    </aside>
  );
};
