import React, { useEffect, useState } from 'react';
import { AlertTriangle, FileText, ShieldAlert, Trash2, X } from 'lucide-react';
import {
  FileOperationConfirmationRequest,
  sharedFileConfirmationBus,
} from '../../file-operations/management';

function formatBytesShort(bytes: number | undefined): string {
  if (bytes === undefined || bytes < 0 || !Number.isFinite(bytes)) return 'Unknown size';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const FileOperationConfirmModal: React.FC = () => {
  const [request, setRequest] = useState<FileOperationConfirmationRequest | null>(null);

  useEffect(() => {
    return sharedFileConfirmationBus.subscribe((req) => {
      setRequest(req);
    });
  }, []);

  if (!request) return null;

  const handleDecision = (confirmed: boolean) => {
    sharedFileConfirmationBus.submitResponse({
      requestId: request.requestId,
      confirmed,
    });
  };

  const isDiskDestructive = request.deletesFilesFromDisk;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={request.title}
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isDiskDestructive ? (
              <ShieldAlert className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {request.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => handleDecision(false)}
            className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label="Cancel file operation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs">
          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
            {request.description}
          </p>

          <div
            className={`p-2.5 rounded-lg border text-[11px] ${
              isDiskDestructive
                ? 'border-rose-200 dark:border-rose-900/70 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 text-slate-700 dark:text-slate-300'
            }`}
          >
            {isDiskDestructive
              ? 'Warning: Permanent file deletion from disk cannot be undone.'
              : 'Safe metadata operation: Download files on your disk will remain untouched.'}
          </div>

          {request.affectedFiles.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
              {request.affectedFiles.map((file) => (
                <div
                  key={file.id}
                  className="px-3 py-2 flex items-center justify-between gap-3 text-[11px]"
                >
                  <div className="min-w-0 flex items-center gap-2">
                    <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {file.filename}
                      </div>
                      {file.relativePath && (
                        <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {file.relativePath}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    {formatBytesShort(file.totalBytes)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => handleDecision(false)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => handleDecision(true)}
            className={`px-3 py-1.5 rounded-lg text-white text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap shrink-0 ${
              isDiskDestructive
                ? 'bg-rose-600 hover:bg-rose-500'
                : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white'
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isDiskDestructive ? 'Confirm Permanent Delete' : 'Confirm Action'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
