import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Braces } from 'lucide-react';
import { Workflow, VariableType } from '../../core/workflow/schema';
import { extractVariableReferences, hasDynamicReferences } from '../../core/execution/variables/DynamicValueResolver';

export interface AvailableVariableOption {
  name: string;
  type: VariableType | 'unknown';
  sourceLabel: string;
}

export function collectWorkflowVariableOptions(workflow: Workflow): AvailableVariableOption[] {
  const map = new Map<string, AvailableVariableOption>();

  // 1. Initial workflow-level variables
  for (const def of workflow.variables || []) {
    if (def?.name?.trim()) {
      map.set(def.name.trim(), {
        name: def.name.trim(),
        type: def.type || 'string',
        sourceLabel: 'Initial variable',
      });
    }
  }

  // 2. Variables created or populated by workflow nodes
  for (const node of workflow.nodes) {
    const cfg = (node.data?.config || {}) as Record<string, unknown>;
    const type = node.data?.nodeType;

    if (type === 'set_variable' && typeof cfg.variableName === 'string' && cfg.variableName.trim()) {
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: (cfg.variableType as VariableType) || 'string',
        sourceLabel: node.data.label || 'Set Variable',
      });
    } else if (
      (type === 'get_text' || type === 'get_attribute') &&
      typeof cfg.variableName === 'string' &&
      cfg.variableName.trim()
    ) {
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: 'string',
        sourceLabel: node.data.label || type,
      });
    } else if (type === 'get_input_value' && typeof cfg.variableName === 'string' && cfg.variableName.trim()) {
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: 'string',
        sourceLabel: node.data.label || 'Get Input Value',
      });
    } else if (type === 'get_element_count' && typeof cfg.variableName === 'string' && cfg.variableName.trim()) {
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: 'number',
        sourceLabel: node.data.label || 'Get Element Count',
      });
    } else if (
      (type === 'extract_text' ||
        type === 'extract_multiple' ||
        type === 'extract_link' ||
        type === 'extract_image_url' ||
        type === 'extract_attribute' ||
        type === 'extract_element_info') &&
      typeof cfg.variableName === 'string' &&
      cfg.variableName.trim()
    ) {
      const inferred: VariableType =
        type === 'extract_text'
          ? 'string'
          : type === 'extract_multiple'
          ? 'array'
          : type === 'extract_link' || type === 'extract_element_info'
          ? 'object'
          : type === 'extract_image_url'
          ? cfg.multiple
            ? 'array'
            : 'object'
          : cfg.multiple
          ? 'array'
          : 'string';
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: inferred,
        sourceLabel: node.data.label || type,
      });
    } else if (
      (type === 'extract_html_table' ||
        type === 'extract_table_rows' ||
        type === 'extract_table_columns' ||
        type === 'extract_json_ld' ||
        type === 'extract_microdata' ||
        type === 'extract_open_graph' ||
        type === 'extract_meta_tags' ||
        type === 'extract_repeating_records' ||
        type === 'build_structured_object') &&
      typeof cfg.variableName === 'string' &&
      cfg.variableName.trim()
    ) {
      let inferred: VariableType = 'object';
      if (type === 'extract_html_table') {
        inferred = cfg.outputFormat === 'objects' || cfg.outputFormat === 'arrays' ? 'array' : 'object';
      } else if (type === 'extract_table_rows' || type === 'extract_repeating_records') {
        inferred = 'array';
      } else if (type === 'extract_table_columns') {
        inferred = cfg.outputMode === 'single_array' ? 'array' : 'object';
      } else if (type === 'extract_json_ld') {
        inferred = cfg.extractAll ? 'array' : 'object';
      } else if (type === 'extract_microdata') {
        inferred = cfg.multiple !== false ? 'array' : 'object';
      } else {
        inferred = 'object';
      }
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: inferred,
        sourceLabel: node.data.label || type,
      });
    } else if (type === 'loop') {
      if (typeof cfg.itemVariableName === 'string' && cfg.itemVariableName.trim()) {
        map.set(cfg.itemVariableName.trim(), {
          name: cfg.itemVariableName.trim(),
          type: cfg.loopType === 'elements' ? 'object' : 'string',
          sourceLabel: `${node.data.label || 'Loop'} item`,
        });
      }
      if (typeof cfg.indexVariableName === 'string' && cfg.indexVariableName.trim()) {
        map.set(cfg.indexVariableName.trim(), {
          name: cfg.indexVariableName.trim(),
          type: 'number',
          sourceLabel: `${node.data.label || 'Loop'} index`,
        });
      }
    } else if (type === 'pagination_loop') {
      const pageVar =
        typeof cfg.pageVariableName === 'string' && cfg.pageVariableName.trim()
          ? cfg.pageVariableName.trim()
          : 'currentPage';
      map.set(pageVar, {
        name: pageVar,
        type: 'number',
        sourceLabel: `${node.data.label || 'Pagination Loop'} page`,
      });
      if (typeof cfg.indexVariableName === 'string' && cfg.indexVariableName.trim()) {
        map.set(cfg.indexVariableName.trim(), {
          name: cfg.indexVariableName.trim(),
          type: 'number',
          sourceLabel: `${node.data.label || 'Pagination Loop'} index`,
        });
      }
      const outVar =
        typeof cfg.outputVariableName === 'string' && cfg.outputVariableName.trim()
          ? cfg.outputVariableName.trim()
          : 'paginationState';
      map.set(outVar, {
        name: outVar,
        type: 'object',
        sourceLabel: `${node.data.label || 'Pagination Loop'} state`,
      });
      map.set('pageNumber', {
        name: 'pageNumber',
        type: 'number',
        sourceLabel: 'Pagination URL token',
      });
    } else if (type === 'extract_across_pages') {
      if (typeof cfg.variableName === 'string' && cfg.variableName.trim()) {
        map.set(cfg.variableName.trim(), {
          name: cfg.variableName.trim(),
          type: 'array',
          sourceLabel: node.data.label || 'Extract Across Pages',
        });
      }
      if (
        typeof cfg.pageResultsVariableName === 'string' &&
        cfg.pageResultsVariableName.trim()
      ) {
        map.set(cfg.pageResultsVariableName.trim(), {
          name: cfg.pageResultsVariableName.trim(),
          type: 'array',
          sourceLabel: `${node.data.label || 'Extract Across Pages'} pages`,
        });
      }
      map.set('totalPagesProcessed', {
        name: 'totalPagesProcessed',
        type: 'number',
        sourceLabel: 'Pagination summary',
      });
      map.set('totalRecords', {
        name: 'totalRecords',
        type: 'number',
        sourceLabel: 'Pagination summary',
      });
    } else if (
      (type === 'combine_extracted_results' || type === 'remove_duplicate_records') &&
      typeof cfg.variableName === 'string' &&
      cfg.variableName.trim()
    ) {
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: 'array',
        sourceLabel: node.data.label || type,
      });
    } else if (
      (type === 'detect_pagination' ||
        type === 'click_next_page' ||
        type === 'navigate_next_page' ||
        type === 'wait_for_page_change') &&
      typeof cfg.variableName === 'string' &&
      cfg.variableName.trim()
    ) {
      map.set(cfg.variableName.trim(), {
        name: cfg.variableName.trim(),
        type: 'object',
        sourceLabel: node.data.label || type,
      });
    } else if (
      type === 'clean_text' ||
      type === 'remove_empty_values' ||
      type === 'remove_empty_records' ||
      type === 'normalize_data' ||
      type === 'filter_records' ||
      type === 'sort_records' ||
      type === 'select_fields' ||
      type === 'rename_fields' ||
      type === 'merge_objects' ||
      type === 'split_data' ||
      type === 'group_records' ||
      type === 'aggregate_data' ||
      type === 'format_numbers' ||
      type === 'format_dates' ||
      type === 'replace_text' ||
      type === 'extract_text_patterns' ||
      type === 'convert_data_types' ||
      type === 'map_columns'
    ) {
      const inferred: VariableType =
        type === 'group_records' || type === 'aggregate_data'
          ? 'object'
          : type === 'filter_records' ||
            type === 'sort_records' ||
            type === 'remove_empty_records' ||
            type === 'map_columns'
          ? 'array'
          : type === 'split_data'
          ? cfg.splitMode === 'by_field'
            ? 'object'
            : 'array'
          : type === 'merge_objects'
          ? cfg.mergeMode === 'append_arrays' || cfg.mergeMode === 'records_by_key'
            ? 'array'
            : 'object'
          : 'array';

      if (typeof cfg.variableName === 'string' && cfg.variableName.trim()) {
        map.set(cfg.variableName.trim(), {
          name: cfg.variableName.trim(),
          type: inferred,
          sourceLabel: node.data.label || type,
        });
      }
      if (typeof cfg.statsVariableName === 'string' && cfg.statsVariableName.trim()) {
        map.set(cfg.statsVariableName.trim(), {
          name: cfg.statsVariableName.trim(),
          type: 'object',
          sourceLabel: `${node.data.label || type} stats`,
        });
      }
    } else if (
      type === 'generate_csv' ||
      type === 'generate_json' ||
      type === 'generate_text_file'
    ) {
      if (typeof cfg.variableName === 'string' && cfg.variableName.trim()) {
        map.set(cfg.variableName.trim(), {
          name: cfg.variableName.trim(),
          type: 'string',
          sourceLabel: `${node.data.label || type} content`,
        });
      }
      const fileVar =
        typeof cfg.fileVariableName === 'string' && cfg.fileVariableName.trim()
          ? cfg.fileVariableName.trim()
          : 'generatedFile';
      map.set(fileVar, {
        name: fileVar,
        type: 'object',
        sourceLabel: `${node.data.label || type} file data`,
      });
    }
  }

  return Array.from(map.values());
}

interface VariablePickerInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  workflow: Workflow;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  className?: string;
  wrapWithBraces?: boolean; // true -> inserts {{var}}, false -> inserts var
}

export const VariablePickerInput: React.FC<VariablePickerInputProps> = ({
  value,
  onChange,
  workflow,
  placeholder,
  multiline = false,
  rows = 2,
  className = '',
  wrapWithBraces = true,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const options = useMemo(() => collectWorkflowVariableOptions(workflow), [workflow]);
  const dynamicRefs = useMemo(() => extractVariableReferences(value || ''), [value]);
  const isDynamic = hasDynamicReferences(value || '');

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as HTMLElement)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  const handleInsertVariable = (varName: string) => {
    const token = wrapWithBraces ? `{{${varName}}}` : varName;
    const next = wrapWithBraces ? `${value || ''}${token}` : token;
    onChange(next);
    setOpen(false);
  };

  return (
    <div className="relative" ref={containerRef}>
      <div className="relative flex items-start">
        {multiline ? (
          <textarea
            rows={rows}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full pr-8 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none ${className}`}
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`w-full pr-8 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-1 focus:ring-indigo-500 ${className}`}
          />
        )}

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          title="Insert workflow variable"
          className={`absolute right-1.5 top-1.5 p-1 rounded transition ${
            open || isDynamic
              ? 'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/60'
              : 'text-slate-400 hover:text-indigo-600 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Braces className="w-3.5 h-3.5" />
        </button>
      </div>

      {isDynamic && dynamicRefs.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-1">
          {dynamicRefs.map((ref) => (
            <span
              key={ref}
              className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60"
            >
              {`{{${ref}}}`}
            </span>
          ))}
        </div>
      )}

      {open && (
        <div className="absolute right-0 top-full mt-1 w-64 max-h-56 overflow-y-auto rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl z-50 p-1.5">
          <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-slate-100 dark:border-slate-800 mb-1">
            Insert Variable
          </div>
          {options.length === 0 ? (
            <div className="px-2 py-3 text-[11px] text-slate-400 text-center">
              No variables declared yet. Add a Set Variable, Get Text, or Loop block first.
            </div>
          ) : (
            options.map((opt) => (
              <button
                key={opt.name}
                type="button"
                onClick={() => handleInsertVariable(opt.name)}
                className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-mono font-semibold text-slate-800 dark:text-slate-200 truncate">
                    {opt.name}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{opt.sourceLabel}</div>
                </div>
                <span className="text-[9px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-mono shrink-0">
                  {opt.type}
                </span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
};
