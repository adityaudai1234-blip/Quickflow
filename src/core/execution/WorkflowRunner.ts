import { IBrowserStorageArea } from '../browser/types';
import {
  ConditionRule,
  LoopConfig,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
} from '../workflow/schema';
import { ExecutionActionError } from './ContentScriptBridge';
import { ExecutionLogger } from './ExecutionLogger';
import { NodeExecutorRegistry } from './NodeExecutorRegistry';
import {
  getOutgoingEdgesForNode,
  resolveConditionOutgoingEdges,
  resolveLoopGraphInfo,
} from './WorkflowInterpreter';
import {
  DEFAULT_EXECUTION_LIMITS,
  ExecutionCheckpoint,
  ExecutionContext,
  ExecutionError,
  ExecutionErrorCode,
  ExecutionLimits,
  ExecutionSnapshot,
  ExecutionStatus,
  LoopFrame,
  NodeExecutionState,
} from './types';
import {
  evaluateConditionConfig,
  evaluateRuleSet,
  evaluateSafeExpression,
  formatVariableForLog,
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicString,
  resolveDynamicValue,
  VariableManager,
} from './variables';

export interface WorkflowRunnerOptions {
  executionId: string;
  workflow: Workflow;
  orderedNodes: WorkflowNode[];
  registry: NodeExecutorRegistry;
  signal: AbortSignal;
  limits?: Partial<ExecutionLimits>;
  checkpointStorage?: IBrowserStorageArea;
  checkpointStorageKey?: string;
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
  private readonly completedNodeIds: string[] = [];

  constructor(private readonly options: WorkflowRunnerOptions) {
    const { executionId, workflow, orderedNodes } = options;
    this.logger = new ExecutionLogger(executionId, workflow.id);
    this.limits = {
      ...DEFAULT_EXECUTION_LIMITS,
      ...(options.limits || {}),
    };
    this.variableManager = new VariableManager(workflow.variables);

    for (const node of workflow.nodes) {
      this.nodeMap.set(node.id, node);
    }

    const orderedSet = new Set(orderedNodes.map((n) => n.id));
    const initialNodeStates: Record<string, NodeExecutionState> = {};
    for (const node of workflow.nodes) {
      initialNodeStates[node.id] = orderedSet.has(node.id) ? 'pending' : 'skipped';
    }

    this.context = {
      workflowId: workflow.id,
      workflowName: workflow.name,
      executionId,
      status: 'starting',
      currentNodeId: null,
      currentTabId: null,
      createdTabIds: [],
      startedAt: Date.now(),
      completedAt: null,
      variables: this.variableManager.toRecord(),
      variableEntries: this.variableManager.toEntryRecord(),
      lastActionOutput: undefined,
      loopStack: [],
      branchDecisions: {},
      executedEdgeIds: [],
      skippedEdgeIds: [],
      cancellationRequested: options.signal.aborted,
      error: null,
      logs: [],
      nodeStates: initialNodeStates,
      nodeResults: {},
      currentStepIndex: 0,
      totalExecutableNodes: orderedNodes.length,
    };
  }

  getSnapshot(): ExecutionSnapshot {
    return toExecutionSnapshot(
      this.context,
      this.options.orderedNodes,
      this.options.workflow.nodes
    );
  }

  private syncVariablesToContext(): void {
    this.context.variables = this.variableManager.toRecord();
    this.context.variableEntries = this.variableManager.toEntryRecord();
  }

  private emitSnapshot(): ExecutionSnapshot {
    this.syncVariablesToContext();
    this.context.logs = this.logger.getEntries();
    const snapshot = this.getSnapshot();
    this.options.onSnapshotUpdate(snapshot);
    return snapshot;
  }

  private async saveCheckpoint(lastCompletedNodeId: string | null): Promise<void> {
    const { checkpointStorage, checkpointStorageKey } = this.options;
    if (!checkpointStorage || !checkpointStorageKey) return;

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

    // Only skip nodes exclusive to the unselected branch (preserving diamond merge nodes!)
    for (const nodeId of skippedReach) {
      if (!selectedReach.has(nodeId) && this.context.nodeStates[nodeId] === 'pending') {
        this.context.nodeStates[nodeId] = 'skipped';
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
    if (frame.indexVariableName && isValidVariableName(frame.indexVariableName)) {
      // Zero-based index for arrays/iterations or 0..n-1 standard index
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

    this.syncVariablesToContext();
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

  private async handleLoopNode(loopNode: WorkflowNode): Promise<string | null> {
    const cfg = (loopNode.data?.config || {}) as Partial<LoopConfig>;
    const info = resolveLoopGraphInfo(this.options.workflow.edges, loopNode.id);
    const loopLabel = loopNode.data?.label || 'Loop';
    const configuredMax = typeof cfg.maxIterations === 'number' && cfg.maxIterations > 0
      ? cfg.maxIterations
      : 100;
    const effectiveMaxIterations = Math.min(configuredMax, this.limits.maxLoopIterations);

    const topFrame = this.context.loopStack[this.context.loopStack.length - 1];
    const isReEnteringActiveLoop = topFrame && topFrame.loopNodeId === loopNode.id;

    if (!isReEnteringActiveLoop) {
      // Entering loop fresh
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
            ? resolveDynamicValue(countVal, this.variableManager, { preserveSingleReferenceType: true })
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
        const tabId = await actions.resolveExecutionTabId(this.context.currentTabId, this.options.signal);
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
        { nodeId: loopNode.id, nodeName: loopLabel, nodeType: 'loop', category: 'loop' }
      );
      this.recordExecutedEdge(info.bodyEdge);
      return info.bodyEdge?.target ?? info.completeEdge?.target ?? null;
    }

    // Re-entering active loop header after a body iteration (or Continue)
    let hasNextIteration = false;

    if (topFrame.loopType === 'count' || topFrame.loopType === 'for_each' || topFrame.loopType === 'elements') {
      const limit = topFrame.totalItems ?? 0;
      hasNextIteration = topFrame.currentIteration < limit && topFrame.currentIteration < topFrame.maxIterations;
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
      // Reset loop body node states back to pending for clean visual feedback of active iteration
      for (const bodyId of topFrame.bodyNodeIds) {
        this.context.nodeStates[bodyId] = 'pending';
      }
      this.logger.info(
        `Loop "${loopLabel}" starting iteration ${topFrame.currentIteration}${topFrame.totalItems !== undefined ? `/${topFrame.totalItems}` : ''}.`,
        { nodeId: loopNode.id, nodeName: loopLabel, nodeType: 'loop', category: 'loop' }
      );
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
    this.logger.success(
      `Loop "${loopLabel}" completed after ${completedCount} iteration(s).`,
      { nodeId: loopNode.id, nodeName: loopLabel, nodeType: 'loop', category: 'loop' }
    );
    this.recordExecutedEdge(info.completeEdge);
    return info.completeEdge?.target ?? null;
  }

  async run(): Promise<ExecutionSnapshot> {
    const { workflow, registry, signal } = this.options;
    const triggerNode = workflow.nodes.find((n) => n.data?.nodeType === 'trigger');

    if (!triggerNode) {
      throw new ExecutionActionError('MISSING_TRIGGER', 'Workflow does not contain a Trigger block.');
    }

    this.context.status = 'running';
    this.logger.info(
      `Started execution of "${workflow.name}" (${this.options.orderedNodes.length} reachable block${this.options.orderedNodes.length === 1 ? '' : 's'}).`
    );
    this.emitSnapshot();
    await this.saveCheckpoint(null);

    let lastCompletedNodeId: string | null = null;
    let currentNodeId: string | null = triggerNode.id;
    let stepCounter = 0;

    while (currentNodeId) {
      const node = this.nodeMap.get(currentNodeId);
      if (!node) {
        throw new ExecutionActionError(
          'INVALID_CONNECTION',
          `Execution attempted to transition to missing node "${currentNodeId}".`
        );
      }

      if (signal.aborted) {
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
        this.logger.warning(`Execution cancelled before block "${node.data?.label || node.id}".`, {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
        });
        await this.saveCheckpoint(lastCompletedNodeId);
        return this.emitSnapshot();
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
        this.markAllPendingSkipped();
        this.context.status = 'failed';
        this.context.currentNodeId = null;
        this.context.completedAt = Date.now();
        this.context.error = execError;
        this.logger.error(`Step failed (${execError.code}): ${execError.message}`, {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
        });
        await this.saveCheckpoint(lastCompletedNodeId);
        return this.emitSnapshot();
      }

      this.context.currentNodeId = node.id;
      this.context.currentStepIndex = stepCounter;
      this.context.status = 'running';
      this.context.nodeStates[node.id] = 'running';

      this.logger.info(
        `Executing step ${stepCounter}: ${node.data?.label || node.data?.nodeType}`,
        {
          nodeId: node.id,
          nodeName: node.data?.label,
          nodeType: node.data?.nodeType,
        }
      );
      this.emitSnapshot();
      await this.saveCheckpoint(lastCompletedNodeId);

      try {
        this.checkLimits(node.id);

        // Special graph-controlled execution for Loop nodes
        if (node.data.nodeType === 'loop') {
          const nextNodeId = await this.handleLoopNode(node);
          lastCompletedNodeId = node.id;
          if (!this.completedNodeIds.includes(node.id)) {
            this.completedNodeIds.push(node.id);
          }
          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId);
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
          log: (level, message, errorDetails, category) => {
            this.logger.append({
              level,
              message,
              nodeId: node.id,
              nodeName: node.data?.label,
              nodeType: node.data?.nodeType,
              errorDetails,
              category,
            });
            this.emitSnapshot();
          },
          setStatus: (status: ExecutionStatus) => {
            this.context.status = status;
            this.emitSnapshot();
          },
        });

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
        lastCompletedNodeId = node.id;
        if (!this.completedNodeIds.includes(node.id)) {
          this.completedNodeIds.push(node.id);
        }

        // Determine next node based on execution signal + graph topology
        const execSignal = result.signal;
        if (execSignal?.type === 'END' || node.data.nodeType === 'end') {
          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId);
          currentNodeId = null;
          continue;
        }

        if (execSignal?.type === 'BREAK') {
          const activeFrame = this.context.loopStack.pop();
          if (!activeFrame) {
            throw new ExecutionActionError('BREAK_OUTSIDE_LOOP', 'Break executed without an active loop.');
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
          await this.saveCheckpoint(lastCompletedNodeId);
          currentNodeId = activeFrame.completeTargetNodeId;
          continue;
        }

        if (execSignal?.type === 'CONTINUE') {
          const activeFrame = this.context.loopStack[this.context.loopStack.length - 1];
          if (!activeFrame) {
            throw new ExecutionActionError('CONTINUE_OUTSIDE_LOOP', 'Continue executed without an active loop.');
          }
          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId);
          currentNodeId = activeFrame.loopNodeId;
          continue;
        }

        if (execSignal?.type === 'BRANCH' && node.data.nodeType === 'condition') {
          const { trueEdge, falseEdge } = resolveConditionOutgoingEdges(workflow.edges, node.id);
          const chosenEdge = execSignal.branch === 'true' ? trueEdge : falseEdge;
          const unselectedEdge = execSignal.branch === 'true' ? falseEdge : trueEdge;
          this.recordExecutedEdge(chosenEdge);
          this.markBranchSkipped(chosenEdge, unselectedEdge);

          this.emitSnapshot();
          await this.saveCheckpoint(lastCompletedNodeId);

          if (chosenEdge) {
            currentNodeId = chosenEdge.target;
          } else {
            // If inside a loop and unselected/selected side merges cleanly back to loop
            const activeFrame = this.context.loopStack[this.context.loopStack.length - 1];
            currentNodeId = activeFrame ? activeFrame.loopNodeId : null;
          }
          continue;
        }

        // Standard single outgoing edge progression
        const outgoing = getOutgoingEdgesForNode(workflow.edges, node.id);
        this.emitSnapshot();
        await this.saveCheckpoint(lastCompletedNodeId);

        if (outgoing.length > 0) {
          this.recordExecutedEdge(outgoing[0]);
          currentNodeId = outgoing[0].target;
        } else {
          // If inside a loop body without an explicit return arrow, return to active loop header!
          const activeFrame = this.context.loopStack[this.context.loopStack.length - 1];
          currentNodeId = activeFrame ? activeFrame.loopNodeId : null;
        }
      } catch (err) {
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
            }
          );
          await this.saveCheckpoint(lastCompletedNodeId);
          return this.emitSnapshot();
        }

        // Runtime error: stop cleanly without retrying
        this.context.nodeStates[node.id] = 'failed';
        this.markAllPendingSkipped();
        this.context.status = 'failed';
        this.context.currentNodeId = null;
        this.context.completedAt = Date.now();
        this.context.error = execError;

        this.logger.error(
          `Step failed (${execError.code}): ${execError.message}`,
          {
            nodeId: node.id,
            nodeName: node.data?.label,
            nodeType: node.data?.nodeType,
            errorDetails: execError.details,
          }
        );

        await this.saveCheckpoint(lastCompletedNodeId);
        return this.emitSnapshot();
      }
    }

    this.context.status = 'completed';
    this.context.currentNodeId = null;
    this.context.completedAt = this.context.completedAt ?? Date.now();
    this.logger.success(
      `Workflow "${workflow.name}" finished successfully in ${Math.max(
        0,
        this.context.completedAt - this.context.startedAt
      )}ms.`
    );
    await this.saveCheckpoint(lastCompletedNodeId);
    return this.emitSnapshot();
  }
}
