import { Workflow, WorkflowEdge, WorkflowNode } from '../workflow/schema';
import { computeLoopBodyNodeIds, isEntryTriggerNode, validateWorkflow } from '../workflow/validation';
import { SUPPORTED_EXECUTION_NODE_TYPES } from './NodeExecutorRegistry';
import {
  DEFAULT_EXECUTION_LIMITS,
  ExecutionError,
  ExecutionErrorCode,
  ExecutionPathResult,
} from './types';

function createError(
  executionId: string,
  code: ExecutionErrorCode,
  message: string,
  nodeId?: string,
  details?: string
): ExecutionError {
  return {
    code,
    message,
    nodeId,
    executionId,
    recoverable: false,
    details,
  };
}

export interface LoopGraphInfo {
  bodyEdge?: WorkflowEdge;
  completeEdge?: WorkflowEdge;
  bodyNodeIds: Set<string>;
}

export function getOutgoingEdgesForNode(edges: WorkflowEdge[], nodeId: string): WorkflowEdge[] {
  return edges.filter((e) => e.source === nodeId);
}

export function resolveConditionOutgoingEdges(
  edges: WorkflowEdge[],
  conditionNodeId: string
): { trueEdge?: WorkflowEdge; falseEdge?: WorkflowEdge } {
  const outgoing = getOutgoingEdgesForNode(edges, conditionNodeId);
  const trueEdge = outgoing.find(
    (e) => e.sourceHandle === 'true' || e.data?.edgeType === 'condition_true'
  );
  const falseEdge = outgoing.find(
    (e) => e.sourceHandle === 'false' || e.data?.edgeType === 'condition_false'
  );
  return { trueEdge, falseEdge };
}

export function resolveLoopGraphInfo(
  edges: WorkflowEdge[],
  loopNodeId: string
): LoopGraphInfo {
  const outgoing = getOutgoingEdgesForNode(edges, loopNodeId);
  const bodyEdge = outgoing.find(
    (e) => e.sourceHandle === 'body' || e.data?.edgeType === 'loop_body'
  );
  const completeEdge = outgoing.find(
    (e) =>
      e.sourceHandle === 'complete' ||
      e.sourceHandle === 'loop_exit' ||
      e.data?.edgeType === 'loop_complete' ||
      e.data?.edgeType === 'loop_exit'
  );
  const bodyNodeIds = computeLoopBodyNodeIds(loopNodeId, edges);
  return { bodyEdge, completeEdge, bodyNodeIds };
}

/**
 * Validates all Phase 6 execution prerequisites and resolves reachable nodes via graph traversal
 * strictly following edges (never visual node coordinates).
 *
 * Supports:
 * - Conditional diamond/split branches (`true` / `false`)
 * - Loops (`count`, `while`, `for_each`, `elements`) with explicit back-edges or open body chains
 * - `break` and `continue` strictly inside loop scopes
 * - Rejects invalid non-loop cycles
 */
export function validateWorkflowForExecution(
  workflow: Workflow | null | undefined,
  executionId = 'validation'
): ExecutionPathResult {
  const errors: ExecutionError[] = [];

  if (!workflow || !Array.isArray(workflow.nodes) || !Array.isArray(workflow.edges)) {
    return {
      valid: false,
      orderedNodes: [],
      errors: [
        createError(
          executionId,
          'INVALID_WORKFLOW',
          'Workflow definition is missing nodes or edges.'
        ),
      ],
    };
  }

  if (workflow.nodes.length === 0) {
    return {
      valid: false,
      orderedNodes: [],
      errors: [
        createError(
          executionId,
          'INVALID_WORKFLOW',
          'Workflow canvas is empty. Add a Trigger block and action blocks before running.'
        ),
      ],
    };
  }

  const nodeMap = new Map<string, WorkflowNode>();
  for (const node of workflow.nodes) {
    if (!node.id || nodeMap.has(node.id)) {
      errors.push(
        createError(
          executionId,
          'INVALID_WORKFLOW',
          `Workflow contains missing or duplicate node ID "${node.id}".`,
          node.id
        )
      );
    } else {
      nodeMap.set(node.id, node);
    }
  }

  // Validate edge integrity
  for (const edge of workflow.edges) {
    if (!edge.source || !nodeMap.has(edge.source)) {
      errors.push(
        createError(
          executionId,
          'INVALID_CONNECTION',
          `Connection "${edge.id}" references a missing source block "${edge.source}".`
        )
      );
    }
    if (!edge.target || !nodeMap.has(edge.target)) {
      errors.push(
        createError(
          executionId,
          'INVALID_CONNECTION',
          `Connection "${edge.id}" references a missing target block "${edge.target}".`
        )
      );
    }
    if (edge.source && edge.source === edge.target) {
      errors.push(
        createError(
          executionId,
          'CYCLE_DETECTED',
          `Self-loop connection detected on block "${edge.source}".`,
          edge.source
        )
      );
    }
  }

  const triggers = workflow.nodes.filter((n) => isEntryTriggerNode(n, workflow.edges));
  const ends = workflow.nodes.filter((n) => n.data?.nodeType === 'end');

  if (triggers.length === 0) {
    errors.push(
      createError(
        executionId,
        'MISSING_TRIGGER',
        'Workflow must contain a Trigger block to define where execution starts.'
      )
    );
  } else if (triggers.length > 1) {
    errors.push(
      createError(
        executionId,
        'INVALID_WORKFLOW',
        `Workflow has ${triggers.length} Trigger blocks. Keep exactly one Trigger block as the entry point.`,
        triggers[1].id
      )
    );
  }

  if (ends.length === 0) {
    errors.push(
      createError(
        executionId,
        'MISSING_END',
        'Workflow must contain at least one End block to terminate execution cleanly.'
      )
    );
  }

  // Run static field/schema validation
  const staticValidation = validateWorkflow(workflow);
  if (!staticValidation.isValid) {
    for (const valErr of staticValidation.errors) {
      let code: ExecutionErrorCode = 'INVALID_WORKFLOW';
      if (valErr.field === 'url') code = 'INVALID_URL';
      else if (valErr.field === 'selector' || valErr.field === 'elementsSelector') code = 'INVALID_SELECTOR';
      else if (valErr.code === 'SELF_CONNECTION') code = 'CYCLE_DETECTED';
      else if (valErr.code === 'BREAK_OUTSIDE_LOOP') code = 'BREAK_OUTSIDE_LOOP';
      else if (valErr.code === 'CONTINUE_OUTSIDE_LOOP') code = 'CONTINUE_OUTSIDE_LOOP';
      else if (valErr.code === 'INVALID_VARIABLE_NAME') code = 'INVALID_VARIABLE';
      else if (valErr.code === 'INVALID_VARIABLE_REFERENCE' || valErr.code === 'INVALID_CONDITION_CONFIG') {
        code = 'INVALID_EXPRESSION';
      } else if (
        valErr.code === 'INVALID_EDGE_SOURCE' ||
        valErr.code === 'INVALID_EDGE_TARGET' ||
        valErr.code === 'DUPLICATE_EDGE'
      ) {
        code = 'INVALID_CONNECTION';
      }

      const alreadyHasSimilar = errors.some(
        (e) => e.nodeId === valErr.nodeId && e.message === valErr.message
      );
      if (!alreadyHasSimilar) {
        errors.push(createError(executionId, code, valErr.message, valErr.nodeId));
      }
    }
  }

  // Graph traversal & reachability validation from Trigger
  const orderedNodes: WorkflowNode[] = [];
  if (triggers.length === 1) {
    const visitedInOrder = new Set<string>();
    const activeAncestorStack = new Set<string>();
    const loopInfoMap = new Map<string, LoopGraphInfo>();

    for (const n of workflow.nodes) {
      if (n.data?.nodeType === 'loop' || n.data?.nodeType === 'pagination_loop') {
        loopInfoMap.set(n.id, resolveLoopGraphInfo(workflow.edges, n.id));
      }
    }

    let reachedAnyEnd = false;

    const traverse = (nodeId: string, activeLoopStack: string[]): void => {
      const node = nodeMap.get(nodeId);
      if (!node) return;

      // Cycle detection: if target is currently on DFS recursion stack,
      // allow ONLY if target is an enclosing loop header in activeLoopStack (valid loop back-edge)
      if (activeAncestorStack.has(nodeId)) {
        if (activeLoopStack.includes(nodeId)) {
          return; // Valid back-edge closing a loop body
        }
        errors.push(
          createError(
            executionId,
            'CYCLE_DETECTED',
            `Invalid cycle detected in workflow graph at block "${node.data?.label || node.id}". Only Loop blocks may repeat execution paths.`,
            node.id
          )
        );
        return;
      }

      const alreadyVisited = visitedInOrder.has(nodeId);
      if (!alreadyVisited) {
        visitedInOrder.add(nodeId);
        orderedNodes.push(node);
      } else {
        // Diamond convergence or already validated subgraph
        return;
      }

      const nodeType = node.data?.nodeType;
      if (!nodeType || !SUPPORTED_EXECUTION_NODE_TYPES.has(nodeType)) {
        errors.push(
          createError(
            executionId,
            'UNSUPPORTED_NODE',
            `Unsupported block type "${String(nodeType)}" on "${node.data?.label || node.id}".`,
            node.id
          )
        );
        return;
      }

      if (nodeType === 'end') {
        reachedAnyEnd = true;
        return;
      }

      if (nodeType === 'break' || nodeType === 'continue') {
        if (activeLoopStack.length === 0) {
          errors.push(
            createError(
              executionId,
              nodeType === 'break' ? 'BREAK_OUTSIDE_LOOP' : 'CONTINUE_OUTSIDE_LOOP',
              `Block "${node.data?.label || nodeType}" cannot execute outside of a Loop body.`,
              node.id
            )
          );
        }
        return;
      }

      activeAncestorStack.add(nodeId);

      if (nodeType === 'condition') {
        const { trueEdge, falseEdge } = resolveConditionOutgoingEdges(workflow.edges, nodeId);
        const outgoing = getOutgoingEdgesForNode(workflow.edges, nodeId);
        if (!trueEdge && !falseEdge) {
          errors.push(
            createError(
              executionId,
              'INVALID_CONNECTION',
              `Condition block "${node.data?.label || node.id}" must connect at least one True or False branch.`,
              node.id
            )
          );
        } else {
          // Verify no extra ambiguous handles beyond true/false
          const trueCount = outgoing.filter(
            (e) => e.sourceHandle === 'true' || e.data?.edgeType === 'condition_true'
          ).length;
          const falseCount = outgoing.filter(
            (e) => e.sourceHandle === 'false' || e.data?.edgeType === 'condition_false'
          ).length;
          if (trueCount > 1 || falseCount > 1) {
            errors.push(
              createError(
                executionId,
                'INVALID_CONNECTION',
                `Condition block "${node.data?.label || node.id}" cannot have multiple outgoing edges on the same True/False handle.`,
                node.id
              )
            );
          }
          if (trueEdge) traverse(trueEdge.target, activeLoopStack);
          if (falseEdge) traverse(falseEdge.target, activeLoopStack);
        }
      } else if (nodeType === 'loop' || nodeType === 'pagination_loop') {
        const info = loopInfoMap.get(nodeId)!;
        if (!info.bodyEdge) {
          errors.push(
            createError(
              executionId,
              'INVALID_CONNECTION',
              `Loop block "${node.data?.label || node.id}" requires a "Body" connection to execute per iteration.`,
              node.id
            )
          );
        }
        if (!info.completeEdge) {
          errors.push(
            createError(
              executionId,
              'INVALID_CONNECTION',
              `Loop block "${node.data?.label || node.id}" requires a "Complete" exit connection.`,
              node.id
            )
          );
        }
        if (activeLoopStack.length + 1 > DEFAULT_EXECUTION_LIMITS.maxLoopDepth) {
          errors.push(
            createError(
              executionId,
              'EXECUTION_LIMIT_EXCEEDED',
              `Loop "${node.data?.label || node.id}" exceeds maximum allowed nesting depth (${DEFAULT_EXECUTION_LIMITS.maxLoopDepth}).`,
              node.id
            )
          );
        } else {
          if (info.bodyEdge) {
            traverse(info.bodyEdge.target, [...activeLoopStack, nodeId]);
          }
          if (info.completeEdge) {
            traverse(info.completeEdge.target, activeLoopStack);
          }
        }
      } else {
        const outgoing = getOutgoingEdgesForNode(workflow.edges, nodeId);
        if (outgoing.length === 0) {
          // If inside a loop body, open end of body chain cleanly returns to loop header!
          if (activeLoopStack.length === 0) {
            errors.push(
              createError(
                executionId,
                'INVALID_CONNECTION',
                `Block "${node.data?.label || node.id}" has no outgoing connection to reach an End block.`,
                node.id
              )
            );
          }
        } else if (outgoing.length > 1) {
          errors.push(
            createError(
              executionId,
              'INVALID_CONNECTION',
              `Block "${node.data?.label || node.id}" has ${outgoing.length} outgoing connections. Only Condition and Loop blocks can split execution paths.`,
              node.id
            )
          );
        } else {
          traverse(outgoing[0].target, activeLoopStack);
        }
      }

      activeAncestorStack.delete(nodeId);
    };

    traverse(triggers[0].id, []);

    if (!reachedAnyEnd && ends.length > 0 && errors.length === 0) {
      errors.push(
        createError(
          executionId,
          'INVALID_CONNECTION',
          'Execution path from Trigger does not reach an End block.'
        )
      );
    }
  }

  return {
    valid: errors.length === 0 && orderedNodes.length > 0,
    orderedNodes,
    errors,
  };
}

export function resolveExecutionPath(
  workflow: Workflow,
  executionId = 'validation'
): ExecutionPathResult {
  return validateWorkflowForExecution(workflow, executionId);
}
