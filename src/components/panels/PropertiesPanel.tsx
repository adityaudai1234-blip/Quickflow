import React from 'react';
import {
  X,
  Trash2,
  Copy,
  AlertTriangle,
  CheckCircle2,
  Info,
  Sliders,
  Sparkles,
  ExternalLink,
  ChevronRight,
} from 'lucide-react';
import { useWorkflowStore } from '../../state/workflowStore';
import { useUIStore } from '../../state/uiStore';
import { getNodeDefinition } from '../../core/workflow/nodeRegistry';
import { NodeType } from '../../core/workflow/schema';

export const PropertiesPanel: React.FC = () => {
  const {
    workflow,
    selectedNodeId,
    selectNode,
    updateNodeData,
    updateNodeConfig,
    removeNode,
    duplicateNode,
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

  const selectedNode = workflow.nodes.find((n) => n.id === selectedNodeId);

  if (!selectedNode) {
    return (
      <aside className="w-80 border-l border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur p-5 flex flex-col justify-between z-20 select-none">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-2">
              <Sliders className="w-3.5 h-3.5 text-indigo-500" />
              Properties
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
            <p className="text-[11px] text-slate-400 max-w-[200px] mx-auto leading-relaxed">
              Click any block on the canvas to configure its properties, parameters, and behaviors.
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
            <span>Connections</span>
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              {workflow.edges.length}
            </span>
          </div>
          <div className="flex justify-between text-slate-500">
            <span>Target Browser</span>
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

  return (
    <aside className="w-84 border-l border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur flex flex-col h-[calc(100vh-56px-28px)] z-20 select-none">
      {/* Panel Header */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className={`p-1.5 rounded-lg ${nodeDef.color.bg} ${nodeDef.color.accent}`}>
            <Sliders className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-bold text-slate-900 dark:text-white uppercase tracking-wider">
              {nodeDef.label} Block
            </h3>
            <span className="text-[10px] text-slate-400 font-mono">ID: {selectedNode.id}</span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => duplicateNode(selectedNode.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            title="Duplicate Block"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => removeNode(selectedNode.id)}
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition"
            title="Delete Block"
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

      {/* Scrollable Content Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Basic Information */}
        <div className="space-y-3">
          <div>
            <label className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 block mb-1">
              Block Label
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
              placeholder="Brief note on what this block does"
            />
          </div>
        </div>

        <div className="h-px bg-slate-100 dark:bg-slate-800" />

        {/* Node Type Specific Configuration Fields */}
        <div className="space-y-3.5">
          <h4 className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            {nodeDef.label} Configuration
          </h4>

          {/* 1. Trigger Node */}
          {selectedNode.data.nodeType === 'trigger' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Trigger Mechanism
                </label>
                <select
                  value={(config.triggerType as string) || 'manual'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { triggerType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="manual">Manual Click (Extension Popup)</option>
                  <option value="page_load">On Target Web Page Load</option>
                  <option value="shortcut">Keyboard Shortcut Key</option>
                  <option value="interval">Periodic Scheduled Interval</option>
                </select>
              </div>

              {config.triggerType === 'page_load' && (
                <div>
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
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
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                    Shortcut Key Combination
                  </label>
                  <input
                    type="text"
                    value={(config.shortcutKey as string) || 'Ctrl+Shift+U'}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { shortcutKey: e.target.value })}
                    placeholder="Ctrl+Shift+U"
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}

              {config.triggerType === 'interval' && (
                <div>
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                    Interval (minutes)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1440"
                    value={(config.intervalMinutes as number) || 10}
                    onChange={(e) =>
                      updateNodeConfig(selectedNode.id, { intervalMinutes: parseInt(e.target.value, 10) })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
            </div>
          )}

          {/* 2. New Tab Node */}
          {selectedNode.data.nodeType === 'new_tab' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Destination URL
                </label>
                <input
                  type="url"
                  value={(config.url as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { url: e.target.value })}
                  placeholder="https://example.com"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="tab-active"
                  checked={config.active !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { active: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                <label htmlFor="tab-active" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Make new tab active (in foreground)
                </label>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="tab-background"
                  checked={Boolean(config.inBackground)}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { inBackground: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                <label htmlFor="tab-background" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Open in background without switching focus
                </label>
              </div>
            </div>
          )}

          {/* 3. Navigate Node */}
          {selectedNode.data.nodeType === 'navigate' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Target URL
                </label>
                <input
                  type="url"
                  value={(config.url as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { url: e.target.value })}
                  placeholder="https://example.com/section"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="nav-wait"
                  checked={config.waitForLoad !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { waitForLoad: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                <label htmlFor="nav-wait" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Wait for DOM completion before next step
                </label>
              </div>

              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Timeout (milliseconds)
                </label>
                <input
                  type="number"
                  step="500"
                  value={(config.timeoutMs as number) || 15000}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { timeoutMs: parseInt(e.target.value, 10) })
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
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Wait Strategy
                </label>
                <select
                  value={(config.waitType as string) || 'fixed'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { waitType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="fixed">Fixed Duration</option>
                  <option value="random">Random Delay with Jitter</option>
                  <option value="element_visible">Wait for Element Visibility</option>
                </select>
              </div>

              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Delay Duration (milliseconds)
                </label>
                <input
                  type="number"
                  step="100"
                  value={(config.durationMs as number) || 1000}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { durationMs: parseInt(e.target.value, 10) })
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              {config.waitType === 'element_visible' && (
                <div>
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                    CSS Selector to wait for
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
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Target Selector
                </label>
                <input
                  type="text"
                  value={(config.selector as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { selector: e.target.value })}
                  placeholder="button.submit-button"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                    Selector Type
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
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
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
                  className="rounded text-indigo-600"
                />
                <label htmlFor="click-wait" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Wait for element to appear before clicking
                </label>
              </div>
            </div>
          )}

          {/* 6. Type Text Node */}
          {selectedNode.data.nodeType === 'type_text' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Target Input Selector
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
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Text to Type
                </label>
                <textarea
                  rows={2}
                  value={(config.text as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { text: e.target.value })}
                  placeholder="Automation query or variable {variable_name}"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 resize-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="type-clear"
                  checked={config.clearExisting !== false}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { clearExisting: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                <label htmlFor="type-clear" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Clear existing input text before typing
                </label>
              </div>

              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Typing Delay per Character (ms)
                </label>
                <input
                  type="number"
                  min="0"
                  max="1000"
                  value={(config.typingDelayMs as number) || 40}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { typingDelayMs: parseInt(e.target.value, 10) })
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
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Source Element Selector
                </label>
                <input
                  type="text"
                  value={(config.selector as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { selector: e.target.value })}
                  placeholder=".product-price or h1.title"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Save to Variable Name
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="scraped_price"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Extract Property / Attribute
                </label>
                <input
                  type="text"
                  value={(config.extractAttribute as string) || 'innerText'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { extractAttribute: e.target.value })}
                  placeholder="innerText or href or src"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* 8. Condition Node */}
          {selectedNode.data.nodeType === 'condition' && (
            <div className="space-y-3 text-xs">
              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Variable to Test
                </label>
                <input
                  type="text"
                  value={(config.variableName as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                  placeholder="variableName"
                  className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Evaluation Operator
                </label>
                <select
                  value={(config.operator as string) || 'exists'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { operator: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="exists">Variable Exists & Is Not Empty</option>
                  <option value="equals">Equals Exactly</option>
                  <option value="not_equals">Does Not Equal</option>
                  <option value="contains">Contains Substring</option>
                  <option value="greater_than">Numeric Greater Than (&gt;)</option>
                  <option value="less_than">Numeric Less Than (&lt;)</option>
                </select>
              </div>

              {config.operator !== 'exists' && (
                <div>
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                    Comparison Target Value
                  </label>
                  <input
                    type="text"
                    value={(config.compareValue as string) || ''}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { compareValue: e.target.value })}
                    placeholder="expected string or number"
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
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Loop Iteration Mode
                </label>
                <select
                  value={(config.loopType as string) || 'count'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { loopType: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="count">Fixed Number of Iterations</option>
                  <option value="elements">Iterate Over DOM Elements</option>
                </select>
              </div>

              {config.loopType === 'elements' ? (
                <div>
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                    Elements CSS Selector
                  </label>
                  <input
                    type="text"
                    value={(config.elementsSelector as string) || ''}
                    onChange={(e) => updateNodeConfig(selectedNode.id, { elementsSelector: e.target.value })}
                    placeholder="table tr or .item-card"
                    className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              ) : (
                <div>
                  <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                    Total Repeats
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="1000"
                    value={(config.count as number) || 3}
                    onChange={(e) =>
                      updateNodeConfig(selectedNode.id, { count: parseInt(e.target.value, 10) })
                    }
                    className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}

              <div>
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Loop Index Variable Name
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
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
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
                <label className="text-[11px] text-slate-600 dark:text-slate-400 block mb-1">
                  Log Completion Message
                </label>
                <input
                  type="text"
                  value={(config.completionMessage as string) || ''}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { completionMessage: e.target.value })}
                  placeholder="Workflow finished."
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="close-tab"
                  checked={Boolean(config.closeTab)}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { closeTab: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                <label htmlFor="close-tab" className="text-[11px] text-slate-700 dark:text-slate-300">
                  Close active tab upon completion
                </label>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 flex items-center justify-between">
        <span className="text-[10px] text-slate-400">
          Category: <span className="font-semibold text-slate-600 dark:text-slate-300">{nodeDef.category}</span>
        </span>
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
