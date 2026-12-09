import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  ShieldAlert,
  Table2,
  Trash2,
} from 'lucide-react';
import { sendRuntimeMessage } from '../../core/browser/messaging/messageClient';
import {
  PreviewStructuredExtractionResult,
  PreviewStructuredNodeType,
} from '../../core/browser/messaging/messageTypes';
import { buildStructuredObject } from '../../core/execution/executors/StructuredObjectBuilder';
import { VariableManager } from '../../core/execution/variables';
import {
  BuildStructuredObjectConfig,
  RepeatingRecordFieldConfig,
  StructuredObjectFieldConfig,
  Workflow,
  WorkflowNode,
} from '../../core/workflow/schema';
import { VariablePickerInput, collectWorkflowVariableOptions } from './VariablePickerInput';

interface StructuredDataPropertiesProps {
  selectedNode: WorkflowNode;
  workflow: Workflow;
  updateNodeConfig: (nodeId: string, configPatch: Record<string, unknown>) => void;
}

const STRUCTURED_DATA_TYPES = new Set([
  'extract_html_table',
  'extract_table_rows',
  'extract_table_columns',
  'extract_json_ld',
  'extract_microdata',
  'extract_open_graph',
  'extract_meta_tags',
  'extract_repeating_records',
  'build_structured_object',
]);

const DOM_PREVIEW_TYPES = new Set<PreviewStructuredNodeType>([
  'extract_html_table',
  'extract_table_rows',
  'extract_table_columns',
  'extract_json_ld',
  'extract_microdata',
  'extract_open_graph',
  'extract_meta_tags',
  'extract_repeating_records',
]);

export function isStructuredDataNodeType(nodeType: string): boolean {
  return STRUCTURED_DATA_TYPES.has(nodeType);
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

const MAX_PREVIEW_JSON_DEPTH = 5;
const MAX_PREVIEW_JSON_ENTRIES = 40;

const PreviewJsonTree: React.FC<{ value: unknown; depth?: number; label?: string }> = ({
  value,
  depth = 0,
  label,
}) => {
  const [expanded, setExpanded] = useState(depth < 2);

  if (value === null || value === undefined || typeof value !== 'object') {
    const formatted =
      typeof value === 'string'
        ? `"${value.length > 90 ? value.slice(0, 88) + '...' : value}"`
        : String(value);
    const colorClass =
      typeof value === 'string'
        ? 'text-emerald-700 dark:text-emerald-300'
        : typeof value === 'number'
        ? 'text-sky-700 dark:text-sky-300'
        : typeof value === 'boolean'
        ? 'text-amber-700 dark:text-amber-300'
        : 'text-slate-400';

    return (
      <div className="font-mono text-[10px] leading-relaxed break-all">
        {label !== undefined && (
          <span className="text-slate-500 dark:text-slate-400 mr-1">{label}:</span>
        )}
        <span className={colorClass}>{formatted}</span>
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries = isArray
    ? value.map((v, idx) => [String(idx), v] as const)
    : Object.entries(value as Record<string, unknown>);
  const truncated = entries.length > MAX_PREVIEW_JSON_ENTRIES;
  const visibleEntries = truncated ? entries.slice(0, MAX_PREVIEW_JSON_ENTRIES) : entries;

  if (depth >= MAX_PREVIEW_JSON_DEPTH) {
    return (
      <div className="font-mono text-[10px] text-slate-400">
        {label ? `${label}: ` : ''}
        {isArray ? `[Array(${entries.length})]` : `{Object(${entries.length})}`}
      </div>
    );
  }

  return (
    <div className="font-mono text-[10px]">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="inline-flex items-center gap-1 text-left text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400"
      >
        {expanded ? (
          <ChevronDown className="w-3 h-3 shrink-0" />
        ) : (
          <ChevronRight className="w-3 h-3 shrink-0" />
        )}
        {label !== undefined && <span className="font-semibold">{label}:</span>}
        <span className="text-slate-400 tabular-nums">
          {isArray ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </button>

      {expanded && (
        <div className="pl-3 ml-1 border-l border-slate-200 dark:border-slate-800 space-y-0.5 mt-0.5">
          {visibleEntries.map(([k, v]) => (
            <PreviewJsonTree key={k} label={k} value={v} depth={depth + 1} />
          ))}
          {truncated && (
            <div className="text-[10px] text-slate-400 italic">
              ...{entries.length - MAX_PREVIEW_JSON_ENTRIES} more entries omitted
            </div>
          )}
        </div>
      )}
    </div>
  );
};

interface TablePreviewShape {
  headers: string[];
  rows: string[][];
}

function buildTablePreviewShape(
  nodeType: string,
  sampleData: unknown,
  headersHint?: string[]
): TablePreviewShape | null {
  const MAX_COLS = 8;
  const MAX_ROWS = 10;

  if (
    nodeType === 'extract_html_table' &&
    sampleData &&
    typeof sampleData === 'object' &&
    !Array.isArray(sampleData)
  ) {
    const obj = sampleData as { headers?: unknown[]; rows?: unknown[]; rowObjects?: unknown[] };
    const headers = Array.isArray(obj.headers)
      ? obj.headers.map((h) => String(h ?? '')).slice(0, MAX_COLS)
      : (headersHint || []).slice(0, MAX_COLS);
    if (Array.isArray(obj.rows) && obj.rows.length > 0 && Array.isArray(obj.rows[0])) {
      const rows = (obj.rows as unknown[][]).slice(0, MAX_ROWS).map((row) =>
        headers.map((_, idx) => String(row[idx] ?? ''))
      );
      return { headers, rows };
    }
    if (Array.isArray(obj.rowObjects) && obj.rowObjects.length > 0) {
      const cols =
        headers.length > 0
          ? headers
          : Object.keys((obj.rowObjects[0] as Record<string, unknown>) || {}).slice(0, MAX_COLS);
      const rows = (obj.rowObjects as Record<string, unknown>[]).slice(0, MAX_ROWS).map((r) =>
        cols.map((col) => String(r?.[col] ?? ''))
      );
      return { headers: cols, rows };
    }
  }

  if (
    (nodeType === 'extract_table_rows' || nodeType === 'extract_repeating_records') &&
    Array.isArray(sampleData) &&
    sampleData.length > 0
  ) {
    const first = sampleData[0];
    if (Array.isArray(first)) {
      const colCount = Math.min(MAX_COLS, first.length);
      const headers =
        headersHint && headersHint.length >= colCount
          ? headersHint.slice(0, colCount)
          : Array.from({ length: colCount }, (_, idx) => `Column_${idx + 1}`);
      const rows = (sampleData as unknown[][]).slice(0, MAX_ROWS).map((row) =>
        headers.map((_, idx) => String(row[idx] ?? ''))
      );
      return { headers, rows };
    }
    if (first && typeof first === 'object') {
      const cols = (
        headersHint && headersHint.length > 0
          ? headersHint
          : Object.keys(first as Record<string, unknown>)
      ).slice(0, MAX_COLS);
      const rows = (sampleData as Record<string, unknown>[]).slice(0, MAX_ROWS).map((item) =>
        cols.map((col) => {
          const val = item?.[col];
          if (val === null || val === undefined) return '';
          return typeof val === 'object' ? JSON.stringify(val) : String(val);
        })
      );
      return { headers: cols, rows };
    }
  }

  if (
    nodeType === 'extract_table_columns' &&
    sampleData &&
    typeof sampleData === 'object' &&
    !Array.isArray(sampleData)
  ) {
    const colMap = sampleData as Record<string, unknown[]>;
    const cols = Object.keys(colMap).slice(0, MAX_COLS);
    if (cols.length === 0) return null;
    const rowCount = Math.min(
      MAX_ROWS,
      Math.max(...cols.map((c) => (Array.isArray(colMap[c]) ? colMap[c].length : 0)), 0)
    );
    const rows = Array.from({ length: rowCount }, (_, rowIdx) =>
      cols.map((col) => String(colMap[col]?.[rowIdx] ?? ''))
    );
    return { headers: cols, rows };
  }

  if (nodeType === 'extract_table_columns' && Array.isArray(sampleData)) {
    const colName = headersHint?.[0] || 'Value';
    const rows = sampleData.slice(0, MAX_ROWS).map((cell) => [String(cell ?? '')]);
    return { headers: [colName], rows };
  }

  return null;
}

export const StructuredDataProperties: React.FC<StructuredDataPropertiesProps> = ({
  selectedNode,
  workflow,
  updateNodeConfig,
}) => {
  const nodeType = selectedNode.data.nodeType;
  const config = (selectedNode.data.config || {}) as Record<string, unknown>;

  const [previewing, setPreviewing] = useState(false);
  const [previewResult, setPreviewResult] = useState<PreviewStructuredExtractionResult | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showRawPreviewJson, setShowRawPreviewJson] = useState(false);

  useEffect(() => {
    setPreviewing(false);
    setPreviewResult(null);
    setPreviewError(null);
    setShowRawPreviewJson(false);
  }, [selectedNode.id]);

  // Live local preview for build_structured_object
  const structuredObjectPreview = useMemo(() => {
    if (nodeType !== 'build_structured_object') return null;
    const vm = new VariableManager();
    for (const v of workflow.variables || []) {
      if (v.name?.trim()) {
        vm.setVariable(v.name.trim(), v.value);
      }
    }
    const availableOpts = collectWorkflowVariableOptions(workflow);
    for (const opt of availableOpts) {
      if (!vm.hasVariable(opt.name)) {
        if (opt.type === 'array') {
          vm.setVariable(opt.name, [{ sample: 'item' }]);
        } else if (opt.type === 'object') {
          vm.setVariable(opt.name, { sample: 'value' });
        } else if (opt.type === 'number') {
          vm.setVariable(opt.name, 0);
        } else if (opt.type === 'boolean') {
          vm.setVariable(opt.name, true);
        } else {
          vm.setVariable(opt.name, `<${opt.name}>`);
        }
      }
    }
    try {
      const res = buildStructuredObject(config as Partial<BuildStructuredObjectConfig>, vm, {
        allowMissingAsNull: true,
      });
      return { ok: true as const, ...res };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Unable to preview structured object.',
      };
    }
  }, [nodeType, config, workflow]);

  if (!isStructuredDataNodeType(nodeType)) {
    return null;
  }

  const variableName = typeof config.variableName === 'string' ? config.variableName : '';

  const handlePreviewExtraction = async () => {
    if (!DOM_PREVIEW_TYPES.has(nodeType as PreviewStructuredNodeType)) return;
    setPreviewing(true);
    setPreviewError(null);

    try {
      const res = await sendRuntimeMessage('PREVIEW_STRUCTURED_EXTRACTION', {
        nodeType: nodeType as PreviewStructuredNodeType,
        config,
      });
      if (res.ok) {
        setPreviewResult(res.data);
        if (res.data.error) {
          setPreviewError(res.data.error);
        }
      } else {
        setPreviewResult(null);
        setPreviewError(res.error.message || 'Unable to preview extraction on the active tab.');
      }
    } catch (err) {
      setPreviewResult(null);
      setPreviewError(err instanceof Error ? err.message : 'Extraction preview failed.');
    } finally {
      setPreviewing(false);
    }
  };

  const renderTableCommonSettings = () => {
    const selector = typeof config.selector === 'string' ? config.selector : 'table';
    const selectorType = config.selectorType === 'xpath' ? 'xpath' : 'css';
    return (
      <>
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Table Selector <span className="text-rose-500">*</span>
            </label>
            <select
              aria-label="Table Selector Type"
              value={selectorType}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  selectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
                })
              }
              className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-600 dark:text-slate-300"
            >
              <option value="css">CSS</option>
              <option value="xpath">XPath</option>
            </select>
          </div>
          <VariablePickerInput
            value={selector}
            onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
            workflow={workflow}
            placeholder="table.data-grid, #pricing-table"
            className="font-mono"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Header Row Index
            </label>
            <input
              type="number"
              min={0}
              max={50}
              disabled={config.hasHeaders === false}
              value={typeof config.headerRowIndex === 'number' ? config.headerRowIndex : 0}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  headerRowIndex: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Max Rows (1–500)
            </label>
            <input
              type="number"
              min={1}
              max={500}
              value={typeof config.maxRows === 'number' ? config.maxRows : 200}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  maxRows: Math.min(500, Math.max(1, Number(e.target.value) || 100)),
                })
              }
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.hasHeaders !== false}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { hasHeaders: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Has header row</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.trimWhitespace !== false}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { trimWhitespace: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Trim whitespace</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.normalizeWhitespace !== false}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { normalizeWhitespace: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Normalize spaces</span>
          </label>

          <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.required !== false}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { required: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Required table</span>
          </label>
        </div>
      </>
    );
  };

  const renderWaitAndTimeout = () => (
    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 gap-2 items-center">
      <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
        <input
          type="checkbox"
          checked={config.waitForElement !== false}
          onChange={(e) =>
            updateNodeConfig(selectedNode.id, { waitForElement: e.target.checked })
          }
          className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
        />
        <span>Wait for element</span>
      </label>
      <div>
        <label className="text-[10px] font-medium text-slate-500 dark:text-slate-400 block mb-0.5">
          Timeout (ms)
        </label>
        <input
          type="number"
          min={100}
          max={60000}
          step={500}
          value={typeof config.timeoutMs === 'number' ? config.timeoutMs : 5000}
          onChange={(e) =>
            updateNodeConfig(selectedNode.id, { timeoutMs: Number(e.target.value) || 5000 })
          }
          className="w-full px-2 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
        />
      </div>
    </div>
  );

  // Repeating Records field handlers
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
      id: `rf_${Date.now()}_${idx}`,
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

  // Structured Object Builder field handlers
  const objectFields: StructuredObjectFieldConfig[] = Array.isArray(config.fields)
    ? (config.fields as StructuredObjectFieldConfig[])
    : [];

  const handleUpdateObjectField = (
    fieldId: string,
    patch: Partial<StructuredObjectFieldConfig>
  ) => {
    const next = objectFields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f));
    updateNodeConfig(selectedNode.id, { fields: next });
  };

  const handleAddObjectField = () => {
    const idx = objectFields.length + 1;
    const newField: StructuredObjectFieldConfig = {
      id: `sf_${Date.now()}_${idx}`,
      key: `field_${idx}`,
      valueTemplate: '',
      valueType: 'auto',
    };
    updateNodeConfig(selectedNode.id, { fields: [...objectFields, newField] });
  };

  const handleRemoveObjectField = (fieldId: string) => {
    updateNodeConfig(selectedNode.id, {
      fields: objectFields.filter((f) => f.id !== fieldId),
    });
  };

  const tablePreviewShape =
    previewResult && previewResult.found
      ? buildTablePreviewShape(nodeType, previewResult.sampleData, previewResult.headers)
      : null;

  return (
    <div className="space-y-3 text-xs">
      {/* Shared Output Variable */}
      <div>
        <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
          Save Result Variable <span className="text-rose-500">*</span>
        </label>
        <input
          type="text"
          value={variableName}
          onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
          placeholder="structuredData"
          className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
      </div>

      {/* Extract HTML Table */}
      {nodeType === 'extract_html_table' && (
        <>
          {renderTableCommonSettings()}
          <div className="grid grid-cols-2 gap-2 items-center">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Format
              </label>
              <select
                value={
                  config.outputFormat === 'objects' || config.outputFormat === 'arrays'
                    ? config.outputFormat
                    : 'structured'
                }
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { outputFormat: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="structured">Structured (headers + rows + objects)</option>
                <option value="objects">Row Objects Array</option>
                <option value="arrays">2D Matrix Arrays</option>
              </select>
            </div>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300 pt-4">
              <input
                type="checkbox"
                checked={Boolean(config.includeFooter)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeFooter: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Include &lt;tfoot&gt;</span>
            </label>
          </div>
          {renderWaitAndTimeout()}
        </>
      )}

      {/* Extract Table Rows */}
      {nodeType === 'extract_table_rows' && (
        <>
          {renderTableCommonSettings()}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Start Row (0-based)
              </label>
              <input
                type="number"
                min={0}
                max={500}
                value={typeof config.startRow === 'number' ? config.startRow : 0}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    startRow: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Row Format
              </label>
              <select
                value={config.rowFormat === 'arrays' ? 'arrays' : 'objects'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    rowFormat: e.target.value === 'arrays' ? 'arrays' : 'objects',
                  })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="objects">Objects (keyed by header)</option>
                <option value="arrays">Cell Arrays</option>
              </select>
            </div>
          </div>
          {renderWaitAndTimeout()}
        </>
      )}

      {/* Extract Table Columns */}
      {nodeType === 'extract_table_columns' && (
        <>
          {renderTableCommonSettings()}
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Target Column Names or 0-based Indices (comma-separated, blank = all)
            </label>
            <input
              type="text"
              value={formatCsvList(config.columnNames)}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { columnNames: parseCsvList(e.target.value) })
              }
              placeholder="Name, Price, 0, 2"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Output Mode
            </label>
            <select
              value={config.outputMode === 'single_array' ? 'single_array' : 'map'}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  outputMode: e.target.value === 'single_array' ? 'single_array' : 'map',
                })
              }
              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="map">Column Map (&#123; colName: [...] &#125;)</option>
              <option value="single_array">Single Column Array ([...])</option>
            </select>
          </div>
          {renderWaitAndTimeout()}
        </>
      )}

      {/* Extract JSON-LD */}
      {nodeType === 'extract_json_ld' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Schema @type Filter
              </label>
              <VariablePickerInput
                value={(config.schemaType as string) || ''}
                onChange={(val) => updateNodeConfig(selectedNode.id, { schemaType: val })}
                workflow={workflow}
                placeholder="Product, Article, Event"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Block Index (0–100)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                disabled={Boolean(config.extractAll)}
                value={typeof config.index === 'number' ? config.index : 0}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { index: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 disabled:opacity-50"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Safe JSON Path (optional, e.g. offers[0].price)
            </label>
            <VariablePickerInput
              value={(config.jsonPath as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { jsonPath: val })}
              workflow={workflow}
              placeholder="offers[0].price or author.name"
              className="font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Selected Fields Projection (comma-separated, optional)
            </label>
            <input
              type="text"
              value={formatCsvList(config.selectedFields)}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { selectedFields: parseCsvList(e.target.value) })
              }
              placeholder="name, sku, offers.price"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.extractAll)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { extractAll: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Extract all blocks</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.flattenGraph !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { flattenGraph: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Flatten @graph</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.required)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { required: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Required match</span>
            </label>

            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-slate-500">Max KB:</span>
              <input
                type="number"
                min={1}
                max={512}
                value={Math.round(
                  (typeof config.maxOutputBytes === 'number' ? config.maxOutputBytes : 262144) / 1024
                )}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxOutputBytes: Math.min(512, Math.max(1, Number(e.target.value) || 256)) * 1024,
                  })
                }
                className="w-16 px-1.5 py-0.5 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
        </>
      )}

      {/* Extract Microdata */}
      {nodeType === 'extract_microdata' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              ItemType Filter (optional, e.g. Product)
            </label>
            <VariablePickerInput
              value={(config.itemTypeFilter as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { itemTypeFilter: val })}
              workflow={workflow}
              placeholder="Product or https://schema.org/Product"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Root Selector (optional)
              </label>
              <VariablePickerInput
                value={(config.rootSelector as string) || ''}
                onChange={(val) => updateNodeConfig(selectedNode.id, { rootSelector: val })}
                workflow={workflow}
                placeholder="main, #content"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Items (1–200)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={typeof config.maxItems === 'number' ? config.maxItems : 50}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxItems: Math.min(200, Math.max(1, Number(e.target.value) || 50)),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.multiple !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { multiple: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Return array of items</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeAttributes !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeAttributes: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Read content/href/src</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.trimWhitespace !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { trimWhitespace: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Trim whitespace</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.required)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { required: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Required match</span>
            </label>
          </div>
        </>
      )}

      {/* Extract Open Graph */}
      {nodeType === 'extract_open_graph' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Filter Open Graph Properties (comma-separated, blank = all og:*)
            </label>
            <input
              type="text"
              value={formatCsvList(config.properties)}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { properties: parseCsvList(e.target.value) })
              }
              placeholder="og:title, og:description, og:image"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.resolveUrls !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { resolveUrls: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Resolve relative og:image / og:url links</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.stripPrefix)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { stripPrefix: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Strip &ldquo;og:&rdquo; key prefix</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.required)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { required: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Require at least one Open Graph tag</span>
            </label>
          </div>
        </>
      )}

      {/* Extract Meta Tags */}
      {nodeType === 'extract_meta_tags' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Filter Meta Tag Names (comma-separated, blank = all)
            </label>
            <input
              type="text"
              value={formatCsvList(config.filterNames)}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { filterNames: parseCsvList(e.target.value) })
              }
              placeholder="description, keywords, canonical, twitter:title"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeStandard !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeStandard: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>name=...</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeProperty !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeProperty: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>property=...</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.includeHttpEquiv)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeHttpEquiv: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>http-equiv=...</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.preserveMultiple !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { preserveMultiple: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Keep arrays on repeats</span>
            </label>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={Boolean(config.required)}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { required: e.target.checked })
              }
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Require at least one meta tag</span>
          </label>
        </>
      )}

      {/* Extract Repeating Records */}
      {nodeType === 'extract_repeating_records' && (
        <>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Parent Container Selector <span className="text-rose-500">*</span>
              </label>
              <select
                aria-label="Container Selector Type"
                value={config.containerSelectorType === 'xpath' ? 'xpath' : 'css'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    containerSelectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
                  })
                }
                className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-600 dark:text-slate-300"
              >
                <option value="css">CSS</option>
                <option value="xpath">XPath</option>
              </select>
            </div>
            <VariablePickerInput
              value={(config.containerSelector as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { containerSelector: val })}
              workflow={workflow}
              placeholder=".product-card, tr.item-row"
              className="font-mono"
            />
          </div>

          {/* Field Mapping Editor */}
          <div className="space-y-2 pt-1">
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

            {repeatingFields.length === 0 ? (
              <div className="p-2.5 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 text-center">
                No record fields defined. Click &ldquo;Add Field&rdquo; to map title, price, or URL.
              </div>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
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
                        aria-label={`Remove field ${field.fieldName}`}
                        onClick={() => handleRemoveRepeatingField(field.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={field.selector}
                        onChange={(e) =>
                          handleUpdateRepeatingField(field.id, { selector: e.target.value })
                        }
                        placeholder="Relative CSS selector (.title, a, .)"
                        className="flex-1 min-w-0 px-2 py-1 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      {field.extractionType === 'attribute' && (
                        <input
                          type="text"
                          value={field.attributeName || ''}
                          onChange={(e) =>
                            handleUpdateRepeatingField(field.id, { attributeName: e.target.value })
                          }
                          placeholder="data-id"
                          className="w-24 px-2 py-1 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1 cursor-pointer text-[10px] text-slate-600 dark:text-slate-400">
                        <input
                          type="checkbox"
                          checked={Boolean(field.required)}
                          onChange={(e) =>
                            handleUpdateRepeatingField(field.id, { required: e.target.checked })
                          }
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Required</span>
                      </label>
                      {!field.required && (
                        <input
                          type="text"
                          value={field.defaultValue ?? ''}
                          onChange={(e) =>
                            handleUpdateRepeatingField(field.id, { defaultValue: e.target.value })
                          }
                          placeholder="Default if missing (blank = null)"
                          className="flex-1 px-2 py-0.5 font-mono text-[10px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                        />
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 items-center">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Records (1–500)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={typeof config.maxRecords === 'number' ? config.maxRecords : 50}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxRecords: Math.min(500, Math.max(1, Number(e.target.value) || 50)),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div className="space-y-1 pt-3">
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.skipEmptyRecords !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { skipEmptyRecords: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Skip empty records</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={config.required !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { required: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Require container</span>
              </label>
            </div>
          </div>

          {renderWaitAndTimeout()}
        </>
      )}

      {/* Build Structured Object */}
      {nodeType === 'build_structured_object' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Construction Mode
              </label>
              <select
                value={config.sourceMode === 'json_template' ? 'json_template' : 'fields'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    sourceMode: e.target.value === 'json_template' ? 'json_template' : 'fields',
                  })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="fields">Key / Value Fields Builder</option>
                <option value="json_template">Safe JSON Template</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Depth (2–32)
              </label>
              <input
                type="number"
                min={2}
                max={32}
                value={typeof config.maxDepth === 'number' ? config.maxDepth : 16}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxDepth: Math.min(32, Math.max(2, Number(e.target.value) || 16)),
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {config.sourceMode === 'json_template' ? (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                JSON Template (supports &#123;&#123;variable&#125;&#125; tokens)
              </label>
              <VariablePickerInput
                value={typeof config.jsonTemplate === 'string' ? config.jsonTemplate : '{}'}
                onChange={(val) => updateNodeConfig(selectedNode.id, { jsonTemplate: val })}
                workflow={workflow}
                multiline
                rows={5}
                placeholder={'{\n  "source": "{{pageUrl}}",\n  "items": "{{extractedRecords}}"\n}'}
                className="font-mono"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Object Properties ({objectFields.length})
                </span>
                <button
                  type="button"
                  onClick={handleAddObjectField}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 text-[10px] font-medium"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Property</span>
                </button>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
                {objectFields.map((field) => (
                  <div
                    key={field.id}
                    className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-1.5"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={field.key}
                        onChange={(e) =>
                          handleUpdateObjectField(field.id, { key: e.target.value })
                        }
                        placeholder="key or meta.title"
                        className="flex-1 min-w-0 px-2 py-1 font-mono text-[11px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                      <select
                        value={field.valueType || 'auto'}
                        onChange={(e) =>
                          handleUpdateObjectField(field.id, {
                            valueType: e.target.value as StructuredObjectFieldConfig['valueType'],
                          })
                        }
                        className="px-1.5 py-1 text-[10px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        <option value="auto">Auto</option>
                        <option value="string">String</option>
                        <option value="number">Number</option>
                        <option value="boolean">Boolean</option>
                        <option value="json">JSON</option>
                      </select>
                      <button
                        type="button"
                        aria-label={`Remove property ${field.key}`}
                        onClick={() => handleRemoveObjectField(field.id)}
                        className="p-1 text-slate-400 hover:text-rose-600 rounded"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    <VariablePickerInput
                      value={field.valueTemplate}
                      onChange={(val) =>
                        handleUpdateObjectField(field.id, { valueTemplate: val })
                      }
                      workflow={workflow}
                      placeholder="{{variableName}} or static value"
                      className="font-mono"
                    />
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(config.ignoreEmptyFields)}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { ignoreEmptyFields: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Skip empty / null fields</span>
              </label>
            </div>
          )}

          {/* Live Structured Object Preview */}
          {structuredObjectPreview && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Live Output Shape Preview
                </span>
                {structuredObjectPreview.ok && (
                  <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                    {structuredObjectPreview.fieldCount} fields &middot; {structuredObjectPreview.byteSize} B
                  </span>
                )}
              </div>

              {structuredObjectPreview.ok ? (
                <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 max-h-44 overflow-auto">
                  <PreviewJsonTree value={structuredObjectPreview.value} />
                  {structuredObjectPreview.warnings.length > 0 && (
                    <div className="mt-1.5 pt-1.5 border-t border-slate-200/70 dark:border-slate-800 text-[10px] text-amber-600 dark:text-amber-400 space-y-0.5">
                      {structuredObjectPreview.warnings.map((w, i) => (
                        <div key={i}>{w}</div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-2 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-[10px]">
                  {structuredObjectPreview.error}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Controlled DOM Extraction Preview Panel for the 8 DOM-based structured nodes */}
      {DOM_PREVIEW_TYPES.has(nodeType as PreviewStructuredNodeType) && (
        <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handlePreviewExtraction}
              disabled={previewing}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-[11px] font-medium transition disabled:opacity-60"
            >
              {previewing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : previewResult ? (
                <RefreshCw className="w-3.5 h-3.5" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span>
                {previewing
                  ? 'Inspecting Active Tab...'
                  : previewResult
                  ? 'Refresh Preview'
                  : 'Preview Extraction'}
              </span>
            </button>

            <span className="text-[10px] text-slate-400">Read-only on active tab</span>
          </div>

          {previewError && (
            <div className="p-2 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-[10px] flex items-start gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{previewError}</span>
            </div>
          )}

          {previewResult && !previewError && (
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {previewResult.summary}
                </div>
                <span className="text-[10px] font-mono text-slate-500 tabular-nums shrink-0">
                  {previewResult.count} matched
                </span>
              </div>

              {previewResult.warnings.length > 0 && (
                <div className="p-1.5 rounded border border-amber-200 dark:border-amber-800/60 bg-amber-50/60 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 text-[10px] space-y-0.5">
                  {previewResult.warnings.map((w, idx) => (
                    <div key={idx} className="flex items-start gap-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {previewResult.headers && previewResult.headers.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {previewResult.headers.slice(0, 10).map((h, i) => (
                    <span
                      key={`${h}-${i}`}
                      className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[10px] text-slate-600 dark:text-slate-300"
                    >
                      {h}
                    </span>
                  ))}
                </div>
              )}

              {tablePreviewShape && (
                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setShowRawPreviewJson((prev) => !prev)}
                    className="inline-flex items-center gap-1 text-[10px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <Table2 className="w-3 h-3" />
                    <span>{showRawPreviewJson ? 'Show Table View' : 'Show JSON View'}</span>
                  </button>
                </div>
              )}

              {tablePreviewShape && !showRawPreviewJson ? (
                <div className="overflow-x-auto max-h-52 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                  <table className="w-full text-left border-collapse text-[10px]">
                    <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 sticky top-0">
                      <tr>
                        {tablePreviewShape.headers.map((header, idx) => (
                          <th
                            key={`${header}-${idx}`}
                            className="px-2 py-1 font-semibold border-b border-slate-200 dark:border-slate-700 whitespace-nowrap"
                          >
                            {header}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {tablePreviewShape.rows.map((row, rIdx) => (
                        <tr key={rIdx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          {row.map((cell, cIdx) => (
                            <td
                              key={cIdx}
                              className="px-2 py-1 text-slate-700 dark:text-slate-300 max-w-[140px] truncate"
                              title={cell}
                            >
                              {cell || <span className="text-slate-300 dark:text-slate-600">-</span>}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 max-h-52 overflow-auto">
                  <PreviewJsonTree value={previewResult.sampleData} />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
