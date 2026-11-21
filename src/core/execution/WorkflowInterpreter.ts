import { Workflow, WorkflowNode } from '../workflow/schema';
import { validateWorkflow } from '../workflow/validation';
import { PHASE5_SUPPORTED_NODE_TYPES } from './NodeExecutorRegistry';
import { ExecutionError, ExecutionErrorCode, ExecutionPathResult } from './types';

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

/**
 * Resolves the strict edge-following sequential execution path from Trigger to End
 * and validates all Phase 5 execution prerequisites.
 * Visual node coordinates (position.x / position.y) are never used for execution ordering.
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

  const triggers = workflow.nodes.filter((n) => n.data?.nodeType === 'trigger');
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

  // Run static field/schema validation from Phase 2/3
  const staticValidation = validateWorkflow(workflow);
  if (!staticValidation.isValid) {
    for (const valErr of staticValidation.errors) {
      let code: ExecutionErrorCode = 'INVALID_WORKFLOW';
      if (valErr.field === 'url') code = 'INVALID_URL';
      else if (valErr.field === 'selector' || valErr.field === 'elementsSelector') code = 'INVALID_SELECTOR';
      else if (valErr.code === 'SELF_CONNECTION') code = 'CYCLE_DETECTED';
      else if (
        valErr.code === 'INVALID_EDGE_SOURCE' ||
        valErr.code === 'INVALID_EDGE_TARGET' ||
        valErr.code === 'DUPLICATE_EDGE'
      ) {
        code = 'INVALID_CONNECTION';
      }

      // Avoid duplicating self-connection / edge target errors already added
      const alreadyHasSimilar = errors.some(
        (e) => e.nodeId === valErr.nodeId && e.message === valErr.message
      );
      if (!alreadyHasSimilar) {
        errors.push(createError(executionId, code, valErr.message, valErr.nodeId));
      }
    }
  }

  // Trace sequential execution path strictly via connected edges starting at Trigger
  const orderedNodes: WorkflowNode[] = [];
  if (triggers.length === 1) {
    const visited = new Set<string>();
    let current: WorkflowNode | undefined = triggers[0];
    let reachedEnd = false;

    while (current) {
      if (visited.has(current.id)) {
        errors.push(
          createError(
            executionId,
            'CYCLE_DETECTED',
            `Cycle detected in workflow graph at block "${current.data?.label || current.id}". Loops are not supported in Phase 5.`,
            current.id
          )
        );
        break;
      }

      visited.add(current.id);
      orderedNodes.push(current);

      const nodeType = current.data?.nodeType;
      if (!nodeType || !PHASE5_SUPPORTED_NODE_TYPES.has(nodeType)) {
        const msg =
          nodeType === 'condition' || nodeType === 'loop'
            ? `Block "${current.data?.label || current.id}" (${nodeType}) requires Phase 6 logic engine support and cannot execute in Phase 5.`
            : `Unsupported block type "${String(nodeType)}" on "${current.data?.label || current.id}".`;
        errors.push(createError(executionId, 'UNSUPPORTED_NODE', msg, current.id));
        break;
      }

      if (nodeType === 'end') {
        reachedEnd = true;
        break;
      }

      const outgoing = workflow.edges.filter((e) => e.source === current!.id);
      if (outgoing.length === 0) {
        errors.push(
          createError(
            executionId,
            'INVALID_CONNECTION',
            `Block "${current.data?.label || current.id}" has no outgoing connection to reach an End block.`,
            current.id
          )
        );
        break;
      }

      if (outgoing.length > 1) {
        errors.push(
          createError(
            executionId,
            'INVALID_CONNECTION',
            `Block "${current.data?.label || current.id}" has ${outgoing.length} outgoing connections. Phase 5 executes a single sequential path.`,
            current.id
          )
        );
        break;
      }

      const nextEdge = outgoing[0];
      const nextNode = nodeMap.get(nextEdge.target);
      if (!nextNode) {
        errors.push(
          createError(
            executionId,
            'INVALID_CONNECTION',
            `Connection from "${current.data?.label || current.id}" points to missing target "${nextEdge.target}".`,
            current.id
          )
        );
        break;
      }

      current = nextNode;
    }

    if (!reachedEnd && ends.length > 0 && errors.length === 0) {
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
