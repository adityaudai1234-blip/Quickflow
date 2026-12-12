import React, { useEffect, useState } from 'react';
import { FileDown, FolderOpen, ShieldCheck, X } from 'lucide-react';
import {
  FilePickerPromptRequest,
  sharedFileReaderService,
} from '../../file-operations/reading';

export const FilePickerPromptModal: React.FC = () => {
  const [prompt, setPrompt] = useState<FilePickerPromptRequest | null>(null);
  const [picking, setPicking] = useState(false);

  useEffect(() => {
    return sharedFileReaderService.picker.subscribePromptRequests((req) => {
      setPrompt(req);
      setPicking(false);
    });
  }, []);

  if (!prompt) return null;

  const handleSelectClick = async () => {
    setPicking(true);
    try {
      const res = await sharedFileReaderService.picker.openFilePicker({
        accept: prompt.accept,
        multiple: prompt.multiple,
      });
      if (res.cancelled || res.files.length === 0) {
        sharedFileReaderService.picker.cancelPrompt(prompt.requestId);
      } else {
        sharedFileReaderService.picker.submitPromptFiles(prompt.requestId, res.files);
      }
    } catch {
      sharedFileReaderService.picker.cancelPrompt(prompt.requestId);
    } finally {
      setPicking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Local File Selection Prompt"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {prompt.downloadId ? (
              <FileDown className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            ) : (
              <FolderOpen className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            )}
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {prompt.nodeLabel || 'Select Local File'}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => sharedFileReaderService.picker.cancelPrompt(prompt.requestId)}
            className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label="Cancel file selection"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{prompt.reason}</p>

          {(prompt.expectedFilename || prompt.accept.length > 0) && (
            <div className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-1 text-[11px]">
              {prompt.expectedFilename && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Expected File:</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {prompt.expectedFilename}
                  </span>
                </div>
              )}
              {prompt.expectedSizeBytes !== undefined && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Expected Size:</span>
                  <span className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {prompt.expectedSizeBytes.toLocaleString()} bytes
                  </span>
                </div>
              )}
              {prompt.accept.length > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Accepted Types:</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200">
                    {prompt.accept.join(', ')}
                  </span>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span>Processed locally in browser memory — never uploaded externally.</span>
          </div>
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => sharedFileReaderService.picker.cancelPrompt(prompt.requestId)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={picking}
            onClick={() => void handleSelectClick()}
            className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium flex items-center gap-1.5 transition"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>{picking ? 'Opening picker...' : 'Choose Local File'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
