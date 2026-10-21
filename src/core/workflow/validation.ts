import {
  Workflow,
  WorkflowValidationError,
  WorkflowValidationResult,
  WaitConfig,
  NavigateConfig,
  ClickElementConfig,
  TypeTextConfig,
  GetTextConfig,
  ConditionConfig,
  LoopConfig,
} from './schema';
import { isValidNodeType } from './nodeRegistry';

/**
 * Validates a workflow definition according to schema, configuration, and graph integrity rules.
 * Pure function completely independent of React state.
 */
export function validateWorkflow(workflow: Partial<Workflow> | null | undefined): WorkflowValidationResult {
  const errors: WorkflowValidationError[] = [];
  const warnings: WorkflowValidationError[] = [];
  const info: WorkflowValidationError[] = [];

  if (!workflow) {
    errors.push({
      code: 'MISSING_WORKFLOW_NAME',
      message: 'Workflow definition is empty or undefined.',
      severity: 'error',
    });
    return { isValid: false, errors, warnings, info };
  }

  // 1. Workflow Name Validation
  if (!workflow.name || workflow.name.trim().length === 0) {
    errors.push({
      code: 'MISSING_WORKFLOW_NAME',
      message: 'Workflow name cannot be blank.',
      field: 'name',
      severity: 'error',
    });
  }

  const nodes = workflow.nodes || [];
  const edges = workflow.edges || [];

  // 2. Node IDs & Configurations Validation
  const nodeIds = new Set<string>();
  let triggerCount = 0;
  let endCount = 0;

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
      continue;
    }

    if (nodeType === 'trigger') triggerCount++;
    if (nodeType === 'end') endCount++;

    const config = (node.data?.config || {}) as Record<string, any>;

    // Field-level validations
    switch (nodeType) {
      case 'navigate': {
        const nav = config as NavigateConfig;
        if (!nav.url || nav.url.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Navigate'}": Target URL cannot be empty.`,
            nodeId: node.id,
            field: 'url',
            severity: 'error',
          });
        } else if (!/^https?:\/\//i.test(nav.url.trim()) && !nav.url.startsWith('/')) {
          warnings.push({
            code: 'INVALID_URL_FORMAT',
            message: `Node "${node.data.label || 'Navigate'}": URL should include "https://" or "http://".`,
            nodeId: node.id,
            field: 'url',
            severity: 'warning',
          });
        }
        if (nav.timeoutMs !== undefined && nav.timeoutMs <= 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Navigate'}": Timeout must be greater than 0 ms.`,
            nodeId: node.id,
            field: 'timeoutMs',
            severity: 'error',
          });
        }
        break;
      }

      case 'wait': {
        const wait = config as WaitConfig;
        const ms = wait.durationMs ?? (wait.unit === 's' ? (wait.duration || 0) * 1000 : wait.duration ?? 0);
        if (ms < 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Wait'}": Duration cannot be negative.`,
            nodeId: node.id,
            field: 'duration',
            severity: 'error',
          });
        } else if (ms > 300000) {
          warnings.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Wait'}": Duration exceeds 300 seconds (5 minutes).`,
            nodeId: node.id,
            field: 'duration',
            severity: 'warning',
          });
        }
        if (wait.waitType === 'element_visible' && (!wait.selector || wait.selector.trim() === '')) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Wait'}": CSS Selector is required for element visibility wait.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        }
        break;
      }

      case 'click_element': {
        const click = config as ClickElementConfig;
        if (!click.selector || click.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Click'}": Element selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        }
        break;
      }

      case 'type_text': {
        const typeCfg = config as TypeTextConfig;
        if (!typeCfg.selector || typeCfg.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Type Text'}": Input element selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        }
        break;
      }

      case 'get_text': {
        const getCfg = config as GetTextConfig;
        if (!getCfg.selector || getCfg.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Text'}": Target element selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        }
        if (!getCfg.variableName || getCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Text'}": Variable name is required to store extracted text.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'condition': {
        const cond = config as ConditionConfig;
        if (!cond.variableName || cond.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Condition'}": Left variable operand is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (cond.operator !== 'exists' && (cond.compareValue === undefined || cond.compareValue.trim() === '')) {
          warnings.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Condition'}": Comparison target value is empty.`,
            nodeId: node.id,
            field: 'compareValue',
            severity: 'warning',
          });
        }
        break;
      }

      case 'loop': {
        const loop = config as LoopConfig;
        if (loop.loopType === 'count' && (loop.count === undefined || loop.count <= 0)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Loop'}": Repeat count must be greater than 0.`,
            nodeId: node.id,
            field: 'count',
            severity: 'error',
          });
        }
        if (loop.loopType === 'elements' && (!loop.elementsSelector || loop.elementsSelector.trim() === '')) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Loop'}": Elements selector is required in elements mode.`,
            nodeId: node.id,
            field: 'elementsSelector',
            severity: 'error',
          });
        }
        if (loop.maxIterations !== undefined && loop.maxIterations <= 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Loop'}": Max iterations limit must be greater than 0.`,
            nodeId: node.id,
            field: 'maxIterations',
            severity: 'error',
          });
        }
        break;
      }
    }
  }

  // Structural graph warnings
  if (nodes.length > 0 && triggerCount === 0) {
    warnings.push({
      code: 'NO_TRIGGER_NODE',
      message: 'Workflow has no Trigger block. Execution cannot be initiated automatically.',
      severity: 'warning',
    });
  }

  if (triggerCount > 1) {
    warnings.push({
      code: 'MULTIPLE_TRIGGER_NODES',
      message: `Workflow contains ${triggerCount} trigger blocks. One primary trigger is recommended.`,
      severity: 'warning',
    });
  }

  if (nodes.length > 0 && endCount === 0) {
    info.push({
      code: 'INVALID_NODE_CONFIG',
      message: 'Consider adding an End block to record final execution status and completion metrics.',
      severity: 'info',
    });
  }

  // 3. Edges & Connections Validation
  const connectedNodeIds = new Set<string>();
  const edgeSignatures = new Set<string>();
  const conditionOutgoingHandles = new Map<string, Set<string>>();

  for (const edge of edges) {
    // Self-connection check
    if (edge.source === edge.target) {
      errors.push({
        code: 'SELF_CONNECTION',
        message: `Connection "${edge.id}" connects node "${edge.source}" directly to itself.`,
        edgeId: edge.id,
        nodeId: edge.source,
        severity: 'error',
      });
    }

    // Duplicate edge check
    const sig = `${edge.source}:${edge.sourceHandle || ''}->${edge.target}:${edge.targetHandle || ''}`;
    if (edgeSignatures.has(sig)) {
      errors.push({
        code: 'DUPLICATE_EDGE',
        message: `Duplicate connection detected from "${edge.source}" to "${edge.target}".`,
        edgeId: edge.id,
        severity: 'error',
      });
    } else {
      edgeSignatures.add(sig);
    }

    // Source existence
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

    // Target existence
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

    // Track condition outputs
    const sourceNode = nodes.find((n) => n.id === edge.source);
    if (sourceNode?.data?.nodeType === 'condition' && edge.sourceHandle) {
      if (!conditionOutgoingHandles.has(edge.source)) {
        conditionOutgoingHandles.set(edge.source, new Set());
      }
      conditionOutgoingHandles.get(edge.source)!.add(edge.sourceHandle);
    }
  }

  // Check Condition nodes branching
  for (const node of nodes) {
    if (node.data?.nodeType === 'condition') {
      const handles = conditionOutgoingHandles.get(node.id);
      if (!handles || handles.size === 0) {
        warnings.push({
          code: 'UNCONNECTED_CONDITION_BRANCH',
          message: `Condition node "${node.data.label || node.id}" has no outgoing True/False connections.`,
          nodeId: node.id,
          severity: 'warning',
        });
      }
    }
  }

  // 4. Disconnected nodes warning (if more than 1 node exists)
  if (nodes.length > 1) {
    for (const node of nodes) {
      if (!connectedNodeIds.has(node.id)) {
        warnings.push({
          code: 'DISCONNECTED_NODE',
          message: `Block "${node.data?.label || node.id}" is completely disconnected from the workflow graph.`,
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
    info,
  };
}
