import { IBrowserStorageArea } from '../browser/types';
import {
  ConditionRule,
  LoopConfig,
  PaginationLoopConfig,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
} from '../workflow/schema';
import { isEntryTriggerNode } from '../workflow/validation';
import { BreakpointManager } from './BreakpointManager';
import { ExecutionActionError } from './ContentScriptBridge';
import { DebugController } from './DebugController';
import { ExecutionLogger, sanitizeStructuredRecord } from './ExecutionLogger';
import { ExecutionSnapshotManager } from './ExecutionSnapshotManager';
import {
  clonePaginationState,
  resolveUrlPatternTemplate,
} from './executors/paginationExecutors';
import { NodeExecutorRegistry } from './NodeExecutorRegistry';
import { resolveSafeNodeInputs } from './NodeInputResolver';
import { assessNodeRetrySafety, isAmbiguousActionNode } from './RetrySafetyManager';
import {
  getOutgoingEdgesForNode,
  resolveConditionOutgoingEdges,
  resolveLoopGraphInfo,
} from './WorkflowInterpreter';
import {
  BranchDecision,
  DEFAULT_EXECUTION_LIMITS,
  ExecutionCheckpoint,
  ExecutionContext,
  ExecutionError,
  ExecutionErrorCode,
  ExecutionLimits,
  ExecutionSnapshot,
  ExecutionStatus,
  LoopFrame,
  NodeExecutionRecord,
  NodeExecutionState,
  PaginationState,
  PaginationStopReason,
  SNAPSHOT_SCHEMA_VERSION,
  TimelineEvent,
  TimelineEventType,
  VariableEntry,
  VariableHistoryEntry,
  VersionedExecutionSnapshot,
} from './types';
import {
  coerceVariableValue,
  evaluateRuleSet,
  evaluateSafeExpression,
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicString,
  resolveDynamicValue,
  VariableManager,
} from './variables';

const MAX_VARIABLE_HISTORY = 300;
const MAX_TIMELINE_EVENTS = 600;

export interface WorkflowRunnerOptions {
  executionId: string;
  workflow: Workflow;
  orderedNodes: WorkflowNode[];
  registry: NodeExecutorRegistry;
  signal: AbortSignal;
  limits?: Partial<ExecutionLimits>;
  checkpointStorage?: IBrowserStorageArea;
  checkpointStorageKey?: string;
  debugController?: DebugController;
  breakpointManager?: BreakpointManager;
  snapshotManager?: ExecutionSnapshotManager;
  maxLogEntries?: number;
  initialVariables?: Record<string, unknown>;
  initialVariableEntries?: Record<string, VariableEntry>;
  startFromNodeId?: string;
  initialLoopStack?: LoopFrame[];
  initialCompletedNodeIds?: string[];
  initialNodeStates?: Record<string, NodeExecutionState>;
  initialNodeRecords?: Record<string, NodeExecutionRecord>;
  initialBranchDecisions?: Record<string, BranchDecision>;
  initialTabId?: number | null;
  initialCreatedTabIds?: number[];
  initialStepIndex?: number;
  initialPaginationState?: PaginationState;
  singleNodeOnly?: boolean;
  skipBreakpointsOnce?: boolean;
  retryAttemptCount?: number;
  onSnapshotUpdate: (snapshot: ExecutionSnapshot) => void;
}

export function toExecutionSnapshot(
  context: ExecutionContext,
  orderedNodes: WorkflowNode[],
  allNodes?: WorkflowNode[]
): ExecutionSnapshot {
  const pool = allNodes ?? orderedNodes;
  const currentNode = context.currentNodeId
    ? pool.find((n) => n.id === context.currentNodeId) ?? null
    : null;

  return {
    workflowId: context.workflowId,
    workflowName: context.workflowName,
    executionId: context.executionId,
    status: context.status,
    currentNodeId: context.currentNodeId,
    currentNodeName: currentNode?.data?.label || null,
    currentTabId: context.currentTabId,
    createdTabIds: [...context.createdTabIds],
    startedAt: context.startedAt,
    completedAt: context.completedAt,
    variables: { ...context.variables },
    variableEntries: { ...context.variableEntries },
    loopStack: context.loopStack.map((frame) => ({ ...frame, bodyNodeIds: [...frame.bodyNodeIds] })),
    branchDecisions: { ...context.branchDecisions },
    executedEdgeIds: [...context.executedEdgeIds],
    skippedEdgeIds: [...context.skippedEdgeIds],
    error: context.error ? { ...context.error } : null,
    logs: [...context.logs],
    nodeStates: { ...context.nodeStates },
    nodeResults: { ...context.nodeResults },
    nodeRecords: { ...context.nodeRecords },
    variableHistory: [...context.variableHistory],
    recentlyChangedVariables: [...context.recentlyChangedVariables],
    timelineEvents: [...context.timelineEvents],
    debugState: context.debugState ? { ...context.debugState } : undefined,
    paginationState: context.paginationState
      ? clonePaginationState(context.paginationState)
      : undefined,
    generatedFiles: context.generatedFiles ? { ...context.generatedFiles } : undefined,
    currentStepIndex: context.currentStepIndex,
    totalExecutableNodes: context.totalExecutableNodes,
    lastUpdatedAt: Date.now(),
  };
}

export class WorkflowRunner {
  private readonly logger: ExecutionLogger;
  private readonly context: ExecutionContext;
  private readonly variableManager: VariableManager;
  private readonly limits: ExecutionLimits;
  private readonly nodeMap = new Map<string, WorkflowNode>();
  private readonly completedNodeIds: string[];
  private readonly debugController?: DebugController;
  private readonly breakpointManager?: BreakpointManager;
  private readonly snapshotManager?: ExecutionSnapshotManager;
  private readonly paginationStartTimes = new Map<string, number>();
  private readonly paginationPreviousSignatures = new Map<string, string>();

  constructor(private readonly options: WorkflowRunnerOptions) {
    const { executionId, workflow, orderedNodes } = options;
    this.logger = new ExecutionLogger(
      executionId,
      workflow.id,
      [],
      options.maxLogEntries
    );
    this.limits = {
      ...DEFAULT_EXECUTION_LIMITS,
      ...(options.limits || {}),
    };
    this.debugController = options.debugController;
    this.breakpointManager = options.breakpointManager;
    this.snapshotManager = options.snapshotManager;
    this.variableManager = new VariableManager(workflow.variables);

    // Hydrate runtime variables if resuming or retrying
    if (options.initialVariableEntries) {
      for (const entry of Object.values(options.initialVariableEntries)) {
        if (entry && !entry.sensitive && isValidVariableName(entry.name)) {
          this.variableManager.setVariable(entry.name, entry.value, {
            type: entry.type,
            sensitive: entry.sensitive,
            sourceNodeId: entry.sourceNodeId,
          });
        }
      }
    } else if (options.initialVariables) {
      for (const [k, v] of Object.entries(options.initialVariables)) {
        if (isValidVariableName(k)) {
          this.variableManager.setVariable(k, v);
        }
      }
    }

    for (const node of workflow.nodes) {
      this.nodeMap.set(node.id, node);
    }

    const orderedSet = new Set(orderedNodes.map((n) => n.id));
    const initialNodeStates: Record<string, NodeExecutionState> = {};
    for (const node of workflow.nodes) {
      initialNodeStates[node.id] =
        options.initialNodeStates?.[node.id] ??
        (orderedSet.has(node.id) ? 'pending' : 'skipped');
    }

    this.completedNodeIds = [...(options.initialCompletedNodeIds || [])];

    this.context = {
      workflowId: workflow.id,
      workflowName: workflow.name,
      executionId,
      status: 'starting',
      currentNodeId: null,
      currentTabId: options.initialTabId ?? null,
      createdTabIds: [...(options.initialCreatedTabIds || [])],
      startedAt: Date.now(),
      completedAt: null,
      variables: this.variableManager.toRecord(),
      variableEntries: this.variableManager.toEntryRecord(),
      lastActionOutput: undefined,
      loopStack: options.initialLoopStack
        ? options.initialLoopStack.map((f) => ({ ...f, bodyNodeIds: [...f.bodyNodeIds] }))
        : [],
      branchDecisions: { ...(options.initialBranchDecisions || {}) },
      executedEdgeIds: [],
      skippedEdgeIds: [],
      cancellationRequested: options.signal.aborted,
      error: null,
      logs: [],
      nodeStates: initialNodeStates,
      nodeResults: {},
      nodeRecords: { ...(options.initialNodeRecords || {}) },
      variableHistory: [],
      recentlyChangedVariables: [],
      timelineEvents: [],
      debugState: this.debugController?.getState(),
      paginationState: options.initialPaginationState
        ? clonePaginationState(options.initialPaginationState)
        : undefined,
      generatedFiles: {},
      currentStepIndex: options.initialStepIndex ?? 0,
      totalExecutableNodes: options.singleNodeOnly ? 1 : orderedNodes.length,
    };
  }

  getSnapshot(): ExecutionSnapshot {
    return toExecutionSnapshot(
      this.context,
      this.options.orderedNodes,
      this.options.workflow.nodes
    );
  }

  getCurrentLoopDepth(): number {
    return this.context.loopStack.length;
  }

  private getSensitiveVariableNames(): Set<string> {
    return new Set(
      this.variableManager
        .listVariables()
        .filter((v) => v.sensitive)
        .map((v) => v.name)
    );
  }

  private syncVariablesToContext(): void {
    this.context.variables = this.variableManager.toRecord();
    this.context.variableEntries = this.variableManager.toEntryRecord();
  }

  private captureVariableSnapshot(): Map<string, VariableEntry> {
    const map = new Map<string, VariableEntry>();
    for (const entry of this.variableManager.listVariables()) {
      map.set(entry.name, {
        ...entry,
        value: cloneSafeValue(entry.value),
      });
    }
    return map;
  }

  private recordVariableChanges(
    beforeMap: Map<string, VariableEntry>,
    sourceNodeId?: string,
    sourceNodeName?: string
  ): void {
    const changed: string[] = [];
    const now = Date.now();

    for (const current of this.variableManager.listVariables()) {
      const prev = beforeMap.get(current.name);
      const isSens = Boolean(current.sensitive || prev?.sensitive);

      if (!prev) {
        changed.push(current.name);
        this.pushVariableHistory({
          id: `vh_${now}_${Math.random().toString(36).slice(2, 7)}`,
          variableName: current.name,
          action: 'created',
          previousValue: undefined,
          newValue: isSens ? '[REDACTED]' : cloneSafeValue(current.value),
          sensitive: isSens,
          nodeId: sourceNodeId ?? current.sourceNodeId,
          nodeName: sourceNodeName,
          timestamp: now,
        });
      } else if (!deepEqualSimple(prev.value, current.value)) {
        changed.push(current.name);
        this.pushVariableHistory({
          id: `vh_${now}_${Math.random().toString(36).slice(2, 7)}`,
          variableName: current.name,
          action: 'updated',
          previousValue: isSens ? '[REDACTED]' : cloneSafeValue(prev.value),
          newValue: isSens ? '[REDACTED]' : cloneSafeValue(current.value),
          sensitive: isSens,
          nodeId: sourceNodeId ?? current.sourceNodeId,
          nodeName: sourceNodeName,
          timestamp: now,
        });
      }
    }

    if (changed.length > 0) {
      this.context.recentlyChangedVariables = changed;
    }
  }

  private pushVariableHistory(entry: VariableHistoryEntry): void {
    this.context.variableHistory.push(entry);
    if (this.context.variableHistory.length > MAX_VARIABLE_HISTORY) {
      this.context.variableHistory = this.context.variableHistory.slice(-MAX_VARIABLE_HISTORY);
    }
  }

  private addTimelineEvent(params: {
    type: TimelineEventType;
    nodeId?: string;
    nodeName?: string;
    nodeType?: string;
    stepIndex?: number;
    durationMs?: number;
    summary: string;
    details?: Record<string, unknown>;
  }): void {
    const event: TimelineEvent = {
      id: `tl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      type: params.type,
      nodeId: params.nodeId,
      nodeName: params.nodeName,
      nodeType: params.nodeType,
      stepIndex: params.stepIndex,
      durationMs: params.durationMs,
      summary: params.summary,
      details: sanitizeStructuredRecord(params.details, this.getSensitiveVariableNames()),
    };

    this.context.timelineEvents.push(event);
    if (this.context.timelineEvents.length > MAX_TIMELINE_EVENTS) {
      this.context.timelineEvents = this.context.timelineEvents.slice(-MAX_TIMELINE_EVENTS);
    }
  }

  /**
   * Allows controlled debug-time variable inspection edits while paused.
   */
  updateVariableInDebugger(name: string, rawValue: unknown): VariableEntry {
    if (!this.debugController?.isPaused()) {
      throw new ExecutionActionError(
        'INVALID_VARIABLE',
        'Variables can only be modified in the debugger while execution is paused.'
      );
    }

    const existing = this.variableManager.getEntry(name);
    if (!existing) {
      throw new ExecutionActionError('MISSING_VARIABLE', `Variable "${name}" does not exist.`);
    }

    const before = this.captureVariableSnapshot();
    const coerced = coerceVariableValue(rawValue, existing.type);
    const updated = this.variableManager.setVariable(name, coerced, {
      type: existing.type,
      sensitive: existing.sensitive,
      sourceNodeId: 'debugger',
    });

    this.recordVariableChanges(before, 'debugger', 'Debug Inspector');
    this.logger.warning(
      `Debug variable "${name}" updated manually while paused.`,
      {
        category: 'debugger',
        metadata: {
          variableName: name,
          type: updated.type,
          valuePreview: updated.sensitive ? '[REDACTED]' : String(updated.value),
        },
      }
    );
    this.emitSnapshot();
    return updated;
  }

  private emitSnapshot(): ExecutionSnapshot {
    this.syncVariablesToContext();
    this.context.logs = this.logger.getEntries();
    if (this.debugController) {
      this.context.debugState = this.debugController.getState();
    }
    const snapshot = this.getSnapshot();
    this.options.onSnapshotUpdate(snapshot);
    return snapshot;
  }

  private async saveCheckpoint(
    lastCompletedNodeId: string | null,
    nextNodeId: string | null = null,
    pendingAmbiguousAction = false,
    pendingActionReason?: string
  ): Promise<void> {
    const { checkpointStorage, checkpointStorageKey, workflow } = this.options;
    if (checkpointStorage && checkpointStorageKey) {
      const checkpoint: ExecutionCheckpoint = {
        executionId: this.context.executionId,
        workflowId: this.context.workflowId,
        workflowName: this.context.workflowName,
        status: this.context.status,
        currentNodeId: this.context.currentNodeId,
        lastCompletedNodeId,
        completedNodeIds: [...this.completedNodeIds],
        currentTabId: this.context.currentTabId,
        createdTabIds: [...this.context.createdTabIds],
        startedAt: this.context.startedAt,
        updatedAt: Date.now(),
      };

      try {
        await checkpointStorage.set({ [checkpointStorageKey]: checkpoint });
      } catch {
        // Ignore checkpoint quota/storage failures so active automation continues cleanly
      }
    }

    if (this.snapshotManager) {
      const versioned: VersionedExecutionSnapshot = {
        schemaVersion: SNAPSHOT_SCHEMA_VERSION,
        snapshotId: `snap_${this.context.executionId}_${Date.now()}`,
        executionId: this.context.executionId,
        workflowId: workflow.id,
        workflowName: workflow.name,
        workflowUpdatedAt: workflow.updatedAt || 0,
        nodeCount: workflow.nodes.length,
        savedAt: Date.now(),
        status: this.context.status,
        currentNodeId: this.context.currentNodeId,
        nextNodeId,
        lastCompletedNodeId,
        completedNodeIds: [...this.completedNodeIds],
        currentTabId: this.context.currentTabId,
        createdTabIds: [...this.context.createdTabIds],
        startedAt: this.context.startedAt,
        currentStepIndex: this.context.currentStepIndex,
        totalExecutableNodes: this.context.totalExecutableNodes,
        variables: { ...this.context.variables },
        variableEntries: { ...this.context.variableEntries },
        loopStack: this.context.loopStack.map((f) => ({
          ...f,
          bodyNodeIds: [...f.bodyNodeIds],
        })),
        branchDecisions: { ...this.context.branchDecisions },
        executedEdgeIds: [...this.context.executedEdgeIds],
        skippedEdgeIds: [...this.context.skippedEdgeIds],
        nodeStates: { ...this.context.nodeStates },
        nodeRecords: { ...this.context.nodeRecords },
        paginationState: this.context.paginationState
          ? clonePaginationState(this.context.paginationState)
          : undefined,
        pendingAmbiguousAction,
        pendingActionReason,
      };
      await this.snapshotManager.saveSnapshot(versioned);
    }
  }

  private markAllPendingSkipped(): void {
    for (const [nodeId, state] of Object.entries(this.context.nodeStates)) {
      if (state === 'pending' || state === 'running') {
        this.context.nodeStates[nodeId] = 'skipped';
      }
    }
  }

  private collectReachableSubgraph(startNodeId: string, stopAtNodes?: Set<string>): Set<string> {
    const visited = new Set<string>();
    const queue = [startNodeId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      if (visited.has(id) || stopAtNodes?.has(id)) continue;
      visited.add(id);
      for (const edge of getOutgoingEdgesForNode(this.options.workflow.edges, id)) {
        if (!visited.has(edge.target) && !stopAtNodes?.has(edge.target)) {
          queue.push(edge.target);
        }
      }
    }
    return visited;
  }

  private markBranchSkipped(
    selectedEdge: WorkflowEdge | undefined,
    skippedEdge: WorkflowEdge | undefined
  ): void {
    if (!skippedEdge) return;
    if (!this.context.skippedEdgeIds.includes(skippedEdge.id)) {
      this.context.skippedEdgeIds.push(skippedEdge.id);
    }

    const activeLoopHeaders = new Set(this.context.loopStack.map((f) => f.loopNodeId));
    const skippedReach = this.collectReachableSubgraph(skippedEdge.target, activeLoopHeaders);
    const selectedReach = selectedEdge
      ? this.collectReachableSubgraph(selectedEdge.target, activeLoopHeaders)
      : new Set<string>();

    // Only skip nodes exclusive to the unselected branch (preserving diamond merge nodes)
    for (const nodeId of skippedReach) {
      if (!selectedReach.has(nodeId) && this.context.nodeStates[nodeId] === 'pending') {
        this.context.nodeStates[nodeId] = 'skipped';
        const skippedNode = this.nodeMap.get(nodeId);
        this.addTimelineEvent({
          type: 'node_skipped',
          nodeId,
          nodeName: skippedNode?.data?.label || nodeId,
          nodeType: skippedNode?.data?.nodeType,
          summary: `Skipped unselected branch block "${skippedNode?.data?.label || nodeId}"`,
        });
      }
    }
  }

  private recordExecutedEdge(edge: WorkflowEdge | undefined): void {
    if (!edge) return;
    if (!this.context.executedEdgeIds.includes(edge.id)) {
      this.context.executedEdgeIds.push(edge.id);
    }
  }

  private normalizeExecutionError(err: unknown, nodeId?: string): ExecutionError {
    if (err instanceof ExecutionActionError) {
      return {
        code: err.code,
        message: err.message,
        nodeId,
        executionId: this.context.executionId,
        recoverable: err.recoverable,
        details: err.details,
      };
    }

    const message = err instanceof Error ? err.message : 'Unexpected workflow execution error.';
    return {
      code: 'EXECUTION_FAILED',
      message,
      nodeId,
      executionId: this.context.executionId,
      recoverable: false,
      details: err instanceof Error ? err.stack : undefined,
    };
  }

  private checkLimits(currentNodeId?: string): void {
    const elapsed = Date.now() - this.context.startedAt;
    if (elapsed > this.limits.maxDurationMs) {
      throw new ExecutionActionError(
        'EXECUTION_LIMIT_EXCEEDED',
        `Workflow exceeded maximum execution duration limit (${Math.round(this.limits.maxDurationMs / 1000)}s).`,
        false,
        currentNodeId
      );
    }
  }

  private setLoopIterationVariables(frame: LoopFrame, iterationNumber: number): void {
    const before = this.captureVariableSnapshot();

    if (frame.indexVariableName && isValidVariableName(frame.indexVariableName)) {
      this.variableManager.setVariable(frame.indexVariableName, iterationNumber - 1, {
        type: 'number',
        sourceNodeId: frame.loopNodeId,
      });
    }

    if (
      frame.itemVariableName &&
      isValidVariableName(frame.itemVariableName) &&
      frame.items &&
      iterationNumber - 1 < frame.items.length
    ) {
      const itemVal = frame.items[iterationNumber - 1];
      this.variableManager.setVariable(frame.itemVariableName, itemVal, {
        sourceNodeId: frame.loopNodeId,
      });
    }

    if (frame.pageVariableName && isValidVariableName(frame.pageVariableName)) {
      this.variableManager.setVariable(frame.pageVariableName, iterationNumber, {
        type: 'number',
        sourceNodeId: frame.loopNodeId,
      });
    }

    this.recordVariableChanges(before, frame.loopNodeId, frame.loopLabel);
    this.syncVariablesToContext();
  }

  private async handlePaginationLoopNode(
    loopNode: WorkflowNode,
    stepCounter: number
  ): Promise<string | null> {
    const cfg = (loopNode.data?.config || {}) as Partial<PaginationLoopConfig>;
    const info = resolveLoopGraphInfo(this.options.workflow.edges, loopNode.id);
    const loopLabel = loopNode.data?.label || 'Pagination Loop';
    const actions = this.options.registry.actions;
    const method = cfg.paginationMethod || 'next_button';
    const startPage = Math.max(1, Math.floor(cfg.startPage ?? 1));
    const maxPages = Math.min(
      Math.max(Math.floor(cfg.maxPages ?? 5), 1),
      1000,
      this.limits.maxLoopIterations
    );
    const delayMs = Math.min(Math.max(cfg.delayBetweenPagesMs ?? 500, 0), 30000);
    const maxDurationMs = Math.max(cfg.maxDurationMs ?? 120000, 1000);
    const maxRetries = Math.min(Math.max(Math.floor(cfg.maxRetries ?? 1), 0), 3);
    const stopOnNoNewContent = cfg.stopOnNoNewContent !== false;
    const stopOnRepeatedUrl = cfg.stopOnRepeatedUrl !== false;

    const resolveDynamic = (raw: unknown): string => {
      const str = typeof raw === 'string' ? raw : '';
      if (!str || !hasDynamicReferences(str)) return str;
      return resolveDynamicString(str, this.variableManager);
    };

    const pageVar = (cfg.pageVariableName || 'currentPage').trim() || 'currentPage';
    const indexVar = (cfg.indexVariableName || 'index').trim() || 'index';
    const outVar = (cfg.outputVariableName || 'paginationState').trim() || 'paginationState';

    const syncPagState = (state: PaginationState): void => {
      const copy = clonePaginationState(state);
      this.context.paginationState = copy;
      if (isValidVariableName('paginationState')) {
        this.variableManager.setVariable('paginationState', copy, {
          type: 'object',
          sourceNodeId: loopNode.id,
        });
      }
      if (isValidVariableName(outVar) && outVar !== 'paginationState') {
        this.variableManager.setVariable(outVar, copy, {
          type: 'object',
          sourceNodeId: loopNode.id,
        });
      }
      if (isValidVariableName(pageVar)) {
        this.variableManager.setVariable(pageVar, copy.currentPage, {
          type: 'number',
          sourceNodeId: loopNode.id,
        });
      }
      if (isValidVariableName('currentPage') && pageVar !== 'currentPage') {
        this.variableManager.setVariable('currentPage', copy.currentPage, {
          type: 'number',
          sourceNodeId: loopNode.id,
        });
      }
      if (isValidVariableName('totalPagesProcessed')) {
        this.variableManager.setVariable('totalPagesProcessed', copy.processedPages, {
          type: 'number',
          sourceNodeId: loopNode.id,
        });
      }
      this.syncVariablesToContext();
    };

    const topFrame = this.context.loopStack[this.context.loopStack.length - 1];
    const isReEntering = Boolean(topFrame && topFrame.loopNodeId === loopNode.id);

    const tabId = await actions.resolveExecutionTabId(
      this.context.currentTabId,
      this.options.signal
    );
    this.context.currentTabId = tabId;

    if (!isReEntering) {
      if (this.context.loopStack.length + 1 > this.limits.maxLoopDepth) {
        throw new ExecutionActionError(
          'EXECUTION_LIMIT_EXCEEDED',
          `Pagination Loop "${loopLabel}" exceeded maximum nesting depth (${this.limits.maxLoopDepth}).`
        );
      }

      const initialTabMeta = await actions.contentBridge.getTabMeta(tabId);
      const initialUrl = initialTabMeta.url || '';
      const resumingCompleted = this.context.paginationState?.completedPages || [];
      const resumingVisited = this.context.paginationState?.visitedUrls || [];

      const effectiveStartPage =
        resumingCompleted.length > 0
          ? Math.max(...resumingCompleted) + 1
          : startPage;

      // Navigate if url_pattern starts on a different URL
      const rawPattern = resolveUrlPatternTemplate(cfg.urlPattern, this.variableManager).trim();
      let activeUrl = initialUrl;
      if (method === 'url_pattern' && rawPattern) {
        const resolvedStart = await actions.contentBridge.resolveNextPageUrl(
          tabId,
          {
            sourceMode: 'url_pattern',
            urlPattern: rawPattern,
            pageNumber: effectiveStartPage,
            visitedUrls: [],
            stopOnRepeatedUrl: false,
            failIfMissing: true,
          },
          this.options.signal
        );
        if (resolvedStart.nextUrl && resolvedStart.nextUrl !== initialUrl) {
          await actions.navigateTab(
            tabId,
            resolvedStart.nextUrl,
            true,
            cfg.waitForChangeTimeoutMs ?? 15000,
            this.options.signal
          );
          activeUrl = resolvedStart.nextUrl;
        }
      }

      const visited = Array.from(new Set([...resumingVisited, ...(activeUrl ? [activeUrl] : [])]));
      const state: PaginationState = {
        loopNodeId: loopNode.id,
        currentPage: effectiveStartPage,
        processedPages: resumingCompleted.length,
        extractedRecords: this.context.paginationState?.extractedRecords ?? 0,
        navigationAttempts: this.context.paginationState?.navigationAttempts ?? 0,
        visitedUrls: visited,
        completedPages: [...resumingCompleted],
        lastCheckpointPhase: 'page_completed',
        lastCompletedPageUrl: activeUrl,
        stopReason: 'active',
        isRunning: true,
        method,
        duplicatesRemoved: this.context.paginationState?.duplicatesRemoved ?? 0,
      };
      this.paginationStartTimes.set(loopNode.id, Date.now());

      const itemsSelector = resolveDynamic(cfg.itemsSelector).trim();
      if (itemsSelector) {
        try {
          const domSnap = await actions.contentBridge.executeGetElementsData(
            tabId,
            { selector: itemsSelector, maxItems: 50 },
            this.options.signal
          );
          this.paginationPreviousSignatures.set(
            loopNode.id,
            JSON.stringify((domSnap.items || []).map((i) => i.text))
          );
        } catch {
          // Ignore optional snapshot miss
        }
      }

      const frame: LoopFrame = {
        loopNodeId: loopNode.id,
        loopLabel,
        loopType: 'pagination',
        currentIteration: resumingCompleted.length + 1,
        maxIterations: maxPages,
        indexVariableName: indexVar,
        pageVariableName: pageVar,
        bodyStartNodeId: info.bodyEdge?.target ?? null,
        completeTargetNodeId: info.completeEdge?.target ?? null,
        bodyNodeIds: Array.from(info.bodyNodeIds),
      };

      this.context.loopStack.push(frame);
      if (isValidVariableName(indexVar)) {
        this.variableManager.setVariable(indexVar, frame.currentIteration - 1, {
          type: 'number',
          sourceNodeId: loopNode.id,
        });
      }
      syncPagState(state);

      this.logger.info(
        `Pagination Loop "${loopLabel}" started (${method}, page ${state.currentPage}, max ${maxPages} pages).`,
        {
          nodeId: loopNode.id,
          nodeName: loopLabel,
          nodeType: 'pagination_loop',
          category: 'pagination',
          metadata: { method, page: state.currentPage, maxPages },
        }
      );
      this.addTimelineEvent({
        type: 'loop_iteration',
        nodeId: loopNode.id,
        nodeName: loopLabel,
        nodeType: 'pagination_loop',
        stepIndex: stepCounter,
        summary: `Pagination page ${state.currentPage} (iteration ${frame.currentIteration}/${maxPages})`,
      });
      this.recordExecutedEdge(info.bodyEdge);
      return info.bodyEdge?.target ?? info.completeEdge?.target ?? null;
    }

    // Re-entering Pagination Loop after completing a body page iteration
    const state: PaginationState = this.context.paginationState
      ? clonePaginationState(this.context.paginationState)
      : {
          currentPage: startPage + topFrame.currentIteration - 1,
          processedPages: 0,
          extractedRecords: 0,
          navigationAttempts: 0,
          visitedUrls: [],
          completedPages: [],
          lastCheckpointPhase: 'page_completed',
          stopReason: 'active',
          isRunning: true,
          method,
        };

    const currentTabMeta = await actions.contentBridge.getTabMeta(tabId);
    const currentUrl = currentTabMeta.url || '';
    if (!state.completedPages.includes(state.currentPage)) {
      state.completedPages.push(state.currentPage);
    }
    state.processedPages = state.completedPages.length;
    if (currentUrl && !state.visitedUrls.includes(currentUrl)) {
      state.visitedUrls.push(currentUrl);
    }
    state.lastCheckpointPhase = 'page_completed';
    state.lastCompletedPageUrl = currentUrl;
    syncPagState(state);
    await this.saveCheckpoint(loopNode.id, loopNode.id, false);

    const finishPaginationLoop = async (stopReason: PaginationStopReason): Promise<string | null> => {
      state.isRunning = false;
      state.stopReason = stopReason;
      state.lastCheckpointPhase = 'page_completed';
      syncPagState(state);

      const completedPages = state.processedPages;
      this.context.loopStack.pop();
      this.context.nodeStates[loopNode.id] = 'completed';
      this.context.nodeResults[loopNode.id] = {
        ok: true,
        summary: `Completed ${completedPages} page(s) (${stopReason})`,
        data: {
          processedPages: completedPages,
          stopReason,
          method,
        },
      };
      this.recordNodeCompleted(loopNode, stepCounter, {
        processedPages: completedPages,
        stopReason,
      });
      this.logger.success(
        `Pagination Loop "${loopLabel}" finished after ${completedPages} page(s) (${stopReason}).`,
        {
          nodeId: loopNode.id,
          nodeName: loopLabel,
          nodeType: 'pagination_loop',
          category: 'pagination',
          metadata: { processedPages: completedPages, stopReason },
        }
      );
      this.recordExecutedEdge(info.completeEdge);
      await this.saveCheckpoint(loopNode.id, info.completeEdge?.target ?? null, false);
      return info.completeEdge?.target ?? null;
    };

    // Evaluate exit conditions before advancing to next page
    if (topFrame.currentIteration >= topFrame.maxIterations) {
      return await finishPaginationLoop('max_pages_reached');
    }

    const loopStartTs = this.paginationStartTimes.get(loopNode.id) ?? this.context.startedAt;
    if (Date.now() - loopStartTs > maxDurationMs) {
      return await finishPaginationLoop('max_duration_reached');
    }

    const stopSelector = resolveDynamic(cfg.stopOnSelector).trim();
    if (stopSelector) {
      try {
        const stopCount = await actions.contentBridge.executeGetElementCount(
          tabId,
          { selector: stopSelector, selectorType: cfg.selectorType || 'css' },
          this.options.signal
        );
        if ((stopCount.count ?? 0) > 0) {
          return await finishPaginationLoop('stop_selector_matched');
        }
      } catch {
        // Ignore check failure when stop selector absent
      }
    }

    if (delayMs > 0) {
      await actions.waitDelay(delayMs, this.options.signal);
    }

    // Mark ambiguous navigation phase before mutating browser page state
    state.navigationAttempts += 1;
    state.lastCheckpointPhase = 'navigating_next';
    syncPagState(state);
    await this.saveCheckpoint(
      loopNode.id,
      loopNode.id,
      true,
      `AMBIGUOUS_RECOVERY_STATE: Interrupted while advancing Pagination Loop "${loopLabel}" to next page.`
    );

    const advanceWithRetry = async (): Promise<{ advanced: boolean; stopReason?: PaginationStopReason }> => {
      let lastErr: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          if (method === 'infinite_scroll') {
            const scrollRes = await actions.contentBridge.infiniteScrollStep(
              tabId,
              {
                scrollMode: cfg.scrollMode || 'bottom',
                scrollDistancePx: cfg.scrollDistancePx ?? 1200,
                scrollContainerSelector: resolveDynamic(cfg.scrollContainerSelector).trim() || undefined,
                selectorType: cfg.selectorType || 'css',
                itemsSelector: resolveDynamic(cfg.itemsSelector).trim() || undefined,
                stopSelector: stopSelector || undefined,
                waitAfterScrollMs: Math.max(delayMs, 300),
              },
              this.options.signal
            );
            if (scrollRes.stopSelectorMatched) {
              return { advanced: false, stopReason: 'stop_selector_matched' };
            }
            if (!scrollRes.newContentDetected && stopOnNoNewContent) {
              return { advanced: false, stopReason: 'no_new_content' };
            }
            return { advanced: true };
          }

          if (method === 'next_button') {
            const nextBtnSel =
              resolveDynamic(cfg.nextButtonSelector).trim() || 'a[rel="next"], button.next';
            const waitSel = resolveDynamic(cfg.waitForChangeSelector).trim() || undefined;
            const clickRes = await actions.contentBridge.clickNextPage(
              tabId,
              {
                selector: nextBtnSel,
                selectorType: cfg.selectorType || 'css',
                waitBeforeClickMs: 50,
                waitForChange: cfg.waitForChangeCondition !== 'none',
                waitCondition:
                  cfg.waitForChangeCondition && cfg.waitForChangeCondition !== 'none'
                    ? cfg.waitForChangeCondition
                    : 'dom_content_changed',
                waitSelector: waitSel,
                timeoutMs: cfg.waitForChangeTimeoutMs ?? 10000,
                failIfMissing: false,
                failIfDisabled: false,
                preventDuplicateClick: true,
              },
              this.options.signal
            );

            if (!clickRes.clicked) {
              return {
                advanced: false,
                stopReason: clickRes.reason === 'disabled' ? 'next_disabled' : 'no_next_page',
              };
            }

            if (clickRes.currentUrl && stopOnRepeatedUrl && clickRes.currentUrl !== currentUrl) {
              if (state.visitedUrls.includes(clickRes.currentUrl)) {
                return { advanced: false, stopReason: 'repeated_url' };
              }
              state.visitedUrls.push(clickRes.currentUrl);
            }
            return { advanced: true };
          }

          // next_url or url_pattern
          const nextUrlSel = resolveDynamic(cfg.nextUrlSelector).trim() || undefined;
          const urlPattern =
            resolveUrlPatternTemplate(cfg.urlPattern, this.variableManager).trim() || undefined;
          const nextPageNum = state.currentPage + 1;

          const resolved = await actions.contentBridge.resolveNextPageUrl(
            tabId,
            {
              sourceMode:
                method === 'url_pattern'
                  ? 'url_pattern'
                  : nextUrlSel
                  ? 'selector_href'
                  : 'auto_detect',
              selector: nextUrlSel,
              selectorType: cfg.selectorType || 'css',
              urlPattern,
              pageNumber: nextPageNum,
              visitedUrls: state.visitedUrls,
              stopOnRepeatedUrl,
              failIfMissing: false,
            },
            this.options.signal
          );

          if (resolved.repeated && stopOnRepeatedUrl) {
            return { advanced: false, stopReason: 'repeated_url' };
          }
          if (!resolved.found || !resolved.nextUrl) {
            return {
              advanced: false,
              stopReason: resolved.reason === 'disabled' ? 'next_disabled' : 'no_next_page',
            };
          }

          const landed = await actions.navigateTab(
            tabId,
            resolved.nextUrl,
            true,
            cfg.waitForChangeTimeoutMs ?? 15000,
            this.options.signal
          );
          const landedUrl = landed.url || resolved.nextUrl;
          if (!state.visitedUrls.includes(landedUrl)) {
            state.visitedUrls.push(landedUrl);
          }
          return { advanced: true };
        } catch (err) {
          lastErr = err;
          if (err instanceof ExecutionActionError && err.code === 'EXECUTION_CANCELLED') {
            throw err;
          }
          if (attempt < maxRetries) {
            await actions.waitDelay(250, this.options.signal);
          }
        }
      }
      throw lastErr;
    };

    const advanceOutcome = await advanceWithRetry();
    if (!advanceOutcome.advanced) {
      return await finishPaginationLoop(advanceOutcome.stopReason || 'no_next_page');
    }

    // Optional no-new-content check for itemsSelector across next_button / next_url / url_pattern
    const itemsSelector = resolveDynamic(cfg.itemsSelector).trim();
    if (itemsSelector && stopOnNoNewContent && method !== 'infinite_scroll') {
      try {
        const domSnap = await actions.contentBridge.executeGetElementsData(
          tabId,
          { selector: itemsSelector, maxItems: 50 },
          this.options.signal
        );
        const newSig = JSON.stringify((domSnap.items || []).map((i) => i.text));
        const prevSig = this.paginationPreviousSignatures.get(loopNode.id);
        if (prevSig !== undefined && (newSig === prevSig || (domSnap.items || []).length === 0)) {
          return await finishPaginationLoop('no_new_content');
        }
        this.paginationPreviousSignatures.set(loopNode.id, newSig);
      } catch {
        // Ignore if optional check unavailable
      }
    }

    topFrame.currentIteration += 1;
    state.currentPage += 1;
    state.lastCheckpointPhase = 'page_completed';
    if (isValidVariableName(indexVar)) {
      this.variableManager.setVariable(indexVar, topFrame.currentIteration - 1, {
        type: 'number',
        sourceNodeId: loopNode.id,
      });
    }
    syncPagState(state);

    for (const bodyId of topFrame.bodyNodeIds) {
      this.context.nodeStates[bodyId] = 'pending';
    }

    this.logger.info(
      `Pagination Loop "${loopLabel}" advancing to page ${state.currentPage} (iteration ${topFrame.currentIteration}/${maxPages}).`,
      {
        nodeId: loopNode.id,
        nodeName: loopLabel,
        nodeType: 'pagination_loop',
        category: 'pagination',
        metadata: { page: state.currentPage, iteration: topFrame.currentIteration, maxPages },
      }
    );
    this.addTimelineEvent({
      type: 'loop_iteration',
      nodeId: loopNode.id,
      nodeName: loopLabel,
      nodeType: 'pagination_loop',
      stepIndex: stepCounter,
      summary: `Pagination page ${state.currentPage}`,
    });
    this.recordExecutedEdge(info.bodyEdge);
    return topFrame.bodyStartNodeId;
  }

  private evaluateWhileCondition(cfg: Partial<LoopConfig>): boolean {
    if (Array.isArray(cfg.whileRules) && cfg.whileRules.length > 0) {
      const res = evaluateRuleSet(
        cfg.whileRules as ConditionRule[],
        cfg.whileLogicOperator || 'AND',
        this.variableManager
      );
      return res.result;
    }

    const rawExpr = (cfg.whileCondition || '').trim();
    if (!rawExpr) {
      throw new ExecutionActionError(
        'INVALID_EXPRESSION',
        'While loop requires a valid condition expression or rule.'
      );
    }

    return Boolean(evaluateSafeExpression(rawExpr, this.variableManager));
  }

  private async handleLoopNode(loopNode: WorkflowNode, stepCounter: number): Promise<string | null> {
    const cfg = (loopNode.data?.config || {}) as Partial<LoopConfig>;
    const info = resolveLoopGraphInfo(this.options.workflow.edges, loopNode.id);
    const loopLabel = loopNode.data?.label || 'Loop';
    const configuredMax =
      typeof cfg.maxIterations === 'number' && cfg.maxIterations > 0
        ? cfg.maxIterations
        : 100;
    const effectiveMaxIterations = Math.min(configuredMax, this.limits.maxLoopIterations);

    const topFrame = this.context.loopStack[this.context.loopStack.length - 1];
    const isReEnteringActiveLoop = topFrame && topFrame.loopNodeId === loopNode.id;

    if (!isReEnteringActiveLoop) {
      if (this.context.loopStack.length + 1 > this.limits.maxLoopDepth) {
        throw new ExecutionActionError(
          'EXECUTION_LIMIT_EXCEEDED',
          `Loop "${loopLabel}" exceeded maximum nesting depth (${this.limits.maxLoopDepth}).`
        );
      }

      const loopType = cfg.loopType || 'count';
      const itemVar = (cfg.itemVariableName || 'item').trim();
      const indexVar = (cfg.indexVariableName || 'index').trim();

      let totalItems: number | undefined;
      let items: unknown[] | undefined;
      let shouldStart = false;

      if (loopType === 'count') {
        let countVal: unknown = cfg.count ?? 1;
        if (typeof countVal === 'string') {
          countVal = hasDynamicReferences(countVal)
            ? resolveDynamicValue(countVal, this.variableManager, {
                preserveSingleReferenceType: true,
              })
            : Number(countVal);
        }
        const parsedCount = Number(countVal);
        if (!Number.isFinite(parsedCount) || parsedCount < 0) {
          throw new ExecutionActionError(
            'INVALID_VARIABLE',
            `Loop "${loopLabel}" repeat count evaluated to invalid value "${String(countVal)}".`
          );
        }
        if (parsedCount > effectiveMaxIterations) {
          throw new ExecutionActionError(
            'EXECUTION_LIMIT_EXCEEDED',
            `Loop "${loopLabel}" requested ${parsedCount} iterations, exceeding safety limit (${effectiveMaxIterations}).`
          );
        }
        totalItems = Math.floor(parsedCount);
        shouldStart = totalItems > 0;
      } else if (loopType === 'for_each') {
        const arrVarName = (cfg.arrayVariableName || '').trim().replace(/^\{\{\s*|\s*\}\}$/g, '');
        const resolved = this.variableManager.resolvePath(arrVarName);
        if (!resolved.found) {
          throw new ExecutionActionError(
            'MISSING_VARIABLE',
            `For-Each Loop "${loopLabel}" references missing array variable "${arrVarName}".`
          );
        }
        if (!Array.isArray(resolved.value)) {
          throw new ExecutionActionError(
            'INVALID_VARIABLE',
            `Variable "${arrVarName}" in For-Each Loop "${loopLabel}" is not an array.`
          );
        }
        items = [...resolved.value];
        totalItems = items.length;
        if (totalItems > effectiveMaxIterations) {
          throw new ExecutionActionError(
            'EXECUTION_LIMIT_EXCEEDED',
            `For-Each Loop "${loopLabel}" array length (${totalItems}) exceeds max iterations limit (${effectiveMaxIterations}).`
          );
        }
        shouldStart = totalItems > 0;
      } else if (loopType === 'elements') {
        const rawSelector = (cfg.elementsSelector || '').trim();
        const selector = hasDynamicReferences(rawSelector)
          ? resolveDynamicString(rawSelector, this.variableManager).trim()
          : rawSelector;
        const actions = this.options.registry.actions;
        const tabId = await actions.resolveExecutionTabId(
          this.context.currentTabId,
          this.options.signal
        );
        this.context.currentTabId = tabId;

        const domRes = await actions.contentBridge.executeGetElementsData(
          tabId,
          { selector, maxItems: effectiveMaxIterations },
          this.options.signal
        );
        items = domRes.items ?? [];
        totalItems = items.length;
        shouldStart = totalItems > 0;
      } else if (loopType === 'while') {
        shouldStart = this.evaluateWhileCondition(cfg);
      }

      if (!shouldStart) {
        this.logger.info(
          `Loop "${loopLabel}" (${loopType}) has 0 iterations / false entry condition — exiting via Complete branch.`,
          { nodeId: loopNode.id, nodeName: loopLabel, nodeType: 'loop', category: 'loop' }
        );
        if (info.bodyEdge && !this.context.skippedEdgeIds.includes(info.bodyEdge.id)) {
          this.context.skippedEdgeIds.push(info.bodyEdge.id);
        }
        for (const bodyId of info.bodyNodeIds) {
          if (this.context.nodeStates[bodyId] === 'pending') {
            this.context.nodeStates[bodyId] = 'skipped';
          }
        }
        this.context.nodeStates[loopNode.id] = 'completed';
        this.context.nodeResults[loopNode.id] = {
          ok: true,
          summary: '0 iterations (exited)',
          data: { iterations: 0, loopType },
        };
        this.recordNodeCompleted(loopNode, stepCounter, { iterations: 0, loopType });
        this.recordExecutedEdge(info.completeEdge);
        return info.completeEdge?.target ?? null;
      }

      const frame: LoopFrame = {
        loopNodeId: loopNode.id,
        loopLabel,
        loopType,
        currentIteration: 1,
        maxIterations: effectiveMaxIterations,
        totalItems,
        items,
        itemVariableName: itemVar,
        indexVariableName: indexVar,
        bodyStartNodeId: info.bodyEdge?.target ?? null,
        completeTargetNodeId: info.completeEdge?.target ?? null,
        bodyNodeIds: Array.from(info.bodyNodeIds),
      };

      this.context.loopStack.push(frame);
      this.setLoopIterationVariables(frame, 1);
      this.logger.info(
        `Loop "${loopLabel}" started (${loopType}${totalItems !== undefined ? `, ${totalItems} item(s)` : ''}) — iteration 1.`,
        {
          nodeId: loopNode.id,
          nodeName: loopLabel,
          nodeType: 'loop',
          category: 'loop',
          metadata: { loopType, iteration: 1, totalItems },
        }
      );
      this.addTimelineEvent({
        type: 'loop_iteration',
        nodeId: loopNode.id,
        nodeName: loopLabel,
        nodeType: 'loop',
        stepIndex: stepCounter,
        summary: `Loop "${loopLabel}" iteration 1${totalItems !== undefined ? ` of ${totalItems}` : ''}`,
        details: { iteration: 1, totalItems, loopType },
      });
      this.recordExecutedEdge(info.bodyEdge);
      return info.bodyEdge?.target ?? info.completeEdge?.target ?? null;
    }

    // Re-entering active loop header after a body iteration (or Continue)
    let hasNextIteration = false;

    if (
      topFrame.loopType === 'count' ||
      topFrame.loopType === 'for_each' ||
      topFrame.loopType === 'elements'
    ) {
      const limit = topFrame.totalItems ?? 0;
      hasNextIteration =
        topFrame.currentIteration < limit &&
        topFrame.currentIteration < topFrame.maxIterations;
    } else if (topFrame.loopType === 'while') {
      const condPassed = this.evaluateWhileCondition(cfg);
      if (condPassed) {
        if (topFrame.currentIteration >= topFrame.maxIterations) {
          throw new ExecutionActionError(
            'EXECUTION_LIMIT_EXCEEDED',
            `While Loop "${loopLabel}" reached maximum iterations safety limit (${topFrame.maxIterations}).`
          );
        }
        hasNextIteration = true;
      }
    }

    if (hasNextIteration) {
      topFrame.currentIteration += 1;
      this.setLoopIterationVariables(topFrame, topFrame.currentIteration);
      for (const bodyId of topFrame.bodyNodeIds) {
        this.context.nodeStates[bodyId] = 'pending';
      }
      this.logger.info(
        `Loop "${loopLabel}" starting iteration ${topFrame.currentIteration}${
          topFrame.totalItems !== undefined ? `/${topFrame.totalItems}` : ''
        }.`,
        {
          nodeId: loopNode.id,
          nodeName: loopLabel,
          nodeType: 'loop',
          category: 'loop',
          metadata: {
            loopType: topFrame.loopType,
            iteration: topFrame.currentIteration,
            totalItems: topFrame.totalItems,
          },
        }
      );
      this.addTimelineEvent({
        type: 'loop_iteration',
        nodeId: loopNode.id,
        nodeName: loopLabel,
        nodeType: 'loop',
        stepIndex: stepCounter,
        summary: `Loop "${loopLabel}" iteration ${topFrame.currentIteration}${
          topFrame.totalItems !== undefined ? ` of ${topFrame.totalItems}` : ''
        }`,
        details: { iteration: topFrame.currentIteration, totalItems: topFrame.totalItems },
      });
      this.recordExecutedEdge(info.bodyEdge);
      return topFrame.bodyStartNodeId;
    }

    // Loop finished all iterations cleanly
    const completedCount = topFrame.currentIteration;
    this.context.loopStack.pop();
    this.context.nodeStates[loopNode.id] = 'completed';
    this.context.nodeResults[loopNode.id] = {
      ok: true,
      summary: `Completed ${completedCount} iteration(s)`,
      data: { iterations: completedCount, loopType: topFrame.loopType },
    };
    this.recordNodeCompleted(loopNode, stepCounter, {
      iterations: completedCount,
      loopType: topFrame.loopType,
    });
    this.logger.success(`Loop "${loopLabel}" completed after ${completedCount} iteration(s).`, {
      nodeId: loopNode.id,
      nodeName: loopLabel,
      nodeType: 'loop',
      category: 'loop',
    });
    this.recordExecutedEdge(info.completeEdge);
    return info.completeEdge?.target ?? null;
  }

  private recordNodeStarted(node: WorkflowNode, stepIndex: number): void {
    const resolvedInputs = resolveSafeNodeInputs(node, this.variableManager, {
      currentTabId: this.context.currentTabId,
    });
    const activeLoop = this.context.loopStack[this.context.loopStack.length - 1];
    const startedAt = Date.now();
    const existing = this.context.nodeRecords[node.id];

    this.context.nodeRecords[node.id] = {
      nodeId: node.id,
      nodeName: node.data?.label || node.data?.nodeType || node.id,
      nodeType: node.data?.nodeType || 'unknown',
      status: 'running',
      stepIndex,
      startedAt,
      completedAt: null,
      durationMs: null,
      inputs: resolvedInputs,
      retrySafety: assessNodeRetrySafety(node),
      retryAttempts: existing?.retryAttempts ?? this.options.retryAttemptCount ?? 0,
      loopIteration: activeLoop?.currentIteration,
    };

    this.addTimelineEvent({
      type: 'node_started',
      nodeId: node.id,
      nodeName: node.data?.label || node.id,
      nodeType: node.data?.nodeType,
      stepIndex,
      summary: `Started "${node.data?.label || node.data?.nodeType}"`,
    });
  }

  private recordNodeCompleted(
    node: WorkflowNode,
    stepIndex: number,
    outputData?: Record<string, unknown>
  ): void {
    const rec = this.context.nodeRecords[node.id];
    const completedAt = Date.now();
    const startedAt = rec?.startedAt ?? completedAt;
    const durationMs = Math.max(0, completedAt - startedAt);
    const sanitizedOutputs = sanitizeStructuredRecord(
      outputData,
      this.getSensitiveVariableNames()
    );

    this.context.nodeRecords[node.id] = {
      ...(rec || {
        nodeId: node.id,
        nodeName: node.data?.label || node.id,
        nodeType: node.data?.nodeType || 'unknown',
        stepIndex,
      }),
      status: 'completed',
      startedAt,
      completedAt,
      durationMs,
      outputs: sanitizedOutputs,
      branchDecision: this.context.branchDecisions[node.id],
      retrySafety: assessNodeRetrySafety(node),
    };

    this.addTimelineEvent({
      type: 'node_completed',
      nodeId: node.id,
      nodeName: node.data?.label || node.id,
      nodeType: node.data?.nodeType,
      stepIndex,
      durationMs,
      summary:
        this.context.nodeResults[node.id]?.summary ||
        `Completed "${node.data?.label || node.data?.nodeType}"`,
      details: sanitizedOutputs,
    });
  }

  private recordNodeFailed(
    node: WorkflowNode,
    stepIndex: number,
    error: ExecutionError
  ): void {
    const rec = this.context.nodeRecords[node.id];
    const completedAt = Date.now();
    const startedAt = rec?.startedAt ?? completedAt;
    const durationMs = Math.max(0, completedAt - startedAt);

    this.context.nodeRecords[node.id] = {
      ...(rec || {
        nodeId: node.id,
        nodeName: node.data?.label || node.id,
        nodeType: node.data?.nodeType || 'unknown',
        stepIndex,
      }),
      status: 'failed',
      startedAt,
      completedAt,
      durationMs,
      error,
      retrySafety: assessNodeRetrySafety(node, error.code),
    };

    this.addTimelineEvent({
      type: 'node_failed',
      nodeId: node.id,
      nodeName: node.data?.label || node.id,
      nodeType: node.data?.nodeType,
      stepIndex,
      durationMs,
      summary: `Failed "${node.data?.label || node.data?.nodeType}": ${error.message}`,
      details: { code: error.code },
    });
  }

  async run(): Promise<ExecutionSnapshot> {
    try {
      return await this.runInternal();
    } finally {
      this.paginationStartTimes.clear();
      this.paginationPreviousSignatures.clear();
    }
  }

  private async runInternal(): Promise<ExecutionSnapshot> {
    const { workflow, registry, signal } = this.options;
    const triggerNode = workflow.nodes.find((n) => isEntryTriggerNode(n, workflow.edges));

    if (!this.options.startFromNodeId && !triggerNode) {
      throw new ExecutionActionError('MISSING_TRIGGER', 'Workflow does not contain a Trigger block.');
    }

    const startNodeId = this.options.startFromNodeId ?? triggerNode!.id;

    this.context.status = 'running';
    this.logger.info(
      this.options.singleNodeOnly
        ? `Executing single node debug run for "${this.nodeMap.get(startNodeId)?.data?.label || startNodeId}".`
        : `Started execution of "${workflow.name}" (${this.options.orderedNodes.length} reachable block${
            this.options.orderedNodes.length === 1 ? '' : 's'
          }).`,
      {
        category: this.options.singleNodeOnly ? 'debugger' : 'workflow',
        metadata: {
          mode: this.debugController?.getMode() ?? 'normal',
          totalNodes: this.context.totalExecutableNodes,
        },
      }
    );
    this.addTimelineEvent({
      type: 'workflow_started',
      summary: this.options.singleNodeOnly
        ? `Single-node execution started`
        : `Started workflow "${workflow.name}"`,
    });

    this.emitSnapshot();
    await this.saveCheckpoint(
      this.completedNodeIds[this.completedNodeIds.length - 1] ?? null,
      startNodeId,
      false
    );

    let lastCompletedNodeId: string | null =
      this.completedNodeIds[this.completedNodeIds.length - 1] ?? null;
    let currentNodeId: string | null = startNodeId;
    let stepCounter = this.options.initialStepIndex ?? 0;

    while (currentNodeId) {
      const node = this.nodeMap.get(currentNodeId);
      if (!node) {
        throw new ExecutionActionError(
          'INVALID_CONNECTION',
          `Execution attempted to transition to missing node "${currentNodeId}".`
        );
      }

      if (signal.aborted) {
        return await this.finalizeCancellation(node, lastCompletedNodeId);
      }

      // Phase 7 Debug / Breakpoint / Step-Execution Gate (safe boundary BEFORE executing node)
      if (this.debugController) {
        this.debugController.setNavigationPointers({
          previousNodeId: lastCompletedNodeId,
          currentNodeId: node.id,
          nextNodeId: node.id,
        });

        const hasActiveBreakpoint = Boolean(
          this.breakpointManager?.isBreakpointActive(workflow.id, node.id) &&
            !this.options.skipBreakpointsOnce
        );

        const pauseDecision = this.debugController.evaluatePauseBeforeNode({
          nodeId: node.id,
          loopDepth: this.context.loopStack.length,
          hasActiveBreakpoint,
          isTriggerStart: stepCounter === 0 && isEntryTriggerNode(node, workflow.edges),
        });

        if (pauseDecision.shouldPause && pauseDecision.reason) {
          this.context.status = 'paused';
          this.context.currentNodeId = node.id;
          const reasonLabel =
            pauseDecision.reason === 'breakpoint'
              ? `Breakpoint hit at "${node.data?.label || node.id}"`
              : pauseDecision.reason === 'user_pause'
              ? `Execution paused safely before "${node.data?.label || node.id}"`
              : `Paused (${pauseDecision.reason.replace('_', ' ')}) before "${node.data?.label || node.id}"`;

          this.logger.info(reasonLabel, {
            nodeId: node.id,
            nodeName: node.data?.label,
            nodeType: node.data?.nodeType,
            category: 'debugger',
            metadata: { pauseReason: pauseDecision.reason },
          });
          this.addTimelineEvent({
            type: pauseDecision.reason === 'breakpoint' ? 'breakpoint_hit' : 'paused',
            nodeId: node.id,
            nodeName: node.data?.label || node.id,
            nodeType: node.data?.nodeType,
            stepIndex: stepCounter,
            summary: reasonLabel,
          });
          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId, node.id, false);

          await this.debugController.waitAtPauseGate(
            pauseDecision.reason,
            node.id,
            signal
          );

          if (signal.aborted) {
            return await this.finalizeCancellation(node, lastCompletedNodeId);
          }

          const resumeMode = this.debugController.getMode();
          this.logger.info(`Resumed execution (${resumeMode.replace('_', ' ')}).`, {
            nodeId: node.id,
            nodeName: node.data?.label,
            category: 'debugger',
          });
          this.addTimelineEvent({
            type: 'resumed',
            nodeId: node.id,
            nodeName: node.data?.label || node.id,
            summary: `Resumed (${resumeMode.replace('_', ' ')})`,
          });
        }
      }

      stepCounter += 1;
      if (stepCounter > this.limits.maxExecutionSteps) {
        const limitErr = new ExecutionActionError(
          'EXECUTION_LIMIT_EXCEEDED',
          `Execution exceeded maximum step safety limit (${this.limits.maxExecutionSteps} steps).`,
          false
        );
        const execError = this.normalizeExecutionError(limitErr, node.id);
        this.context.nodeStates[node.id] = 'failed';
        this.recordNodeFailed(node, stepCounter, execError);
        this.markAllPendingSkipped();
        this.context.status = 'failed';
        this.context.currentNodeId = null;
        this.context.completedAt = Date.now();
        this.context.error = execError;
        this.logger.error(`Step failed (${execError.code}): ${execError.message}`, {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
          category: 'node',
        });
        this.addTimelineEvent({
          type: 'workflow_failed',
          nodeId: node.id,
          summary: execError.message,
        });
        await this.saveCheckpoint(lastCompletedNodeId, null, false);
        return this.emitSnapshot();
      }

      this.context.currentNodeId = node.id;
      this.context.currentStepIndex = stepCounter;
      this.context.status = 'running';
      this.context.nodeStates[node.id] = 'running';
      this.recordNodeStarted(node, stepCounter);

      this.logger.info(
        `Executing step ${stepCounter}: ${node.data?.label || node.data?.nodeType}`,
        {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
          category: 'node',
        }
      );
      this.emitSnapshot();

      const ambiguous = isAmbiguousActionNode(node);
      await this.saveCheckpoint(
        lastCompletedNodeId,
        node.id,
        ambiguous,
        ambiguous
          ? `Interrupted while executing "${node.data?.label || node.data?.nodeType}". Completion is uncertain so automatic replay is disabled.`
          : undefined
      );

      const varsBefore = this.captureVariableSnapshot();

      try {
        this.checkLimits(node.id);

        if (node.data.nodeType === 'loop' || node.data.nodeType === 'pagination_loop') {
          const nextNodeId =
            node.data.nodeType === 'pagination_loop'
              ? await this.handlePaginationLoopNode(node, stepCounter)
              : await this.handleLoopNode(node, stepCounter);
          lastCompletedNodeId = node.id;
          if (!this.completedNodeIds.includes(node.id)) {
            this.completedNodeIds.push(node.id);
          }

          if (this.options.singleNodeOnly) {
            this.emitSnapshot();
            await this.saveCheckpoint(lastCompletedNodeId, null, false);
            currentNodeId = null;
            continue;
          }

          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId, nextNodeId, false);
          currentNodeId = nextNodeId;
          continue;
        }

        const executor = registry.getExecutor(node.data.nodeType);
        const result = await executor({
          workflow,
          node,
          context: this.context,
          variableManager: this.variableManager,
          signal,
          log: (level, message, errorDetails, category, metadata) => {
            this.logger.append({
              level,
              message,
              nodeId: node.id,
              nodeName: node.data?.label,
              nodeType: node.data?.nodeType,
              errorDetails,
              category,
              metadata,
            });
            this.emitSnapshot();
          },
          setStatus: (status: ExecutionStatus) => {
            this.context.status = status;
            this.emitSnapshot();
          },
        });

        this.recordVariableChanges(varsBefore, node.id, node.data?.label);

        if (!result.ok) {
          const errCode: ExecutionErrorCode = result.error?.code || 'EXECUTION_FAILED';
          throw new ExecutionActionError(
            errCode,
            result.error?.message || `Block "${node.data?.label || node.id}" failed.`,
            result.error?.recoverable ?? false,
            result.error?.details
          );
        }

        this.context.nodeResults[node.id] = result;
        this.context.nodeStates[node.id] = 'completed';
        this.recordNodeCompleted(node, stepCounter, result.data);
        lastCompletedNodeId = node.id;
        if (!this.completedNodeIds.includes(node.id)) {
          this.completedNodeIds.push(node.id);
        }

        if (node.data.nodeType === 'condition' && this.context.branchDecisions[node.id]) {
          const dec = this.context.branchDecisions[node.id];
          this.addTimelineEvent({
            type: 'branch_evaluated',
            nodeId: node.id,
            nodeName: node.data?.label || node.id,
            nodeType: 'condition',
            stepIndex: stepCounter,
            summary: `Condition "${dec.nodeLabel}" → ${dec.selectedHandle.toUpperCase()}`,
            details: { result: dec.result, summary: dec.summary },
          });
        }

        if (this.options.singleNodeOnly) {
          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId, null, false);
          currentNodeId = null;
          continue;
        }

        const execSignal = result.signal;
        if (execSignal?.type === 'END' || node.data.nodeType === 'end') {
          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId, null, false);
          currentNodeId = null;
          continue;
        }

        if (execSignal?.type === 'BREAK') {
          const activeFrame = this.context.loopStack.pop();
          if (!activeFrame) {
            throw new ExecutionActionError(
              'BREAK_OUTSIDE_LOOP',
              'Break executed without an active loop.'
            );
          }
          if (activeFrame.loopType === 'pagination' && this.context.paginationState) {
            this.context.paginationState.isRunning = false;
            this.context.paginationState.stopReason = 'break_signal';
            this.context.paginationState.lastCheckpointPhase = 'page_completed';
            if (isValidVariableName('paginationState')) {
              this.variableManager.setVariable(
                'paginationState',
                clonePaginationState(this.context.paginationState),
                { type: 'object', sourceNodeId: activeFrame.loopNodeId }
              );
              this.syncVariablesToContext();
            }
          }
          this.context.nodeStates[activeFrame.loopNodeId] = 'completed';
          this.context.nodeResults[activeFrame.loopNodeId] = {
            ok: true,
            summary: `Exited via Break on iteration ${activeFrame.currentIteration}`,
            data: { iterations: activeFrame.currentIteration, broken: true },
          };
          const loopInfo = resolveLoopGraphInfo(workflow.edges, activeFrame.loopNodeId);
          this.recordExecutedEdge(loopInfo.completeEdge);
          this.emitSnapshot();
          await this.saveCheckpoint(
            lastCompletedNodeId,
            activeFrame.completeTargetNodeId,
            false
          );
          currentNodeId = activeFrame.completeTargetNodeId;
          continue;
        }

        if (execSignal?.type === 'CONTINUE') {
          const activeFrame = this.context.loopStack[this.context.loopStack.length - 1];
          if (!activeFrame) {
            throw new ExecutionActionError(
              'CONTINUE_OUTSIDE_LOOP',
              'Continue executed without an active loop.'
            );
          }
          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId, activeFrame.loopNodeId, false);
          currentNodeId = activeFrame.loopNodeId;
          continue;
        }

        if (execSignal?.type === 'BRANCH' && node.data.nodeType === 'condition') {
          const { trueEdge, falseEdge } = resolveConditionOutgoingEdges(workflow.edges, node.id);
          const chosenEdge = execSignal.branch === 'true' ? trueEdge : falseEdge;
          const unselectedEdge = execSignal.branch === 'true' ? falseEdge : trueEdge;
          this.recordExecutedEdge(chosenEdge);
          this.markBranchSkipped(chosenEdge, unselectedEdge);

          let nextId: string | null = null;
          if (chosenEdge) {
            nextId = chosenEdge.target;
          } else {
            const activeFrame = this.context.loopStack[this.context.loopStack.length - 1];
            nextId = activeFrame ? activeFrame.loopNodeId : null;
          }

          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId, nextId, false);
          currentNodeId = nextId;
          continue;
        }

        const outgoing = getOutgoingEdgesForNode(workflow.edges, node.id);
        let nextId: string | null = null;
        if (outgoing.length > 0) {
          this.recordExecutedEdge(outgoing[0]);
          nextId = outgoing[0].target;
        } else {
          const activeFrame = this.context.loopStack[this.context.loopStack.length - 1];
          nextId = activeFrame ? activeFrame.loopNodeId : null;
        }

        this.emitSnapshot();
        await this.saveCheckpoint(lastCompletedNodeId, nextId, false);
        currentNodeId = nextId;
      } catch (err) {
        this.recordVariableChanges(varsBefore, node.id, node.data?.label);
        const execError = this.normalizeExecutionError(err, node.id);
        const wasCancelled = signal.aborted || execError.code === 'EXECUTION_CANCELLED';

        if (wasCancelled) {
          this.context.cancellationRequested = true;
          this.context.nodeStates[node.id] = 'skipped';
          this.markAllPendingSkipped();
          this.context.status = 'cancelled';
          this.context.currentNodeId = null;
          this.context.completedAt = Date.now();
          this.context.error = {
            ...execError,
            code: 'EXECUTION_CANCELLED',
            message: execError.message || 'Workflow execution cancelled by user.',
          };
          this.logger.warning(
            `Execution stopped during block "${node.data?.label || node.id}".`,
            {
              nodeId: node.id,
              nodeName: node.data?.label,
              nodeType: node.data?.nodeType,
              category: 'control',
            }
          );
          this.addTimelineEvent({
            type: 'workflow_cancelled',
            nodeId: node.id,
            summary: `Cancelled during "${node.data?.label || node.id}"`,
          });
          await this.saveCheckpoint(lastCompletedNodeId, null, false);
          return this.emitSnapshot();
        }

        this.context.nodeStates[node.id] = 'failed';
        this.recordNodeFailed(node, stepCounter, execError);
        this.markAllPendingSkipped();
        this.context.status = 'failed';
        this.context.currentNodeId = null;
        this.context.completedAt = Date.now();
        this.context.error = execError;

        this.logger.error(`Step failed (${execError.code}): ${execError.message}`, {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
          errorDetails: execError.details,
          category: 'node',
        });
        this.addTimelineEvent({
          type: 'workflow_failed',
          nodeId: node.id,
          summary: execError.message,
          details: { code: execError.code },
        });

        await this.saveCheckpoint(lastCompletedNodeId, null, false);
        return this.emitSnapshot();
      }
    }

    this.context.status = 'completed';
    this.context.currentNodeId = null;
    this.context.completedAt = this.context.completedAt ?? Date.now();
    const durationMs = Math.max(0, this.context.completedAt - this.context.startedAt);
    this.logger.success(
      this.options.singleNodeOnly
        ? `Single-node run finished in ${durationMs}ms.`
        : `Workflow "${workflow.name}" finished successfully in ${durationMs}ms.`,
      { category: 'workflow', metadata: { durationMs } }
    );
    this.addTimelineEvent({
      type: 'workflow_completed',
      durationMs,
      summary: this.options.singleNodeOnly
        ? `Single-node execution finished (${durationMs}ms)`
        : `Completed workflow "${workflow.name}" (${durationMs}ms)`,
    });
    await this.saveCheckpoint(lastCompletedNodeId, null, false);
    return this.emitSnapshot();
  }

  private async finalizeCancellation(
    node: WorkflowNode,
    lastCompletedNodeId: string | null
  ): Promise<ExecutionSnapshot> {
    this.context.cancellationRequested = true;
    this.markAllPendingSkipped();
    this.context.status = 'cancelled';
    this.context.currentNodeId = null;
    this.context.completedAt = Date.now();
    this.context.error = {
      code: 'EXECUTION_CANCELLED',
      message: 'Workflow execution was stopped by user.',
      nodeId: node.id,
      executionId: this.context.executionId,
      recoverable: false,
    };
    this.logger.warning(
      `Execution cancelled before block "${node.data?.label || node.id}".`,
      {
        nodeId: node.id,
        nodeName: node.data?.label,
        nodeType: node.data?.nodeType,
        category: 'control',
      }
    );
    this.addTimelineEvent({
      type: 'workflow_cancelled',
      nodeId: node.id,
      summary: `Execution stopped before "${node.data?.label || node.id}"`,
    });
    await this.saveCheckpoint(lastCompletedNodeId, null, false);
    return this.emitSnapshot();
  }
}

function cloneSafeValue(val: unknown): unknown {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return val;
  }
}

function deepEqualSimple(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (typeof a === 'object') {
    try {
      return JSON.stringify(a) === JSON.stringify(b);
    } catch {
      return false;
    }
  }
  return false;
}
