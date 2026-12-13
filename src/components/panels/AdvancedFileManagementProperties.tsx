import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FolderCog,
  Info,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { Workflow, WorkflowNode } from '../../core/workflow/schema';
import { FilenameTemplateEngine } from '../../file-operations/management';
import { VariablePickerInput } from './VariablePickerInput';

interface AdvancedFileManagementPropertiesProps {
  selectedNode: WorkflowNode;
  workflow: Workflow;
  updateNodeConfig: (nodeId: string, configPatch: Record<string, unknown>) => void;
}

const ADVANCED_FILE_MANAGEMENT_NODE_TYPES = new Set<string>([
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
]);

export function isAdvancedFileManagementNodeType(nodeType: string): boolean {
  return ADVANCED_FILE_MANAGEMENT_NODE_TYPES.has(nodeType);
}

const QUICK_TEMPLATE_TOKENS = [
  '{{filename}}',
  '{{extension}}',
  '{{date}}',
  '{{time}}',
  '{{timestamp}}',
  '{{workflowName}}',
  '{{counter:3}}',
];

function formatCommaList(val: unknown): string {
  return Array.isArray(val) ? val.join(', ') : typeof val === 'string' ? val : '';
}

function parseCommaList(raw: string): string[] {
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const AdvancedFileManagementProperties: React.FC<
  AdvancedFileManagementPropertiesProps
> = ({ selectedNode, workflow, updateNodeConfig }) => {
  const nodeType = selectedNode.data.nodeType;
  const config = (selectedNode.data.config || {}) as Record<string, any>;

  const update = (patch: Record<string, unknown>) => {
    updateNodeConfig(selectedNode.id, patch);
  };

  // Live filename template preview for generate_filename
  const templatePreview = useMemo(() => {
    if (nodeType !== 'generate_filename') return null;
    const rawTemplate = String(config.template || '').trim();
    if (!rawTemplate) {
      return { ok: false as const, error: 'Enter a filename template to preview output.' };
    }
    try {
      const engine = new FilenameTemplateEngine();
      const sampleVars: Record<string, unknown> = {};
      for (const v of workflow.variables || []) {
        sampleVars[v.name] = v.value ?? `sample_${v.name}`;
      }
      const parsedCounter = Number(config.counter);
      const rendered = engine.render(
        rawTemplate,
        {
          baseFilename: String(config.baseFilename || 'report.csv'),
          extension: config.extension ? String(config.extension) : undefined,
          workflowName: String(config.workflowName || workflow.name || 'QuickFlow'),
          workflowId: workflow.id,
          counter: Number.isFinite(parsedCounter) ? parsedCounter : 1,
          variables: sampleVars,
        },
        {
          subfolder: config.subfolder ? String(config.subfolder) : undefined,
          counterPadWidth:
            typeof config.counterPadWidth === 'number' ? config.counterPadWidth : 3,
          maxLength: typeof config.maxLength === 'number' ? config.maxLength : 200,
          caseStyle: (config.caseStyle as any) || 'preserve',
          sanitizeInvalidChars: config.sanitizeInvalidChars !== false,
        }
      );
      return { ok: true as const, result: rendered };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : 'Invalid filename template.',
      };
    }
  }, [
    nodeType,
    config.template,
    config.baseFilename,
    config.extension,
    config.subfolder,
    config.workflowName,
    config.counter,
    config.counterPadWidth,
    config.maxLength,
    config.caseStyle,
    config.sanitizeInvalidChars,
    workflow.id,
    workflow.name,
    workflow.variables,
  ]);

  const inputClass =
    'w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100';
  const monoInputClass = `${inputClass} font-mono`;
  const labelClass =
    'text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1';

  return (
    <div className="space-y-3 text-xs">
      {/* 1. Generate Dynamic Filename */}
      {nodeType === 'generate_filename' && (
        <>
          <div>
            <label className={labelClass}>
              Filename Template <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={String(config.template || '')}
              onChange={(val) => update({ template: val })}
              workflow={workflow}
              placeholder="{{workflowName}}-{{date}}-{{counter:3}}.{{extension}}"
              className="font-mono"
            />
            <div className="mt-1.5 flex flex-wrap gap-1">
              {QUICK_TEMPLATE_TOKENS.map((token) => (
                <button
                  key={token}
                  type="button"
                  onClick={() => {
                    const current = String(config.template || '');
                    update({ template: current ? `${current}-${token}` : token });
                  }}
                  className="px-1.5 py-0.5 text-[10px] font-mono rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-rose-400 transition whitespace-nowrap shrink-0"
                >
                  +{token}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Base Filename</label>
              <VariablePickerInput
                value={String(config.baseFilename || '')}
                onChange={(val) => update({ baseFilename: val })}
                workflow={workflow}
                placeholder="export"
              />
            </div>
            <div>
              <label className={labelClass}>Extension Override</label>
              <input
                type="text"
                value={String(config.extension || '')}
                onChange={(e) => update({ extension: e.target.value })}
                placeholder="csv, json, pdf"
                className={monoInputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Downloads Subfolder (Optional)</label>
            <VariablePickerInput
              value={String(config.subfolder || '')}
              onChange={(val) => update({ subfolder: val })}
              workflow={workflow}
              placeholder="quickflow/exports"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className={labelClass}>Start Counter</label>
              <input
                type="text"
                value={String(config.counter ?? 1)}
                onChange={(e) => update({ counter: e.target.value })}
                className={`${monoInputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Pad Width</label>
              <input
                type="number"
                min={1}
                max={8}
                value={Number(config.counterPadWidth ?? 3)}
                onChange={(e) => update({ counterPadWidth: Number(e.target.value) || 1 })}
                className={`${monoInputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Max Length</label>
              <input
                type="number"
                min={16}
                max={240}
                value={Number(config.maxLength ?? 200)}
                onChange={(e) => update({ maxLength: Number(e.target.value) || 200 })}
                className={`${monoInputClass} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Counter Sequence Key</label>
              <input
                type="text"
                value={String(config.counterIncrementKey || '')}
                onChange={(e) => update({ counterIncrementKey: e.target.value })}
                placeholder="optional run sequence key"
                className={monoInputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Case Style</label>
              <select
                value={String(config.caseStyle || 'preserve')}
                onChange={(e) => update({ caseStyle: e.target.value })}
                className={inputClass}
              >
                <option value="preserve">Preserve Case</option>
                <option value="lowercase">lowercase</option>
                <option value="kebab">kebab-case</option>
                <option value="snake">snake_case</option>
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.sanitizeInvalidChars !== false}
              onChange={(e) => update({ sanitizeInvalidChars: e.target.checked })}
              className="rounded text-rose-600"
            />
            <span>Sanitize filesystem-reserved characters &amp; Windows names</span>
          </label>

          {/* Interactive Filename Preview */}
          {templatePreview && (
            <div
              className={`p-2.5 rounded-lg border text-[11px] space-y-1 ${
                templatePreview.ok
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20'
                  : 'border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/20'
              }`}
            >
              <div className="flex items-center gap-1.5 font-medium">
                {templatePreview.ok ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span className="text-emerald-800 dark:text-emerald-300">Live Filename Preview</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span className="text-rose-800 dark:text-rose-300">Template Error</span>
                  </>
                )}
              </div>
              {templatePreview.ok ? (
                <div className="font-mono text-slate-800 dark:text-slate-200 break-all">
                  {templatePreview.result.relativePath}
                </div>
              ) : (
                <div className="text-rose-700 dark:text-rose-300">{templatePreview.error}</div>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>
                Filename Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={String(config.variableName || '')}
                onChange={(e) => update({ variableName: e.target.value })}
                placeholder="generatedFilename"
                className={monoInputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Relative Path Variable</label>
              <input
                type="text"
                value={String(config.relativePathVariableName || '')}
                onChange={(e) => update({ relativePathVariableName: e.target.value })}
                placeholder="generatedRelativePath"
                className={monoInputClass}
              />
            </div>
          </div>
        </>
      )}

      {/* 2. Resolve Filename Conflict */}
      {nodeType === 'resolve_filename_conflict' && (
        <>
          <div>
            <label className={labelClass}>
              Target Filename <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={String(config.filename || '')}
              onChange={(val) => update({ filename: val })}
              workflow={workflow}
              placeholder="{{generatedFilename}}"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Subfolder (Optional)</label>
              <VariablePickerInput
                value={String(config.subfolder || '')}
                onChange={(val) => update({ subfolder: val })}
                workflow={workflow}
                placeholder="exports"
                className="font-mono"
              />
            </div>
            <div>
              <label className={labelClass}>Conflict Strategy</label>
              <select
                value={String(config.strategy || 'numeric_suffix')}
                onChange={(e) => update({ strategy: e.target.value })}
                className={inputClass}
              >
                <option value="numeric_suffix">Append Numeric Suffix (_1, _2)</option>
                <option value="timestamp">Append Timestamp</option>
                <option value="unique_id">Append Unique ID</option>
                <option value="replace">Replace / Overwrite</option>
                <option value="skip">Skip Download if Present</option>
                <option value="error">Fail Workflow on Conflict</option>
              </select>
            </div>
          </div>

          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
            <span>
              Checks tracked QuickFlow &amp; browser download history. Unmanaged manual OS files outside browser history still rely on the browser conflict policy during download.
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>
                Resolved Filename Var <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={String(config.variableName || '')}
                onChange={(e) => update({ variableName: e.target.value })}
                placeholder="resolvedFilename"
                className={monoInputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Conflict Details Var</label>
              <input
                type="text"
                value={String(config.resultVariableName || '')}
                onChange={(e) => update({ resultVariableName: e.target.value })}
                placeholder="conflictReport"
                className={monoInputClass}
              />
            </div>
          </div>
        </>
      )}

      {/* 3. Rename Download (Honest Browser Limitation) */}
      {nodeType === 'rename_download' && (
        <>
          <div className="p-2.5 rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Chrome and Firefox WebExtensions MV3 do not allow renaming a completed download on disk by download ID. Choose whether to report this limitation cleanly, fail explicitly, or re-download from the remote URL under the new filename.
            </span>
          </div>

          <div>
            <label className={labelClass}>
              Download ID <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={String(config.downloadId || '')}
              onChange={(val) => update({ downloadId: val })}
              workflow={workflow}
              placeholder="{{lastDownloadId}}"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>
                New Filename <span className="text-rose-500">*</span>
              </label>
              <VariablePickerInput
                value={String(config.newFilename || '')}
                onChange={(val) => update({ newFilename: val })}
                workflow={workflow}
                placeholder="renamed-export.csv"
                className="font-mono"
              />
            </div>
            <div>
              <label className={labelClass}>Subfolder (For Re-download)</label>
              <VariablePickerInput
                value={String(config.subfolder || '')}
                onChange={(val) => update({ subfolder: val })}
                workflow={workflow}
                placeholder="optional/subfolder"
                className="font-mono"
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Behavior Strategy</label>
            <select
              value={String(config.strategy || 'attempt_browser_rename')}
              onChange={(e) => update({ strategy: e.target.value })}
              className={inputClass}
            >
              <option value="attempt_browser_rename">
                Report Unsupported Result (Non-breaking)
              </option>
              <option value="redownload_with_new_name">
                Re-download Source URL with New Name
              </option>
              <option value="reject">Fail Step (UNSUPPORTED_OPERATION)</option>
            </select>
          </div>

          <div>
            <label className={labelClass}>
              Result Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={String(config.variableName || '')}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="renameResult"
              className={monoInputClass}
            />
          </div>
        </>
      )}

      {/* 4. Organize Download Records */}
      {nodeType === 'organize_download_records' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Single Download ID</label>
              <VariablePickerInput
                value={String(config.downloadId || '')}
                onChange={(val) => update({ downloadId: val })}
                workflow={workflow}
                placeholder="{{lastDownloadId}}"
                className="font-mono"
              />
            </div>
            <div>
              <label className={labelClass}>Multiple IDs Variable</label>
              <input
                type="text"
                value={String(config.downloadIdsVariable || '')}
                onChange={(e) => update({ downloadIdsVariable: e.target.value })}
                placeholder="matchedDownloadIds"
                className={monoInputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Category</label>
              <input
                type="text"
                value={String(config.category || '')}
                onChange={(e) => update({ category: e.target.value })}
                placeholder="Exports, Scraped Data..."
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Display Label</label>
              <input
                type="text"
                value={String(config.displayLabel || '')}
                onChange={(e) => update({ displayLabel: e.target.value })}
                placeholder="Optional label"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Add Tags (comma-separated)</label>
              <input
                type="text"
                value={formatCommaList(config.addTags)}
                onChange={(e) => update({ addTags: parseCommaList(e.target.value) })}
                placeholder="daily, verified"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Remove Tags (comma-separated)</label>
              <input
                type="text"
                value={formatCommaList(config.removeTags)}
                onChange={(e) => update({ removeTags: parseCommaList(e.target.value) })}
                placeholder="draft"
                className={inputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Notes</label>
            <VariablePickerInput
              value={String(config.notes || '')}
              onChange={(val) => update({ notes: val })}
              workflow={workflow}
              placeholder="Optional metadata annotation"
            />
          </div>

          <div>
            <label className={labelClass}>Pin Status</label>
            <select
              value={
                config.pinned === true ? 'pin' : config.pinned === false ? 'unpin' : 'unchanged'
              }
              onChange={(e) => {
                const v = e.target.value;
                update({ pinned: v === 'pin' ? true : v === 'unpin' ? false : undefined });
              }}
              className={inputClass}
            >
              <option value="unchanged">Keep Existing Pin State</option>
              <option value="pin">Pin (Protect from Cleanup)</option>
              <option value="unpin">Unpin</option>
            </select>
          </div>

          <div>
            <label className={labelClass}>
              Store Result Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={String(config.variableName || '')}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="organizedResult"
              className={monoInputClass}
            />
          </div>
        </>
      )}

      {/* 5. Search Downloads */}
      {nodeType === 'search_downloads' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Keyword Query</label>
              <VariablePickerInput
                value={String(config.query || '')}
                onChange={(val) => update({ query: val })}
                workflow={workflow}
                placeholder="invoice or workflow..."
              />
            </div>
            <div>
              <label className={labelClass}>Filename Pattern</label>
              <input
                type="text"
                value={String(config.filenamePattern || '')}
                onChange={(e) => update({ filenamePattern: e.target.value })}
                placeholder="*.csv or report-*"
                className={monoInputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Status Filter</label>
              <select
                value={String(config.status || 'all')}
                onChange={(e) => update({ status: e.target.value })}
                className={inputClass}
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="in_progress">In Progress</option>
                <option value="queued">Queued</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Source Type</label>
              <select
                value={String(config.sourceType || 'all')}
                onChange={(e) => update({ sourceType: e.target.value })}
                className={inputClass}
              >
                <option value="all">All Sources</option>
                <option value="url">URL Download</option>
                <option value="generated_file">Generated Export</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Category</label>
              <input
                type="text"
                value={String(config.category || '')}
                onChange={(e) => update({ category: e.target.value })}
                placeholder="Exports"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Extension</label>
              <input
                type="text"
                value={String(config.extension || '')}
                onChange={(e) => update({ extension: e.target.value })}
                placeholder="csv, json, pdf"
                className={monoInputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Sort By</label>
              <select
                value={String(config.sortBy || 'newest')}
                onChange={(e) => update({ sortBy: e.target.value })}
                className={inputClass}
              >
                <option value="newest">Newest First</option>
                <option value="oldest">Oldest First</option>
                <option value="largest">Largest First</option>
                <option value="smallest">Smallest First</option>
                <option value="filename_az">Filename (A-Z)</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Max Results</label>
              <input
                type="number"
                min={1}
                max={500}
                value={Number(config.limit ?? 50)}
                onChange={(e) => update({ limit: Number(e.target.value) || 50 })}
                className={`${monoInputClass} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.useRegex)}
                onChange={(e) => update({ useRegex: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Regex pattern</span>
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.pinnedOnly)}
                onChange={(e) => update({ pinnedOnly: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Pinned only</span>
            </label>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.includeBrowserHistory)}
              onChange={(e) => update({ includeBrowserHistory: e.target.checked })}
              className="rounded text-rose-600"
            />
            <span>Include unmanaged browser download history</span>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>
                Results Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={String(config.variableName || '')}
                onChange={(e) => update({ variableName: e.target.value })}
                placeholder="matchedDownloads"
                className={monoInputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Count Variable</label>
              <input
                type="text"
                value={String(config.countVariableName || '')}
                onChange={(e) => update({ countVariableName: e.target.value })}
                placeholder="matchedCount"
                className={monoInputClass}
              />
            </div>
          </div>
        </>
      )}

      {/* 6. Delete Download History Entry */}
      {nodeType === 'delete_download_history_entry' && (
        <>
          <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              Deletes download history metadata only. Files saved on your disk remain completely untouched.
            </span>
          </div>

          <div>
            <label className={labelClass}>
              Download ID <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={String(config.downloadId || '')}
              onChange={(val) => update({ downloadId: val })}
              workflow={workflow}
              placeholder="{{lastDownloadId}}"
              className="font-mono"
            />
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.eraseBrowserHistory)}
              onChange={(e) => update({ eraseBrowserHistory: e.target.checked })}
              className="rounded text-rose-600"
            />
            <span>Also erase matching entry from browser download history</span>
          </label>

          <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.requireConfirmation)}
              onChange={(e) => update({ requireConfirmation: e.target.checked })}
              className="rounded text-rose-600"
            />
            <span>Prompt for user confirmation before deleting entry</span>
          </label>

          <div>
            <label className={labelClass}>Result Variable</label>
            <input
              type="text"
              value={String(config.variableName || '')}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="deletedEntryResult"
              className={monoInputClass}
            />
          </div>
        </>
      )}

      {/* 7. Remove Downloaded File */}
      {nodeType === 'remove_downloaded_file' && (
        <>
          <div className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-[11px] text-rose-800 dark:text-rose-300 flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Permanently deletes a completed download from disk via browser downloads.removeFile() where supported. Requires explicit user confirmation unless pre-authorized.
            </span>
          </div>

          <div>
            <label className={labelClass}>
              Download ID <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={String(config.downloadId || '')}
              onChange={(val) => update({ downloadId: val })}
              workflow={workflow}
              placeholder="{{lastDownloadId}}"
              className="font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={config.requireConfirmation !== false}
                onChange={(e) => update({ requireConfirmation: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Require interactive confirmation modal</span>
            </label>

            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.alsoDeleteHistoryEntry)}
                onChange={(e) => update({ alsoDeleteHistoryEntry: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Also remove QuickFlow history record after deletion</span>
            </label>

            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={config.failIfUnsupported !== false}
                onChange={(e) => update({ failIfUnsupported: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Fail step if browser API is unavailable or download incomplete</span>
            </label>
          </div>

          <div>
            <label className={labelClass}>Result Variable</label>
            <input
              type="text"
              value={String(config.variableName || '')}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="removeFileResult"
              className={monoInputClass}
            />
          </div>
        </>
      )}

      {/* 8. Clean Download History */}
      {nodeType === 'clean_download_history' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Older Than (Days)</label>
              <input
                type="number"
                min={0}
                value={config.olderThanDays ?? ''}
                onChange={(e) =>
                  update({
                    olderThanDays: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                placeholder="30"
                className={`${monoInputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Keep Most Recent</label>
              <input
                type="number"
                min={0}
                value={config.keepMostRecent ?? ''}
                onChange={(e) =>
                  update({
                    keepMostRecent: e.target.value === '' ? undefined : Number(e.target.value),
                  })
                }
                placeholder="10"
                className={`${monoInputClass} tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Category Filter</label>
              <input
                type="text"
                value={String(config.category || '')}
                onChange={(e) => update({ category: e.target.value })}
                placeholder="optional category"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Tags Filter (comma-separated)</label>
              <input
                type="text"
                value={formatCommaList(config.tags)}
                onChange={(e) => update({ tags: parseCommaList(e.target.value) })}
                placeholder="temp"
                className={inputClass}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={config.dryRun !== false}
                onChange={(e) => update({ dryRun: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Dry Run Preview Only (Do not delete entries)</span>
            </label>
            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.includeMissingFilesOnly)}
                onChange={(e) => update({ includeMissingFilesOnly: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Only match records with missing files</span>
            </label>
            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.includePinned)}
                onChange={(e) => update({ includePinned: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Include pinned downloads (skipped by default)</span>
            </label>
            <label className="flex items-center gap-2 text-[11px] text-rose-700 dark:text-rose-400 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.removeFilesFromDisk)}
                onChange={(e) => update({ removeFilesFromDisk: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Also delete matched completed files from disk (requires confirmation)</span>
            </label>
          </div>

          <div>
            <label className={labelClass}>
              Cleanup Summary Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={String(config.variableName || '')}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="cleanupResult"
              className={monoInputClass}
            />
          </div>
        </>
      )}

      {/* 9. Get Download Statistics */}
      {nodeType === 'get_download_statistics' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Status Scope</label>
              <select
                value={String(config.status || 'all')}
                onChange={(e) => update({ status: e.target.value })}
                className={inputClass}
              >
                <option value="all">All Statuses</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
                <option value="in_progress">In Progress</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Category Scope</label>
              <input
                type="text"
                value={String(config.category || '')}
                onChange={(e) => update({ category: e.target.value })}
                placeholder="optional category"
                className={inputClass}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.includeBrowserHistory)}
              onChange={(e) => update({ includeBrowserHistory: e.target.checked })}
              className="rounded text-rose-600"
            />
            <span>Include unmanaged browser downloads in statistics</span>
          </label>

          <div>
            <label className={labelClass}>
              Statistics Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={String(config.variableName || '')}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="downloadStats"
              className={monoInputClass}
            />
          </div>
        </>
      )}

      {/* 10. Batch Manage Downloads */}
      {nodeType === 'batch_manage_downloads' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Source Downloads Variable</label>
              <input
                type="text"
                value={String(config.sourceVariable || '')}
                onChange={(e) => update({ sourceVariable: e.target.value })}
                placeholder="matchedDownloads"
                className={monoInputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Or Static Download IDs</label>
              <input
                type="text"
                value={formatCommaList(config.downloadIds)}
                onChange={(e) => update({ downloadIds: parseCommaList(e.target.value) })}
                placeholder="qf_1, qf_2"
                className={monoInputClass}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Batch Operation</label>
            <select
              value={String(config.operation || 'assign_category')}
              onChange={(e) => update({ operation: e.target.value })}
              className={inputClass}
            >
              <option value="assign_category">Assign Category</option>
              <option value="add_tags">Add Tags</option>
              <option value="remove_tags">Remove Tags</option>
              <option value="set_pinned">Pin / Unpin Records</option>
              <option value="resolve_conflicts">Check &amp; Resolve Filename Conflicts</option>
              <option value="delete_history_entries">Delete History Entries (Metadata Only)</option>
              <option value="remove_downloaded_files">
                Remove Downloaded Files from Disk (Destructive)
              </option>
            </select>
          </div>

          {config.operation === 'assign_category' && (
            <div>
              <label className={labelClass}>Target Category</label>
              <input
                type="text"
                value={String(config.category || '')}
                onChange={(e) => update({ category: e.target.value })}
                placeholder="Exports"
                className={inputClass}
              />
            </div>
          )}

          {(config.operation === 'add_tags' || config.operation === 'remove_tags') && (
            <div>
              <label className={labelClass}>Tags (comma-separated)</label>
              <input
                type="text"
                value={formatCommaList(config.tags)}
                onChange={(e) => update({ tags: parseCommaList(e.target.value) })}
                placeholder="archive, reviewed"
                className={inputClass}
              />
            </div>
          )}

          {config.operation === 'set_pinned' && (
            <label className="flex items-center gap-2 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.pinned)}
                onChange={(e) => update({ pinned: e.target.checked })}
                className="rounded text-rose-600"
              />
              <span>Pin selected downloads (uncheck to unpin)</span>
            </label>
          )}

          {config.operation === 'resolve_conflicts' && (
            <div>
              <label className={labelClass}>Conflict Strategy</label>
              <select
                value={String(config.conflictStrategy || 'numeric_suffix')}
                onChange={(e) => update({ conflictStrategy: e.target.value })}
                className={inputClass}
              >
                <option value="numeric_suffix">Numeric Suffix</option>
                <option value="timestamp">Timestamp</option>
                <option value="unique_id">Unique ID</option>
                <option value="replace">Replace</option>
                <option value="skip">Skip</option>
              </select>
            </div>
          )}

          {config.operation === 'remove_downloaded_files' && (
            <div className="p-2.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-[11px] text-rose-800 dark:text-rose-300 flex items-start gap-2">
              <FolderCog className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Prompts for confirmation before calling browser removeFile on completed downloads.
              </span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={labelClass}>Max Concurrency (1–10)</label>
              <input
                type="number"
                min={1}
                max={10}
                value={Number(config.maxConcurrency ?? 5)}
                onChange={(e) => update({ maxConcurrency: Number(e.target.value) || 1 })}
                className={`${monoInputClass} tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Failure Policy</label>
              <select
                value={String(config.failurePolicy || 'continue')}
                onChange={(e) => update({ failurePolicy: e.target.value })}
                className={inputClass}
              >
                <option value="continue">Continue &amp; Collect Report</option>
                <option value="fail_fast">Stop Batch on First Error</option>
                <option value="fail_workflow">Fail Workflow on Error</option>
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>
              Batch Report Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={String(config.variableName || '')}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="batchReport"
              className={monoInputClass}
            />
          </div>
        </>
      )}
    </div>
  );
};
