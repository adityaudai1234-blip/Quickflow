import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileText,
} from 'lucide-react';
import { FilePreviewData } from '../../file-operations/reading/FileTypes';

interface FilePreviewPanelProps {
  preview: FilePreviewData;
  onClear?: () => void;
}

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const JsonTreeNode: React.FC<{
  label?: string;
  value: unknown;
  depth?: number;
}> = ({ label, value, depth = 0 }) => {
  const [expanded, setExpanded] = useState(depth < 2);
  const isObject = value !== null && typeof value === 'object';

  if (!isObject) {
    const formatted =
      typeof value === 'string'
        ? `"${value}"`
        : value === null
        ? 'null'
        : String(value);
    const valColor =
      typeof value === 'string'
        ? 'text-emerald-700 dark:text-emerald-400'
        : typeof value === 'number'
        ? 'text-sky-700 dark:text-sky-400'
        : typeof value === 'boolean'
        ? 'text-amber-700 dark:text-amber-400'
        : 'text-slate-500';
    return (
      <div className="font-mono text-[11px] leading-5 flex items-baseline gap-1 pl-3">
        {label !== undefined && (
          <span className="text-slate-600 dark:text-slate-300 shrink-0">{label}:</span>
        )}
        <span className={`${valColor} break-all`}>{formatted}</span>
      </div>
    );
  }

  const isArr = Array.isArray(value);
  const entries = isArr
    ? value.map((item, idx) => [String(idx), item] as const)
    : Object.entries(value as Record<string, unknown>);
  const summaryLabel = isArr ? `Array(${entries.length})` : `{${entries.length} keys}`;

  return (
    <div className="font-mono text-[11px] leading-5">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex items-center gap-1 text-left hover:text-indigo-600 dark:hover:text-indigo-400 py-0.5"
      >
        {expanded ? (
          <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
        ) : (
          <ChevronRight className="w-3 h-3 text-slate-400 shrink-0" />
        )}
        {label !== undefined && (
          <span className="text-slate-700 dark:text-slate-200 font-medium">{label}:</span>
        )}
        <span className="text-slate-400 tabular-nums">{summaryLabel}</span>
      </button>

      {expanded && (
        <div className="pl-3 border-l border-slate-200 dark:border-slate-800 ml-1.5">
          {entries.length === 0 ? (
            <div className="text-slate-400 pl-3">{isArr ? '[]' : '{}'}</div>
          ) : (
            entries.map(([k, v]) => (
              <JsonTreeNode key={k} label={k} value={v} depth={depth + 1} />
            ))
          )}
        </div>
      )}
    </div>
  );
};

export const FilePreviewPanel: React.FC<FilePreviewPanelProps> = ({ preview, onClear }) => {
  const [viewMode, setViewMode] = useState<'content' | 'metadata'>('content');

  const countText =
    preview.format === 'csv'
      ? `${preview.totalRecordCount ?? 0} rows`
      : preview.format === 'json'
      ? `${preview.totalRecordCount ?? 0} top-level`
      : `${preview.lineCount ?? 0} lines`;

  const StatusIcon =
    preview.status === 'invalid'
      ? AlertCircle
      : preview.status === 'valid_with_warnings'
      ? AlertTriangle
      : CheckCircle2;

  const statusColor =
    preview.status === 'invalid'
      ? 'text-rose-600 dark:text-rose-400'
      : preview.status === 'valid_with_warnings'
      ? 'text-amber-600 dark:text-amber-400'
      : 'text-emerald-600 dark:text-emerald-400';

  const statusLabel =
    preview.status === 'invalid'
      ? 'Invalid'
      : preview.status === 'valid_with_warnings'
      ? 'Warnings'
      : 'Valid';

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden text-xs">
      {/* Header strip */}
      <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-900/60">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100 truncate">
            <FileText className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
            <span className="truncate font-mono text-[11px]">{preview.filename}</span>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5 flex items-center gap-1.5 flex-wrap">
            <span className="uppercase font-semibold">{preview.format}</span>
            <span>·</span>
            <span>{formatByteSize(preview.sizeBytes)}</span>
            <span>·</span>
            <span>{countText}</span>
            {preview.encoding && (
              <>
                <span>·</span>
                <span className="uppercase">{preview.encoding}</span>
              </>
            )}
            <span>·</span>
            <span className={`inline-flex items-center gap-1 font-medium ${statusColor}`}>
              <StatusIcon className="w-3 h-3" />
              {statusLabel}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('content')}
            className={`px-2 py-0.5 rounded text-[10px] font-medium transition ${
              viewMode === 'content'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Preview
          </button>
          <button
            type="button"
            onClick={() => setViewMode('metadata')}
            className={`px-2 py-0.5 rounded text-[10px] font-medium transition ${
              viewMode === 'metadata'
                ? 'bg-violet-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800'
            }`}
          >
            Meta
          </button>
          {onClear && (
            <button
              type="button"
              onClick={onClear}
              className="px-1.5 py-0.5 rounded text-[10px] text-slate-400 hover:text-rose-600 transition"
              title="Clear preview"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Errors & Warnings */}
      {preview.errors.length > 0 && (
        <div className="px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-rose-50/70 dark:bg-rose-950/25 text-[11px] text-rose-700 dark:text-rose-300 space-y-1">
          {preview.errors.map((err, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}

      {preview.warnings.length > 0 && (
        <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-amber-50/70 dark:bg-amber-950/25 text-[10px] text-amber-800 dark:text-amber-300 space-y-0.5">
          {preview.warnings.slice(0, 4).map((w, idx) => (
            <div key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Content / Metadata Body */}
      {viewMode === 'metadata' ? (
        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-[11px]">
          {[
            ['File Name', preview.metadata.name],
            ['Extension', preview.metadata.extension ? `.${preview.metadata.extension}` : 'None'],
            ['MIME Type', preview.metadata.mimeType],
            ['Size', `${preview.metadata.sizeBytes.toLocaleString()} bytes (${formatByteSize(preview.metadata.sizeBytes)})`],
            ['Modified', preview.metadata.lastModifiedIso || 'Unavailable'],
            ['Empty', preview.metadata.isEmpty ? 'Yes' : 'No'],
            ['Detected Format', preview.metadata.detectedFormat],
          ].map(([k, v]) => (
            <div key={k} className="px-3 py-1.5 flex items-center justify-between gap-2">
              <span className="text-slate-500 dark:text-slate-400">{k}</span>
              <span className="font-mono text-slate-800 dark:text-slate-200 tabular-nums truncate">
                {v}
              </span>
            </div>
          ))}
        </div>
      ) : preview.format === 'csv' && preview.headers ? (
        <div>
          <div className="overflow-auto max-h-56">
            <table className="w-full text-left border-collapse font-mono text-[11px]">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-2 py-1 text-slate-400 font-normal border-r border-slate-200 dark:border-slate-800 tabular-nums">
                    #
                  </th>
                  {preview.headers.map((h) => (
                    <th key={h} className="px-2 py-1 font-semibold whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                {(preview.csvRows || []).map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50 dark:hover:bg-slate-900/40">
                    <td className="px-2 py-1 text-slate-400 border-r border-slate-100 dark:border-slate-800 tabular-nums">
                      {rIdx + 1}
                    </td>
                    {preview.headers!.map((h, cIdx) => {
                      const cellVal = Array.isArray(row)
                        ? row[cIdx]
                        : (row as Record<string, unknown>)[h];
                      return (
                        <td
                          key={h}
                          className="px-2 py-1 text-slate-700 dark:text-slate-300 max-w-[160px] truncate"
                          title={String(cellVal ?? '')}
                        >
                          {String(cellVal ?? '')}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {preview.isTruncated && (
            <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[10px] text-slate-500 tabular-nums">
              Showing preview of {preview.previewedCount ?? 0} of {preview.totalRecordCount ?? 0} rows
            </div>
          )}
        </div>
      ) : preview.format === 'json' && preview.jsonData !== undefined ? (
        <div>
          <div className="p-2.5 overflow-auto max-h-56">
            <JsonTreeNode value={preview.jsonData} />
          </div>
          {preview.isTruncated && (
            <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[10px] text-slate-500">
              Preview bounded for large JSON structures
            </div>
          )}
        </div>
      ) : (
        <div>
          <pre className="p-2.5 overflow-auto max-h-56 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words leading-relaxed">
            {preview.textPreview ?? '(No text content)'}
          </pre>
          {preview.isTruncated && (
            <div className="px-3 py-1.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-[10px] text-slate-500 tabular-nums">
              Text preview truncated to 20,000 characters
            </div>
          )}
        </div>
      )}
    </div>
  );
};
