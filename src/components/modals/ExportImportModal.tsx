import React, { useState, useRef, useEffect } from 'react';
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
  Folder,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';
import { workflowStorage } from '../../core/storage/adapter';
import { notify } from '../../state/toastStore';
import { ImportCollisionStrategy, ImportPreviewResult } from '../../core/storage/types';
import { WorkflowFolder } from '../../core/workflow/schema';

export const ExportImportModal: React.FC = () => {
  const {
    isExportImportModalOpen,
    setExportImportModalOpen,
    exportImportInitialTab,
    exportImportWorkflowIds,
    setActiveNav,
    setActiveTab,
  } = useUIStore();
  const { workflow, loadWorkflow } = useWorkflowStore();

  const [activeSubTab, setActiveSubTab] = useState<'export' | 'import'>('export');
  const [exportScope, setExportScope] = useState<'current' | 'selected' | 'folder' | 'all'>('current');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [folders, setFolders] = useState<WorkflowFolder[]>([]);
  const [exportPreviewJson, setExportPreviewJson] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const [importText, setImportText] = useState('');
  const [importPreview, setImportPreview] = useState<ImportPreviewResult | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importErrorsList, setImportErrorsList] = useState<string[]>([]);
  const [importSuccessMessage, setImportSuccessMessage] = useState<string | null>(null);
  const [collisionStrategy, setCollisionStrategy] = useState<ImportCollisionStrategy>('copy');
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isExportImportModalOpen) return;
    setActiveSubTab(exportImportInitialTab || 'export');
    if (exportImportWorkflowIds && exportImportWorkflowIds.length > 0) {
      setExportScope('selected');
    } else {
      setExportScope('current');
    }
    setImportError(null);
    setImportErrorsList([]);
    setImportSuccessMessage(null);
    setConfirmOverwrite(false);

    void workflowStorage.listFolders().then((f) => {
      setFolders(f);
      if (f.length > 0 && !selectedFolderId) {
        setSelectedFolderId(f[0].id);
      }
    });
  }, [isExportImportModalOpen, exportImportInitialTab, exportImportWorkflowIds]);

  useEffect(() => {
    if (!isExportImportModalOpen) return;
    let active = true;
    const buildPreview = async () => {
      if (exportScope === 'current') {
        if (active) setExportPreviewJson(workflowStorage.exportWorkflowJson(workflow));
      } else if (exportScope === 'selected' && exportImportWorkflowIds?.length) {
        const json = await workflowStorage.exportBatchJson(exportImportWorkflowIds);
        if (active) setExportPreviewJson(json);
      } else if (exportScope === 'folder' && selectedFolderId) {
        const json = await workflowStorage.exportFolderJson(selectedFolderId);
        if (active) setExportPreviewJson(json);
      } else {
        const json = await workflowStorage.exportBatchJson([]);
        if (active) setExportPreviewJson(json);
      }
    };
    void buildPreview();
    return () => {
      active = false;
    };
  }, [isExportImportModalOpen, exportScope, selectedFolderId, exportImportWorkflowIds, workflow]);

  useEffect(() => {
    if (!isExportImportModalOpen || activeSubTab !== 'import' || !importText.trim()) {
      setImportPreview(null);
      return;
    }
    let active = true;
    void workflowStorage.analyzeImportJson(importText).then((analysis) => {
      if (active) setImportPreview(analysis);
    });
    return () => {
      active = false;
    };
  }, [isExportImportModalOpen, activeSubTab, importText]);

  useEffect(() => {
    if (!isExportImportModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        setExportImportModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isExportImportModalOpen, isProcessing, setExportImportModalOpen]);

  if (!isExportImportModalOpen) return null;

  const getExportContent = async (): Promise<string> => {
    if (exportScope === 'current') return workflowStorage.exportWorkflowJson(workflow);
    if (exportScope === 'selected' && exportImportWorkflowIds?.length) {
      return await workflowStorage.exportBatchJson(exportImportWorkflowIds);
    }
    if (exportScope === 'folder' && selectedFolderId) {
      return await workflowStorage.exportFolderJson(selectedFolderId);
    }
    return await workflowStorage.exportBatchJson([]);
  };

  const handleCopy = async () => {
    const textToCopy = await getExportContent();
    await navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    notify.info('Copied', 'JSON copied to clipboard.');
  };

  const handleDownload = async () => {
    const content = await getExportContent();
    let filename = `${workflow.name.toLowerCase().replace(/[^a-z0-9]/g, '_')}.quickflow.json`;

    if (exportScope === 'selected' && exportImportWorkflowIds?.length) {
      filename = `quickflow_selected_${exportImportWorkflowIds.length}_${new Date().toISOString().slice(0, 10)}.json`;
    } else if (exportScope === 'folder' && selectedFolderId) {
      const folderName = folders.find((f) => f.id === selectedFolderId)?.name || 'folder';
      filename = `quickflow_${folderName.toLowerCase().replace(/[^a-z0-9]/g, '_')}.json`;
    } else if (exportScope === 'all') {
      filename = `quickflow_all_backup_${new Date().toISOString().slice(0, 10)}.json`;
    }

    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    notify.success('Downloaded', `Saved ${filename}.`);
  };

  const needsOverwriteConfirm =
    collisionStrategy === 'overwrite' && Boolean(importPreview?.hasCollisions) && !confirmOverwrite;

  const handleImport = async () => {
    if (!importText.trim()) {
      setImportError('Please paste JSON content or select a file to import.');
      return;
    }
    if (needsOverwriteConfirm) {
      setImportError('Please confirm overwriting existing workflows before proceeding.');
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

        if (result.imported.length > 0) {
          loadWorkflow(result.imported[0]);
          await workflowStorage.setActiveWorkflowId(result.imported[0].id);
        }

        window.dispatchEvent(new CustomEvent('quickflow:workflows-changed'));

        setTimeout(() => {
          setExportImportModalOpen(false);
          setActiveNav('canvas');
          setActiveTab('editor');
        }, 900);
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
      setConfirmOverwrite(false);
    };
    reader.readAsText(file);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="transfer-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <FileCode className="w-5 h-5" />
            </div>
            <div>
              <h3 id="transfer-modal-title" className="text-sm font-bold text-slate-900 dark:text-white">
                Workflow Transfer & Backup
              </h3>
              <p className="text-[11px] text-slate-400">
                Export sanitized JSON packages or inspect and import workflows safely
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close modal"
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
            <span>Export</span>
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
            <span>Import & Preview</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {activeSubTab === 'export' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-900 dark:text-white mb-1.5">
                  Export Scope
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setExportScope('current')}
                    className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                      exportScope === 'current'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-indigo-500" />
                        <span>Active Workflow</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                        "{workflow.name}" ({workflow.nodes.length} blocks)
                      </p>
                    </div>
                    {exportScope === 'current' && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => setExportScope('all')}
                    className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                      exportScope === 'all'
                        ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                        <Archive className="w-3.5 h-3.5 text-cyan-500" />
                        <span>Full Library Backup</span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        All workflows, folders & tags
                      </p>
                    </div>
                    {exportScope === 'all' && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                  </button>

                  {exportImportWorkflowIds && exportImportWorkflowIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExportScope('selected')}
                      className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                        exportScope === 'selected'
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-xs text-slate-900 dark:text-white">
                          Selected Workflows
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                          {exportImportWorkflowIds.length} workflows chosen
                        </p>
                      </div>
                      {exportScope === 'selected' && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                    </button>
                  )}

                  {folders.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setExportScope('folder')}
                      className={`p-3 rounded-xl border text-left transition flex items-center justify-between ${
                        exportScope === 'folder'
                          ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/50'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-bold text-xs text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Folder className="w-3.5 h-3.5 text-amber-500" />
                          <span>Folder Package</span>
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          Export workflows inside one folder
                        </p>
                      </div>
                      {exportScope === 'folder' && <Check className="w-4 h-4 text-indigo-600 shrink-0" />}
                    </button>
                  )}
                </div>

                {exportScope === 'folder' && folders.length > 0 && (
                  <select
                    value={selectedFolderId}
                    onChange={(e) => setSelectedFolderId(e.target.value)}
                    className="mt-2.5 w-full px-3 py-2 rounded-lg text-xs border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
                  >
                    {folders.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-900 dark:text-white">
                    Sanitized JSON Preview
                  </label>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Runtime state excluded
                  </span>
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 p-3 font-mono text-[11px] overflow-hidden">
                  <pre className="max-h-52 overflow-y-auto leading-relaxed">
                    {exportPreviewJson}
                  </pre>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 transition flex items-center gap-1.5"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied!' : 'Copy JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File (.json)</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) processFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`p-5 border-2 border-dashed rounded-xl text-center cursor-pointer transition flex flex-col items-center justify-center ${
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
                <Upload className="w-5 h-5 text-indigo-500 mb-1.5" />
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Click to browse or drop a QuickFlow .json file
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Supports single workflow, batch backup bundle, or exported template JSON
                </p>
              </div>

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
                  className="w-full px-3 py-2 rounded-lg text-xs font-mono border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition resize-none"
                />
              </div>

              {/* Pre-Import Inspection Panel */}
              {importPreview && (
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      {importPreview.valid ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-500" />
                      )}
                      <span>Pre-Import Inspection</span>
                    </span>
                    <span className="text-[10px] font-mono text-slate-500 tabular-nums">
                      Format: {importPreview.format} · {importPreview.items.length} item(s)
                    </span>
                  </div>

                  {importPreview.errors.length > 0 && (
                    <div className="text-[11px] text-rose-600 dark:text-rose-400">
                      {importPreview.errors[0]}
                    </div>
                  )}

                  {importPreview.items.length > 0 && (
                    <div className="space-y-1.5 max-h-36 overflow-y-auto">
                      {importPreview.items.map((item, idx) => (
                        <div
                          key={`${item.id}-${idx}`}
                          className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 dark:text-white truncate">
                              {item.name}
                            </div>
                            <div className="text-[10px] text-slate-500 tabular-nums">
                              {item.nodeCount} blocks · v{item.schemaVersion} · Perms:{' '}
                              {item.requiredPermissions.join(', ')}
                            </div>
                            {item.validationErrors.length > 0 && (
                              <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">
                                {item.validationErrors[0]}
                              </div>
                            )}
                          </div>
                          {item.collisionWith && (
                            <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 shrink-0">
                              ID Collision
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {importPreview.hasCollisions && (
                    <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        One or more items match an existing workflow ID. Imported workflows never auto-execute or auto-grant permissions.
                      </span>
                    </div>
                  )}
                </div>
              )}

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
                      onChange={() => {
                        setCollisionStrategy('copy');
                        setConfirmOverwrite(false);
                      }}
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
                    />
                    <div>
                      <div>Overwrite Existing</div>
                      <div className="text-[10px] font-normal text-slate-400">
                        Replaces matching ID definitions
                      </div>
                    </div>
                  </label>
                </div>

                {collisionStrategy === 'overwrite' && importPreview?.hasCollisions && (
                  <label className="mt-2 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-center gap-2 text-[11px] text-amber-800 dark:text-amber-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmOverwrite}
                      onChange={(e) => setConfirmOverwrite(e.target.checked)}
                    />
                    <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                    <span>I confirm overwriting existing workflows with matching IDs.</span>
                  </label>
                )}
              </div>

              {importError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300">
                  <div className="flex items-center gap-1.5 font-bold mb-1">
                    <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                    <span>Import Error</span>
                  </div>
                  <p className="text-[11px]">{importError}</p>
                  {importErrorsList.length > 0 && (
                    <ul className="mt-1.5 list-disc list-inside space-y-0.5 text-[10px]">
                      {importErrorsList.map((err, i) => (
                        <li key={i}>{err}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {importSuccessMessage && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                  <Check className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span>{importSuccessMessage}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setExportImportModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  disabled={isProcessing || !importText.trim() || needsOverwriteConfirm}
                  className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition flex items-center gap-1.5 disabled:opacity-50"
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
