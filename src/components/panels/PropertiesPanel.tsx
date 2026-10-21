import React from 'react';
import {
  X,
  Trash2,
  Copy,
  AlertTriangle,
  AlertCircle,
  Sliders,
  RotateCcw,
  ExternalLink,
  Layers,
  Sparkles,
} from 'lucide-react';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { getNodeDefinition, normalizeCategory, CATEGORY_METADATA } from '../../core/workflow/nodeRegistry';
import { NodeType } from '../../core/workflow/schema';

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
    validation,
  } = useWorkflowStore();

  const { isPropertiesPanelOpen, setPropertiesPanelOpen } = useUIStore();

  if (!isPropertiesPanelOpen) {
    return (
      <div className="absolute top-16 right-4 z-20">
        <button
          onClick={() => setPropertiesPanelOpen(true)}
          className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-md text-slate-600 dark:text-slate-300 hover:text-indigo-600 transition"
          title="Open Properties Panel"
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

  if (!selectedNode) {
    return (
      <aside className="w-84 border-l border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur p-5 flex flex-col justify-between z-20 select-none">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-indigo-500" />
              Block Properties
            </h3>
            <button
              onClick={() => setPropertiesPanelOpen(false)}
              className="p-1 rounded-md text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              title="Close panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="py-12 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 mb-3">
              <Sliders className="w-6 h-6" />
            </div>
            <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              No Block Selected
            </h4>
            <p className="text-[11px] text-slate-400 max-w-[210px] mx-auto leading-relaxed">
              Click any block on the canvas to configure parameters, locator selectors, branch conditions, or delays.
            </p>
          </div>
        </div>

        {/* Workflow Overview Card */}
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
      </aside>
    );
  }

  const nodeDef = getNodeDefinition(selectedNode.data.nodeType as NodeType);
  const config = selectedNode.data.config || {};
  const category = normalizeCategory(selectedNode.data.category || nodeDef.category);
  const categoryMeta = CATEGORY_METADATA[category];

  // Specific validation errors for this selected node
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
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => duplicateNode(selectedNode.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Duplicate Block (Ctrl+C / Ctrl+V)"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => removeNode(selectedNode.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
            title="Delete Block (Delete / Backspace)"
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
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Field-level validation notice banner */}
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
        {/* Basic Information: Name, Label, Description */}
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

          {/* 1. Trigger Node */}
          {selectedNode.data.nodeType === 'trigger' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Trigger Mechanism
                </label>
                <select
                  value={(config.triggerType as string) || 'manual'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { triggerType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500"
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
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">Wildcard * supported</span>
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
                    placeholder="Ctrl+Shift+U"
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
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
                      updateNodeConfig(selectedNode.id, { intervalMinutes: Math.max(1, parseInt(e.target.value, 10) || 1) })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              )}
            </div>
          )}

          {/* 2. New Tab Node */}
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
                  Initial URL destination (optional)
                </label>
                <input
                  type="url"
                  value={(config.url as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { url: e.target.value })}
                  placeholder="https://example.com"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-indigo-500"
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

          {/* 3. Navigate Node */}
          {selectedNode.data.nodeType === 'navigate' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target URL <span className="text-rose-500">*</span>
                </label>
                <input
                  type="url"
                  value={(config.url as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { url: e.target.value })}
                  placeholder="https://example.com/section"
                  className={`w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border bg-white dark:bg-slate-950 focus:outline-none focus:ring-1 ${
                    !config.url
                      ? 'border-rose-400 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500'
                  }`}
                />
                {!config.url ? (
                  <span className="text-[10px] text-rose-500 mt-1 block">URL is required</span>
                ) : !/^https?:\/\//i.test((config.url as string) || '') && !(config.url as string).startsWith('/') ? (
                  <span className="text-[10px] text-amber-500 mt-1 block">
                    URL should include protocol (https://)
                  </span>
                ) : null}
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
                    updateNodeConfig(selectedNode.id, { timeoutMs: Math.max(500, parseInt(e.target.value, 10) || 500) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* 4. Wait / Delay Node */}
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
                    Wait for CSS Selector <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={(config.selector as string) || ''}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { selector: e.target.value })}
                    placeholder="#main-content or .loaded-state"
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
            </div>
          )}

          {/* 5. Click Element Node */}
          {selectedNode.data.nodeType === 'click_element' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target Selector <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.selector as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { selector: e.target.value })}
                  placeholder="button.submit-button"
                  className={`w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border bg-white dark:bg-slate-950 ${
                    !config.selector
                      ? 'border-rose-400 focus:ring-rose-500'
                      : 'border-slate-200 dark:border-slate-700 focus:ring-indigo-500'
                  }`}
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

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Optional Timeout (ms)
                </label>
                <input
                  type="number"
                  step="500"
                  value={(config.timeoutMs as number) || 5000}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { timeoutMs: parseInt(e.target.value, 10) || 5000 })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* 6. Type Text Node */}
          {selectedNode.data.nodeType === 'type_text' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Target Selector <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.selector as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { selector: e.target.value })}
                  placeholder="input#search-box"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Text to Type
                </label>
                <textarea
                  rows={2}
                  value={(config.text as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { text: e.target.value })}
                  placeholder="Text to type or $variable"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 resize-none"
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

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Typing Delay per Keystroke (ms)
                </label>
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={(config.typingDelayMs as number) || 40}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { typingDelayMs: parseInt(e.target.value, 10) || 0 })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* 7. Get Text Node */}
          {selectedNode.data.nodeType === 'get_text' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Source Element Selector <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.selector as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { selector: e.target.value })}
                  placeholder=".product-price, h1.title"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Output Variable Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="scraped_price"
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
                    Property / Attr
                  </label>
                  <input
                    type="text"
                    value={(config.extractAttribute as string) || 'innerText'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { extractAttribute: e.target.value })}
                    placeholder="innerText or href"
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
                  Trim leading and trailing whitespace
                </label>
              </div>
            </div>
          )}

          {/* 8. Condition Node */}
          {selectedNode.data.nodeType === 'condition' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Left Operand (Variable) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="variableName (without $)"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Comparison Operator
                </label>
                <select
                  value={(config.operator as string) || 'exists'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { operator: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="exists">Exists &amp; Not Empty</option>
                  <option value="equals">Equals Exactly (==)</option>
                  <option value="not_equals">Does Not Equal (!=)</option>
                  <option value="contains">Contains Substring</option>
                  <option value="not_contains">Does Not Contain</option>
                  <option value="greater_than">Numeric Greater Than (&gt;)</option>
                  <option value="less_than">Numeric Less Than (&lt;)</option>
                </select>
              </div>

              {config.operator !== 'exists' && (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Right Operand (Comparison Target)
                  </label>
                  <input
                    type="text"
                    value={(config.compareValue as string) || ''}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { compareValue: e.target.value })}
                    placeholder="target value or number"
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
            </div>
          )}

          {/* 9. Loop Node */}
          {selectedNode.data.nodeType === 'loop' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Loop Execution Mode
                </label>
                <select
                  value={(config.loopType as string) || 'count'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { loopType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="count">Fixed Repeat Count</option>
                  <option value="elements">Iterate Over DOM Elements</option>
                  <option value="while">While Condition Evaluates True</option>
                </select>
              </div>

              {config.loopType === 'elements' ? (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Elements CSS Selector <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={(config.elementsSelector as string) || ''}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { elementsSelector: e.target.value })}
                    placeholder="table tr, .product-card"
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ) : config.loopType === 'while' ? (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    While Condition Expression
                  </label>
                  <input
                    type="text"
                    value={(config.whileCondition as string) || ''}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { whileCondition: e.target.value })}
                    placeholder="$hasMore == 'true'"
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Iteration Count
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={(config.count as number) || 3}
                    onChange={(e) =>
                      updateNodeConfig(selectedNode.id, { count: Math.max(1, parseInt(e.target.value, 10) || 1) })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Safety Max Iterations Limit
                </label>
                <input
                  type="number"
                  min="1"
                  max="5000"
                  value={(config.maxIterations as number) || 50}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { maxIterations: Math.max(1, parseInt(e.target.value, 10) || 50) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Index Variable Name
                </label>
                <input
                  type="text"
                  value={(config.itemVariableName as string) || 'loopIndex'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { itemVariableName: e.target.value })}
                  placeholder="loopIndex"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* 10. End Node */}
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
                  Completion Message
                </label>
                <input
                  type="text"
                  value={(config.completionMessage as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { completionMessage: e.target.value })}
                  placeholder="Workflow completed successfully."
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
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
          title="Reset block parameters to factory defaults"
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
