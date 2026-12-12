import React from 'react';
import {
  AlertTriangle,
  Download,
  FileDown,
  FolderOpen,
  Info,
  ShieldCheck,
} from 'lucide-react';
import { Workflow, WorkflowNode } from '../../core/workflow/schema';
import { VariablePickerInput } from './VariablePickerInput';

interface FileOperationsPropertiesProps {
  selectedNode: WorkflowNode;
  workflow: Workflow;
  updateNodeConfig: (nodeId: string, configPatch: Record<string, unknown>) => void;
}

const FILE_OPERATIONS_NODE_TYPES = new Set<string>([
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
]);

export function isFileOperationsNodeType(nodeType: string): boolean {
  return FILE_OPERATIONS_NODE_TYPES.has(nodeType);
}

const CONFLICT_ACTION_OPTIONS = [
  { value: 'uniquify', label: 'Uniquify (Add (1), (2) if exists)' },
  { value: 'overwrite', label: 'Overwrite existing file' },
  { value: 'prompt', label: 'Prompt user' },
] as const;

export const FileOperationsProperties: React.FC<FileOperationsPropertiesProps> = ({
  selectedNode,
  workflow,
  updateNodeConfig,
}) => {
  const nodeType = selectedNode.data.nodeType;
  const config = (selectedNode.data.config || {}) as Record<string, any>;

  const update = (patch: Record<string, unknown>) => {
    updateNodeConfig(selectedNode.id, patch);
  };

  return (
    <div className="space-y-3 text-xs">
      {/* 1. download_file */}
      {nodeType === 'download_file' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Download URL <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.url as string) || ''}
              onChange={(val) => update({ url: val })}
              workflow={workflow}
              placeholder="https://example.com/report.pdf or {{fileUrl}}"
              className="font-mono"
            />
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
              Supports http/https URLs and relative paths resolved against the active tab.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Filename (optional)
              </label>
              <VariablePickerInput
                value={(config.filename as string) || ''}
                onChange={(val) => update({ filename: val })}
                workflow={workflow}
                placeholder="report.pdf"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Subfolder (optional)
              </label>
              <VariablePickerInput
                value={(config.subfolder as string) || ''}
                onChange={(val) => update({ subfolder: val })}
                workflow={workflow}
                placeholder="quickflow/exports"
                className="font-mono"
              />
            </div>
          </div>

          <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 text-[10px] text-slate-600 dark:text-slate-400 flex items-start gap-1.5">
            <FolderOpen className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
            <span>
              Subfolders and filenames stay relative to your browser&apos;s Downloads directory. Parent traversal (..) is blocked.
            </span>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Conflict Action
            </label>
            <select
              value={(config.conflictAction as string) || 'uniquify'}
              onChange={(e) => update({ conflictAction: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
            >
              {CONFLICT_ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 pt-0.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.saveAs)}
                onChange={(e) => update({ saveAs: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Prompt Save As dialog before downloading
              </span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.waitForCompletion !== false}
                onChange={(e) => update({ waitForCompletion: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Wait for download completion before continuing
              </span>
            </label>
          </div>

          {config.waitForCompletion !== false && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Completion Timeout (ms)
              </label>
              <input
                type="number"
                min={1000}
                max={600000}
                step={1000}
                value={Number(config.timeoutMs ?? 60000)}
                onChange={(e) =>
                  update({ timeoutMs: Math.max(1000, parseInt(e.target.value, 10) || 60000) })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Result Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'downloadResult'}
                onChange={(e) => update({ variableName: e.target.value })}
                placeholder="downloadResult"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Download ID Variable
              </label>
              <input
                type="text"
                value={(config.idVariableName as string) || 'downloadId'}
                onChange={(e) => update({ idVariableName: e.target.value })}
                placeholder="downloadId"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>
        </>
      )}

      {/* 2. download_generated_file */}
      {nodeType === 'download_generated_file' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Input Source Mode
            </label>
            <select
              value={(config.sourceMode as string) || 'generated_file'}
              onChange={(e) => update({ sourceMode: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
            >
              <option value="generated_file">GeneratedFileData Variable (Phase 14 CSV/JSON/TXT)</option>
              <option value="variable_content">Raw String / Object / Array Variable</option>
            </select>
          </div>

          {(config.sourceMode || 'generated_file') === 'generated_file' ? (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Generated File Variable <span className="text-rose-500">*</span>
              </label>
              <VariablePickerInput
                value={(config.fileVariableName as string) || ''}
                onChange={(val) => update({ fileVariableName: val })}
                workflow={workflow}
                wrapWithBraces={false}
                placeholder="generatedCsv or generatedJson"
                className="font-mono"
              />
            </div>
          ) : (
            <>
              <div>
                <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                  Content Variable <span className="text-rose-500">*</span>
                </label>
                <VariablePickerInput
                  value={(config.contentVariableName as string) || ''}
                  onChange={(val) => update({ contentVariableName: val })}
                  workflow={workflow}
                  wrapWithBraces={false}
                  placeholder="reportText or products"
                  className="font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 items-end">
                <div>
                  <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                    Format
                  </label>
                  <select
                    value={(config.format as string) || 'csv'}
                    onChange={(e) => update({ format: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="csv">CSV (.csv)</option>
                    <option value="json">JSON (.json)</option>
                    <option value="txt">Plain Text (.txt)</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 pb-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(config.includeBom)}
                    onChange={(e) => update({ includeBom: e.target.checked })}
                    className="rounded text-indigo-600 focus:ring-0"
                  />
                  <span className="text-[11px] text-slate-700 dark:text-slate-300">
                    Include UTF-8 BOM
                  </span>
                </label>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Filename Override
              </label>
              <VariablePickerInput
                value={(config.filename as string) || ''}
                onChange={(val) => update({ filename: val })}
                workflow={workflow}
                placeholder="export.csv"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Subfolder (optional)
              </label>
              <VariablePickerInput
                value={(config.subfolder as string) || ''}
                onChange={(val) => update({ subfolder: val })}
                workflow={workflow}
                placeholder="quickflow"
                className="font-mono"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Conflict Action
            </label>
            <select
              value={(config.conflictAction as string) || 'uniquify'}
              onChange={(e) => update({ conflictAction: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              {CONFLICT_ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.saveAs)}
                onChange={(e) => update({ saveAs: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Prompt Save As dialog
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.waitForCompletion !== false}
                onChange={(e) => update({ waitForCompletion: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Wait for download completion
              </span>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Result Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'downloadResult'}
                onChange={(e) => update({ variableName: e.target.value })}
                placeholder="downloadResult"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Download ID Variable
              </label>
              <input
                type="text"
                value={(config.idVariableName as string) || 'downloadId'}
                onChange={(e) => update({ idVariableName: e.target.value })}
                placeholder="downloadId"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>
        </>
      )}

      {/* 3. download_multiple_files */}
      {nodeType === 'download_multiple_files' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Source Array Variable <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.sourceVariable as string) || ''}
              onChange={(val) => update({ sourceVariable: val })}
              workflow={workflow}
              wrapWithBraces={false}
              placeholder="imageUrls or extractedItems"
              className="font-mono"
            />
            <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
              Accepts an array of URL strings, URL/filename objects, or an Extract Image URL result.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                URL Field (for objects)
              </label>
              <input
                type="text"
                value={(config.urlField as string) || ''}
                onChange={(e) => update({ urlField: e.target.value })}
                placeholder="src or url"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Filename Field (optional)
              </label>
              <input
                type="text"
                value={(config.filenameField as string) || ''}
                onChange={(e) => update({ filenameField: e.target.value })}
                placeholder="filename or alt"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Subfolder (optional)
              </label>
              <VariablePickerInput
                value={(config.subfolder as string) || ''}
                onChange={(val) => update({ subfolder: val })}
                workflow={workflow}
                placeholder="images"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Concurrency (1–5)
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={Number(config.maxConcurrency ?? 2)}
                onChange={(e) =>
                  update({
                    maxConcurrency: Math.max(1, Math.min(5, parseInt(e.target.value, 10) || 2)),
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Conflict Action
              </label>
              <select
                value={(config.conflictAction as string) || 'uniquify'}
                onChange={(e) => update({ conflictAction: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                {CONFLICT_ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Failure Policy
              </label>
              <select
                value={(config.failurePolicy as string) || 'continue'}
                onChange={(e) => update({ failurePolicy: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="continue">Continue &amp; report failures</option>
                <option value="stop">Stop remaining items</option>
                <option value="fail_workflow">Fail workflow on error</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.waitForAll !== false}
                onChange={(e) => update({ waitForAll: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Wait for all batch downloads to settle
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={config.deduplicateUrls !== false}
                onChange={(e) => update({ deduplicateUrls: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Deduplicate duplicate URLs in batch
              </span>
            </label>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Summary Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'batchDownloadResult'}
              onChange={(e) => update({ variableName: e.target.value })}
              placeholder="batchDownloadResult"
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Completed Array Var
              </label>
              <input
                type="text"
                value={(config.completedVariableName as string) || ''}
                onChange={(e) => update({ completedVariableName: e.target.value })}
                placeholder="completedDownloads"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Failed Array Var
              </label>
              <input
                type="text"
                value={(config.failedVariableName as string) || ''}
                onChange={(e) => update({ failedVariableName: e.target.value })}
                placeholder="failedDownloads"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>
        </>
      )}

      {/* 4. wait_for_download */}
      {nodeType === 'wait_for_download' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Download ID <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.downloadId as string) || ''}
              onChange={(val) => update({ downloadId: val })}
              workflow={workflow}
              placeholder="{{downloadId}} or {{downloadResult.id}}"
              className="font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Timeout (ms)
            </label>
            <input
              type="number"
              min={1000}
              max={600000}
              step={1000}
              value={Number(config.timeoutMs ?? 60000)}
              onChange={(e) =>
                update({ timeoutMs: Math.max(1000, parseInt(e.target.value, 10) || 60000) })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.failOnError !== false}
              onChange={(e) => update({ failOnError: e.target.checked })}
              className="rounded text-indigo-600 focus:ring-0"
            />
            <span className="text-[11px] text-slate-700 dark:text-slate-300">
              Fail node if download errors or is cancelled
            </span>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Result Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'downloadResult'}
                onChange={(e) => update({ variableName: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Status Variable
              </label>
              <input
                type="text"
                value={(config.statusVariableName as string) || 'downloadStatus'}
                onChange={(e) => update({ statusVariableName: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>
        </>
      )}

      {/* 5. cancel_download */}
      {nodeType === 'cancel_download' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Download ID <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.downloadId as string) || ''}
              onChange={(val) => update({ downloadId: val })}
              workflow={workflow}
              placeholder="{{downloadId}}"
              className="font-mono"
            />
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.ignoreIfCompleted !== false}
              onChange={(e) => update({ ignoreIfCompleted: e.target.checked })}
              className="rounded text-indigo-600 focus:ring-0"
            />
            <span className="text-[11px] text-slate-700 dark:text-slate-300">
              Succeed silently if already completed
            </span>
          </label>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Output Variable (optional)
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'cancelResult'}
              onChange={(e) => update({ variableName: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
        </>
      )}

      {/* 6. get_download_info */}
      {nodeType === 'get_download_info' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Download ID <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.downloadId as string) || ''}
              onChange={(val) => update({ downloadId: val })}
              workflow={workflow}
              placeholder="{{downloadId}}"
              className="font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Info Object Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'downloadInfo'}
              onChange={(e) => update({ variableName: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Progress % Var
              </label>
              <input
                type="text"
                value={(config.progressVariableName as string) || ''}
                onChange={(e) => update({ progressVariableName: e.target.value })}
                placeholder="downloadProgress"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Status Variable
              </label>
              <input
                type="text"
                value={(config.statusVariableName as string) || ''}
                onChange={(e) => update({ statusVariableName: e.target.value })}
                placeholder="downloadStatus"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
          </div>
        </>
      )}

      {/* 7. list_recent_downloads */}
      {nodeType === 'list_recent_downloads' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Items
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={Number(config.limit ?? 20)}
                onChange={(e) =>
                  update({
                    limit: Math.max(1, Math.min(200, parseInt(e.target.value, 10) || 20)),
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Status Filter
              </label>
              <select
                value={(config.stateFilter as string) || 'all'}
                onChange={(e) => update({ stateFilter: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="all">All Statuses</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
                <option value="cancelled">Cancelled</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.workflowOnly)}
                onChange={(e) => update({ workflowOnly: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Only downloads started by current workflow
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(config.includeBrowserHistory)}
                onChange={(e) => update({ includeBrowserHistory: e.target.checked })}
                className="rounded text-indigo-600 focus:ring-0"
              />
              <span className="text-[11px] text-slate-700 dark:text-slate-300">
                Include browser-wide download history (opt-in)
              </span>
            </label>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Output Variable <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'recentDownloads'}
              onChange={(e) => update({ variableName: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
        </>
      )}

      {/* 8. delete_download_history */}
      {nodeType === 'delete_download_history' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Removal Scope
            </label>
            <select
              value={(config.scope as string) || 'completed'}
              onChange={(e) => update({ scope: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="single">Single Download ID</option>
              <option value="completed">All Completed Records</option>
              <option value="older_than">Older Than N Hours</option>
              <option value="all_quickflow">All QuickFlow History</option>
            </select>
          </div>

          {config.scope === 'single' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Download ID <span className="text-rose-500">*</span>
              </label>
              <VariablePickerInput
                value={(config.downloadId as string) || ''}
                onChange={(val) => update({ downloadId: val })}
                workflow={workflow}
                placeholder="{{downloadId}}"
                className="font-mono"
              />
            </div>
          )}

          {config.scope === 'older_than' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Older Than (Hours)
              </label>
              <input
                type="number"
                min={1}
                max={8760}
                value={Number(config.olderThanHours ?? 24)}
                onChange={(e) =>
                  update({ olderThanHours: Math.max(1, parseInt(e.target.value, 10) || 24) })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(config.eraseBrowserHistory)}
              onChange={(e) => update({ eraseBrowserHistory: e.target.checked })}
              className="rounded text-indigo-600 focus:ring-0"
            />
            <span className="text-[11px] text-slate-700 dark:text-slate-300">
              Also clear matching entries from browser download history
            </span>
          </label>

          <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 text-[10px] text-emerald-800 dark:text-emerald-300 flex items-start gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              History cleanup removes log entries only. Downloaded files on disk are never deleted.
            </span>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Output Variable (optional)
            </label>
            <input
              type="text"
              value={(config.variableName as string) || 'historyClearResult'}
              onChange={(e) => update({ variableName: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
            />
          </div>
        </>
      )}

      {/* 9-11. Download Event Triggers / Waiters */}
      {(nodeType === 'on_download_started' ||
        nodeType === 'on_download_completed' ||
        nodeType === 'on_download_failed') && (
        <>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.enabled !== false}
              onChange={(e) => update({ enabled: e.target.checked })}
              className="rounded text-indigo-600 focus:ring-0"
            />
            <span className="text-[11px] font-medium text-slate-800 dark:text-slate-200">
              Enable background download trigger listener
            </span>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Filename Filter
              </label>
              <VariablePickerInput
                value={(config.filenameFilter as string) || ''}
                onChange={(val) => update({ filenameFilter: val })}
                workflow={workflow}
                placeholder="*.csv or report"
                className="font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                URL Filter
              </label>
              <VariablePickerInput
                value={(config.urlFilter as string) || ''}
                onChange={(val) => update({ urlFilter: val })}
                workflow={workflow}
                placeholder="example.com"
                className="font-mono"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={config.onlyQuickFlowDownloads !== false}
              onChange={(e) => update({ onlyQuickFlowDownloads: e.target.checked })}
              className="rounded text-indigo-600 focus:ring-0"
            />
            <span className="text-[11px] text-slate-700 dark:text-slate-300">
              Only match downloads initiated by QuickFlow
            </span>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.outputVariable as string) || 'downloadEvent'}
                onChange={(e) => update({ outputVariable: e.target.value })}
                placeholder="downloadEvent"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Wait Timeout (ms)
              </label>
              <input
                type="number"
                min={1000}
                max={600000}
                step={1000}
                value={Number(config.timeoutMs ?? 60000)}
                onChange={(e) =>
                  update({ timeoutMs: Math.max(1000, parseInt(e.target.value, 10) || 60000) })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/60 text-[10px] text-blue-800 dark:text-blue-300 flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              As a root node, this block triggers automatically in the background when matching downloads{' '}
              {nodeType === 'on_download_started'
                ? 'start'
                : nodeType === 'on_download_completed'
                ? 'complete'
                : 'fail'}
              . Placed mid-workflow, it waits for the next matching event.
            </span>
          </div>
        </>
      )}

      {/* Subtle safety reminder for file-initiating blocks */}
      {(nodeType === 'download_file' ||
        nodeType === 'download_generated_file' ||
        nodeType === 'download_multiple_files') && (
        <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 text-[10px] text-slate-500 dark:text-slate-400 flex items-start gap-1.5">
          {nodeType === 'download_generated_file' ? (
            <FileDown className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
          ) : nodeType === 'download_multiple_files' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
          ) : (
            <Download className="w-3.5 h-3.5 text-blue-500 shrink-0 mt-0.5" />
          )}
          <span>
            Downloads require the optional <code className="font-mono">downloads</code> extension permission and are saved safely by your browser.
          </span>
        </div>
      )}
    </div>
  );
};
