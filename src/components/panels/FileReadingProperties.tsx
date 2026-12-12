import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FolderOpen,
  Info,
  ShieldCheck,
} from 'lucide-react';
import {
  DownloadMatchReport,
  FilePreviewData,
  parseAcceptTokens,
  sharedFileReaderService,
} from '../../file-operations/reading';
import { Workflow, WorkflowNode } from '../../core/workflow/schema';
import { useDownloadsStore } from '../../state/downloadsStore';
import { FilePreviewPanel } from './FilePreviewPanel';
import { VariablePickerInput } from './VariablePickerInput';

interface FileReadingPropertiesProps {
  selectedNode: WorkflowNode;
  workflow: Workflow;
  updateNodeConfig: (nodeId: string, configPatch: Record<string, unknown>) => void;
}

const FILE_READING_NODE_TYPES = new Set<string>([
  'select_file',
  'read_text_file',
  'read_csv_file',
  'read_json_file',
  'parse_csv_content',
  'parse_json_content',
  'get_file_metadata',
  'validate_file',
  'read_downloaded_file',
]);

export function isFileReadingNodeType(nodeType: string): boolean {
  return FILE_READING_NODE_TYPES.has(nodeType);
}

export const FileReadingProperties: React.FC<FileReadingPropertiesProps> = ({
  selectedNode,
  workflow,
  updateNodeConfig,
}) => {
  const nodeType = selectedNode.data.nodeType;
  const config = (selectedNode.data.config || {}) as Record<string, any>;
  const downloads = useDownloadsStore((s) => s.snapshot.downloads);

  const [preview, setPreview] = useState<FilePreviewData | null>(null);
  const [matchReport, setMatchReport] = useState<DownloadMatchReport | null>(null);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [pickerError, setPickerError] = useState<string | null>(null);

  const completedDownloads = useMemo(
    () => downloads.filter((d) => d.status === 'completed').slice(0, 15),
    [downloads]
  );

  const update = (patch: Record<string, unknown>) => {
    updateNodeConfig(selectedNode.id, patch);
  };

  const handleChooseLocalFile = async () => {
    setPickerBusy(true);
    setPickerError(null);
    setMatchReport(null);
    try {
      const accept =
        nodeType === 'select_file'
          ? parseAcceptTokens(config.acceptedTypes)
          : nodeType === 'validate_file'
          ? parseAcceptTokens(config.acceptedExtensions)
          : [];

      const picked = await sharedFileReaderService.picker.openFilePicker({
        accept,
        multiple: nodeType === 'select_file' ? Boolean(config.multiple) : false,
      });

      if (picked.cancelled || picked.files.length === 0) {
        return;
      }

      // Bind selected files to this node so running/testing in editor uses them immediately
      if (nodeType === 'select_file' || nodeType === 'read_downloaded_file') {
        sharedFileReaderService.picker.bindFilesForNode(selectedNode.id, picked.files);
      }

      const file = picked.files[0];

      if (nodeType === 'read_downloaded_file') {
        const expectedDl = config.downloadId
          ? completedDownloads.find((d) => d.id === config.downloadId)
          : config.expectedFilename
          ? { filename: String(config.expectedFilename) }
          : completedDownloads[0];
        setMatchReport(sharedFileReaderService.verifyDownloadedFileMatch(file, expectedDl));
      }

      const previewData = await sharedFileReaderService.buildFilePreview(file, {
        delimiter: config.delimiter,
        customDelimiter: config.customDelimiter,
        encoding: config.encoding,
      });
      setPreview(previewData);
    } catch (err) {
      setPickerError(err instanceof Error ? err.message : 'Unable to preview selected file.');
    } finally {
      setPickerBusy(false);
    }
  };

  const formatListValue = (val: unknown): string =>
    Array.isArray(val) ? val.join(', ') : typeof val === 'string' ? val : '';

  const parseCommaList = (raw: string): string[] =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

  return (
    <div className="space-y-3 text-xs">
      {/* 1. select_file */}
      {nodeType === 'select_file' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Accepted File Extensions / MIME (comma-separated)
            </label>
            <input
              type="text"
              value={formatListValue(config.acceptedTypes)}
              onChange={(e) => update({ acceptedTypes: parseCommaList(e.target.value) })}
              placeholder=".csv, .json, .txt"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Primary File Var <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'selectedFile'}
                onChange={(e) => update({ variableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Metadata Variable
              </label>
              <input
                type="text"
                value={(config.metadataVariableName as string) || 'fileMetadata'}
                onChange={(e) => update({ metadataVariableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          {Boolean(config.multiple) && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                All Files List Variable
              </label>
              <input
                type="text"
                value={(config.filesVariableName as string) || 'selectedFiles'}
                onChange={(e) => update({ filesVariableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              User Prompt Note (optional)
            </label>
            <input
              type="text"
              value={(config.promptMessage as string) || ''}
              onChange={(e) => update({ promptMessage: e.target.value })}
              placeholder="Choose your exported CSV file..."
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          <div className="flex items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.multiple)}
                onChange={(e) => update({ multiple: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Multiple files
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.required !== false}
                onChange={(e) => update({ required: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Required (fail if cancelled)
            </label>
          </div>
        </>
      )}

      {/* 2. read_text_file */}
      {nodeType === 'read_text_file' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Source File Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.sourceVariable as string) || 'selectedFile'}
                onChange={(e) => update({ sourceVariable: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Text Var <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'fileText'}
                onChange={(e) => update({ variableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Encoding
              </label>
              <select
                value={(config.encoding as string) || 'utf-8'}
                onChange={(e) => update({ encoding: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="utf-8">UTF-8</option>
                <option value="auto">Auto-detect BOM (UTF-8 / 16)</option>
                <option value="utf-16le">UTF-16 LE</option>
                <option value="utf-16be">UTF-16 BE</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Line Endings
              </label>
              <select
                value={(config.lineEndings as string) || 'preserve'}
                onChange={(e) => update({ lineEndings: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="preserve">Preserve original</option>
                <option value="lf">Normalize LF (\n)</option>
                <option value="crlf">Normalize CRLF (\r\n)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Size (MB)
              </label>
              <input
                type="number"
                min="1"
                max="200"
                value={config.maxFileSizeMb ?? 20}
                onChange={(e) => update({ maxFileSizeMb: parseInt(e.target.value, 10) || 20 })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Characters (opt)
              </label>
              <input
                type="number"
                min="100"
                value={config.maxChars ?? ''}
                placeholder="No cap"
                onChange={(e) =>
                  update({
                    maxChars: e.target.value ? Math.max(1, parseInt(e.target.value, 10)) : undefined,
                  })
                }
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.stripBom !== false}
                onChange={(e) => update({ stripBom: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Strip BOM
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.trimWhitespace)}
                onChange={(e) => update({ trimWhitespace: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Trim outer whitespace
            </label>
          </div>
        </>
      )}

      {/* 3 & 5. read_csv_file / parse_csv_content */}
      {(nodeType === 'read_csv_file' || nodeType === 'parse_csv_content') && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                {nodeType === 'read_csv_file' ? 'Source File Var' : 'Source Text Var'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={
                  (config.sourceVariable as string) ||
                  (nodeType === 'read_csv_file' ? 'selectedFile' : 'generatedFile')
                }
                onChange={(e) => update({ sourceVariable: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Rows Var <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={
                  (config.variableName as string) ||
                  (nodeType === 'read_csv_file' ? 'csvRows' : 'parsedData')
                }
                onChange={(e) => update({ variableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Delimiter
              </label>
              <select
                value={(config.delimiter as string) || ','}
                onChange={(e) => update({ delimiter: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value=",">Comma (,)</option>
                <option value=";">Semicolon (;)</option>
                <option value={'\t'}>Tab (\t)</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Format
              </label>
              <select
                value={(config.outputFormat as string) || 'objects'}
                onChange={(e) => update({ outputFormat: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="objects">Array of Objects</option>
                <option value="arrays">2D Array of Rows</option>
              </select>
            </div>
          </div>

          {config.delimiter === 'custom' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Custom Delimiter Character <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                maxLength={2}
                value={(config.customDelimiter as string) || ''}
                onChange={(e) => update({ customDelimiter: e.target.value })}
                placeholder="|"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Headers Output Var
              </label>
              <input
                type="text"
                value={(config.headersVariableName as string) || 'csvHeaders'}
                onChange={(e) => update({ headersVariableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Rows
              </label>
              <input
                type="number"
                min="1"
                max="250000"
                value={config.maxRows ?? 50000}
                onChange={(e) => update({ maxRows: parseInt(e.target.value, 10) || 50000 })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
          </div>

          {config.firstRowHeaders === false && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Custom Headers (comma-separated)
              </label>
              <input
                type="text"
                value={formatListValue(config.customHeaders)}
                onChange={(e) => update({ customHeaders: parseCommaList(e.target.value) })}
                placeholder="name, price, url"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.firstRowHeaders !== false}
                onChange={(e) => update({ firstRowHeaders: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              First row headers
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.skipEmptyRows !== false}
                onChange={(e) => update({ skipEmptyRows: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Skip empty rows
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.trimCellValues !== false}
                onChange={(e) => update({ trimCellValues: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Trim cells
            </label>
          </div>
        </>
      )}

      {/* 4 & 6. read_json_file / parse_json_content */}
      {(nodeType === 'read_json_file' || nodeType === 'parse_json_content') && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                {nodeType === 'read_json_file' ? 'Source File Var' : 'Source Text Var'}{' '}
                <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={
                  (config.sourceVariable as string) ||
                  (nodeType === 'read_json_file' ? 'selectedFile' : 'generatedFile')
                }
                onChange={(e) => update({ sourceVariable: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={
                  (config.variableName as string) ||
                  (nodeType === 'read_json_file' ? 'jsonData' : 'parsedData')
                }
                onChange={(e) => update({ variableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              JSON Path Extraction (optional)
            </label>
            <VariablePickerInput
              value={(config.jsonPath as string) || ''}
              onChange={(val) => update({ jsonPath: val })}
              workflow={workflow}
              placeholder="e.g. products or data.items[0]"
              className="font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Expected Shape
              </label>
              <select
                value={(config.expectedRootType as string) || 'any'}
                onChange={(e) => update({ expectedRootType: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="any">Any (Object or Array)</option>
                <option value="array">Array</option>
                <option value="object">Object</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Depth
              </label>
              <input
                type="number"
                min="1"
                max="500"
                value={config.maxDepth ?? 100}
                onChange={(e) => update({ maxDepth: parseInt(e.target.value, 10) || 100 })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
          </div>
        </>
      )}

      {/* 7. get_file_metadata */}
      {nodeType === 'get_file_metadata' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Source File Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.sourceVariable as string) || 'selectedFile'}
                onChange={(e) => update({ sourceVariable: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Output Metadata Var <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'fileMetadata'}
                onChange={(e) => update({ variableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Check Accepted Extensions (optional)
            </label>
            <input
              type="text"
              value={formatListValue(config.acceptedTypes)}
              onChange={(e) => update({ acceptedTypes: parseCommaList(e.target.value) })}
              placeholder=".csv, .json"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
        </>
      )}

      {/* 8. validate_file */}
      {nodeType === 'validate_file' && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Source File Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.sourceVariable as string) || 'selectedFile'}
                onChange={(e) => update({ sourceVariable: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Result Variable <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={(config.variableName as string) || 'validationResult'}
                onChange={(e) => update({ variableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Expected Format
              </label>
              <select
                value={(config.expectedFormat as string) || 'auto'}
                onChange={(e) => update({ expectedFormat: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="auto">Auto from File</option>
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
                <option value="text">Text</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Size (MB)
              </label>
              <input
                type="number"
                min="1"
                max="200"
                value={config.maxFileSizeMb ?? 20}
                onChange={(e) => update({ maxFileSizeMb: parseInt(e.target.value, 10) || 20 })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Allowed Extensions
            </label>
            <input
              type="text"
              value={formatListValue(config.acceptedExtensions)}
              onChange={(e) => update({ acceptedExtensions: parseCommaList(e.target.value) })}
              placeholder=".csv, .json, .txt"
              className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          {(config.expectedFormat === 'csv' || config.expectedFormat === 'auto') && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Required CSV Columns (comma-separated)
              </label>
              <input
                type="text"
                value={formatListValue(config.requiredCsvColumns)}
                onChange={(e) => update({ requiredCsvColumns: parseCommaList(e.target.value) })}
                placeholder="title, price"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {(config.expectedFormat === 'json' || config.expectedFormat === 'auto') && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Required JSON Keys (comma-separated paths)
              </label>
              <input
                type="text"
                value={formatListValue(config.requiredJsonKeys)}
                onChange={(e) => update({ requiredJsonKeys: parseCommaList(e.target.value) })}
                placeholder="products, metadata.version"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.allowEmpty !== false}
                onChange={(e) => update({ allowEmpty: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Allow empty file
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.failOnInvalid)}
                onChange={(e) => update({ failOnInvalid: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Throw error if invalid
            </label>
          </div>
        </>
      )}

      {/* 9. read_downloaded_file */}
      {nodeType === 'read_downloaded_file' && (
        <>
          {completedDownloads.length > 0 && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Recent QuickFlow Download (optional helper)
              </label>
              <select
                value={(config.downloadId as string) || ''}
                onChange={(e) => {
                  const chosen = completedDownloads.find((d) => d.id === e.target.value);
                  update({
                    downloadId: e.target.value,
                    ...(chosen ? { expectedFilename: chosen.filename } : {}),
                  });
                }}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="">Latest completed download / Manual match</option>
                {completedDownloads.map((dl) => (
                  <option key={dl.id} value={dl.id}>
                    {dl.filename} ({dl.totalBytes ?? dl.bytesReceived} B)
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Download ID (or {'{{var}}'})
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
                Expected Filename
              </label>
              <VariablePickerInput
                value={(config.expectedFilename as string) || ''}
                onChange={(val) => update({ expectedFilename: val })}
                workflow={workflow}
                placeholder="export.csv"
                className="font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Parse Mode
              </label>
              <select
                value={(config.parseMode as string) || 'auto'}
                onChange={(e) => update({ parseMode: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="auto">Auto-detect (CSV / JSON / Text)</option>
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
                <option value="text">Text</option>
                <option value="none">Select Reference Only</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Parsed Data Variable
              </label>
              <input
                type="text"
                value={(config.dataVariableName as string) || 'downloadedFileData'}
                onChange={(e) => update({ dataVariableName: e.target.value })}
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-1">
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.failOnMismatch)}
                onChange={(e) => update({ failOnMismatch: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Fail if file mismatches record
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.required !== false}
                onChange={(e) => update({ required: e.target.checked })}
                className="rounded text-violet-600 focus:ring-0"
              />
              Required
            </label>
          </div>
        </>
      )}

      {/* Privacy & Browser Sandbox Notice + Live File Picker / Preview */}
      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-start gap-1.5 text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
          <Info className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
          <span>
            Files stay strictly local inside your browser. Extensions cannot read local disk paths silently without explicit picker selection.
          </span>
        </div>

        {nodeType !== 'parse_csv_content' && nodeType !== 'parse_json_content' && (
          <button
            type="button"
            disabled={pickerBusy}
            onClick={() => void handleChooseLocalFile()}
            className="w-full py-1.5 px-3 rounded-lg border border-violet-300 dark:border-violet-800 bg-violet-50 dark:bg-violet-950/30 hover:bg-violet-100 dark:hover:bg-violet-950/60 text-violet-800 dark:text-violet-200 text-xs font-medium flex items-center justify-center gap-1.5 transition"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>
              {pickerBusy
                ? 'Reading file...'
                : nodeType === 'select_file' || nodeType === 'read_downloaded_file'
                ? 'Pre-Select Local File & Preview...'
                : 'Test With Local File Preview...'}
            </span>
          </button>
        )}

        {matchReport && (
          <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-[11px] space-y-1">
            <div className="flex items-center gap-1.5 font-medium">
              {matchReport.matchConfidence === 'mismatch' ? (
                <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              )}
              <span className="text-slate-800 dark:text-slate-200">
                Download match: <span className="uppercase font-mono">{matchReport.matchConfidence}</span>
              </span>
            </div>
            {matchReport.differences.length > 0 && (
              <div className="text-[10px] text-rose-600 dark:text-rose-400">
                {matchReport.differences.join(' ')}
              </div>
            )}
          </div>
        )}

        {pickerError && (
          <div className="p-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{pickerError}</span>
          </div>
        )}

        {preview && (
          <FilePreviewPanel
            preview={preview}
            onClear={() => {
              setPreview(null);
              setMatchReport(null);
            }}
          />
        )}

        <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
          <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
          <span>Safe local parsing — no eval() or external upload</span>
        </div>
      </div>
    </div>
  );
};
