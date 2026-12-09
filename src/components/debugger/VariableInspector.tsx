import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  History,
  Lock,
  Search,
  Sparkles,
} from 'lucide-react';
import { getVariablesReferencedByNode } from '../../core/execution/NodeInputResolver';
import {
  ExecutionSnapshot,
  VariableEntry,
  VariableHistoryEntry,
} from '../../core/execution/types';
import { VariableType, WorkflowNode } from '../../core/workflow/schema';
import { useExecutionStore } from '../../state/executionStore';

interface VariableInspectorProps {
  snapshot: ExecutionSnapshot | null;
  selectedNode: WorkflowNode | null;
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour12: false });
}

function renderShortPreview(value: unknown, sensitive?: boolean): string {
  if (sensitive) return '••••••••';
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return `"${value}"`;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    const s = JSON.stringify(value);
    return s.length > 72 ? `${s.slice(0, 69)}...` : s;
  } catch {
    return '[Object]';
  }
}

const MAX_TREE_DEPTH = 6;
const MAX_TREE_ENTRIES = 50;

const CollapsibleJsonNode: React.FC<{ label?: string; data: unknown; depth?: number }> = ({
  label,
  data,
  depth = 0,
}) => {
  const [open, setOpen] = useState(depth < 1);
  const isContainer = data !== null && typeof data === 'object';

  if (!isContainer) {
    return (
      <div className="font-mono text-[11px] flex items-baseline gap-1.5 py-0.5">
        {label !== undefined && <span className="text-slate-500">{label}:</span>}
        <span className="text-indigo-700 dark:text-indigo-300 break-all">
          {typeof data === 'string'
            ? `"${data.length > 240 ? `${data.slice(0, 237)}...` : data}"`
            : String(data)}
        </span>
      </div>
    );
  }

  const allEntries = Array.isArray(data)
    ? data.map((v, i) => [String(i), v] as const)
    : Object.entries(data as Record<string, unknown>);
  const entries = allEntries.slice(0, MAX_TREE_ENTRIES);
  const truncatedCount = Math.max(0, allEntries.length - entries.length);

  if (depth >= MAX_TREE_DEPTH) {
    return (
      <div className="font-mono text-[11px] text-slate-400 py-0.5">
        {label !== undefined ? `${label}: ` : ''}
        {Array.isArray(data) ? `[Array(${allEntries.length})]` : `{Object(${allEntries.length})}`}
      </div>
    );
  }

  return (
    <div className="font-mono text-[11px]">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex items-center gap-1 text-slate-700 dark:text-slate-300 hover:text-indigo-600 py-0.5"
      >
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        {label !== undefined && <span className="text-slate-500">{label}:</span>}
        <span className="text-slate-500">
          {Array.isArray(data) ? `Array(${allEntries.length})` : `Object(${allEntries.length})`}
        </span>
      </button>
      {open && (
        <div className="pl-3.5 border-l border-slate-200 dark:border-slate-800 ml-1.5 space-y-0.5">
          {entries.map(([k, v]) => (
            <CollapsibleJsonNode key={k} label={k} data={v} depth={depth + 1} />
          ))}
          {truncatedCount > 0 && (
            <div className="text-[10px] text-slate-400 py-0.5">
              +{truncatedCount} more entries omitted in inspector preview
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const VariableInspector: React.FC<VariableInspectorProps> = ({
  snapshot,
  selectedNode,
}) => {
  const { isPaused, updateDebugVariable } = useExecutionStore();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | VariableType>('all');
  const [showHistory, setShowHistory] = useState(false);
  const [expandedNames, setExpandedNames] = useState<Record<string, boolean>>({});
  const [editingVar, setEditingVar] = useState<VariableEntry | null>(null);
  const [editInputValue, setEditInputValue] = useState('');
  const [confirmPending, setConfirmPending] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const referencedBySelected = useMemo(
    () => getVariablesReferencedByNode(selectedNode),
    [selectedNode]
  );

  const recentlyChanged = useMemo(
    () => new Set(snapshot?.recentlyChangedVariables || []),
    [snapshot?.recentlyChangedVariables]
  );

  const allEntries: VariableEntry[] = useMemo(() => {
    if (!snapshot) return [];
    if (snapshot.variableEntries) return Object.values(snapshot.variableEntries);
    return Object.entries(snapshot.variables || {}).map(([name, value]) => ({
      name,
      type: Array.isArray(value) ? 'array' : value === null ? 'null' : (typeof value as VariableType),
      value,
      updatedAt: snapshot.lastUpdatedAt,
    }));
  }, [snapshot]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (typeFilter !== 'all' && entry.type !== typeFilter) return false;
      if (q && !entry.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [allEntries, searchQuery, typeFilter]);

  const historyEntries: VariableHistoryEntry[] = snapshot?.variableHistory || [];

  const beginEdit = (entry: VariableEntry) => {
    setEditingVar(entry);
    setEditInputValue(
      entry.sensitive
        ? ''
        : typeof entry.value === 'object'
        ? JSON.stringify(entry.value)
        : String(entry.value ?? '')
    );
    setConfirmPending(false);
    setEditError(null);
  };

  const handleSaveEdit = async () => {
    if (!editingVar) return;
    if (editingVar.type === 'number' && !Number.isFinite(Number(editInputValue))) {
      setEditError('Value must be a valid finite number.');
      return;
    }
    if (!confirmPending) {
      setConfirmPending(true);
      return;
    }
    const ok = await updateDebugVariable(editingVar.name, editInputValue);
    if (ok) {
      setEditingVar(null);
      setConfirmPending(false);
      setEditError(null);
    }
  };

  return (
    <div className="h-full flex flex-col overflow-hidden text-xs">
      {/* Filter & Controls Toolbar */}
      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search variables..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-7 pr-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] w-40 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | VariableType)}
            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px]"
          >
            <option value="all">All Types</option>
            <option value="string">string</option>
            <option value="number">number</option>
            <option value="boolean">boolean</option>
            <option value="array">array</option>
            <option value="object">object</option>
            <option value="null">null</option>
          </select>
        </div>

        <button
          onClick={() => setShowHistory((v) => !v)}
          className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition ${
            showHistory
              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <History className="w-3.5 h-3.5" />
          Change History ({historyEntries.length})
        </button>
      </div>

      {/* Inline Debug Edit Confirmation Box */}
      {editingVar && (
        <div className="px-3.5 py-2 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800 flex flex-wrap items-center gap-2 shrink-0">
          <span className="font-mono font-semibold text-amber-900 dark:text-amber-200">
            Edit {editingVar.name} ({editingVar.type}):
          </span>
          <input
            type="text"
            value={editInputValue}
            onChange={(e) => {
              setEditInputValue(e.target.value);
              setEditError(null);
            }}
            className="px-2 py-1 rounded border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 font-mono text-[11px] flex-1 min-w-[140px]"
          />
          {editError && <span className="text-[11px] text-rose-600">{editError}</span>}
          <button
            onClick={() => {
              setEditingVar(null);
              setConfirmPending(false);
            }}
            className="px-2 py-1 rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]"
          >
            Cancel
          </button>
          <button
            onClick={() => void handleSaveEdit()}
            className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-500 text-white font-semibold text-[11px]"
          >
            {confirmPending ? 'Confirm Mutation' : 'Apply Edit'}
          </button>
        </div>
      )}

      {/* Body: Variables Table OR Variable Change History */}
      <div className="flex-1 overflow-y-auto">
        {showHistory ? (
          historyEntries.length === 0 ? (
            <div className="p-6 text-center text-slate-400">
              No variable mutations recorded in this execution yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {[...historyEntries].reverse().map((h) => (
                <div
                  key={h.id}
                  className="px-3.5 py-2 flex items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-1.5 py-0.2 rounded text-[9px] font-bold uppercase ${
                          h.action === 'created'
                            ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                            : 'bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300'
                        }`}
                      >
                        {h.action}
                      </span>
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {h.variableName}
                      </span>
                      {h.nodeName && (
                        <span className="text-[10px] text-slate-400">by {h.nodeName}</span>
                      )}
                    </div>
                    <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 truncate">
                      {h.action === 'updated'
                        ? `${renderShortPreview(h.previousValue, h.sensitive)} → ${renderShortPreview(
                            h.newValue,
                            h.sensitive
                          )}`
                        : renderShortPreview(h.newValue, h.sensitive)}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[10px] text-slate-400 shrink-0">
                    {formatTime(h.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )
        ) : filteredEntries.length === 0 ? (
          <div className="p-6 text-center text-slate-400">
            {allEntries.length === 0
              ? 'No runtime variables active yet. Run or debug the workflow to inspect live variables.'
              : 'No variables match the active search or type filter.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredEntries.map((entry) => {
              const isUsedByNode = referencedBySelected.has(entry.name);
              const isRecentlyChanged = recentlyChanged.has(entry.name);
              const isStructured =
                !entry.sensitive && (entry.type === 'object' || entry.type === 'array');
              const isExpanded = Boolean(expandedNames[entry.name]);

              return (
                <div
                  key={entry.name}
                  className={`px-3.5 py-2 transition ${
                    isRecentlyChanged
                      ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                      : isUsedByNode
                      ? 'bg-indigo-50/40 dark:bg-indigo-950/20'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {isStructured && (
                        <button
                          onClick={() =>
                            setExpandedNames((p) => ({ ...p, [entry.name]: !p[entry.name] }))
                          }
                          className="text-slate-400 hover:text-slate-700"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {entry.name}
                      </span>
                      {entry.sensitive && <Lock className="w-3 h-3 text-amber-500 shrink-0" />}
                      {isRecentlyChanged && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center gap-0.5">
                          <Sparkles className="w-2.5 h-2.5" />
                          Updated
                        </span>
                      )}
                      {isUsedByNode && (
                        <span className="px-1.5 py-0.2 rounded text-[9px] font-semibold bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
                          Used by node
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-1.5 py-0.2 rounded font-mono text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-500">
                        {entry.type}
                      </span>
                      <span className="font-mono tabular-nums text-[10px] text-slate-400">
                        {formatTime(entry.updatedAt)}
                      </span>
                      {isPaused && (
                        <button
                          onClick={() => beginEdit(entry)}
                          title="Edit variable value while paused"
                          className="p-1 rounded text-slate-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-1 pl-1">
                    {isExpanded && isStructured ? (
                      <CollapsibleJsonNode data={entry.value} />
                    ) : (
                      <div className="font-mono text-[11px] text-indigo-700 dark:text-indigo-300 break-all">
                        {renderShortPreview(entry.value, entry.sensitive)}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
