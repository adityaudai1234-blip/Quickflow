import {
  Workflow,
  WorkflowValidationError,
  WorkflowValidationResult,
} from './schema';
import { isValidNodeType } from './nodeRegistry';

/**
 * Validates a workflow definition according to schema and graph integrity rules.
 * Pure function independent of React state.
 */
export function validateWorkflow(workflow: Partial<Workflow> | null | undefined): WorkflowValidationResult {
  const errors: WorkflowValidationError[] = [];
  const warnings: WorkflowValidationError[] = [];

  if (!workflow) {
    errors.push({
      code: 'MISSING_WORKFLOW_NAME',
      message: 'Workflow object is empty or undefined.',
      severity: 'error',
    });
    return { isValid: false, errors, warnings };
  }

  // 1. Workflow Name Validation
  if (!workflow.name || workflow.name.trim().length === 0) {
    errors.push({
      code: 'MISSING_WORKFLOW_NAME',
      message: 'Workflow name cannot be blank.',
      severity: 'error',
    });
  }

  const nodes = workflow.nodes || [];
  const edges = workflow.edges || [];

  // 2. Node IDs & Types Validation
  const nodeIds = new Set<string>();
  let triggerCount = 0;

  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];

    if (!node.id || node.id.trim() === '') {
      errors.push({
        code: 'MISSING_NODE_ID',
        message: `Node at index ${i} is missing a unique ID.`,
        severity: 'error',
      });
      continue;
    }

    if (nodeIds.has(node.id)) {
      errors.push({
        code: 'DUPLICATE_NODE_ID',
        message: `Duplicate node ID detected: "${node.id}".`,
        nodeId: node.id,
        severity: 'error',
      });
    } else {
      nodeIds.add(node.id);
    }

    const nodeType = node.data?.nodeType;
    if (!nodeType || !isValidNodeType(nodeType)) {
      errors.push({
        code: 'UNSUPPORTED_NODE_TYPE',
        message: `Node "${node.id}" has unsupported type: "${nodeType}".`,
        nodeId: node.id,
        severity: 'error',
      });
    } else if (nodeType === 'trigger') {
      triggerCount++;
    }
  }

  // Trigger presence warning/error
  if (nodes.length > 0 && triggerCount === 0) {
    warnings.push({
      code: 'NO_TRIGGER_NODE',
      message: 'Workflow does not contain a Trigger block. Execution cannot be initiated automatically.',
      severity: 'warning',
    });
  }

  if (triggerCount > 1) {
    warnings.push({
      code: 'MULTIPLE_TRIGGER_NODES',
      message: `Workflow contains ${triggerCount} trigger blocks. Only one primary trigger is recommended.`,
      severity: 'warning',
    });
  }

  // 3. Edge references validation
  const connectedNodeIds = new Set<string>();

  for (const edge of edges) {
    if (!edge.source || !nodeIds.has(edge.source)) {
      errors.push({
        code: 'INVALID_EDGE_SOURCE',
        message: `Connection "${edge.id}" references non-existent source node: "${edge.source}".`,
        edgeId: edge.id,
        severity: 'error',
      });
    } else {
      connectedNodeIds.add(edge.source);
    }

    if (!edge.target || !nodeIds.has(edge.target)) {
      errors.push({
        code: 'INVALID_EDGE_TARGET',
        message: `Connection "${edge.id}" references non-existent target node: "${edge.target}".`,
        edgeId: edge.id,
        severity: 'error',
      });
    } else {
      connectedNodeIds.add(edge.target);
    }
  }

  // 4. Disconnected nodes warning (if more than 1 node exists)
  if (nodes.length > 1) {
    for (const node of nodes) {
      if (!connectedNodeIds.has(node.id)) {
        warnings.push({
          code: 'DISCONNECTED_NODE',
          message: `Block "${node.data?.label || node.id}" is not connected to any other node.`,
          nodeId: node.id,
          severity: 'warning',
        });
      }
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  };
}
