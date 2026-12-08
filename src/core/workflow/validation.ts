import {
  ClickElementConfig,
  ConditionConfig,
  ConditionGroup,
  ConditionRule,
  ExtractAttributeConfig,
  ExtractElementInfoConfig,
  ExtractImageUrlConfig,
  ExtractLinkConfig,
  ExtractMultipleConfig,
  ExtractTextConfig,
  GetAttributeConfig,
  GetElementCountConfig,
  GetInputValueConfig,
  GetTextConfig,
  LoopConfig,
  NavigateConfig,
  NewTabConfig,
  SetVariableConfig,
  TypeTextConfig,
  WaitConfig,
  Workflow,
  WorkflowEdge,
  WorkflowNode,
  WorkflowValidationError,
  WorkflowValidationResult,
} from './schema';
import { isValidNodeType } from './nodeRegistry';
import { isUnaryConditionOperator } from '../execution/variables/ConditionEvaluator';
import { validateExpressionSyntax } from '../execution/variables/SafeExpressionEvaluator';
import { hasDynamicReferences, validateTemplateSyntax } from '../execution/variables/DynamicValueResolver';
import { isValidVariableName } from '../execution/variables/VariableManager';
import { DEFAULT_EXECUTION_LIMITS } from '../execution/types';

function checkTemplateField(
  value: unknown,
  node: WorkflowNode,
  field: string,
  errors: WorkflowValidationError[]
): void {
  if (typeof value !== 'string' || !value.includes('{')) return;
  if (!value.includes('{{') && !value.includes('}}')) return;
  const check = validateTemplateSyntax(value);
  if (!check.valid) {
    errors.push({
      code: 'INVALID_VARIABLE_REFERENCE',
      message: `Node "${node.data?.label || node.id}": ${check.error || 'Invalid variable reference syntax.'}`,
      nodeId: node.id,
      field,
      severity: 'error',
    });
  }
}

function validateConditionRule(
  rule: Partial<ConditionRule>,
  node: WorkflowNode,
  errors: WorkflowValidationError[],
  warnings: WorkflowValidationError[],
  labelPrefix = ''
): void {
  if (!rule.leftOperand || !String(rule.leftOperand).trim()) {
    errors.push({
      code: 'MISSING_REQUIRED_FIELD',
      message: `Node "${node.data?.label || 'Condition'}": ${labelPrefix}Left operand / variable name is required.`,
      nodeId: node.id,
      field: 'variableName',
      severity: 'error',
    });
  } else {
    checkTemplateField(rule.leftOperand, node, 'variableName', errors);
  }

  const op = rule.operator || 'equals';
  if (!isUnaryConditionOperator(op)) {
    if (rule.rightOperand !== undefined) {
      checkTemplateField(rule.rightOperand, node, 'compareValue', errors);
    }
    if (rule.rightOperand === undefined || String(rule.rightOperand).trim() === '') {
      warnings.push({
        code: 'MISSING_REQUIRED_FIELD',
        message: `Node "${node.data?.label || 'Condition'}": ${labelPrefix}Comparison target value is empty.`,
        nodeId: node.id,
        field: 'compareValue',
        severity: 'warning',
      });
    }
  }
}

/**
 * Computes the set of node IDs belonging to a loop node's body subgraph.
 * Starts from outgoing edges with sourceHandle === 'body' (or first non-complete handle),
 * stops traversing past the loop node itself or through its 'complete' handle.
 */
export function computeLoopBodyNodeIds(
  loopNodeId: string,
  edges: WorkflowEdge[]
): Set<string> {
  const bodyIds = new Set<string>();
  const bodyStartEdges = edges.filter(
    (e) =>
      e.source === loopNodeId &&
      (e.sourceHandle === 'body' || (!e.sourceHandle && e.data?.edgeType !== 'loop_complete' && e.data?.edgeType !== 'loop_exit'))
  );

  const queue: string[] = bodyStartEdges.map((e) => e.target);
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === loopNodeId || bodyIds.has(curr)) continue;
    bodyIds.add(curr);

    const nextEdges = edges.filter((e) => e.source === curr);
    for (const nextEdge of nextEdges) {
      if (nextEdge.target !== loopNodeId && !bodyIds.has(nextEdge.target)) {
        queue.push(nextEdge.target);
      }
    }
  }

  return bodyIds;
}

/**
 * Validates a workflow definition according to schema, configuration, variable, and graph integrity rules.
 * Pure function completely independent of React state.
 */
export function validateWorkflow(
  workflow: Partial<Workflow> | null | undefined
): WorkflowValidationResult {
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

  // Validate workflow-level initial variables if defined
  if (Array.isArray(workflow.variables)) {
    const seenVars = new Set<string>();
    for (const v of workflow.variables) {
      if (!isValidVariableName(v?.name)) {
        errors.push({
          code: 'INVALID_VARIABLE_NAME',
          message: `Workflow variable "${v?.name || ''}" has an invalid name. Use letters, numbers, and underscores starting with a letter or underscore.`,
          field: 'variables',
          severity: 'error',
        });
      } else if (seenVars.has(v.name.trim())) {
        errors.push({
          code: 'INVALID_VARIABLE_NAME',
          message: `Duplicate workflow variable name "${v.name}".`,
          field: 'variables',
          severity: 'error',
        });
      } else {
        seenVars.add(v.name.trim());
      }
    }
  }

  const nodes = workflow.nodes || [];
  const edges = workflow.edges || [];

  // 2. Node IDs & Configurations Validation
  const nodeIds = new Set<string>();
  const nodeMap = new Map<string, WorkflowNode>();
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
      nodeMap.set(node.id, node);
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

    switch (nodeType) {
      case 'new_tab': {
        const nt = config as NewTabConfig;
        if (nt.url) {
          checkTemplateField(nt.url, node, 'url', errors);
          const trimmedNewTabUrl = nt.url.trim();
          if (/^(javascript|data|vbscript|file):/i.test(trimmedNewTabUrl)) {
            errors.push({
              code: 'INVALID_URL_FORMAT',
              message: `Node "${node.data.label || 'New Tab'}": Unsafe or restricted URL scheme is not allowed.`,
              nodeId: node.id,
              field: 'url',
              severity: 'error',
            });
          }
        }
        break;
      }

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
        } else {
          checkTemplateField(nav.url, node, 'url', errors);
          const trimmedUrl = nav.url.trim();
          if (/^(javascript|data|vbscript|file):/i.test(trimmedUrl)) {
            errors.push({
              code: 'INVALID_URL_FORMAT',
              message: `Node "${node.data.label || 'Navigate'}": Unsafe or restricted URL scheme is not allowed.`,
              nodeId: node.id,
              field: 'url',
              severity: 'error',
            });
          } else if (
            !/^https?:\/\//i.test(trimmedUrl) &&
            !trimmedUrl.startsWith('/') &&
            !trimmedUrl.startsWith('{{')
          ) {
            warnings.push({
              code: 'INVALID_URL_FORMAT',
              message: `Node "${node.data.label || 'Navigate'}": URL should include "https://" or "http://".`,
              nodeId: node.id,
              field: 'url',
              severity: 'warning',
            });
          }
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
        const ms =
          wait.durationMs ??
          (wait.unit === 's' ? (wait.duration || 0) * 1000 : wait.duration ?? 0);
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
        if (wait.waitType === 'element_visible') {
          if (!wait.selector || wait.selector.trim() === '') {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Wait'}": CSS Selector is required for element visibility wait.`,
              nodeId: node.id,
              field: 'selector',
              severity: 'error',
            });
          } else {
            checkTemplateField(wait.selector, node, 'selector', errors);
          }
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
        } else {
          checkTemplateField(click.selector, node, 'selector', errors);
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
        } else {
          checkTemplateField(typeCfg.selector, node, 'selector', errors);
        }
        if (typeCfg.text !== undefined) {
          checkTemplateField(typeCfg.text, node, 'text', errors);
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
        } else {
          checkTemplateField(getCfg.selector, node, 'selector', errors);
        }
        if (!getCfg.variableName || getCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Text'}": Variable name is required to store extracted text.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(getCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Get Text'}": Invalid variable name "${getCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'get_attribute': {
        const attrCfg = config as GetAttributeConfig;
        if (!attrCfg.selector || attrCfg.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Attribute'}": Target element selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        } else {
          checkTemplateField(attrCfg.selector, node, 'selector', errors);
        }
        if (!attrCfg.attributeName || attrCfg.attributeName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Attribute'}": Attribute name (e.g. href, src, value) is required.`,
            nodeId: node.id,
            field: 'attributeName',
            severity: 'error',
          });
        }
        if (!attrCfg.variableName || attrCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Attribute'}": Variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(attrCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Get Attribute'}": Invalid variable name "${attrCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'get_input_value': {
        const inpCfg = config as GetInputValueConfig;
        if (!inpCfg.selector || inpCfg.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Input Value'}": Input element selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        } else {
          checkTemplateField(inpCfg.selector, node, 'selector', errors);
        }
        if (!inpCfg.variableName || inpCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Input Value'}": Variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(inpCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Get Input Value'}": Invalid variable name "${inpCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'get_element_count': {
        const cntCfg = config as GetElementCountConfig;
        if (!cntCfg.selector || cntCfg.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Element Count'}": Target element selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        } else {
          checkTemplateField(cntCfg.selector, node, 'selector', errors);
        }
        if (!cntCfg.variableName || cntCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Get Element Count'}": Variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(cntCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Get Element Count'}": Invalid variable name "${cntCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'extract_text':
      case 'extract_multiple':
      case 'extract_link':
      case 'extract_image_url':
      case 'extract_attribute':
      case 'extract_element_info': {
        const extCfg = config as
          | ExtractTextConfig
          | ExtractMultipleConfig
          | ExtractLinkConfig
          | ExtractImageUrlConfig
          | ExtractAttributeConfig
          | ExtractElementInfoConfig;
        const label = node.data.label || nodeType;

        if (!extCfg.selector || extCfg.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Element selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        } else {
          checkTemplateField(extCfg.selector, node, 'selector', errors);
        }

        if (!extCfg.variableName || extCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(extCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid variable name "${extCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }

        if (extCfg.timeoutMs !== undefined) {
          const timeoutVal = Number(extCfg.timeoutMs);
          if (!Number.isFinite(timeoutVal) || timeoutVal < 100 || timeoutVal > 60000) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Timeout must be between 100 and 60000 ms.`,
              nodeId: node.id,
              field: 'timeoutMs',
              severity: 'error',
            });
          }
        }

        if (
          nodeType === 'extract_multiple' ||
          ((nodeType === 'extract_image_url' || nodeType === 'extract_attribute') &&
            Boolean((extCfg as ExtractImageUrlConfig | ExtractAttributeConfig).multiple))
        ) {
          const maxEl = Number(
            (extCfg as ExtractMultipleConfig | ExtractImageUrlConfig | ExtractAttributeConfig)
              .maxElements
          );
          if (
            (extCfg as ExtractMultipleConfig).maxElements !== undefined &&
            (!Number.isFinite(maxEl) || maxEl < 1 || maxEl > 500)
          ) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Max elements must be between 1 and 500.`,
              nodeId: node.id,
              field: 'maxElements',
              severity: 'error',
            });
          }
        }

        if (nodeType === 'extract_image_url') {
          const imgCfg = extCfg as ExtractImageUrlConfig;
          if (imgCfg.lazyAttribute) {
            checkTemplateField(imgCfg.lazyAttribute, node, 'lazyAttribute', errors);
          }
        }

        if (nodeType === 'extract_attribute') {
          const attrCfg = extCfg as ExtractAttributeConfig;
          if (!attrCfg.attributeName || attrCfg.attributeName.trim() === '') {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Attribute name is required.`,
              nodeId: node.id,
              field: 'attributeName',
              severity: 'error',
            });
          } else {
            checkTemplateField(attrCfg.attributeName, node, 'attributeName', errors);
            if (
              !hasDynamicReferences(attrCfg.attributeName) &&
              !/^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(attrCfg.attributeName.trim())
            ) {
              errors.push({
                code: 'INVALID_NODE_CONFIG',
                message: `Node "${label}": Invalid HTML attribute name "${attrCfg.attributeName}".`,
                nodeId: node.id,
                field: 'attributeName',
                severity: 'error',
              });
            }
          }
        }

        if (nodeType === 'extract_element_info') {
          const infoCfg = extCfg as ExtractElementInfoConfig;
          const attrList = Array.isArray(infoCfg.attributeNames)
            ? infoCfg.attributeNames
            : typeof infoCfg.attributeNames === 'string'
            ? infoCfg.attributeNames
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
            : [];
          for (const attr of attrList) {
            if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(attr)) {
              errors.push({
                code: 'INVALID_NODE_CONFIG',
                message: `Node "${label}": Invalid attribute name "${attr}" in requested attributes list.`,
                nodeId: node.id,
                field: 'attributeNames',
                severity: 'error',
              });
              break;
            }
          }
        }
        break;
      }

      case 'set_variable': {
        const svCfg = config as SetVariableConfig;
        if (!svCfg.variableName || svCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Set Variable'}": Variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(svCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Set Variable'}": Invalid variable name "${svCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }

        if (svCfg.valueSource === 'variable' && (!svCfg.value || !svCfg.value.trim())) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Set Variable'}": Source variable name is required.`,
            nodeId: node.id,
            field: 'value',
            severity: 'error',
          });
        } else if (svCfg.valueSource === 'expression') {
          if (!svCfg.value || !svCfg.value.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Set Variable'}": Expression cannot be empty.`,
              nodeId: node.id,
              field: 'value',
              severity: 'error',
            });
          } else {
            const exprCheck = validateExpressionSyntax(svCfg.value);
            if (!exprCheck.valid) {
              errors.push({
                code: 'INVALID_VARIABLE_REFERENCE',
                message: `Node "${node.data.label || 'Set Variable'}": ${exprCheck.error}`,
                nodeId: node.id,
                field: 'value',
                severity: 'error',
              });
            }
          }
        } else if (svCfg.value !== undefined) {
          checkTemplateField(svCfg.value, node, 'value', errors);
        }
        break;
      }

      case 'condition': {
        const cond = config as ConditionConfig;
        const mode =
          cond.conditionMode ||
          (cond.conditions?.length || cond.groups?.length ? 'group' : 'simple');

        if (mode === 'expression') {
          if (!cond.expression || !cond.expression.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Condition'}": Condition expression cannot be empty.`,
              nodeId: node.id,
              field: 'expression',
              severity: 'error',
            });
          } else {
            const exprCheck = validateExpressionSyntax(cond.expression);
            if (!exprCheck.valid) {
              errors.push({
                code: 'INVALID_CONDITION_CONFIG',
                message: `Node "${node.data.label || 'Condition'}": ${exprCheck.error}`,
                nodeId: node.id,
                field: 'expression',
                severity: 'error',
              });
            }
          }
        } else if (mode === 'group') {
          if (Array.isArray(cond.groups) && cond.groups.length > 0) {
            cond.groups.forEach((grp: ConditionGroup, gIdx: number) => {
              if (!grp.rules || grp.rules.length === 0) {
                errors.push({
                  code: 'INVALID_CONDITION_CONFIG',
                  message: `Node "${node.data.label || 'Condition'}": Group ${gIdx + 1} requires at least one rule.`,
                  nodeId: node.id,
                  severity: 'error',
                });
              } else {
                grp.rules.forEach((r, rIdx) =>
                  validateConditionRule(r, node, errors, warnings, `Group ${gIdx + 1} Rule ${rIdx + 1}: `)
                );
              }
            });
          } else if (Array.isArray(cond.conditions) && cond.conditions.length > 0) {
            cond.conditions.forEach((r, rIdx) =>
              validateConditionRule(r, node, errors, warnings, `Rule ${rIdx + 1}: `)
            );
          } else {
            errors.push({
              code: 'INVALID_CONDITION_CONFIG',
              message: `Node "${node.data.label || 'Condition'}": Add at least one condition rule.`,
              nodeId: node.id,
              severity: 'error',
            });
          }
        } else {
          validateConditionRule(
            {
              id: 'simple',
              leftOperand: cond.variableName,
              operator: cond.operator || 'equals',
              rightOperand: cond.compareValue,
            },
            node,
            errors,
            warnings
          );
        }
        break;
      }

      case 'loop': {
        const loop = config as LoopConfig;
        if (loop.loopType === 'count') {
          if (typeof loop.count === 'string' && hasDynamicReferences(loop.count)) {
            checkTemplateField(loop.count, node, 'count', errors);
          } else {
            const numCount = Number(loop.count);
            if (loop.count === undefined || loop.count === '' || Number.isNaN(numCount) || numCount <= 0) {
              errors.push({
                code: 'OUT_OF_RANGE_VALUE',
                message: `Node "${node.data.label || 'Loop'}": Repeat count must be greater than 0.`,
                nodeId: node.id,
                field: 'count',
                severity: 'error',
              });
            }
          }
        }
        if (loop.loopType === 'elements') {
          if (!loop.elementsSelector || loop.elementsSelector.trim() === '') {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Loop'}": Elements selector is required in elements mode.`,
              nodeId: node.id,
              field: 'elementsSelector',
              severity: 'error',
            });
          } else {
            checkTemplateField(loop.elementsSelector, node, 'elementsSelector', errors);
          }
        }
        if (loop.loopType === 'for_each') {
          if (!loop.arrayVariableName || loop.arrayVariableName.trim() === '') {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Loop'}": Array variable name is required in For Each mode.`,
              nodeId: node.id,
              field: 'arrayVariableName',
              severity: 'error',
            });
          }
        }
        if (loop.loopType === 'while') {
          const hasRules = Array.isArray(loop.whileRules) && loop.whileRules.length > 0;
          if (!hasRules && (!loop.whileCondition || !loop.whileCondition.trim())) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Loop'}": While loop requires a condition expression or rule.`,
              nodeId: node.id,
              field: 'whileCondition',
              severity: 'error',
            });
          } else if (loop.whileCondition && loop.whileCondition.trim()) {
            const exprCheck = validateExpressionSyntax(loop.whileCondition);
            if (!exprCheck.valid) {
              errors.push({
                code: 'INVALID_CONDITION_CONFIG',
                message: `Node "${node.data.label || 'Loop'}": ${exprCheck.error}`,
                nodeId: node.id,
                field: 'whileCondition',
                severity: 'error',
              });
            }
          }
        }
        if (loop.itemVariableName && loop.itemVariableName.trim() && !isValidVariableName(loop.itemVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Loop'}": Invalid item variable name "${loop.itemVariableName}".`,
            nodeId: node.id,
            field: 'itemVariableName',
            severity: 'error',
          });
        }
        if (loop.indexVariableName && loop.indexVariableName.trim() && !isValidVariableName(loop.indexVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Loop'}": Invalid index variable name "${loop.indexVariableName}".`,
            nodeId: node.id,
            field: 'indexVariableName',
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

      case 'end': {
        if (typeof config.completionMessage === 'string') {
          checkTemplateField(config.completionMessage, node, 'completionMessage', errors);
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
  const loopOutgoingHandles = new Map<string, Set<string>>();

  for (const edge of edges) {
    if (edge.source === edge.target) {
      errors.push({
        code: 'SELF_CONNECTION',
        message: `Connection "${edge.id}" connects node "${edge.source}" directly to itself.`,
        edgeId: edge.id,
        nodeId: edge.source,
        severity: 'error',
      });
    }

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

    const sourceNode = nodeMap.get(edge.source);
    if (sourceNode?.data?.nodeType === 'condition' && edge.sourceHandle) {
      if (!conditionOutgoingHandles.has(edge.source)) {
        conditionOutgoingHandles.set(edge.source, new Set());
      }
      conditionOutgoingHandles.get(edge.source)!.add(edge.sourceHandle);
    }
    if (sourceNode?.data?.nodeType === 'loop' && edge.sourceHandle) {
      if (!loopOutgoingHandles.has(edge.source)) {
        loopOutgoingHandles.set(edge.source, new Set());
      }
      loopOutgoingHandles.get(edge.source)!.add(edge.sourceHandle);
    }
  }

  // Loop body scope computation & Break/Continue/Nesting validation
  const loopNodes = nodes.filter((n) => n.data?.nodeType === 'loop');
  const loopBodiesMap = new Map<string, Set<string>>();
  for (const loopNode of loopNodes) {
    loopBodiesMap.set(loopNode.id, computeLoopBodyNodeIds(loopNode.id, edges));
  }

  for (const node of nodes) {
    const type = node.data?.nodeType;

    if (type === 'condition') {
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

    if (type === 'loop') {
      const handles = loopOutgoingHandles.get(node.id) ?? new Set();
      if (!handles.has('body') || !handles.has('complete')) {
        warnings.push({
          code: 'UNCONNECTED_LOOP_BRANCH',
          message: `Loop node "${node.data.label || node.id}" should connect both Body and Complete outputs.`,
          nodeId: node.id,
          severity: 'warning',
        });
      }

      // Check loop nesting depth
      let containingLoops = 0;
      for (const [otherLoopId, bodySet] of loopBodiesMap.entries()) {
        if (otherLoopId !== node.id && bodySet.has(node.id)) {
          containingLoops++;
        }
      }
      if (containingLoops + 1 > DEFAULT_EXECUTION_LIMITS.maxLoopDepth) {
        errors.push({
          code: 'UNSUPPORTED_NESTED_LOOP',
          message: `Loop "${node.data.label || node.id}" exceeds maximum allowed nesting depth (${DEFAULT_EXECUTION_LIMITS.maxLoopDepth}).`,
          nodeId: node.id,
          severity: 'error',
        });
      }
    }

    if (type === 'break' || type === 'continue') {
      let insideLoop = false;
      for (const bodySet of loopBodiesMap.values()) {
        if (bodySet.has(node.id)) {
          insideLoop = true;
          break;
        }
      }
      if (!insideLoop) {
        errors.push({
          code: type === 'break' ? 'BREAK_OUTSIDE_LOOP' : 'CONTINUE_OUTSIDE_LOOP',
          message: `"${node.data.label || type}" block must be placed inside a Loop body.`,
          nodeId: node.id,
          severity: 'error',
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
