import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  SearchCheck,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { sendRuntimeMessage } from '../../core/browser/messaging/messageClient';
import { PaginationDetectionResultData } from '../../core/browser/messaging/messageTypes';
import {
  DeduplicationStrategy,
  DuplicateConflictResolution,
  PageChangeConditionType,
  PaginationMethod,
  RepeatingRecordFieldConfig,
  Workflow,
  WorkflowNode,
} from '../../core/workflow/schema';
import { useExecutionStore } from '../../state/executionStore';
import { VariablePickerInput } from './VariablePickerInput';

interface PaginationPropertiesProps {
  selectedNode: WorkflowNode;
  workflow: Workflow;
  updateNodeConfig: (nodeId: string, configPatch: Record<string, unknown>) => void;
}

const PAGINATION_NODE_TYPES = new Set([
  'pagination_loop',
  'click_next_page',
  'navigate_next_page',
  'wait_for_page_change',
  'detect_pagination',
  'extract_across_pages',
  'combine_extracted_results',
  'remove_duplicate_records',
]);

const DETECTOR_PREVIEW_TYPES = new Set([
  'pagination_loop',
  'click_next_page',
  'navigate_next_page',
  'detect_pagination',
  'extract_across_pages',
]);

export function isPaginationNodeType(nodeType: string): boolean {
  return PAGINATION_NODE_TYPES.has(nodeType);
}

function formatCsvList(val: unknown): string {
  if (Array.isArray(val)) return val.map((item) => String(item)).join(', ');
  if (typeof val === 'string') return val;
  return '';
}

function parseCsvList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const PAGE_CHANGE_CONDITIONS: Array<{ value: PageChangeConditionType; label: string }> = [
  { value: 'dom_content_changed', label: 'DOM Content Changed' },
  { value: 'url_changed', label: 'URL Changed' },
  { value: 'title_changed', label: 'Page Title Changed' },
  { value: 'element_appeared', label: 'Element Appeared' },
  { value: 'element_disappeared', label: 'Element Disappeared' },
  { value: 'element_text_changed', label: 'Element Text Changed' },
  { value: 'selector_available', label: 'Selector Available' },
];

function needsWaitSelector(condition: string | undefined): boolean {
  return (
    condition === 'element_appeared' ||
    condition === 'element_disappeared' ||
    condition === 'element_text_changed' ||
    condition === 'selector_available'
  );
}

export const PaginationProperties: React.FC<PaginationPropertiesProps> = ({
  selectedNode,
  workflow,
  updateNodeConfig,
}) => {
  const nodeType = selectedNode.data.nodeType;
  const config = (selectedNode.data.config || {}) as Record<string, unknown>;
  const snapshot = useExecutionStore((s) => s.snapshot);
  const livePaginationState =
    snapshot?.workflowId === workflow.id ? snapshot?.paginationState : undefined;

  const [detecting, setDetecting] = useState(false);
  const [detectResult, setDetectResult] = useState<PaginationDetectionResultData | null>(null);
  const [detectError, setDetectError] = useState<string | null>(null);

  useEffect(() => {
    setDetecting(false);
    setDetectResult(null);
    setDetectError(null);
  }, [selectedNode.id]);

  if (!isPaginationNodeType(nodeType)) {
    return null;
  }

  const handleDetectPagination = async () => {
    setDetecting(true);
    setDetectError(null);
    try {
      const nextHint =
        typeof config.nextSelectorHint === 'string'
          ? config.nextSelectorHint
          : typeof config.nextButtonSelector === 'string'
          ? config.nextButtonSelector
          : typeof config.selector === 'string'
          ? config.selector
          : '';
      const containerHint =
        typeof config.containerSelectorHint === 'string'
          ? config.containerSelectorHint
          : typeof config.containerSelector === 'string'
          ? config.containerSelector
          : '';

      const res = await sendRuntimeMessage('PREVIEW_PAGINATION_DETECTION', {
        nextSelectorHint: nextHint || undefined,
        containerSelectorHint: containerHint || undefined,
      });
      if (res.ok) {
        setDetectResult(res.data);
      } else {
        setDetectResult(null);
        setDetectError(res.error.message || 'Unable to inspect pagination on the active tab.');
      }
    } catch (err) {
      setDetectResult(null);
      setDetectError(err instanceof Error ? err.message : 'Pagination detection failed.');
    } finally {
      setDetecting(false);
    }
  };

  const handleApplyDetected = () => {
    if (!detectResult) return;
    if (nodeType === 'pagination_loop' || nodeType === 'extract_across_pages') {
      const patch: Record<string, unknown> = {};
      if (detectResult.nextButtonSelector) {
        patch.nextButtonSelector = detectResult.nextButtonSelector;
      }
      if (detectResult.paginationType === 'url_rel_next') {
        patch.paginationMethod = 'next_url';
        patch.nextUrlSelector = 'link[rel="next"], a[rel="next"]';
      } else if (detectResult.nextButtonSelector) {
        patch.paginationMethod = 'next_button';
      }
      if (Object.keys(patch).length > 0) {
        updateNodeConfig(selectedNode.id, patch);
      }
    } else if (nodeType === 'click_next_page' && detectResult.nextButtonSelector) {
      updateNodeConfig(selectedNode.id, {
        selector: detectResult.nextButtonSelector,
        selectorType: 'css',
      });
    } else if (nodeType === 'navigate_next_page') {
      if (detectResult.nextButtonSelector) {
        updateNodeConfig(selectedNode.id, {
          selector: detectResult.nextButtonSelector,
          selectorType: 'css',
        });
      }
    } else if (nodeType === 'detect_pagination' && detectResult.nextButtonSelector) {
      updateNodeConfig(selectedNode.id, {
        nextSelectorHint: detectResult.nextButtonSelector,
      });
    }
  };

  const renderDeduplicationControls = (
    enabled: boolean,
    onToggle: (checked: boolean) => void
  ) => {
    const strategy = (config.dedupeStrategy as DeduplicationStrategy) || 'exact';
    const resolution =
      (config.conflictResolution as DuplicateConflictResolution) || 'keep_first';
    return (
      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
        <label className="flex items-center gap-2 cursor-pointer text-[11px] font-medium text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => onToggle(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Deduplicate extracted records automatically</span>
        </label>

        {enabled && (
          <div className="pl-4 border-l-2 border-orange-200 dark:border-orange-900/60 space-y-2">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                  Dedupe Strategy
                </label>
                <select
                  value={strategy}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { dedupeStrategy: e.target.value })
                  }
                  className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="exact">Exact Record</option>
                  <option value="selected_fields">Selected Fields</option>
                  <option value="unique_id">Unique ID</option>
                  <option value="url">Normalized URL</option>
                  <option value="composite_key">Composite Key</option>
                </select>
              </div>
              <div>
                <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                  Conflict Resolution
                </label>
                <select
                  value={resolution}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { conflictResolution: e.target.value })
                  }
                  className="w-full px-2 py-1 text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="keep_first">Keep First</option>
                  <option value="keep_last">Keep Last</option>
                  <option value="most_complete">Most Complete</option>
                </select>
              </div>
            </div>

            {(strategy === 'selected_fields' || strategy === 'composite_key') && (
              <div>
                <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                  Key Fields (comma-separated)
                </label>
                <input
                  type="text"
                  value={formatCsvList(config.dedupeFields)}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, {
                      dedupeFields: parseCsvList(e.target.value),
                    })
                  }
                  placeholder="title, url"
                  className="w-full px-2 py-1 font-mono text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderMethodConfig = (prefix: 'loop' | 'extract') => {
    const method = (config.paginationMethod as PaginationMethod) || 'next_button';
    const scrollMode =
      config.scrollMode === 'distance' || config.scrollMode === 'container'
        ? config.scrollMode
        : 'bottom';
    const selectorType = config.selectorType === 'xpath' ? 'xpath' : 'css';

    return (
      <div className="space-y-2.5">
        <div>
          <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
            Pagination Method
          </label>
          <select
            value={method}
            onChange={(e) =>
              updateNodeConfig(selectedNode.id, { paginationMethod: e.target.value })
            }
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          >
            <option value="next_button">Next Button Click</option>
            <option value="next_url">Next Page Link / URL</option>
            <option value="url_pattern">URL Pattern (&#123;&#123;pageNumber&#125;&#125;)</option>
            <option value="infinite_scroll">Infinite Scroll</option>
          </select>
        </div>

        {method === 'next_button' && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Next Button Selector <span className="text-rose-500">*</span>
              </label>
              <select
                aria-label="Next Button Selector Type"
                value={selectorType}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    selectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
                  })
                }
                className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              >
                <option value="css">CSS</option>
                <option value="xpath">XPath</option>
              </select>
            </div>
            <VariablePickerInput
              value={(config.nextButtonSelector as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { nextButtonSelector: val })}
              workflow={workflow}
              placeholder='a[rel="next"], button.next'
              className="font-mono"
            />
          </div>
        )}

        {method === 'next_url' && (
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Next URL Link Selector <span className="text-rose-500">*</span>
              </label>
              <select
                aria-label="Next URL Selector Type"
                value={selectorType}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    selectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
                  })
                }
                className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              >
                <option value="css">CSS</option>
                <option value="xpath">XPath</option>
              </select>
            </div>
            <VariablePickerInput
              value={(config.nextUrlSelector as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { nextUrlSelector: val })}
              workflow={workflow}
              placeholder='a[rel="next"], .pagination .next a'
              className="font-mono"
            />
          </div>
        )}

        {method === 'url_pattern' && (
          <div className="space-y-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                URL Pattern with &#123;&#123;pageNumber&#125;&#125; <span className="text-rose-500">*</span>
              </label>
              <VariablePickerInput
                value={(config.urlPattern as string) || ''}
                onChange={(val) => updateNodeConfig(selectedNode.id, { urlPattern: val })}
                workflow={workflow}
                placeholder="https://example.com/list?page={{pageNumber}}"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Start Page Number
              </label>
              <input
                type="number"
                min={1}
                max={10000}
                value={typeof config.startPage === 'number' ? config.startPage : 1}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    startPage: Math.max(1, Number(e.target.value) || 1),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
        )}

        {method === 'infinite_scroll' && (
          <div className="space-y-2 p-2.5 rounded-lg border border-orange-200/70 dark:border-orange-900/50 bg-orange-50/40 dark:bg-orange-950/20">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] font-medium text-slate-600 dark:text-slate-300 block mb-0.5">
                  Scroll Mode
                </label>
                <select
                  value={scrollMode}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { scrollMode: e.target.value })
                  }
                  className="w-full px-2 py-1 text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="bottom">Scroll to Bottom</option>
                  <option value="distance">Fixed Distance (px)</option>
                  <option value="container">Scroll Container</option>
                </select>
              </div>
              {scrollMode === 'distance' && (
                <div>
                  <label className="text-[10px] font-medium text-slate-600 dark:text-slate-300 block mb-0.5">
                    Distance (px)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={20000}
                    step={100}
                    value={typeof config.scrollDistancePx === 'number' ? config.scrollDistancePx : 1200}
                    onChange={(e) =>
                      updateNodeConfig(selectedNode.id, {
                        scrollDistancePx: Math.max(50, Number(e.target.value) || 1200),
                      })
                    }
                    className="w-full px-2 py-1 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              )}
            </div>

            {scrollMode === 'container' && (
              <div>
                <label className="text-[10px] font-medium text-slate-600 dark:text-slate-300 block mb-0.5">
                  Scroll Container Selector <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.scrollContainerSelector as string) || ''}
                  onChange={(val) =>
                    updateNodeConfig(selectedNode.id, { scrollContainerSelector: val })
                  }
                  workflow={workflow}
                  placeholder=".scrollable-feed"
                  className="font-mono"
                />
              </div>
            )}

            {prefix === 'loop' && (
              <div>
                <label className="text-[10px] font-medium text-slate-600 dark:text-slate-300 block mb-0.5">
                  Items Selector (to detect new items)
                </label>
                <VariablePickerInput
                  value={(config.itemsSelector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { itemsSelector: val })}
                  workflow={workflow}
                  placeholder=".feed-item, .product-card"
                  className="font-mono"
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Repeating fields helpers for extract_across_pages
  const repeatingFields: RepeatingRecordFieldConfig[] = Array.isArray(config.fields)
    ? (config.fields as RepeatingRecordFieldConfig[])
    : [];

  const handleUpdateRepeatingField = (
    fieldId: string,
    patch: Partial<RepeatingRecordFieldConfig>
  ) => {
    const next = repeatingFields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f));
    updateNodeConfig(selectedNode.id, { fields: next });
  };

  const handleAddRepeatingField = () => {
    const idx = repeatingFields.length + 1;
    const newField: RepeatingRecordFieldConfig = {
      id: `epf_${Date.now()}_${idx}`,
      fieldName: `field_${idx}`,
      selector: '.field',
      extractionType: 'innerText',
      required: false,
      trimWhitespace: true,
      normalizeWhitespace: true,
      defaultValue: '',
    };
    updateNodeConfig(selectedNode.id, { fields: [...repeatingFields, newField] });
  };

  const handleRemoveRepeatingField = (fieldId: string) => {
    updateNodeConfig(selectedNode.id, {
      fields: repeatingFields.filter((f) => f.id !== fieldId),
    });
  };

  return (
    <div className="space-y-3 text-xs">
      {/* Live Pagination Execution Telemetry */}
      {livePaginationState && (
        <div className="p-2.5 rounded-lg border border-orange-200 dark:border-orange-800/60 bg-orange-50/70 dark:bg-orange-950/30 space-y-1">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-orange-700 dark:text-orange-300">
            <span>Live Pagination Progress</span>
            <span className="font-mono">{livePaginationState.method}</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-[10px] font-mono tabular-nums text-slate-700 dark:text-slate-300">
            <div>Page: {livePaginationState.currentPage}</div>
            <div>Processed: {livePaginationState.processedPages}</div>
            <div>Records: {livePaginationState.extractedRecords}</div>
          </div>
          {((livePaginationState.duplicatesRemoved ?? 0) > 0 || livePaginationState.stopReason) && (
            <div className="flex items-center justify-between text-[10px] text-slate-600 dark:text-slate-400 pt-0.5 border-t border-orange-200/50 dark:border-orange-900/50">
              <span>Dupes removed: {livePaginationState.duplicatesRemoved ?? 0}</span>
              {livePaginationState.stopReason && (
                <span className="font-mono font-semibold text-orange-700 dark:text-orange-300">
                  {livePaginationState.stopReason}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* 1. Pagination Loop */}
      {nodeType === 'pagination_loop' && (
        <>
          {renderMethodConfig('loop')}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Pages (1–200)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={typeof config.maxPages === 'number' ? config.maxPages : 5}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxPages: Math.min(200, Math.max(1, Number(e.target.value) || 5)),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Delay Between Pages (ms)
              </label>
              <input
                type="number"
                min={0}
                max={60000}
                step={100}
                value={
                  typeof config.delayBetweenPagesMs === 'number'
                    ? config.delayBetweenPagesMs
                    : 600
                }
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    delayBetweenPagesMs: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Wait Condition
              </label>
              <select
                value={(config.waitForChangeCondition as string) || 'dom_content_changed'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { waitForChangeCondition: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="none">No extra wait</option>
                {PAGE_CHANGE_CONDITIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Change Timeout (ms)
              </label>
              <input
                type="number"
                min={200}
                max={60000}
                step={500}
                value={
                  typeof config.waitForChangeTimeoutMs === 'number'
                    ? config.waitForChangeTimeoutMs
                    : 10000
                }
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    waitForChangeTimeoutMs: Math.max(200, Number(e.target.value) || 10000),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {needsWaitSelector(config.waitForChangeCondition as string) && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Wait Condition Selector <span className="text-rose-500">*</span>
              </label>
              <VariablePickerInput
                value={(config.waitForChangeSelector as string) || ''}
                onChange={(val) =>
                  updateNodeConfig(selectedNode.id, { waitForChangeSelector: val })
                }
                workflow={workflow}
                placeholder=".results-loaded, .spinner"
                className="font-mono"
              />
            </div>
          )}

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Stop If Selector Appears (optional)
            </label>
            <VariablePickerInput
              value={(config.stopOnSelector as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { stopOnSelector: val })}
              workflow={workflow}
              placeholder=".end-of-results, .no-more-items"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.stopOnNoNewContent !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { stopOnNoNewContent: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Stop on no new content</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.stopOnRepeatedUrl !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { stopOnRepeatedUrl: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Stop on repeated URL</span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Page Variable
              </label>
              <input
                type="text"
                value={(config.pageVariableName as string) || 'currentPage'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { pageVariableName: e.target.value })
                }
                className="w-full px-2 py-1 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                State Variable
              </label>
              <input
                type="text"
                value={(config.outputVariableName as string) || 'paginationState'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { outputVariableName: e.target.value })
                }
                className="w-full px-2 py-1 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="p-2 rounded-lg bg-orange-50 dark:bg-orange-950/30 border border-orange-200/60 dark:border-orange-900/50 text-[10px] text-orange-800 dark:text-orange-300">
            Connect <strong>Body</strong> (right) for per-page extraction blocks and{' '}
            <strong>Exit</strong> (bottom) to continue after pagination completes.
          </div>
        </>
      )}

      {/* 2. Click Next Page */}
      {nodeType === 'click_next_page' && (
        <>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Next Button Selector <span className="text-rose-500">*</span>
              </label>
              <select
                aria-label="Selector Strategy"
                value={config.selectorType === 'xpath' ? 'xpath' : 'css'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    selectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
                  })
                }
                className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              >
                <option value="css">CSS</option>
                <option value="xpath">XPath</option>
              </select>
            </div>
            <VariablePickerInput
              value={(config.selector as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
              workflow={workflow}
              placeholder='a[rel="next"], button.next'
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Optional Text Match
              </label>
              <input
                type="text"
                value={(config.textMatch as string) || ''}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { textMatch: e.target.value })
                }
                placeholder="Next"
                className="w-full px-2 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Wait Before Click (ms)
              </label>
              <input
                type="number"
                min={0}
                max={30000}
                value={typeof config.waitBeforeClickMs === 'number' ? config.waitBeforeClickMs : 150}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    waitBeforeClickMs: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Wait After Click
              </label>
              <select
                value={(config.waitCondition as string) || 'dom_content_changed'}
                disabled={config.waitForChange === false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { waitCondition: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
              >
                {PAGE_CHANGE_CONDITIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Timeout (ms)
              </label>
              <input
                type="number"
                min={200}
                max={60000}
                step={500}
                value={typeof config.timeoutMs === 'number' ? config.timeoutMs : 10000}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    timeoutMs: Math.max(200, Number(e.target.value) || 10000),
                  })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {config.waitForChange !== false &&
            needsWaitSelector(config.waitCondition as string) && (
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Wait Target Selector
                </label>
                <VariablePickerInput
                  value={(config.waitSelector as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { waitSelector: val })}
                  workflow={workflow}
                  placeholder=".product-card"
                  className="font-mono"
                />
              </div>
            )}

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.waitForChange !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { waitForChange: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Wait for page update</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.preventDuplicateClick !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { preventDuplicateClick: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Prevent double click</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.failIfMissing !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { failIfMissing: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Fail if missing</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.failIfDisabled !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { failIfDisabled: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Fail if disabled</span>
            </label>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Save Click Result Variable
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'nextPageClickResult'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </>
      )}

      {/* 3. Navigate Next Page */}
      {nodeType === 'navigate_next_page' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Next URL Resolution Mode
            </label>
            <select
              value={(config.sourceMode as string) || 'auto_detect'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { sourceMode: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="auto_detect">Auto-Detect (rel=&quot;next&quot; or pagination link)</option>
              <option value="selector_href">Extract href from Selector</option>
              <option value="url_pattern">URL Pattern (&#123;&#123;pageNumber&#125;&#125;)</option>
            </select>
          </div>

          {config.sourceMode !== 'url_pattern' ? (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Link Selector {config.sourceMode === 'selector_href' && <span className="text-rose-500">*</span>}
                </label>
                <select
                  aria-label="Selector Type"
                  value={config.selectorType === 'xpath' ? 'xpath' : 'css'}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, {
                      selectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
                    })
                  }
                  className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                >
                  <option value="css">CSS</option>
                  <option value="xpath">XPath</option>
                </select>
              </div>
              <VariablePickerInput
                value={(config.selector as string) || ''}
                onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                workflow={workflow}
                placeholder='a[rel="next"]'
                className="font-mono"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  URL Pattern <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.urlPattern as string) || ''}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { urlPattern: val })}
                  workflow={workflow}
                  placeholder="https://example.com/list?page={{pageNumber}}"
                  className="font-mono"
                />
              </div>
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Page Number (number or &#123;&#123;var&#125;&#125;)
                </label>
                <VariablePickerInput
                  value={String(config.pageNumber ?? '{{currentPage}}')}
                  onChange={(val) => updateNodeConfig(selectedNode.id, { pageNumber: val })}
                  workflow={workflow}
                  placeholder="2 or {{currentPage}}"
                  className="font-mono"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Navigation Timeout (ms)
              </label>
              <input
                type="number"
                min={500}
                max={60000}
                step={500}
                value={typeof config.timeoutMs === 'number' ? config.timeoutMs : 15000}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    timeoutMs: Math.max(500, Number(e.target.value) || 15000),
                  })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Save Result Variable
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'nextPageNavigation'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.waitForLoad !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { waitForLoad: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Wait for page load</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.stopOnRepeatedUrl !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { stopOnRepeatedUrl: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Stop on repeated URL</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.failIfMissing !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { failIfMissing: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Fail if URL missing</span>
            </label>
          </div>
        </>
      )}

      {/* 4. Wait For Page Change */}
      {nodeType === 'wait_for_page_change' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Wait Condition
            </label>
            <select
              value={(config.condition as string) || 'dom_content_changed'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { condition: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {PAGE_CHANGE_CONDITIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {needsWaitSelector(config.condition as string) && (
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                  Target Selector <span className="text-rose-500">*</span>
                </label>
                <select
                  aria-label="Selector Type"
                  value={config.selectorType === 'xpath' ? 'xpath' : 'css'}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, {
                      selectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
                    })
                  }
                  className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                >
                  <option value="css">CSS</option>
                  <option value="xpath">XPath</option>
                </select>
              </div>
              <VariablePickerInput
                value={(config.selector as string) || ''}
                onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
                workflow={workflow}
                placeholder=".results-container, .loading-spinner"
                className="font-mono"
              />
            </div>
          )}

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Baseline Previous Value (optional, supports &#123;&#123;var&#125;&#125;)
            </label>
            <VariablePickerInput
              value={(config.previousValue as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { previousValue: val })}
              workflow={workflow}
              placeholder="Previous URL, title, or element text"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Timeout (ms)
              </label>
              <input
                type="number"
                min={200}
                max={60000}
                step={500}
                value={typeof config.timeoutMs === 'number' ? config.timeoutMs : 10000}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    timeoutMs: Math.max(200, Number(e.target.value) || 10000),
                  })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Poll Interval (ms)
              </label>
              <input
                type="number"
                min={50}
                max={5000}
                step={50}
                value={typeof config.pollIntervalMs === 'number' ? config.pollIntervalMs : 200}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    pollIntervalMs: Math.max(50, Number(e.target.value) || 200),
                  })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Save Wait Result Variable
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'pageChangeResult'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </>
      )}

      {/* 5. Detect Pagination */}
      {nodeType === 'detect_pagination' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Save Detection Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'paginationInfo'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Next Selector Hint (optional)
            </label>
            <VariablePickerInput
              value={(config.nextSelectorHint as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { nextSelectorHint: val })}
              workflow={workflow}
              placeholder=".pagination a.next"
              className="font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Pagination Container Hint (optional)
            </label>
            <VariablePickerInput
              value={(config.containerSelectorHint as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { containerSelectorHint: val })}
              workflow={workflow}
              placeholder="nav[aria-label='Pagination']"
              className="font-mono"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(config.required)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { required: e.target.checked })}
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Fail workflow if pagination is not detected</span>
          </label>
        </>
      )}

      {/* 6. Extract Across Pages */}
      {nodeType === 'extract_across_pages' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'allRecords'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { variableName: e.target.value })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Page Groups Var
              </label>
              <input
                type="text"
                value={(config.pageResultsVariableName as string) || 'pageResults'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { pageResultsVariableName: e.target.value })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Extraction Target
              </label>
              <select
                value={(config.extractionTarget as string) || 'repeating_records'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { extractionTarget: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="repeating_records">Repeating Records</option>
                <option value="html_table">HTML Table Rows</option>
                <option value="multiple_elements">Multiple Elements</option>
                <option value="json_ld">JSON-LD Blocks</option>
                <option value="microdata">HTML Microdata</option>
                <option value="text">Single Text</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Structure
              </label>
              <select
                value={config.outputMode === 'grouped_by_page' ? 'grouped_by_page' : 'combined'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { outputMode: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="combined">Combined Flat Array</option>
                <option value="grouped_by_page">Grouped By Page</option>
              </select>
            </div>
          </div>

          {config.extractionTarget !== 'json_ld' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Container / Target Selector <span className="text-rose-500">*</span>
              </label>
              <VariablePickerInput
                value={(config.containerSelector as string) || ''}
                onChange={(val) =>
                  updateNodeConfig(selectedNode.id, { containerSelector: val })
                }
                workflow={workflow}
                placeholder=".product-card, table, .result-title"
                className="font-mono"
              />
            </div>
          )}

          {(!config.extractionTarget || config.extractionTarget === 'repeating_records') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Record Fields ({repeatingFields.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddRepeatingField}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[10px] font-medium"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Field</span>
                </button>
              </div>
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                {repeatingFields.map((field) => (
                  <div
                    key={field.id}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={field.fieldName}
                        onChange={(e) =>
                          handleUpdateRepeatingField(field.id, { fieldName: e.target.value })
                        }
                        placeholder="fieldName"
                        className="flex-1 min-w-0 px-2 py-1 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <select
                        value={field.extractionType}
                        onChange={(e) =>
                          handleUpdateRepeatingField(field.id, {
                            extractionType: e.target.value as RepeatingRecordFieldConfig['extractionType'],
                          })
                        }
                        className="px-1.5 py-1 text-[10px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="innerText">Visible Text</option>
                        <option value="text">textContent</option>
                        <option value="link_url">Link URL</option>
                        <option value="image_url">Image URL</option>
                        <option value="attribute">Attribute</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleRemoveRepeatingField(field.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={field.selector}
                      onChange={(e) =>
                        handleUpdateRepeatingField(field.id, { selector: e.target.value })
                      }
                      placeholder="Relative selector (.title, a)"
                      className="w-full px-2 py-1 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {config.extractionTarget === 'html_table' && (
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.hasHeaders !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { hasHeaders: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Table includes header row</span>
            </label>
          )}

          {config.extractionTarget === 'json_ld' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Schema @type Filter (optional)
              </label>
              <input
                type="text"
                value={(config.schemaType as string) || ''}
                onChange={(e) => updateNodeConfig(selectedNode.id, { schemaType: e.target.value })}
                placeholder="Product, Article"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="h-px bg-slate-100 dark:bg-slate-800" />
          {renderMethodConfig('extract')}

          <div className="grid grid-cols-3 gap-1.5">
            <div>
              <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                Max Pages
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={typeof config.maxPages === 'number' ? config.maxPages : 5}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxPages: Math.min(200, Math.max(1, Number(e.target.value) || 5)),
                  })
                }
                className="w-full px-2 py-1 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                Max Records
              </label>
              <input
                type="number"
                min={1}
                max={5000}
                value={typeof config.maxRecords === 'number' ? config.maxRecords : 500}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxRecords: Math.min(5000, Math.max(1, Number(e.target.value) || 500)),
                  })
                }
                className="w-full px-2 py-1 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[10px] font-medium text-slate-500 block mb-0.5">
                Delay (ms)
              </label>
              <input
                type="number"
                min={0}
                max={60000}
                step={100}
                value={
                  typeof config.delayBetweenPagesMs === 'number'
                    ? config.delayBetweenPagesMs
                    : 600
                }
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    delayBetweenPagesMs: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-2 py-1 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includePageMetadata !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includePageMetadata: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Include pageNumber &amp; URL</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.stopOnNoNewContent !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { stopOnNoNewContent: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Stop on no new content</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.stopOnRepeatedUrl !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { stopOnRepeatedUrl: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Stop on repeated URL</span>
            </label>
          </div>

          {renderDeduplicationControls(Boolean(config.deduplicate), (checked) =>
            updateNodeConfig(selectedNode.id, { deduplicate: checked })
          )}
        </>
      )}

      {/* 7. Combine Extracted Results */}
      {nodeType === 'combine_extracted_results' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Source Variables (comma-separated) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={formatCsvList(config.sourceVariables)}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  sourceVariables: parseCsvList(e.target.value),
                })
              }
              placeholder="pageResults or page1, page2"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Combine Mode
              </label>
              <select
                value={(config.combineMode as string) || 'flatten_grouped_pages'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { combineMode: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="flatten_grouped_pages">Flatten Grouped Pages</option>
                <option value="append_arrays">Append Arrays</option>
                <option value="merge_arrays">Merge Arrays</option>
                <option value="merge_objects_by_key">Merge Objects by Key</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'combinedResults'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { variableName: e.target.value })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {config.combineMode === 'merge_objects_by_key' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Merge Key Field <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.mergeKey as string) || 'id'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { mergeKey: e.target.value })}
                placeholder="id"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.preservePageMetadata !== false}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { preservePageMetadata: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600"
            />
            <span>Preserve pageNumber &amp; sourceUrl metadata</span>
          </label>

          {renderDeduplicationControls(Boolean(config.deduplicate), (checked) =>
            updateNodeConfig(selectedNode.id, { deduplicate: checked })
          )}
        </>
      )}

      {/* 8. Remove Duplicate Records */}
      {nodeType === 'remove_duplicate_records' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Source Array Var <span className="text-rose-500">*</span>
              </label>
              <VariablePickerInput
                value={(config.sourceVariable as string) || 'allRecords'}
                onChange={(val) => updateNodeConfig(selectedNode.id, { sourceVariable: val })}
                workflow={workflow}
                wrapWithBraces={false}
                placeholder="allRecords"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'uniqueRecords'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { variableName: e.target.value })
                }
                className="w-full px-2 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Deduplication Strategy
              </label>
              <select
                value={(config.strategy as string) || 'exact'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { strategy: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="exact">Exact Record Match</option>
                <option value="selected_fields">Selected Fields</option>
                <option value="unique_id">Unique ID Field</option>
                <option value="url">URL Field (Normalized)</option>
                <option value="composite_key">Composite Key</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Conflict Resolution
              </label>
              <select
                value={(config.conflictResolution as string) || 'keep_first'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { conflictResolution: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="keep_first">Keep First</option>
                <option value="keep_last">Keep Last</option>
                <option value="most_complete">Keep Most Complete</option>
              </select>
            </div>
          </div>

          {(config.strategy === 'selected_fields' || config.strategy === 'composite_key') && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Key Fields (comma-separated) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={formatCsvList(config.keyFields)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { keyFields: parseCsvList(e.target.value) })
                }
                placeholder="title, url"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {config.strategy === 'unique_id' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                ID Field Name
              </label>
              <input
                type="text"
                value={(config.idField as string) || 'id'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { idField: e.target.value })}
                placeholder="id or sku"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {config.strategy === 'url' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                URL Field Name
              </label>
              <input
                type="text"
                value={(config.urlField as string) || 'url'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { urlField: e.target.value })}
                placeholder="url or link"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.normalizeUrls !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { normalizeUrls: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Normalize URLs</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.trimWhitespace !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { trimWhitespace: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Trim whitespace</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.caseSensitive)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { caseSensitive: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Case sensitive</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.ignoreEmptyKeys)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { ignoreEmptyKeys: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Keep empty keys</span>
            </label>
          </div>
        </>
      )}

      {/* Non-destructive Active Tab Pagination Detection Preview */}
      {DETECTOR_PREVIEW_TYPES.has(nodeType) && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleDetectPagination}
              disabled={detecting}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-orange-200 dark:border-orange-800/70 bg-orange-50/80 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100 dark:hover:bg-orange-900/50 text-[11px] font-medium transition disabled:opacity-60"
            >
              {detecting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : detectResult ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <SearchCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {detecting
                  ? 'Scanning Active Tab...'
                  : detectResult
                  ? 'Re-Detect Pagination'
                  : 'Detect Pagination'}
              </span>
            </button>
            <span className="text-[10px] text-slate-400">Non-destructive scan</span>
          </div>

          {detectError && (
            <div className="p-2 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-[10px] flex items-start gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{detectError}</span>
            </div>
          )}

          {detectResult && !detectError && (
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-1.5 text-[10px]">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                  <CheckCircle2
                    className={`w-3.5 h-3.5 ${
                      detectResult.hasPagination ? 'text-emerald-500' : 'text-slate-400'
                    }`}
                  />
                  <span>
                    {detectResult.hasPagination
                      ? `${detectResult.paginationType} (${detectResult.confidence})`
                      : 'No pagination detected'}
                  </span>
                </div>
                {detectResult.currentPage !== null && (
                  <span className="font-mono text-slate-500">Page {detectResult.currentPage}</span>
                )}
              </div>

              {detectResult.nextButtonSelector && (
                <div className="font-mono text-slate-600 dark:text-slate-300 truncate">
                  Next: {detectResult.nextButtonSelector}
                  {detectResult.isNextDisabled ? ' (disabled)' : ''}
                </div>
              )}

              {detectResult.nextPageUrl && (
                <div className="font-mono text-indigo-600 dark:text-indigo-400 truncate">
                  URL: {detectResult.nextPageUrl}
                </div>
              )}

              {detectResult.warnings.length > 0 && (
                <div className="p-1.5 rounded border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 space-y-0.5">
                  {detectResult.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {detectResult.nextButtonSelector && (
                <button
                  type="button"
                  onClick={handleApplyDetected}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-orange-600 hover:bg-orange-500 text-white font-medium text-[10px] transition"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Apply Detected Selector</span>
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
