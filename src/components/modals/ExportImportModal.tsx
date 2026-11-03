import React, { useState, useRef } from 'react';
import {
  X,
  Download,
  Upload,
  Copy,
  Check,
  AlertCircle,
  FileCode,
  Layers,
  Archive,
  Sparkles,
  FileText,
  ArrowRight,
} from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { notify } from '../../state/toastStore';
import { ImportCollisionStrategy } from '../../core/storage/types';

export const ExportImportModal: React.FC = () => {
  const { isExportImportModalOpen, setExportImportModalOpen, setActiveNav, setActiveTab } =
    useUIStore();
  const { workflow, loadWorkflow } = useWorkflowStore();

  const [activeSubTab, setActiveSubTab] = useState<'export' | 'import'>('export');
  const [exportScope, setExportScope] = useState<'current' | 'all'>('current');
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importErrorsList, setImportErrorsList] = useState<string[]>([]);
  const [importSuccessMessage, setImportSuccessMessage] = useState<string | null>(null);
  const [collisionStrategy, setCollisionStrategy] = useState<ImportCollisionStrategy>('copy');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isExportImportModalOpen) return null;

  const currentJsonString = workflowStorage.exportWorkflowJson(workflow);

  const handleCopy = async () => {
    let textToCopy = currentJsonString;
    if (exportScope === 'all') {
      textToCopy = await workflowStorage.exportBatchJson([]);
    }
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    notify.info('Copied', 'JSON copied to clipboard.');
  };

  const handleDownload = async () => {
    let content = currentJsonString;
    let filename = `${workflow.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}.quickflow.json`;

    if (exportScope === 'all') {
      content = await workflowStorage.exportBatchJson([]);
      filename = `quickflow_all_backup_${new Date().toISOString().slice(0, 10)}.json`;
    }

    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    notify.success('Downloaded', `Saved ${filename}.`);
  };

  const handleImport = async () => {
    if (!importText.trim()) {
      setImportError('Please paste JSON content or select a file to import.');
      return;
    }

    setImportError(null);
    setImportErrorsList([]);
    setImportSuccessMessage(null);
    setIsProcessing(true);

    try {
      const result = await workflowStorage.importWorkflowJson(importText, collisionStrategy);
      if (result.success) {
        setImportSuccessMessage(result.message);
        notify.success('Import Successful', result.message);

        // Load the first imported workflow into editor
        if (result.imported.length > 0) {
          loadWorkflow(result.imported[0]);
          await workflowStorage.setActiveWorkflowId(result.imported[0].id);
        }

        window.dispatchEvent(new CustomEvent('quickflow:workflows-changed'));

        setTimeout(() => {
          setExportImportModalOpen(false);
          setActiveNav('canvas');
          setActiveTab('editor');
        }, 1200);
      } else {
        setImportError(result.message);
        setImportErrorsList(result.errors);
      }
    } catch (err: any) {
      setImportError(err.message || 'Failed to import workflow JSON.');
    } finally {
      setIsProcessing(false);
    }
  };

  const processFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setImportText(text);
      setImportError(null);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none animate-in fade-in duration-150">
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[88vh]">
        {/* Modal Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shadow-xs">
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Workflow Transfer</h3>
              <p className="text-[11px] text-slate-400">Export or import QuickFlow JSON definitions</p>
            </div>
          </div>
          <button
            onClick={() => setExportImportModalOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 px-5 pt-2">
          <button
            onClick={() => setActiveSubTab('export')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 ${
              activeSubTab === 'export'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Workflow</span>
          </button>
          <button
            onClick={() => setActiveSubTab('import')}
            className={`px-4 py-2 text-xs font-semibold border-b-2 transition -mb-px flex items-center gap-1.5 ${
              activeSubTab === 'import'
                ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Workflow</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {activeSubTab === 'export' ? (
            /* Export Tab */
            <div className="space-y-4">
              {/* Scope Selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  Export Scope
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setExportScope('current')}
                    className={`p-3 rounded-2xl border text-left transition flex items-center justify-between ${
                      exportScope === 'current'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Active Workflow</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5 truncate max-w-[180px]">
                        "{workflow.name}" ({workflow.nodes.length} blocks)
                      </p>
                    </div>
                    {exportScope === 'current' && <Check className="w-4 h-4 text-indigo-600" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportScope('all')}
                    className={`p-3 rounded-2xl border text-left transition flex items-center justify-between ${
                      exportScope === 'all'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Archive className="w-3.5 h-3.5 text-cyan-500" />
                        <span>Complete Library Backup</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        All workflows + folders bundle
                      </p>
                    </div>
                    {exportScope === 'all' && <Check className="w-4 h-4 text-indigo-600" />}
                  </button>
                </div>
              </div>

              {/* JSON Code Viewer */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-900 dark:text-white">
                    JSON Schema Preview
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {exportScope === 'current' ? 'Single Workflow Definition' : 'Batch Backup Bundle'}
                  </span>
                </div>
                <div className="relative rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 p-3 font-mono text-[11px] overflow-hidden">
                  <pre className="max-h-56 overflow-y-auto leading-relaxed scrollbar-thin">
                    {currentJsonString}
                  </pre>
                </div>
              </div>

              {/* Export Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  onClick={handleCopy}
                  className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 transition flex items-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied!' : 'Copy JSON'}</span>
                </button>
                <button
                  onClick={handleDownload}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs transition flex items-center gap-1.5 active:scale-95"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File (.json)</span>
                </button>
              </div>
            </div>
          ) : (
            /* Import Tab */
            <div className="space-y-4">
              {/* Drag and Drop Zone */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`p-6 border-2 border-dashed rounded-2xl text-center cursor-pointer transition flex flex-col items-center justify-center ${
                  isDragging
                    ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/40'
                    : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-950/40'
                }`}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept=".json,application/json"
                  className="hidden"
                />
                <div className="w-10 h-10 rounded-2xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-2 shadow-xs">
                  <Upload className="w-5 h-5" />
                </div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Click to browse or drop a QuickFlow .json file here
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Supports single workflow files and batch backup bundles
                </p>
              </div>

              {/* Raw JSON input textarea */}
              <div>
                <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1">
                  Or Paste Raw JSON
                </label>
                <textarea
                  value={importText}
                  onChange={(e) => {
                    setImportText(e.target.value);
                    if (importError) setImportError(null);
                  }}
                  placeholder='{"name": "My Workflow", "nodes": [...], ...}'
                  rows={4}
                  className="w-full px-3 py-2 rounded-xl text-xs font-mono border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition resize-none"
                />
              </div>

              {/* Collision Strategy */}
              <div>
                <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  Name / ID Collision Resolution
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <label
                    className={`p-2.5 rounded-xl border text-xs cursor-pointer flex items-center gap-2 transition ${
                      collisionStrategy === 'copy'
                        ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="collision"
                      value="copy"
                      checked={collisionStrategy === 'copy'}
                      onChange={() => setCollisionStrategy('copy')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <div>Create as Copy</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        Keeps existing; appends (Imported)
                      </div>
                    </div>
                  </label>

                  <label
                    className={`p-2.5 rounded-xl border text-xs cursor-pointer flex items-center gap-2 transition ${
                      collisionStrategy === 'overwrite'
                        ? 'border-indigo-600 bg-indigo-50/40 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="collision"
                      value="overwrite"
                      checked={collisionStrategy === 'overwrite'}
                      onChange={() => setCollisionStrategy('overwrite')}
                      className="text-indigo-600 focus:ring-indigo-500"
                    />
                    <div>
                      <div>Overwrite Existing</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        Updates matching ID definitions
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Error feedback */}
              {importError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
                  <div className="flex items-center gap-1.5 font-bold mb-1">
                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>Import Validation Error</span>
                  </div>
                  <p className="text-[11px] leading-relaxed">{importError}</p>
                  {importErrorsList.length > 0 && (
                    <ul className="mt-1.5 list-disc list-inside space-y-0.5 text-[10px] text-rose-600 dark:text-rose-400">
                      {importErrorsList.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Success feedback */}
              {importSuccessMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>{importSuccessMessage} Opening in editor...</span>
                </div>
              )}

              {/* Import Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setExportImportModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={handleImport}
                  disabled={isProcessing || !importText.trim()}
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs transition flex items-center gap-1.5 active:scale-95 disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isProcessing ? 'Validating...' : 'Import & Open'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
