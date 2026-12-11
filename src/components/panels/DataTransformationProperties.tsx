import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Eye,
  FileCode2,
  GripVertical,
  Plus,
  RefreshCw,
  Table2,
  Trash2,
} from 'lucide-react';
import {
  discoverFieldSuggestions,
  runBoundedTransformationPreview,
} from '../../core/transformation/TransformationPreviewService';
import {
  AggregationMetricRule,
  AggregationOperation,
  ColumnMappingRule,
  CsvColumnConfig,
  DataConversionTargetType,
  FilterOperator,
  FilterRecordRule,
  InlineColumnTransform,
  NodeType,
  RenameFieldRule,
  SelectFieldRule,
  SortRule,
  TypeConversionRule,
  Workflow,
  WorkflowNode,
} from '../../core/workflow/schema';
import { useExecutionStore } from '../../state/executionStore';
import { collectWorkflowVariableOptions, VariablePickerInput } from './VariablePickerInput';

interface DataTransformationPropertiesProps {
  selectedNode: WorkflowNode;
  workflow: Workflow;
  updateNodeConfig: (nodeId: string, configPatch: Record<string, unknown>) => void;
}

const TRANSFORMATION_NODE_TYPES = new Set<string>([
  'clean_text',
  'remove_empty_values',
  'remove_empty_records',
  'normalize_data',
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
]);

export function isDataTransformationNodeType(nodeType: string): boolean {
  return TRANSFORMATION_NODE_TYPES.has(nodeType);
}

const FILTER_OPERATORS: Array<{ value: FilterOperator; label: string; needsValue?: boolean }> = [
  { value: 'equals', label: 'Equals (=)', needsValue: true },
  { value: 'not_equals', label: 'Not Equals (!=)', needsValue: true },
  { value: 'contains', label: 'Contains', needsValue: true },
  { value: 'not_contains', label: 'Does Not Contain', needsValue: true },
  { value: 'starts_with', label: 'Starts With', needsValue: true },
  { value: 'ends_with', label: 'Ends With', needsValue: true },
  { value: 'greater_than', label: 'Greater Than (>)', needsValue: true },
  { value: 'greater_than_or_equal', label: 'Greater or Equal (>=)', needsValue: true },
  { value: 'less_than', label: 'Less Than (<)', needsValue: true },
  { value: 'less_than_or_equal', label: 'Less or Equal (<=)', needsValue: true },
  { value: 'is_empty', label: 'Is Empty' },
  { value: 'is_not_empty', label: 'Is Not Empty' },
  { value: 'is_true', label: 'Is True' },
  { value: 'is_false', label: 'Is False' },
  { value: 'matches_regex', label: 'Matches Regex', needsValue: true },
];

const INLINE_TRANSFORMS: Array<{ value: InlineColumnTransform; label: string }> = [
  { value: 'none', label: 'None (Copy)' },
  { value: 'trim', label: 'Trim Whitespace' },
  { value: 'collapse_whitespace', label: 'Collapse Spaces' },
  { value: 'lowercase', label: 'Lowercase' },
  { value: 'uppercase', label: 'Uppercase' },
  { value: 'titlecase', label: 'Title Case' },
  { value: 'keep_text', label: 'Strip HTML / Decode Entities' },
  { value: 'resolve_url', label: 'Resolve Relative URL' },
  { value: 'to_number', label: 'Convert to Number' },
  { value: 'to_integer', label: 'Convert to Integer' },
  { value: 'to_boolean', label: 'Convert to Boolean' },
  { value: 'to_string', label: 'Convert to String' },
];

const AGGREGATION_OPS: Array<{ value: AggregationOperation; label: string }> = [
  { value: 'count', label: 'Count' },
  { value: 'unique_count', label: 'Unique Count' },
  { value: 'sum', label: 'Sum' },
  { value: 'average', label: 'Average' },
  { value: 'minimum', label: 'Minimum' },
  { value: 'maximum', label: 'Maximum' },
  { value: 'median', label: 'Median' },
];

const CONVERSION_TARGETS: DataConversionTargetType[] = [
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
  'null',
];

function formatCsvField(val: unknown): string {
  if (Array.isArray(val)) return val.join(', ');
  return typeof val === 'string' ? val : '';
}

function reorderArray<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, moved);
  return copy;
}

export const DataTransformationProperties: React.FC<DataTransformationPropertiesProps> = ({
  selectedNode,
  workflow,
  updateNodeConfig,
}) => {
  const nodeType = selectedNode.data.nodeType as NodeType;
  const config = (selectedNode.data.config || {}) as Record<string, any>;
  const snapshot = useExecutionStore((s) => s.snapshot);
  const [showPreview, setShowPreview] = useState(true);
  const [previewTick, setPreviewTick] = useState(0);
  const [dragColIndex, setDragColIndex] = useState<number | null>(null);

  const isExportNode =
    nodeType === 'generate_csv' || nodeType === 'generate_json' || nodeType === 'generate_text_file';

  const runtimeVars = useMemo(() => {
    const merged: Record<string, unknown> = {};
    for (const def of workflow.variables || []) {
      if (def.name) merged[def.name] = def.value;
    }
    if (snapshot?.variables) {
      Object.assign(merged, snapshot.variables);
    }
    return merged;
  }, [workflow.variables, snapshot?.variables]);

  const sourceData = useMemo(() => {
    const srcVar = typeof config.sourceVariable === 'string' ? config.sourceVariable.trim() : '';
    return srcVar && srcVar in runtimeVars ? runtimeVars[srcVar] : undefined;
  }, [config.sourceVariable, runtimeVars]);

  const fieldSuggestions = useMemo(
    () => discoverFieldSuggestions(sourceData),
    [sourceData]
  );

  const variableOptions = useMemo(() => collectWorkflowVariableOptions(workflow), [workflow]);

  const previewResult = useMemo(() => {
    void previewTick;
    if (!showPreview) return null;
    return runBoundedTransformationPreview(nodeType, config, runtimeVars);
  }, [showPreview, previewTick, nodeType, config, runtimeVars]);

  const datalistId = `qf-fields-${selectedNode.id}`;

  const renderFieldDatalist = () => (
    <datalist id={datalistId}>
      {fieldSuggestions.map((f) => (
        <option key={f} value={f} />
      ))}
    </datalist>
  );

  const renderVariableIOHeader = () => {
    const needsSingleSource =
      nodeType !== 'merge_objects' &&
      !(nodeType === 'generate_text_file' &&
        (config.contentMode === 'static' || config.contentMode === 'template'));

    return (
      <div className="space-y-2.5">
        {needsSingleSource && (
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Source Variable{' '}
              {nodeType !== 'generate_text_file' && <span className="text-rose-500">*</span>}
            </label>
            <VariablePickerInput
              value={(config.sourceVariable as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { sourceVariable: val })}
              workflow={workflow}
              wrapWithBraces={false}
              placeholder="allRecords"
              className="font-mono"
            />
          </div>
        )}

        <div className={isExportNode ? 'grid grid-cols-2 gap-2' : ''}>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              {isExportNode ? 'Content Variable' : 'Output Variable'}{' '}
              <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={(config.variableName as string) || ''}
              onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
              placeholder={isExportNode ? 'csvContent' : 'transformedData'}
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          {isExportNode && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                File Object Variable
              </label>
              <input
                type="text"
                value={(config.fileVariableName as string) || 'generatedFile'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { fileVariableName: e.target.value })
                }
                placeholder="generatedFile"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
        </div>
      </div>
    );
  };

  // Duplicate output field check for Map Columns
  const mapDuplicateOutputs = useMemo(() => {
    if (nodeType !== 'map_columns') return new Set<string>();
    const counts = new Map<string, number>();
    for (const m of (config.mappings || []) as ColumnMappingRule[]) {
      const k = (m.outputField || '').trim();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    }
    return new Set(
      Array.from(counts.entries())
        .filter(([, c]) => c > 1)
        .map(([k]) => k)
    );
  }, [nodeType, config.mappings]);

  return (
    <div className="space-y-3.5 text-xs">
      {renderFieldDatalist()}
      {renderVariableIOHeader()}

      {/* 1. CLEAN TEXT */}
      {nodeType === 'clean_text' && (
        <div className="space-y-3 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Target Fields (optional, comma-separated)
            </label>
            <input
              type="text"
              value={formatCsvField(config.targetFields)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { targetFields: e.target.value })}
              placeholder="title, description (empty = all string fields)"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {[
              { key: 'trimWhitespace', label: 'Trim whitespace', def: true },
              { key: 'collapseSpaces', label: 'Collapse extra spaces', def: true },
              { key: 'removeLineBreaks', label: 'Remove line breaks', def: false },
              { key: 'stripHtmlTags', label: 'Strip HTML tags', def: false },
              { key: 'decodeHtmlEntities', label: 'Decode HTML entities', def: true },
            ].map((opt) => (
              <label key={opt.key} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={opt.def ? config[opt.key] !== false : Boolean(config[opt.key])}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { [opt.key]: e.target.checked })
                  }
                  className="rounded text-cyan-600 focus:ring-0"
                />
                <span className="text-slate-700 dark:text-slate-300">{opt.label}</span>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Case Transform
              </label>
              <select
                value={config.caseTransform || 'none'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { caseTransform: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="none">Keep Original</option>
                <option value="lowercase">lowercase</option>
                <option value="uppercase">UPPERCASE</option>
                <option value="titlecase">Title Case</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Unicode Form
              </label>
              <select
                value={config.unicodeNormalize || 'NFC'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { unicodeNormalize: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="none">None</option>
                <option value="NFC">NFC (Canonical)</option>
                <option value="NFKC">NFKC (Compatibility)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Strip Unwanted Characters / Regex
            </label>
            <div className="grid grid-cols-3 gap-2">
              <select
                value={config.stripMode || 'none'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { stripMode: e.target.value })}
                className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="none">None</option>
                <option value="characters">Characters</option>
                <option value="regex">Regex</option>
              </select>
              {config.stripMode === 'characters' && (
                <input
                  type="text"
                  value={config.stripCharacters || ''}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { stripCharacters: e.target.value })
                  }
                  placeholder="$*#"
                  className="col-span-2 px-2 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              )}
              {config.stripMode === 'regex' && (
                <input
                  type="text"
                  value={config.stripPattern || ''}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { stripPattern: e.target.value })
                  }
                  placeholder="[^\w\s.]+"
                  className="col-span-2 px-2 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. REMOVE EMPTY VALUES */}
      {nodeType === 'remove_empty_values' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Target Fields (optional, blank = all keys)
            </label>
            <input
              type="text"
              value={formatCsvField(config.targetFields)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { targetFields: e.target.value })}
              placeholder="discount, notes"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { key: 'removeNull', label: 'Remove null', def: true },
              { key: 'removeUndefined', label: 'Remove undefined', def: true },
              { key: 'removeEmptyStrings', label: 'Remove ""', def: true },
              { key: 'removeWhitespaceStrings', label: 'Remove whitespace', def: true },
              { key: 'removeEmptyArrays', label: 'Remove []', def: false },
              { key: 'removeEmptyObjects', label: 'Remove {}', def: false },
              { key: 'preserveZero', label: 'Preserve numeric 0', def: true },
              { key: 'preserveFalse', label: 'Preserve boolean false', def: true },
              { key: 'recursive', label: 'Clean recursively', def: true },
            ].map((opt) => (
              <label key={opt.key} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={opt.def ? config[opt.key] !== false : Boolean(config[opt.key])}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { [opt.key]: e.target.checked })
                  }
                  className="rounded text-cyan-600 focus:ring-0"
                />
                <span className="text-slate-700 dark:text-slate-300">{opt.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* 3. REMOVE EMPTY RECORDS */}
      {nodeType === 'remove_empty_records' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Removal Rule
            </label>
            <select
              value={config.checkMode || 'all_fields_empty'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { checkMode: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="all_fields_empty">Remove when all fields are empty</option>
              <option value="any_required_empty">Remove when any required field is empty</option>
            </select>
          </div>
          {config.checkMode === 'any_required_empty' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Required Fields (comma-separated) <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={formatCsvField(config.requiredFields)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { requiredFields: e.target.value })
                }
                placeholder="title, price"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.preserveZero !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { preserveZero: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Preserve 0</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.preserveFalse !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { preserveFalse: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Preserve false</span>
            </label>
          </div>
        </div>
      )}

      {/* 4. NORMALIZE DATA */}
      {nodeType === 'normalize_data' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-1.5">
            {[
              { key: 'trimFieldNames', label: 'Trim field keys', def: true },
              { key: 'normalizeStrings', label: 'Normalize strings', def: true },
              { key: 'normalizeNumbers', label: 'Parse numeric text', def: false },
              { key: 'normalizeBooleans', label: 'Normalize yes/no/true', def: false },
              { key: 'normalizeDates', label: 'Normalize ISO dates', def: false },
              { key: 'normalizeUrls', label: 'Resolve relative URLs', def: false },
            ].map((opt) => (
              <label key={opt.key} className="flex items-center gap-1.5 text-[11px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={opt.def ? config[opt.key] !== false : Boolean(config[opt.key])}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { [opt.key]: e.target.checked })
                  }
                  className="rounded text-cyan-600 focus:ring-0"
                />
                <span className="text-slate-700 dark:text-slate-300">{opt.label}</span>
              </label>
            ))}
          </div>
          {config.normalizeUrls && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Base URL for Relative Links
              </label>
              <input
                type="text"
                value={config.baseUrl || ''}
                onChange={(e) => updateNodeConfig(selectedNode.id, { baseUrl: e.target.value })}
                placeholder="https://example.com"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Unicode Form
              </label>
              <select
                value={config.unicodeForm || 'NFC'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { unicodeForm: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="none">None</option>
                <option value="NFC">NFC</option>
                <option value="NFKC">NFKC</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Target Fields
              </label>
              <input
                type="text"
                value={formatCsvField(config.targetFields)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { targetFields: e.target.value })
                }
                placeholder="all fields"
                className="w-full px-2 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
        </div>
      )}

      {/* 5. FILTER RECORDS */}
      {nodeType === 'filter_records' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Match:
              </span>
              <select
                value={config.logicOperator || 'AND'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { logicOperator: e.target.value })
                }
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-semibold"
              >
                <option value="AND">ALL rules (AND)</option>
                <option value="OR">ANY rule (OR)</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                const cur = (config.rules || []) as FilterRecordRule[];
                updateNodeConfig(selectedNode.id, {
                  rules: [
                    ...cur,
                    {
                      id: `fr_${Date.now()}_${cur.length}`,
                      field: fieldSuggestions[0] || 'price',
                      operator: 'is_not_empty',
                      value: '',
                    },
                  ],
                });
              }}
              className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1 hover:bg-cyan-100"
            >
              <Plus className="w-3 h-3" /> Add Rule
            </button>
          </div>

          <div className="space-y-2">
            {((config.rules || []) as FilterRecordRule[]).map((rule, idx) => {
              const opDef = FILTER_OPERATORS.find((o) => o.value === rule.operator);
              return (
                <div
                  key={rule.id || idx}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      list={datalistId}
                      value={rule.field}
                      onChange={(e) => {
                        const next = [...((config.rules || []) as FilterRecordRule[])];
                        next[idx] = { ...rule, field: e.target.value };
                        updateNodeConfig(selectedNode.id, { rules: next });
                      }}
                      placeholder="field.path"
                      className="flex-1 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = ((config.rules || []) as FilterRecordRule[]).filter(
                          (_, i) => i !== idx
                        );
                        updateNodeConfig(selectedNode.id, { rules: next });
                      }}
                      className="p-1 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={rule.operator}
                      onChange={(e) => {
                        const next = [...((config.rules || []) as FilterRecordRule[])];
                        next[idx] = { ...rule, operator: e.target.value as FilterOperator };
                        updateNodeConfig(selectedNode.id, { rules: next });
                      }}
                      className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {FILTER_OPERATORS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    {opDef?.needsValue && (
                      <input
                        type="text"
                        value={rule.value || ''}
                        onChange={(e) => {
                          const next = [...((config.rules || []) as FilterRecordRule[])];
                          next[idx] = { ...rule, value: e.target.value };
                          updateNodeConfig(selectedNode.id, { rules: next });
                        }}
                        placeholder="Value..."
                        className="px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 6. SORT RECORDS */}
      {nodeType === 'sort_records' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Sort Order Rules
            </span>
            <button
              type="button"
              onClick={() => {
                const cur = (config.sortRules || []) as SortRule[];
                updateNodeConfig(selectedNode.id, {
                  sortRules: [
                    ...cur,
                    {
                      id: `sr_${Date.now()}_${cur.length}`,
                      field: fieldSuggestions[0] || 'price',
                      direction: 'asc',
                      dataType: 'auto',
                      missingPosition: 'last',
                      caseInsensitive: true,
                    },
                  ],
                });
              }}
              className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Sort Field
            </button>
          </div>
          {((config.sortRules || []) as SortRule[]).map((rule, idx) => (
            <div
              key={rule.id || idx}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-1.5"
            >
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  list={datalistId}
                  value={rule.field}
                  onChange={(e) => {
                    const next = [...((config.sortRules || []) as SortRule[])];
                    next[idx] = { ...rule, field: e.target.value };
                    updateNodeConfig(selectedNode.id, { sortRules: next });
                  }}
                  placeholder="field"
                  className="flex-1 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() =>
                    updateNodeConfig(selectedNode.id, {
                      sortRules: reorderArray(config.sortRules || [], idx, idx - 1),
                    })
                  }
                  className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                >
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  disabled={idx === (config.sortRules || []).length - 1}
                  onClick={() =>
                    updateNodeConfig(selectedNode.id, {
                      sortRules: reorderArray(config.sortRules || [], idx, idx + 1),
                    })
                  }
                  className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                >
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateNodeConfig(selectedNode.id, {
                      sortRules: (config.sortRules || []).filter((_: any, i: number) => i !== idx),
                    })
                  }
                  className="p-1 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <select
                  value={rule.direction}
                  onChange={(e) => {
                    const next = [...(config.sortRules || [])];
                    next[idx] = { ...rule, direction: e.target.value as 'asc' | 'desc' };
                    updateNodeConfig(selectedNode.id, { sortRules: next });
                  }}
                  className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="asc">Asc ↑</option>
                  <option value="desc">Desc ↓</option>
                </select>
                <select
                  value={rule.dataType || 'auto'}
                  onChange={(e) => {
                    const next = [...(config.sortRules || [])];
                    next[idx] = { ...rule, dataType: e.target.value as SortRule['dataType'] };
                    updateNodeConfig(selectedNode.id, { sortRules: next });
                  }}
                  className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="auto">Auto</option>
                  <option value="string">Text</option>
                  <option value="number">Number</option>
                  <option value="date">Date</option>
                </select>
                <select
                  value={rule.missingPosition || 'last'}
                  onChange={(e) => {
                    const next = [...(config.sortRules || [])];
                    next[idx] = { ...rule, missingPosition: e.target.value as 'first' | 'last' };
                    updateNodeConfig(selectedNode.id, { sortRules: next });
                  }}
                  className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="last">Empty Last</option>
                  <option value="first">Empty First</option>
                </select>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 7. SELECT FIELDS */}
      {nodeType === 'select_fields' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Fields to Keep
            </span>
            <button
              type="button"
              onClick={() => {
                const cur = (config.fields || []) as SelectFieldRule[];
                updateNodeConfig(selectedNode.id, {
                  fields: [
                    ...cur,
                    { id: `sf_${Date.now()}_${cur.length}`, sourceField: '', alias: '' },
                  ],
                });
              }}
              className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Field
            </button>
          </div>
          {((config.fields || []) as SelectFieldRule[]).map((f, idx) => (
            <div key={f.id || idx} className="flex items-center gap-1.5">
              <input
                type="text"
                list={datalistId}
                value={f.sourceField}
                onChange={(e) => {
                  const next = [...(config.fields || [])];
                  next[idx] = { ...f, sourceField: e.target.value };
                  updateNodeConfig(selectedNode.id, { fields: next });
                }}
                placeholder="source.path"
                className="flex-1 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="text"
                value={f.alias || ''}
                onChange={(e) => {
                  const next = [...(config.fields || [])];
                  next[idx] = { ...f, alias: e.target.value };
                  updateNodeConfig(selectedNode.id, { fields: next });
                }}
                placeholder="alias (opt)"
                className="w-24 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() =>
                  updateNodeConfig(selectedNode.id, {
                    fields: (config.fields || []).filter((_: any, i: number) => i !== idx),
                  })
                }
                className="p-1 text-slate-400 hover:text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.preserveNestedStructure)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { preserveNestedStructure: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Preserve nested path</span>
            </label>
            <select
              value={config.missingFieldBehavior || 'omit'}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { missingFieldBehavior: e.target.value })
              }
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="omit">Missing: Omit</option>
              <option value="null">Missing: null</option>
              <option value="empty_string">Missing: ""</option>
              <option value="error">Missing: Fail</option>
            </select>
          </div>
        </div>
      )}

      {/* 8. RENAME FIELDS */}
      {nodeType === 'rename_fields' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Field Rename Pairs
            </span>
            <button
              type="button"
              onClick={() => {
                const cur = (config.mappings || []) as RenameFieldRule[];
                updateNodeConfig(selectedNode.id, {
                  mappings: [
                    ...cur,
                    { id: `rf_${Date.now()}_${cur.length}`, from: '', to: '' },
                  ],
                });
              }}
              className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Rename
            </button>
          </div>
          {((config.mappings || []) as RenameFieldRule[]).map((m, idx) => (
            <div key={m.id || idx} className="flex items-center gap-1.5">
              <input
                type="text"
                list={datalistId}
                value={m.from}
                onChange={(e) => {
                  const next = [...(config.mappings || [])];
                  next[idx] = { ...m, from: e.target.value };
                  updateNodeConfig(selectedNode.id, { mappings: next });
                }}
                placeholder="from_field"
                className="flex-1 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <span className="text-slate-400">→</span>
              <input
                type="text"
                value={m.to}
                onChange={(e) => {
                  const next = [...(config.mappings || [])];
                  next[idx] = { ...m, to: e.target.value };
                  updateNodeConfig(selectedNode.id, { mappings: next });
                }}
                placeholder="toField"
                className="flex-1 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() =>
                  updateNodeConfig(selectedNode.id, {
                    mappings: (config.mappings || []).filter((_: any, i: number) => i !== idx),
                  })
                }
                className="p-1 text-slate-400 hover:text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Target Conflict Policy
            </label>
            <select
              value={config.conflictPolicy || 'overwrite'}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { conflictPolicy: e.target.value })
              }
              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="overwrite">Overwrite existing target</option>
              <option value="skip">Skip rename if target exists</option>
              <option value="error">Fail on collision</option>
            </select>
          </div>
        </div>
      )}

      {/* 9. MERGE OBJECTS */}
      {nodeType === 'merge_objects' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Source Variables (comma-separated) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={formatCsvField(config.sourceVariables)}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  sourceVariables: e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean),
                })
              }
              placeholder="varA, varB"
              className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            {variableOptions.length > 0 && (
              <div className="flex flex-wrap gap-1 mt-1.5">
                {variableOptions.slice(0, 6).map((opt) => (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => {
                      const cur = Array.isArray(config.sourceVariables)
                        ? config.sourceVariables
                        : [];
                      if (!cur.includes(opt.name)) {
                        updateNodeConfig(selectedNode.id, {
                          sourceVariables: [...cur, opt.name],
                        });
                      }
                    }}
                    className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 hover:bg-cyan-50 text-[10px] font-mono"
                  >
                    + {opt.name}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Merge Mode
              </label>
              <select
                value={config.mergeMode || 'deep_object'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { mergeMode: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="deep_object">Deep Merge Objects</option>
                <option value="shallow_object">Shallow Merge Objects</option>
                <option value="append_arrays">Append Arrays</option>
                <option value="records_by_key">Merge Records by Key</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Conflict Strategy
              </label>
              <select
                value={config.conflictStrategy || 'keep_last'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { conflictStrategy: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="keep_last">Keep Last</option>
                <option value="keep_first">Keep First</option>
                <option value="prefer_non_empty">Prefer Non-Empty</option>
                <option value="error">Fail on Conflict</option>
              </select>
            </div>
          </div>

          {config.mergeMode === 'records_by_key' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Match Key Field <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={config.matchKey || ''}
                onChange={(e) => updateNodeConfig(selectedNode.id, { matchKey: e.target.value })}
                placeholder="id or sku"
                className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
        </div>
      )}

      {/* 10. SPLIT DATA */}
      {nodeType === 'split_data' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Split Mode
            </label>
            <select
              value={config.splitMode || 'fixed_size'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { splitMode: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="fixed_size">Fixed Chunk Size</option>
              <option value="group_count">Number of Balanced Groups</option>
              <option value="by_field">Split by Field Value</option>
            </select>
          </div>
          {config.splitMode === 'by_field' ? (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                list={datalistId}
                value={config.splitField || ''}
                onChange={(e) => updateNodeConfig(selectedNode.id, { splitField: e.target.value })}
                placeholder="category"
                className="px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="text"
                value={config.emptyFieldGroupName || 'Uncategorized'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { emptyFieldGroupName: e.target.value })
                }
                placeholder="Uncategorized"
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          ) : config.splitMode === 'group_count' ? (
            <input
              type="number"
              min={1}
              value={config.groupCount ?? 2}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  groupCount: Math.max(1, parseInt(e.target.value, 10) || 2),
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          ) : (
            <input
              type="number"
              min={1}
              value={config.chunkSize ?? 10}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  chunkSize: Math.max(1, parseInt(e.target.value, 10) || 10),
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          )}
        </div>
      )}

      {/* 11. GROUP RECORDS */}
      {nodeType === 'group_records' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Group By Fields (comma-separated) <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={formatCsvField(config.groupByFields)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { groupByFields: e.target.value })}
              placeholder="category, brand"
              className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.nestedGrouping)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { nestedGrouping: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Nested groups</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.includeCounts)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeCounts: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Include group counts</span>
            </label>
          </div>
        </div>
      )}

      {/* 12. AGGREGATE DATA */}
      {nodeType === 'aggregate_data' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Group By Field (optional)
              </label>
              <input
                type="text"
                list={datalistId}
                value={config.groupByField || ''}
                onChange={(e) => updateNodeConfig(selectedNode.id, { groupByField: e.target.value })}
                placeholder="category"
                className="w-full px-2 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Non-Numeric Values
              </label>
              <select
                value={config.invalidNumericPolicy || 'ignore'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { invalidNumericPolicy: e.target.value })
                }
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="ignore">Ignore invalid values</option>
                <option value="fail">Fail on invalid value</option>
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Summary Metrics
            </span>
            <button
              type="button"
              onClick={() => {
                const cur = (config.metrics || []) as AggregationMetricRule[];
                updateNodeConfig(selectedNode.id, {
                  metrics: [
                    ...cur,
                    {
                      id: `ag_${Date.now()}_${cur.length}`,
                      operation: 'sum',
                      field: fieldSuggestions[0] || 'price',
                      outputField: `metric_${cur.length + 1}`,
                    },
                  ],
                });
              }}
              className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Metric
            </button>
          </div>
          {((config.metrics || []) as AggregationMetricRule[]).map((m, idx) => (
            <div key={m.id || idx} className="grid grid-cols-12 gap-1 items-center">
              <select
                value={m.operation}
                onChange={(e) => {
                  const next = [...(config.metrics || [])];
                  next[idx] = { ...m, operation: e.target.value as AggregationOperation };
                  updateNodeConfig(selectedNode.id, { metrics: next });
                }}
                className="col-span-4 px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {AGGREGATION_OPS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                list={datalistId}
                value={m.field}
                onChange={(e) => {
                  const next = [...(config.metrics || [])];
                  next[idx] = { ...m, field: e.target.value };
                  updateNodeConfig(selectedNode.id, { metrics: next });
                }}
                placeholder="field"
                className="col-span-3 px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <input
                type="text"
                value={m.outputField}
                onChange={(e) => {
                  const next = [...(config.metrics || [])];
                  next[idx] = { ...m, outputField: e.target.value };
                  updateNodeConfig(selectedNode.id, { metrics: next });
                }}
                placeholder="outKey"
                className="col-span-4 px-1.5 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <button
                type="button"
                onClick={() =>
                  updateNodeConfig(selectedNode.id, {
                    metrics: (config.metrics || []).filter((_: any, i: number) => i !== idx),
                  })
                }
                className="col-span-1 p-1 text-slate-400 hover:text-rose-500"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* 13. FORMAT NUMBERS */}
      {nodeType === 'format_numbers' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Target Numeric Fields
            </label>
            <input
              type="text"
              value={formatCsvField(config.targetFields)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { targetFields: e.target.value })}
              placeholder="price, discount"
              className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Style</label>
              <select
                value={config.style || 'decimal'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { style: e.target.value })}
                className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="decimal">Decimal</option>
                <option value="currency">Currency Label</option>
                <option value="percent">Percent</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Decimals</label>
              <input
                type="number"
                min={0}
                max={10}
                value={config.decimals ?? 2}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { decimals: parseInt(e.target.value, 10) || 0 })
                }
                className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Locale</label>
              <input
                type="text"
                value={config.locale || 'en-US'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { locale: e.target.value })}
                placeholder="en-US"
                className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          {config.style === 'currency' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                ISO Currency Code (Display Only)
              </label>
              <input
                type="text"
                maxLength={3}
                value={config.currencyCode || 'USD'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { currencyCode: e.target.value.toUpperCase() })
                }
                className="w-full px-2.5 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.useGrouping !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { useGrouping: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Thousands separator</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.keepOriginalField)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { keepOriginalField: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Keep _raw field</span>
            </label>
          </div>
        </div>
      )}

      {/* 14. FORMAT DATES */}
      {nodeType === 'format_dates' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Target Date Fields
            </label>
            <input
              type="text"
              value={formatCsvField(config.targetFields)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { targetFields: e.target.value })}
              placeholder="createdAt, updatedAt"
              className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Explicit Input Format</label>
              <select
                value={config.inputFormat || 'iso'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { inputFormat: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="iso">ISO 8601</option>
                <option value="yyyy-mm-dd">YYYY-MM-DD</option>
                <option value="dd/mm/yyyy">DD/MM/YYYY</option>
                <option value="mm/dd/yyyy">MM/DD/YYYY</option>
                <option value="yyyy-mm-dd_hh_mm_ss">YYYY-MM-DD HH:mm:ss</option>
                <option value="timestamp_ms">Unix Timestamp (ms)</option>
                <option value="timestamp_s">Unix Timestamp (sec)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Output Format</label>
              <select
                value={config.outputFormat || 'date_only'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { outputFormat: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="date_only">YYYY-MM-DD</option>
                <option value="iso">ISO String</option>
                <option value="datetime">YYYY-MM-DD HH:mm:ss</option>
                <option value="time_only">HH:mm:ss</option>
                <option value="long_date">Localized Long Date</option>
                <option value="timestamp_ms">Timestamp (ms)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Timezone</label>
              <input
                type="text"
                value={config.timezone || 'UTC'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { timezone: e.target.value })}
                placeholder="UTC"
                className="w-full px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">On Invalid Date</label>
              <select
                value={config.invalidDateBehavior || 'fail'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { invalidDateBehavior: e.target.value })
                }
                className="w-full px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="fail">Fail Explicitly</option>
                <option value="keep">Keep Original</option>
                <option value="null">Set null</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* 15. REPLACE TEXT */}
      {nodeType === 'replace_text' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Match Mode</label>
              <select
                value={config.matchMode || 'exact'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { matchMode: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="exact">Exact Literal Text</option>
                <option value="regex">Safe Regex</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Target Fields</label>
              <input
                type="text"
                value={formatCsvField(config.targetFields)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { targetFields: e.target.value })
                }
                placeholder="all string fields"
                className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Search Pattern <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={config.searchPattern || ''}
              onChange={(e) => updateNodeConfig(selectedNode.id, { searchPattern: e.target.value })}
              placeholder={config.matchMode === 'regex' ? '\\s+' : 'old-text'}
              className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Replace With
            </label>
            <input
              type="text"
              value={config.replaceWith ?? ''}
              onChange={(e) => updateNodeConfig(selectedNode.id, { replaceWith: e.target.value })}
              placeholder="replacement"
              className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.replaceAll !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { replaceAll: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Replace all matches</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.caseSensitive)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { caseSensitive: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Case-sensitive</span>
            </label>
          </div>
        </div>
      )}

      {/* 16. EXTRACT TEXT PATTERNS */}
      {nodeType === 'extract_text_patterns' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Pattern Preset</label>
              <select
                value={config.preset || 'custom'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { preset: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="custom">Custom Regex</option>
                <option value="emails">Emails</option>
                <option value="urls">URLs (http/https)</option>
                <option value="numbers">Numbers</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Output Mode</label>
              <select
                value={config.outputMode || 'matches'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { outputMode: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="matches">Extracted Matches Array</option>
                <option value="attach_to_records">Attach Field to Records</option>
              </select>
            </div>
          </div>
          {(!config.preset || config.preset === 'custom') && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Regex Pattern <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={config.pattern || ''}
                onChange={(e) => updateNodeConfig(selectedNode.id, { pattern: e.target.value })}
                placeholder="SKU-(\d+)"
                className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              list={datalistId}
              value={config.sourceField || ''}
              onChange={(e) => updateNodeConfig(selectedNode.id, { sourceField: e.target.value })}
              placeholder="sourceField (optional)"
              className="px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            {config.outputMode === 'attach_to_records' ? (
              <input
                type="text"
                value={config.outputFieldName || 'matches'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { outputFieldName: e.target.value })
                }
                placeholder="matches"
                className="px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            ) : (
              <input
                type="text"
                value={String(config.captureGroup ?? 0)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    captureGroup: /^\d+$/.test(e.target.value)
                      ? Number(e.target.value)
                      : e.target.value,
                  })
                }
                placeholder="Group 0 or name"
                className="px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            )}
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.extractAll !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { extractAll: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Extract all matches</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.includeNamedGroups)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeNamedGroups: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Return named groups</span>
            </label>
          </div>
        </div>
      )}

      {/* 17. CONVERT DATA TYPES */}
      {nodeType === 'convert_data_types' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
              Type Conversion Rules
            </span>
            <button
              type="button"
              onClick={() => {
                const cur = (config.rules || []) as TypeConversionRule[];
                updateNodeConfig(selectedNode.id, {
                  rules: [
                    ...cur,
                    {
                      id: `tc_${Date.now()}_${cur.length}`,
                      field: fieldSuggestions[0] || 'price',
                      targetType: 'number',
                    },
                  ],
                });
              }}
              className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1"
            >
              <Plus className="w-3 h-3" /> Add Rule
            </button>
          </div>
          {((config.rules || []) as TypeConversionRule[]).map((r, idx) => (
            <div key={r.id || idx} className="flex items-center gap-1.5">
              <input
                type="text"
                list={datalistId}
                value={r.field}
                onChange={(e) => {
                  const next = [...(config.rules || [])];
                  next[idx] = { ...r, field: e.target.value };
                  updateNodeConfig(selectedNode.id, { rules: next });
                }}
                placeholder="field"
                className="flex-1 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
              <select
                value={r.targetType}
                onChange={(e) => {
                  const next = [...(config.rules || [])];
                  next[idx] = { ...r, targetType: e.target.value as DataConversionTargetType };
                  updateNodeConfig(selectedNode.id, { rules: next });
                }}
                className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {CONVERSION_TARGETS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  updateNodeConfig(selectedNode.id, {
                    rules: (config.rules || []).filter((_: any, i: number) => i !== idx),
                  })
                }
                className="p-1 text-slate-400 hover:text-rose-500"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={config.emptyValuePolicy || 'keep_null'}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, { emptyValuePolicy: e.target.value })
              }
              className="px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="keep_null">Empty → null</option>
              <option value="use_default">Empty → default</option>
              <option value="fail">Empty → Fail</option>
            </select>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.strictValidation !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { strictValidation: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Strict validation</span>
            </label>
          </div>
        </div>
      )}

      {/* 18. MAP COLUMNS (Full Visual Column Mapper) */}
      {nodeType === 'map_columns' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
              <Table2 className="w-3.5 h-3.5 text-cyan-600" />
              Column Mapper
            </span>
            <div className="flex items-center gap-1.5">
              {fieldSuggestions.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const existingSrc = new Set(
                      ((config.mappings || []) as ColumnMappingRule[]).map((m) => m.sourceField)
                    );
                    const additions: ColumnMappingRule[] = fieldSuggestions
                      .filter((f) => !f.includes('.') && !existingSrc.has(f))
                      .slice(0, 8)
                      .map((f, i) => ({
                        id: `cm_auto_${Date.now()}_${i}`,
                        sourceField: f,
                        outputField: f,
                        transform: 'none',
                      }));
                    if (additions.length > 0) {
                      updateNodeConfig(selectedNode.id, {
                        mappings: [...(config.mappings || []), ...additions],
                      });
                    }
                  }}
                  className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-[10px] font-medium hover:bg-slate-200"
                >
                  Auto-Add Fields
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const cur = (config.mappings || []) as ColumnMappingRule[];
                  updateNodeConfig(selectedNode.id, {
                    mappings: [
                      ...cur,
                      {
                        id: `cm_${Date.now()}_${cur.length}`,
                        sourceField: '',
                        outputField: `column_${cur.length + 1}`,
                        transform: 'trim',
                        defaultValue: '',
                        required: false,
                      },
                    ],
                  });
                }}
                className="px-2 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Add Column
              </button>
            </div>
          </div>

          {mapDuplicateOutputs.size > 0 && (
            <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>
                Duplicate output column name(s): {Array.from(mapDuplicateOutputs).join(', ')}
              </span>
            </div>
          )}

          <div className="space-y-2">
            {((config.mappings || []) as ColumnMappingRule[]).map((rule, idx) => {
              const isDup = mapDuplicateOutputs.has((rule.outputField || '').trim());
              return (
                <div
                  key={rule.id || idx}
                  draggable
                  onDragStart={() => setDragColIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (dragColIndex !== null && dragColIndex !== idx) {
                      updateNodeConfig(selectedNode.id, {
                        mappings: reorderArray(config.mappings || [], dragColIndex, idx),
                      });
                    }
                    setDragColIndex(null);
                  }}
                  className={`p-2 rounded-xl border space-y-1.5 bg-slate-50/70 dark:bg-slate-950/50 ${
                    isDup
                      ? 'border-rose-400 dark:border-rose-700'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-1">
                    <span
                      title="Drag to reorder column"
                      className="cursor-grab text-slate-400 hover:text-slate-600 p-0.5"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                    <input
                      type="text"
                      list={datalistId}
                      value={rule.sourceField}
                      onChange={(e) => {
                        const next = [...(config.mappings || [])];
                        next[idx] = { ...rule, sourceField: e.target.value };
                        updateNodeConfig(selectedNode.id, { mappings: next });
                      }}
                      placeholder="source.field"
                      className="flex-1 min-w-0 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <span className="text-slate-400">→</span>
                    <input
                      type="text"
                      value={rule.outputField}
                      onChange={(e) => {
                        const next = [...(config.mappings || [])];
                        next[idx] = { ...rule, outputField: e.target.value };
                        updateNodeConfig(selectedNode.id, { mappings: next });
                      }}
                      placeholder="OutputColumn"
                      className="flex-1 min-w-0 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                    <button
                      type="button"
                      aria-label={`Move column ${idx + 1} up`}
                      disabled={idx === 0}
                      onClick={() =>
                        updateNodeConfig(selectedNode.id, {
                          mappings: reorderArray(config.mappings || [], idx, idx - 1),
                        })
                      }
                      className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move column ${idx + 1} down`}
                      disabled={idx === (config.mappings || []).length - 1}
                      onClick={() =>
                        updateNodeConfig(selectedNode.id, {
                          mappings: reorderArray(config.mappings || [], idx, idx + 1),
                        })
                      }
                      className="p-0.5 text-slate-400 hover:text-slate-700 disabled:opacity-30"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove column ${idx + 1}`}
                      onClick={() =>
                        updateNodeConfig(selectedNode.id, {
                          mappings: (config.mappings || []).filter((_: any, i: number) => i !== idx),
                        })
                      }
                      className="p-0.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={rule.transform || 'none'}
                      onChange={(e) => {
                        const next = [...(config.mappings || [])];
                        next[idx] = {
                          ...rule,
                          transform: e.target.value as InlineColumnTransform,
                        };
                        updateNodeConfig(selectedNode.id, { mappings: next });
                      }}
                      className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {INLINE_TRANSFORMS.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={rule.defaultValue || ''}
                      onChange={(e) => {
                        const next = [...(config.mappings || [])];
                        next[idx] = { ...rule, defaultValue: e.target.value };
                        updateNodeConfig(selectedNode.id, { mappings: next });
                      }}
                      placeholder="Default if empty"
                      className="px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-[10px] text-slate-600 dark:text-slate-400 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(rule.required)}
                        onChange={(e) => {
                          const next = [...(config.mappings || [])];
                          next[idx] = { ...rule, required: e.target.checked };
                          updateNodeConfig(selectedNode.id, { mappings: next });
                        }}
                        className="rounded text-cyan-600 focus:ring-0"
                      />
                      <span>Required column</span>
                    </label>
                    {rule.transform === 'resolve_url' && (
                      <input
                        type="text"
                        value={rule.baseUrl || ''}
                        onChange={(e) => {
                          const next = [...(config.mappings || [])];
                          next[idx] = { ...rule, baseUrl: e.target.value };
                          updateNodeConfig(selectedNode.id, { mappings: next });
                        }}
                        placeholder="Base URL (https://...)"
                        className="flex-1 px-2 py-0.5 font-mono text-[10px] rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.includeUnmappedFields)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeUnmappedFields: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Keep unmapped fields</span>
            </label>
          </div>
        </div>
      )}

      {/* 19. GENERATE CSV */}
      {nodeType === 'generate_csv' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Filename Metadata <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.filename as string) || 'export.csv'}
              onChange={(val) => updateNodeConfig(selectedNode.id, { filename: val })}
              workflow={workflow}
              placeholder="products.csv"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Delimiter</label>
              <select
                value={config.delimiter || ','}
                onChange={(e) => updateNodeConfig(selectedNode.id, { delimiter: e.target.value })}
                className="w-full px-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value=",">Comma (,)</option>
                <option value=";">Semicolon (;)</option>
                <option value="\t">Tab (\t)</option>
                <option value="|">Pipe (|)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Line Ending</label>
              <select
                value={config.lineEnding || '\r\n'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { lineEnding: e.target.value })}
                className="w-full px-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="\r\n">CRLF (\r\n)</option>
                <option value="\n">LF (\n)</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Empty Cell</label>
              <select
                value={config.emptyValueBehavior || 'empty_string'}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { emptyValueBehavior: e.target.value })
                }
                className="w-full px-1.5 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="empty_string">Blank</option>
                <option value="null_text">"null"</option>
                <option value="na_text">"N/A"</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.includeHeaders !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeHeaders: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Include header row</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.includeBom)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeBom: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Excel UTF-8 BOM</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.flattenNestedObjects !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { flattenNestedObjects: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Flatten nested fields</span>
            </label>
            <select
              value={config.arrayPolicy || 'json'}
              onChange={(e) => updateNodeConfig(selectedNode.id, { arrayPolicy: e.target.value })}
              className="px-1.5 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px]"
            >
              <option value="json">Arrays: JSON string</option>
              <option value="join">Arrays: Semicolon join</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Columns Order (optional)
              </span>
              <button
                type="button"
                onClick={() => {
                  const cur = (config.columns || []) as CsvColumnConfig[];
                  updateNodeConfig(selectedNode.id, {
                    columns: [
                      ...cur,
                      {
                        id: `csvc_${Date.now()}_${cur.length}`,
                        sourceField: '',
                        headerName: '',
                        enabled: true,
                      },
                    ],
                  });
                }}
                className="px-2 py-0.5 rounded bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 font-semibold flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Add Column
              </button>
            </div>
            {((config.columns || []) as CsvColumnConfig[]).map((c, idx) => (
              <div key={c.id || idx} className="flex items-center gap-1">
                <input
                  type="text"
                  list={datalistId}
                  value={c.sourceField}
                  onChange={(e) => {
                    const next = [...(config.columns || [])];
                    next[idx] = { ...c, sourceField: e.target.value };
                    updateNodeConfig(selectedNode.id, { columns: next });
                  }}
                  placeholder="field"
                  className="flex-1 px-2 py-1 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <input
                  type="text"
                  value={c.headerName}
                  onChange={(e) => {
                    const next = [...(config.columns || [])];
                    next[idx] = { ...c, headerName: e.target.value };
                    updateNodeConfig(selectedNode.id, { columns: next });
                  }}
                  placeholder="Header Label"
                  className="flex-1 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
                <button
                  type="button"
                  onClick={() =>
                    updateNodeConfig(selectedNode.id, {
                      columns: (config.columns || []).filter((_: any, i: number) => i !== idx),
                    })
                  }
                  className="p-1 text-slate-400 hover:text-rose-500"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 20. GENERATE JSON */}
      {nodeType === 'generate_json' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Filename Metadata <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.filename as string) || 'export.json'}
              onChange={(val) => updateNodeConfig(selectedNode.id, { filename: val })}
              workflow={workflow}
              placeholder="report.json"
              className="font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Root Structure</label>
              <select
                value={config.rootMode || 'preserve'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { rootMode: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="preserve">Preserve Source Shape</option>
                <option value="array">Root Array [...]</option>
                <option value="object">Wrap in Object {'{key: ...}'}</option>
              </select>
            </div>
            {config.rootMode === 'object' ? (
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">Root Key</label>
                <input
                  type="text"
                  value={config.rootKey || 'records'}
                  onChange={(e) => updateNodeConfig(selectedNode.id, { rootKey: e.target.value })}
                  className="w-full px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            ) : (
              <div>
                <label className="text-[10px] text-slate-500 block mb-0.5">Indent Spaces</label>
                <input
                  type="number"
                  min={0}
                  max={8}
                  disabled={config.prettyPrint === false}
                  value={config.indentSpaces ?? 2}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, {
                      indentSpaces: Math.max(0, Math.min(8, parseInt(e.target.value, 10) || 2)),
                    })
                  }
                  className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={formatCsvField(config.includeFields)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { includeFields: e.target.value })}
              placeholder="Include fields (opt)"
              className="px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              value={formatCsvField(config.excludeFields)}
              onChange={(e) => updateNodeConfig(selectedNode.id, { excludeFields: e.target.value })}
              placeholder="Exclude fields (opt)"
              className="px-2 py-1.5 font-mono rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex gap-4">
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={config.prettyPrint !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { prettyPrint: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Pretty print JSON</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.flattenNestedObjects)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { flattenNestedObjects: e.target.checked })
                }
                className="rounded text-cyan-600 focus:ring-0"
              />
              <span>Flatten nested</span>
            </label>
          </div>
        </div>
      )}

      {/* 21. GENERATE TEXT FILE */}
      {nodeType === 'generate_text_file' && (
        <div className="space-y-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Filename Metadata <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.filename as string) || 'export.txt'}
              onChange={(val) => updateNodeConfig(selectedNode.id, { filename: val })}
              workflow={workflow}
              placeholder="summary.txt"
              className="font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Content Source Mode</label>
              <select
                value={config.contentMode || 'records'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { contentMode: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="records">Formatted Records List</option>
                <option value="variable">Raw Variable Content</option>
                <option value="template">Variable Template</option>
                <option value="static">Static Text</option>
              </select>
            </div>
            <div>
              <label className="text-[10px] text-slate-500 block mb-0.5">Line Ending</label>
              <select
                value={config.lineEnding || '\n'}
                onChange={(e) => updateNodeConfig(selectedNode.id, { lineEnding: e.target.value })}
                className="w-full px-2 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="\n">LF (\n)</option>
                <option value="\r\n">CRLF (\r\n)</option>
              </select>
            </div>
          </div>
          {config.contentMode === 'static' && (
            <textarea
              rows={3}
              value={config.staticContent || ''}
              onChange={(e) => updateNodeConfig(selectedNode.id, { staticContent: e.target.value })}
              placeholder="Static text content..."
              className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          )}
          {config.contentMode === 'template' && (
            <VariablePickerInput
              multiline
              rows={3}
              value={config.templateContent || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { templateContent: val })}
              workflow={workflow}
              placeholder="Summary report for {{workflowName}}"
              className="font-mono"
            />
          )}
          {(!config.contentMode || config.contentMode === 'records') && (
            <div className="space-y-1.5">
              <label className="text-[10px] text-slate-500 block">
                Per-Record Line Template (uses {'{{field}}'}, {'{{index}}'})
              </label>
              <input
                type="text"
                value={config.recordTemplate || ''}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { recordTemplate: e.target.value })
                }
                placeholder="{{index}}. {{title}} - {{price}}"
                className="w-full px-2.5 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={config.headerText || ''}
              onChange={(e) => updateNodeConfig(selectedNode.id, { headerText: e.target.value })}
              placeholder="Header line (optional)"
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
            <input
              type="text"
              value={config.footerText || ''}
              onChange={(e) => updateNodeConfig(selectedNode.id, { footerText: e.target.value })}
              placeholder="Footer line (optional)"
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </div>
      )}

      {/* Optional Stats Variable for transformation nodes */}
      {!isExportNode && (
        <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
          <label className="text-[10px] font-medium text-slate-500 block mb-1">
            Stats Variable (optional)
          </label>
          <input
            type="text"
            value={(config.statsVariableName as string) || ''}
            onChange={(e) =>
              updateNodeConfig(selectedNode.id, { statsVariableName: e.target.value })
            }
            placeholder="transformStats"
            className="w-full px-2.5 py-1 font-mono text-[11px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
          />
        </div>
      )}

      {/* Bounded Live Preview Card */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setShowPreview((v) => !v)}
            className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-600" />
            <span>{showPreview ? 'Live Output Preview' : 'Show Live Preview'}</span>
          </button>
          {showPreview && (
            <button
              type="button"
              onClick={() => setPreviewTick((t) => t + 1)}
              title="Refresh bounded preview"
              className="p-1 rounded text-slate-400 hover:text-cyan-600 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          )}
        </div>

        {showPreview && previewResult && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 p-2.5 space-y-2">
            {!previewResult.ok ? (
              <div className="text-[11px] text-rose-600 dark:text-rose-400 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{previewResult.error || previewResult.summary}</span>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                  <span className="font-medium text-slate-700 dark:text-slate-300 truncate">
                    {previewResult.summary}
                  </span>
                  <div className="flex items-center gap-1 font-mono">
                    {previewResult.outputCount !== undefined && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-100 dark:bg-cyan-950 text-cyan-700 dark:text-cyan-300">
                        out: {previewResult.outputCount}
                      </span>
                    )}
                    {Boolean(previewResult.removedCount) && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">
                        -{previewResult.removedCount}
                      </span>
                    )}
                  </div>
                </div>

                {previewResult.generatedFile && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-500 bg-white dark:bg-slate-900 px-2 py-1 rounded border border-slate-200 dark:border-slate-800">
                    <FileCode2 className="w-3 h-3 text-cyan-600" />
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {previewResult.generatedFile.filename}
                    </span>
                    <span>• {previewResult.generatedFile.size} B</span>
                    <span>• {previewResult.generatedFile.mimeType}</span>
                  </div>
                )}

                {previewResult.previewKind === 'csv' &&
                previewResult.csvHeaders &&
                previewResult.csvHeaders.length > 0 ? (
                  <div className="overflow-x-auto max-h-44 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                    <table className="w-full text-[10px] font-mono border-collapse">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                          {previewResult.csvHeaders.map((h, i) => (
                            <th
                              key={i}
                              className="px-2 py-1 text-left font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {(previewResult.csvRows || []).slice(0, 6).map((row, rIdx) => (
                          <tr
                            key={rIdx}
                            className="border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                          >
                            {row.map((cell, cIdx) => (
                              <td
                                key={cIdx}
                                className="px-2 py-1 text-slate-600 dark:text-slate-400 truncate max-w-[120px]"
                              >
                                {cell}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <pre className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-[10px] text-slate-700 dark:text-slate-300 max-h-44 overflow-auto whitespace-pre-wrap break-words">
                    {typeof previewResult.previewData === 'string'
                      ? previewResult.previewData
                      : JSON.stringify(previewResult.previewData, null, 2)}
                  </pre>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
