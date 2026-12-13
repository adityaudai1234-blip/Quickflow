import {
  ClickElementConfig,
  ConditionConfig,
  ConditionGroup,
  ConditionRule,
  ExtractAttributeConfig,
  ExtractElementInfoConfig,
  ExtractHtmlTableConfig,
  ExtractTableRowsConfig,
  ExtractTableColumnsConfig,
  ExtractJsonLdConfig,
  ExtractMicrodataConfig,
  ExtractOpenGraphConfig,
  ExtractMetaTagsConfig,
  ExtractRepeatingRecordsConfig,
  BuildStructuredObjectConfig,
  PaginationLoopConfig,
  ClickNextPageConfig,
  NavigateNextPageConfig,
  WaitForPageChangeConfig,
  DetectPaginationConfig,
  ExtractAcrossPagesConfig,
  CombineExtractedResultsConfig,
  RemoveDuplicateRecordsConfig,
  CleanTextConfig,
  RemoveEmptyValuesConfig,
  RemoveEmptyRecordsConfig,
  NormalizeDataConfig,
  FilterRecordsConfig,
  SortRecordsConfig,
  SelectFieldsConfig,
  RenameFieldsConfig,
  MergeObjectsConfig,
  SplitDataConfig,
  GroupRecordsConfig,
  AggregateDataConfig,
  FormatNumbersConfig,
  FormatDatesConfig,
  ReplaceTextConfig,
  ExtractTextPatternsConfig,
  ConvertDataTypesConfig,
  MapColumnsConfig,
  GenerateCsvConfig,
  GenerateJsonConfig,
  GenerateTextFileConfig,
  DownloadFileConfig,
  DownloadGeneratedFileConfig,
  DownloadMultipleFilesConfig,
  WaitForDownloadConfig,
  CancelDownloadConfig,
  GetDownloadInfoConfig,
  ListRecentDownloadsConfig,
  DeleteDownloadHistoryConfig,
  DownloadEventTriggerConfig,
  SelectFileConfig,
  ReadTextFileConfig,
  ReadCsvFileConfig,
  ReadJsonFileConfig,
  ParseCsvContentConfig,
  ParseJsonContentConfig,
  GetFileMetadataConfig,
  ValidateFileConfig,
  ReadDownloadedFileConfig,
  RenameDownloadConfig,
  GenerateFilenameConfig,
  ResolveFilenameConflictConfig,
  OrganizeDownloadRecordsConfig,
  SearchDownloadsConfig,
  DeleteDownloadHistoryEntryConfig,
  RemoveDownloadedFileConfig,
  CleanDownloadHistoryConfig,
  GetDownloadStatisticsConfig,
  BatchManageDownloadsConfig,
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
import {
  validateFieldPathSyntax,
  validateSafeFilename,
  validateSafeRegex,
} from '../transformation/SafePathAndRegex';
import {
  buildSafeDownloadRelativePath,
  validateDownloadUrl,
  validateSubfolderPath,
} from '../../services/downloads/DownloadValidator';
import { validateFilenameTemplate } from '../../file-operations/management';

const DOWNLOAD_EVENT_NODE_TYPES = new Set([
  'on_download_started',
  'on_download_completed',
  'on_download_failed',
]);

export function isEntryTriggerNode(
  node: WorkflowNode,
  edges: WorkflowEdge[]
): boolean {
  const nodeType = node.data?.nodeType;
  if (nodeType === 'trigger') return true;
  if (nodeType && DOWNLOAD_EVENT_NODE_TYPES.has(nodeType)) {
    return !edges.some((e) => e.target === node.id);
  }
  return false;
}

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

    if (isEntryTriggerNode(node, edges)) triggerCount++;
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

      case 'extract_html_table':
      case 'extract_table_rows':
      case 'extract_table_columns': {
        const tblCfg = config as
          | ExtractHtmlTableConfig
          | ExtractTableRowsConfig
          | ExtractTableColumnsConfig;
        const label = node.data.label || nodeType;

        if (!tblCfg.selector || tblCfg.selector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Table selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        } else {
          checkTemplateField(tblCfg.selector, node, 'selector', errors);
        }

        if (!tblCfg.variableName || tblCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(tblCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid variable name "${tblCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }

        if (tblCfg.maxRows !== undefined) {
          const maxRows = Number(tblCfg.maxRows);
          if (!Number.isFinite(maxRows) || maxRows < 1 || maxRows > 500) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Max rows must be between 1 and 500.`,
              nodeId: node.id,
              field: 'maxRows',
              severity: 'error',
            });
          }
        }

        if (tblCfg.headerRowIndex !== undefined) {
          const headerIdx = Number(tblCfg.headerRowIndex);
          if (!Number.isFinite(headerIdx) || headerIdx < 0 || headerIdx > 50) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Header row index must be between 0 and 50.`,
              nodeId: node.id,
              field: 'headerRowIndex',
              severity: 'error',
            });
          }
        }

        if (nodeType === 'extract_table_rows') {
          const rowsCfg = tblCfg as ExtractTableRowsConfig;
          if (rowsCfg.startRow !== undefined) {
            const startRow = Number(rowsCfg.startRow);
            if (!Number.isFinite(startRow) || startRow < 0 || startRow > 500) {
              errors.push({
                code: 'OUT_OF_RANGE_VALUE',
                message: `Node "${label}": Start row index must be between 0 and 500.`,
                nodeId: node.id,
                field: 'startRow',
                severity: 'error',
              });
            }
          }
        }

        if (tblCfg.timeoutMs !== undefined) {
          const timeoutVal = Number(tblCfg.timeoutMs);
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
        break;
      }

      case 'extract_json_ld': {
        const jldCfg = config as ExtractJsonLdConfig;
        const label = node.data.label || 'Extract JSON-LD';
        if (!jldCfg.variableName || jldCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(jldCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid variable name "${jldCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (jldCfg.index !== undefined) {
          const idx = Number(jldCfg.index);
          if (!Number.isFinite(idx) || idx < 0 || idx > 100) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": JSON-LD block index must be between 0 and 100.`,
              nodeId: node.id,
              field: 'index',
              severity: 'error',
            });
          }
        }
        if (jldCfg.jsonPath && jldCfg.jsonPath.trim()) {
          checkTemplateField(jldCfg.jsonPath, node, 'jsonPath', errors);
          const trimmedPath = jldCfg.jsonPath.trim();
          if (
            !hasDynamicReferences(trimmedPath) &&
            !/^[A-Za-z0-9_@$.[\]-]+$/.test(trimmedPath)
          ) {
            errors.push({
              code: 'INVALID_NODE_CONFIG',
              message: `Node "${label}": Invalid JSON-LD path expression "${trimmedPath}". Use dot/bracket paths like offers.price or offers[0].price.`,
              nodeId: node.id,
              field: 'jsonPath',
              severity: 'error',
            });
          }
        }
        break;
      }

      case 'extract_microdata': {
        const mdCfg = config as ExtractMicrodataConfig;
        const label = node.data.label || 'Extract Microdata';
        if (!mdCfg.variableName || mdCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(mdCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid variable name "${mdCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (mdCfg.rootSelector) {
          checkTemplateField(mdCfg.rootSelector, node, 'rootSelector', errors);
        }
        if (mdCfg.maxItems !== undefined) {
          const maxItems = Number(mdCfg.maxItems);
          if (!Number.isFinite(maxItems) || maxItems < 1 || maxItems > 500) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Max items must be between 1 and 500.`,
              nodeId: node.id,
              field: 'maxItems',
              severity: 'error',
            });
          }
        }
        break;
      }

      case 'extract_open_graph':
      case 'extract_meta_tags': {
        const metaCfg = config as ExtractOpenGraphConfig | ExtractMetaTagsConfig;
        const label = node.data.label || nodeType;
        if (!metaCfg.variableName || metaCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(metaCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid variable name "${metaCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'extract_repeating_records': {
        const rrCfg = config as ExtractRepeatingRecordsConfig;
        const label = node.data.label || 'Extract Repeating Records';
        if (!rrCfg.containerSelector || rrCfg.containerSelector.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Parent container selector is required.`,
            nodeId: node.id,
            field: 'containerSelector',
            severity: 'error',
          });
        } else {
          checkTemplateField(rrCfg.containerSelector, node, 'containerSelector', errors);
        }

        if (!rrCfg.variableName || rrCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(rrCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid variable name "${rrCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }

        if (!Array.isArray(rrCfg.fields) || rrCfg.fields.length === 0) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": At least one field mapping is required.`,
            nodeId: node.id,
            field: 'fields',
            severity: 'error',
          });
        } else {
          const seenFieldNames = new Set<string>();
          for (const [fIdx, field] of rrCfg.fields.entries()) {
            const fname = (field.fieldName || '').trim();
            if (!fname) {
              errors.push({
                code: 'MISSING_REQUIRED_FIELD',
                message: `Node "${label}": Field #${fIdx + 1} is missing a field name.`,
                nodeId: node.id,
                field: 'fields',
                severity: 'error',
              });
            } else if (/^(__proto__|constructor|prototype)$/.test(fname)) {
              errors.push({
                code: 'INVALID_NODE_CONFIG',
                message: `Node "${label}": Reserved key "${fname}" is not allowed as a field name.`,
                nodeId: node.id,
                field: 'fields',
                severity: 'error',
              });
            } else if (seenFieldNames.has(fname)) {
              errors.push({
                code: 'INVALID_NODE_CONFIG',
                message: `Node "${label}": Duplicate field name "${fname}".`,
                nodeId: node.id,
                field: 'fields',
                severity: 'error',
              });
            } else {
              seenFieldNames.add(fname);
            }

            if (field.extractionType === 'attribute' && !(field.attributeName || '').trim()) {
              errors.push({
                code: 'MISSING_REQUIRED_FIELD',
                message: `Node "${label}": Field "${fname || fIdx + 1}" requires an attribute name.`,
                nodeId: node.id,
                field: 'fields',
                severity: 'error',
              });
            }
          }
        }

        if (rrCfg.maxRecords !== undefined) {
          const maxRecs = Number(rrCfg.maxRecords);
          if (!Number.isFinite(maxRecs) || maxRecs < 1 || maxRecs > 500) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Max records must be between 1 and 500.`,
              nodeId: node.id,
              field: 'maxRecords',
              severity: 'error',
            });
          }
        }

        if (rrCfg.timeoutMs !== undefined) {
          const timeoutVal = Number(rrCfg.timeoutMs);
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
        break;
      }

      case 'build_structured_object': {
        const objCfg = config as BuildStructuredObjectConfig;
        const label = node.data.label || 'Build Structured Object';
        if (!objCfg.variableName || objCfg.variableName.trim() === '') {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        } else if (!isValidVariableName(objCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid variable name "${objCfg.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }

        if (objCfg.sourceMode === 'json_template') {
          if (!objCfg.jsonTemplate || !objCfg.jsonTemplate.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": JSON template cannot be empty in template mode.`,
              nodeId: node.id,
              field: 'jsonTemplate',
              severity: 'error',
            });
          } else {
            checkTemplateField(objCfg.jsonTemplate, node, 'jsonTemplate', errors);
            try {
              JSON.parse(objCfg.jsonTemplate);
            } catch {
              errors.push({
                code: 'INVALID_NODE_CONFIG',
                message: `Node "${label}": JSON template must be valid JSON syntax (wrap {{var}} tokens in quotes).`,
                nodeId: node.id,
                field: 'jsonTemplate',
                severity: 'error',
              });
            }
          }
        } else {
          if (!Array.isArray(objCfg.fields) || objCfg.fields.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Add at least one field mapping to build a structured object.`,
              nodeId: node.id,
              field: 'fields',
              severity: 'error',
            });
          } else {
            for (const [idx, field] of objCfg.fields.entries()) {
              const key = (field.key || '').trim();
              if (!key) {
                errors.push({
                  code: 'MISSING_REQUIRED_FIELD',
                  message: `Node "${label}": Field #${idx + 1} requires a property key path.`,
                  nodeId: node.id,
                  field: 'fields',
                  severity: 'error',
                });
              } else if (
                key.split('.').some((seg) => /^(__proto__|constructor|prototype)$/.test(seg.trim()))
              ) {
                errors.push({
                  code: 'INVALID_NODE_CONFIG',
                  message: `Node "${label}": Reserved property segment in "${key}" is not allowed.`,
                  nodeId: node.id,
                  field: 'fields',
                  severity: 'error',
                });
              }
              if (field.valueTemplate !== undefined) {
                checkTemplateField(field.valueTemplate, node, 'fields', errors);
              }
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

      case 'pagination_loop': {
        const pl = config as PaginationLoopConfig;
        if (pl.maxPages !== undefined && (pl.maxPages < 1 || pl.maxPages > 1000)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Pagination Loop'}": Max pages must be between 1 and 1000.`,
            nodeId: node.id,
            field: 'maxPages',
            severity: 'error',
          });
        }
        if (pl.delayBetweenPagesMs !== undefined && pl.delayBetweenPagesMs < 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Pagination Loop'}": Delay between pages cannot be negative.`,
            nodeId: node.id,
            field: 'delayBetweenPagesMs',
            severity: 'error',
          });
        }
        if (pl.maxDurationMs !== undefined && pl.maxDurationMs < 1000) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Pagination Loop'}": Max duration must be at least 1000 ms.`,
            nodeId: node.id,
            field: 'maxDurationMs',
            severity: 'error',
          });
        }
        if (pl.paginationMethod === 'next_button') {
          if (!pl.nextButtonSelector || !pl.nextButtonSelector.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Pagination Loop'}": Next button selector is required.`,
              nodeId: node.id,
              field: 'nextButtonSelector',
              severity: 'error',
            });
          } else {
            checkTemplateField(pl.nextButtonSelector, node, 'nextButtonSelector', errors);
          }
        }
        if (pl.paginationMethod === 'url_pattern') {
          if (!pl.urlPattern || !pl.urlPattern.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Pagination Loop'}": URL pattern is required.`,
              nodeId: node.id,
              field: 'urlPattern',
              severity: 'error',
            });
          } else {
            checkTemplateField(pl.urlPattern, node, 'urlPattern', errors);
            if (/^(javascript|data|vbscript|file):/i.test(pl.urlPattern.trim())) {
              errors.push({
                code: 'INVALID_URL_FORMAT',
                message: `Node "${node.data.label || 'Pagination Loop'}": Unsafe URL scheme in URL pattern is not allowed.`,
                nodeId: node.id,
                field: 'urlPattern',
                severity: 'error',
              });
            }
          }
        }
        if (pl.pageVariableName && !isValidVariableName(pl.pageVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Pagination Loop'}": Invalid page variable name "${pl.pageVariableName}".`,
            nodeId: node.id,
            field: 'pageVariableName',
            severity: 'error',
          });
        }
        if (pl.indexVariableName && !isValidVariableName(pl.indexVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Pagination Loop'}": Invalid index variable name "${pl.indexVariableName}".`,
            nodeId: node.id,
            field: 'indexVariableName',
            severity: 'error',
          });
        }
        if (pl.outputVariableName && !isValidVariableName(pl.outputVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Pagination Loop'}": Invalid output variable name "${pl.outputVariableName}".`,
            nodeId: node.id,
            field: 'outputVariableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'click_next_page': {
        const cn = config as ClickNextPageConfig;
        if (!cn.selector || !cn.selector.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Click Next Page'}": Next button selector is required.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        } else {
          checkTemplateField(cn.selector, node, 'selector', errors);
        }
        if (cn.timeoutMs !== undefined && cn.timeoutMs <= 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Click Next Page'}": Timeout must be greater than 0 ms.`,
            nodeId: node.id,
            field: 'timeoutMs',
            severity: 'error',
          });
        }
        if (cn.waitBeforeClickMs !== undefined && cn.waitBeforeClickMs < 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Click Next Page'}": Wait before click cannot be negative.`,
            nodeId: node.id,
            field: 'waitBeforeClickMs',
            severity: 'error',
          });
        }
        if (cn.variableName && cn.variableName.trim() && !isValidVariableName(cn.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Click Next Page'}": Invalid variable name "${cn.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'navigate_next_page': {
        const np = config as NavigateNextPageConfig;
        if (np.sourceMode === 'selector_href' && (!np.selector || !np.selector.trim())) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Navigate Next Page'}": Next link selector is required in Selector Href mode.`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        }
        if (np.sourceMode === 'url_pattern') {
          if (!np.urlPattern || !np.urlPattern.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Navigate Next Page'}": URL pattern is required.`,
              nodeId: node.id,
              field: 'urlPattern',
              severity: 'error',
            });
          } else {
            checkTemplateField(np.urlPattern, node, 'urlPattern', errors);
            if (/^(javascript|data|vbscript|file):/i.test(np.urlPattern.trim())) {
              errors.push({
                code: 'INVALID_URL_FORMAT',
                message: `Node "${node.data.label || 'Navigate Next Page'}": Unsafe URL scheme is not allowed.`,
                nodeId: node.id,
                field: 'urlPattern',
                severity: 'error',
              });
            }
          }
        }
        if (np.timeoutMs !== undefined && np.timeoutMs <= 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Navigate Next Page'}": Timeout must be greater than 0 ms.`,
            nodeId: node.id,
            field: 'timeoutMs',
            severity: 'error',
          });
        }
        if (np.variableName && np.variableName.trim() && !isValidVariableName(np.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Navigate Next Page'}": Invalid variable name "${np.variableName}".`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'wait_for_page_change': {
        const wp = config as WaitForPageChangeConfig;
        const selectorRequiredConditions = new Set([
          'element_appeared',
          'element_disappeared',
          'element_text_changed',
          'selector_available',
        ]);
        if (selectorRequiredConditions.has(wp.condition) && (!wp.selector || !wp.selector.trim())) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Wait for Page Change'}": Selector is required for "${wp.condition}".`,
            nodeId: node.id,
            field: 'selector',
            severity: 'error',
          });
        } else if (wp.selector) {
          checkTemplateField(wp.selector, node, 'selector', errors);
        }
        if (wp.timeoutMs !== undefined && wp.timeoutMs <= 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Wait for Page Change'}": Timeout must be greater than 0 ms.`,
            nodeId: node.id,
            field: 'timeoutMs',
            severity: 'error',
          });
        }
        if (wp.pollIntervalMs !== undefined && wp.pollIntervalMs < 25) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Wait for Page Change'}": Poll interval must be at least 25 ms.`,
            nodeId: node.id,
            field: 'pollIntervalMs',
            severity: 'error',
          });
        }
        break;
      }

      case 'detect_pagination': {
        const dp = config as DetectPaginationConfig;
        if (!dp.variableName || !isValidVariableName(dp.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Detect Pagination'}": Valid variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (dp.nextSelectorHint) {
          checkTemplateField(dp.nextSelectorHint, node, 'nextSelectorHint', errors);
        }
        break;
      }

      case 'extract_across_pages': {
        const ep = config as ExtractAcrossPagesConfig;
        if (!ep.variableName || !isValidVariableName(ep.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Extract Across Pages'}": Valid output variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (
          ep.pageResultsVariableName &&
          ep.pageResultsVariableName.trim() &&
          !isValidVariableName(ep.pageResultsVariableName)
        ) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Extract Across Pages'}": Invalid page results variable name "${ep.pageResultsVariableName}".`,
            nodeId: node.id,
            field: 'pageResultsVariableName',
            severity: 'error',
          });
        }
        if (
          ep.extractionTarget !== 'json_ld' &&
          ep.extractionTarget !== 'microdata' &&
          (!ep.containerSelector || !ep.containerSelector.trim())
        ) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Extract Across Pages'}": Target selector is required.`,
            nodeId: node.id,
            field: 'containerSelector',
            severity: 'error',
          });
        } else if (ep.containerSelector) {
          checkTemplateField(ep.containerSelector, node, 'containerSelector', errors);
        }
        if (ep.extractionTarget === 'repeating_records') {
          if (!Array.isArray(ep.fields) || ep.fields.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Extract Across Pages'}": Define at least one record field for repeating record extraction.`,
              nodeId: node.id,
              field: 'fields',
              severity: 'error',
            });
          }
        }
        if (ep.paginationMethod === 'next_button' && (!ep.nextButtonSelector || !ep.nextButtonSelector.trim())) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Extract Across Pages'}": Next button selector is required.`,
            nodeId: node.id,
            field: 'nextButtonSelector',
            severity: 'error',
          });
        }
        if (ep.paginationMethod === 'url_pattern') {
          if (!ep.urlPattern || !ep.urlPattern.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Extract Across Pages'}": URL pattern is required.`,
              nodeId: node.id,
              field: 'urlPattern',
              severity: 'error',
            });
          } else if (/^(javascript|data|vbscript|file):/i.test(ep.urlPattern.trim())) {
            errors.push({
              code: 'INVALID_URL_FORMAT',
              message: `Node "${node.data.label || 'Extract Across Pages'}": Unsafe URL scheme in URL pattern is not allowed.`,
              nodeId: node.id,
              field: 'urlPattern',
              severity: 'error',
            });
          }
        }
        if (ep.maxPages !== undefined && (ep.maxPages < 1 || ep.maxPages > 1000)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Extract Across Pages'}": Max pages must be between 1 and 1000.`,
            nodeId: node.id,
            field: 'maxPages',
            severity: 'error',
          });
        }
        if (ep.maxRecords !== undefined && (ep.maxRecords < 1 || ep.maxRecords > 10000)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${node.data.label || 'Extract Across Pages'}": Max records must be between 1 and 10000.`,
            nodeId: node.id,
            field: 'maxRecords',
            severity: 'error',
          });
        }
        break;
      }

      case 'combine_extracted_results': {
        const cr = config as CombineExtractedResultsConfig;
        const srcList = Array.isArray(cr.sourceVariables)
          ? cr.sourceVariables.filter((s) => typeof s === 'string' && s.trim())
          : typeof cr.sourceVariables === 'string'
          ? cr.sourceVariables
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];
        if (srcList.length === 0) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Combine Extracted Results'}": Specify at least one source variable.`,
            nodeId: node.id,
            field: 'sourceVariables',
            severity: 'error',
          });
        }
        if (cr.combineMode === 'merge_objects_by_key' && (!cr.mergeKey || !cr.mergeKey.trim())) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Combine Extracted Results'}": Merge key is required when combining objects by key.`,
            nodeId: node.id,
            field: 'mergeKey',
            severity: 'error',
          });
        }
        if (!cr.variableName || !isValidVariableName(cr.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Combine Extracted Results'}": Valid target variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'remove_duplicate_records': {
        const rd = config as RemoveDuplicateRecordsConfig;
        if (!rd.sourceVariable || !rd.sourceVariable.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${node.data.label || 'Remove Duplicate Records'}": Source variable name is required.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (rd.strategy === 'selected_fields' || rd.strategy === 'composite_key') {
          const fieldsList = Array.isArray(rd.keyFields)
            ? rd.keyFields.filter((f) => typeof f === 'string' && f.trim())
            : typeof rd.keyFields === 'string'
            ? rd.keyFields
                .split(',')
                .map((f) => f.trim())
                .filter(Boolean)
            : [];
          if (fieldsList.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${node.data.label || 'Remove Duplicate Records'}": Provide at least one field name for ${rd.strategy} deduplication.`,
              nodeId: node.id,
              field: 'keyFields',
              severity: 'error',
            });
          }
        }
        if (!rd.variableName || !isValidVariableName(rd.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${node.data.label || 'Remove Duplicate Records'}": Valid target variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'clean_text':
      case 'remove_empty_values':
      case 'remove_empty_records':
      case 'normalize_data':
      case 'filter_records':
      case 'sort_records':
      case 'select_fields':
      case 'rename_fields':
      case 'merge_objects':
      case 'split_data':
      case 'group_records':
      case 'aggregate_data':
      case 'format_numbers':
      case 'format_dates':
      case 'replace_text':
      case 'extract_text_patterns':
      case 'convert_data_types':
      case 'map_columns':
      case 'generate_csv':
      case 'generate_json':
      case 'generate_text_file': {
        const label = node.data.label || nodeType;
        const tCfg = config as Record<string, any>;

        // Target output variable validation (applies to all 21 nodes)
        if (!tCfg.variableName || !isValidVariableName(tCfg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Valid target variable name is required.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }

        // Source variable validation (required unless merge_objects or static/template generate_text_file)
        if (nodeType === 'merge_objects') {
          const mCfg = config as MergeObjectsConfig;
          const srcs = Array.isArray(mCfg.sourceVariables)
            ? mCfg.sourceVariables.filter((s) => typeof s === 'string' && s.trim())
            : typeof mCfg.sourceVariables === 'string'
            ? mCfg.sourceVariables.split(',').map((s) => s.trim()).filter(Boolean)
            : [];
          if (srcs.length < 2) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Provide at least two source variables to merge.`,
              nodeId: node.id,
              field: 'sourceVariables',
              severity: 'error',
            });
          }
          if (mCfg.mergeMode === 'records_by_key' && (!mCfg.matchKey || !mCfg.matchKey.trim())) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Match key field is required when merging records by key.`,
              nodeId: node.id,
              field: 'matchKey',
              severity: 'error',
            });
          }
        } else if (nodeType === 'generate_text_file') {
          const gtCfg = config as GenerateTextFileConfig;
          if (
            (gtCfg.contentMode === 'variable' || gtCfg.contentMode === 'records') &&
            (!gtCfg.sourceVariable || !gtCfg.sourceVariable.trim())
          ) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Source variable is required in ${gtCfg.contentMode} mode.`,
              nodeId: node.id,
              field: 'sourceVariable',
              severity: 'error',
            });
          }
          if (gtCfg.contentMode === 'template' && gtCfg.templateContent) {
            checkTemplateField(gtCfg.templateContent, node, 'templateContent', errors);
          }
          if (gtCfg.headerText) checkTemplateField(gtCfg.headerText, node, 'headerText', errors);
          if (gtCfg.footerText) checkTemplateField(gtCfg.footerText, node, 'footerText', errors);
        } else if (!tCfg.sourceVariable || !String(tCfg.sourceVariable).trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Source variable is required.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }

        // Regex checks
        if (nodeType === 'clean_text') {
          const cCfg = config as CleanTextConfig;
          if (cCfg.stripMode === 'regex') {
            if (!cCfg.stripPattern) {
              errors.push({
                code: 'MISSING_REQUIRED_FIELD',
                message: `Node "${label}": Regex strip pattern is required.`,
                nodeId: node.id,
                field: 'stripPattern',
                severity: 'error',
              });
            } else {
              const rx = validateSafeRegex(cCfg.stripPattern, 'g');
              if (!rx.valid) {
                errors.push({
                  code: 'INVALID_REGEX',
                  message: `Node "${label}": ${rx.error}`,
                  nodeId: node.id,
                  field: 'stripPattern',
                  severity: 'error',
                });
              }
            }
          }
        }

        if (nodeType === 'filter_records') {
          const fCfg = config as FilterRecordsConfig;
          const allRules = [
            ...(Array.isArray(fCfg.rules) ? fCfg.rules : []),
            ...(Array.isArray(fCfg.groups) ? fCfg.groups.flatMap((g) => g.rules || []) : []),
          ];
          if (allRules.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Add at least one filter rule.`,
              nodeId: node.id,
              field: 'rules',
              severity: 'error',
            });
          }
          for (const [idx, r] of allRules.entries()) {
            if (!r.field || !r.field.trim()) {
              errors.push({
                code: 'MISSING_REQUIRED_FIELD',
                message: `Node "${label}": Filter rule #${idx + 1} requires a field path.`,
                nodeId: node.id,
                field: 'rules',
                severity: 'error',
              });
            } else {
              const pathCheck = validateFieldPathSyntax(r.field);
              if (!pathCheck.valid) {
                errors.push({
                  code: 'INVALID_FIELD_MAPPING',
                  message: `Node "${label}": ${pathCheck.error}`,
                  nodeId: node.id,
                  field: 'rules',
                  severity: 'error',
                });
              }
            }
            if (r.operator === 'matches_regex') {
              const rx = validateSafeRegex(String(r.value || ''), r.caseSensitive ? '' : 'i');
              if (!rx.valid) {
                errors.push({
                  code: 'INVALID_REGEX',
                  message: `Node "${label}": Filter rule #${idx + 1} regex invalid — ${rx.error}`,
                  nodeId: node.id,
                  field: 'rules',
                  severity: 'error',
                });
              }
            }
          }
        }

        if (nodeType === 'sort_records') {
          const sCfg = config as SortRecordsConfig;
          if (!Array.isArray(sCfg.sortRules) || sCfg.sortRules.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Add at least one sort field rule.`,
              nodeId: node.id,
              field: 'sortRules',
              severity: 'error',
            });
          } else {
            sCfg.sortRules.forEach((rule, idx) => {
              if (!rule.field || !rule.field.trim()) {
                errors.push({
                  code: 'MISSING_REQUIRED_FIELD',
                  message: `Node "${label}": Sort rule #${idx + 1} requires a field path.`,
                  nodeId: node.id,
                  field: 'sortRules',
                  severity: 'error',
                });
              } else {
                const pathCheck = validateFieldPathSyntax(rule.field);
                if (!pathCheck.valid) {
                  errors.push({
                    code: 'INVALID_FIELD_MAPPING',
                    message: `Node "${label}": ${pathCheck.error}`,
                    nodeId: node.id,
                    field: 'sortRules',
                    severity: 'error',
                  });
                }
              }
            });
          }
        }

        if (nodeType === 'select_fields') {
          const sfCfg = config as SelectFieldsConfig;
          if (!Array.isArray(sfCfg.fields) || sfCfg.fields.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Select at least one field.`,
              nodeId: node.id,
              field: 'fields',
              severity: 'error',
            });
          } else {
            const outSeen = new Set<string>();
            for (const f of sfCfg.fields) {
              if (!f.sourceField || !f.sourceField.trim()) {
                errors.push({
                  code: 'MISSING_REQUIRED_FIELD',
                  message: `Node "${label}": Source field path is required.`,
                  nodeId: node.id,
                  field: 'fields',
                  severity: 'error',
                });
                continue;
              }
              const pathCheck = validateFieldPathSyntax(f.sourceField);
              if (!pathCheck.valid) {
                errors.push({
                  code: 'INVALID_FIELD_MAPPING',
                  message: `Node "${label}": ${pathCheck.error}`,
                  nodeId: node.id,
                  field: 'fields',
                  severity: 'error',
                });
              }
              const outKey = (f.alias?.trim() || (sfCfg.preserveNestedStructure ? f.sourceField.trim() : f.sourceField.trim().split('.').pop() || f.sourceField.trim()));
              if (outSeen.has(outKey)) {
                errors.push({
                  code: 'DUPLICATE_OUTPUT_FIELD',
                  message: `Node "${label}": Duplicate selected output field "${outKey}".`,
                  nodeId: node.id,
                  field: 'fields',
                  severity: 'error',
                });
              }
              outSeen.add(outKey);
            }
          }
        }

        if (nodeType === 'rename_fields') {
          const rfCfg = config as RenameFieldsConfig;
          if (!Array.isArray(rfCfg.mappings) || rfCfg.mappings.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Add at least one field rename mapping.`,
              nodeId: node.id,
              field: 'mappings',
              severity: 'error',
            });
          } else {
            const seenTargets = new Set<string>();
            for (const m of rfCfg.mappings) {
              if (!m.from?.trim() || !m.to?.trim()) {
                errors.push({
                  code: 'MISSING_REQUIRED_FIELD',
                  message: `Node "${label}": Both source and target field paths are required.`,
                  nodeId: node.id,
                  field: 'mappings',
                  severity: 'error',
                });
                continue;
              }
              const p1 = validateFieldPathSyntax(m.from);
              const p2 = validateFieldPathSyntax(m.to);
              if (!p1.valid || !p2.valid) {
                errors.push({
                  code: 'INVALID_FIELD_MAPPING',
                  message: `Node "${label}": ${p1.error || p2.error}`,
                  nodeId: node.id,
                  field: 'mappings',
                  severity: 'error',
                });
              }
              const toNorm = m.to.trim();
              if (seenTargets.has(toNorm)) {
                errors.push({
                  code: 'DUPLICATE_OUTPUT_FIELD',
                  message: `Node "${label}": Duplicate target field name "${toNorm}".`,
                  nodeId: node.id,
                  field: 'mappings',
                  severity: 'error',
                });
              }
              seenTargets.add(toNorm);
            }
          }
        }

        if (nodeType === 'split_data') {
          const sdCfg = config as SplitDataConfig;
          if (sdCfg.splitMode === 'fixed_size' && (!sdCfg.chunkSize || sdCfg.chunkSize < 1)) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Chunk size must be at least 1.`,
              nodeId: node.id,
              field: 'chunkSize',
              severity: 'error',
            });
          } else if (sdCfg.splitMode === 'group_count' && (!sdCfg.groupCount || sdCfg.groupCount < 1)) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Group count must be at least 1.`,
              nodeId: node.id,
              field: 'groupCount',
              severity: 'error',
            });
          } else if (sdCfg.splitMode === 'by_field' && (!sdCfg.splitField || !sdCfg.splitField.trim())) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Split field is required in by-field mode.`,
              nodeId: node.id,
              field: 'splitField',
              severity: 'error',
            });
          }
        }

        if (nodeType === 'group_records') {
          const grCfg = config as GroupRecordsConfig;
          const fields = Array.isArray(grCfg.groupByFields)
            ? grCfg.groupByFields.filter((s) => typeof s === 'string' && s.trim())
            : typeof grCfg.groupByFields === 'string'
            ? grCfg.groupByFields.split(',').map((s) => s.trim()).filter(Boolean)
            : [];
          if (fields.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": At least one grouping field is required.`,
              nodeId: node.id,
              field: 'groupByFields',
              severity: 'error',
            });
          }
        }

        if (nodeType === 'aggregate_data') {
          const agCfg = config as AggregateDataConfig;
          if (!Array.isArray(agCfg.metrics) || agCfg.metrics.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Add at least one aggregation metric.`,
              nodeId: node.id,
              field: 'metrics',
              severity: 'error',
            });
          } else {
            const seenOut = new Set<string>();
            for (const m of agCfg.metrics) {
              if (!m.outputField || !m.outputField.trim()) {
                errors.push({
                  code: 'MISSING_REQUIRED_FIELD',
                  message: `Node "${label}": Output property name is required for every metric.`,
                  nodeId: node.id,
                  field: 'metrics',
                  severity: 'error',
                });
              } else if (seenOut.has(m.outputField.trim())) {
                errors.push({
                  code: 'DUPLICATE_OUTPUT_FIELD',
                  message: `Node "${label}": Duplicate aggregation output property "${m.outputField}".`,
                  nodeId: node.id,
                  field: 'metrics',
                  severity: 'error',
                });
              } else {
                seenOut.add(m.outputField.trim());
              }
              if (m.operation !== 'count' && (!m.field || !m.field.trim())) {
                errors.push({
                  code: 'MISSING_REQUIRED_FIELD',
                  message: `Node "${label}": Metric "${m.operation}" requires a source field.`,
                  nodeId: node.id,
                  field: 'metrics',
                  severity: 'error',
                });
              }
            }
          }
        }

        if (nodeType === 'format_numbers') {
          const fnCfg = config as FormatNumbersConfig;
          if (fnCfg.decimals !== undefined && (fnCfg.decimals < 0 || fnCfg.decimals > 10)) {
            errors.push({
              code: 'OUT_OF_RANGE_VALUE',
              message: `Node "${label}": Decimal places must be between 0 and 10.`,
              nodeId: node.id,
              field: 'decimals',
              severity: 'error',
            });
          }
          if (fnCfg.style === 'currency' && (!fnCfg.currencyCode || !/^[A-Za-z]{3}$/.test(fnCfg.currencyCode.trim()))) {
            errors.push({
              code: 'INVALID_NODE_CONFIG',
              message: `Node "${label}": Valid 3-letter ISO currency code (e.g. USD, EUR) is required.`,
              nodeId: node.id,
              field: 'currencyCode',
              severity: 'error',
            });
          }
        }

        if (nodeType === 'format_dates') {
          const fdCfg = config as FormatDatesConfig;
          if (fdCfg.timezone && fdCfg.timezone.trim()) {
            try {
              new Intl.DateTimeFormat(fdCfg.locale || 'en-US', { timeZone: fdCfg.timezone.trim() });
            } catch {
              errors.push({
                code: 'INVALID_NODE_CONFIG',
                message: `Node "${label}": Invalid timezone identifier "${fdCfg.timezone}".`,
                nodeId: node.id,
                field: 'timezone',
                severity: 'error',
              });
            }
          }
        }

        if (nodeType === 'replace_text') {
          const rtCfg = config as ReplaceTextConfig;
          if (!rtCfg.searchPattern) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Search text or pattern cannot be empty.`,
              nodeId: node.id,
              field: 'searchPattern',
              severity: 'error',
            });
          } else if (rtCfg.matchMode === 'regex') {
            const flags = `${rtCfg.replaceAll ? 'g' : ''}${rtCfg.caseSensitive ? '' : 'i'}${rtCfg.regexFlags || ''}`;
            const rx = validateSafeRegex(rtCfg.searchPattern, flags);
            if (!rx.valid) {
              errors.push({
                code: 'INVALID_REGEX',
                message: `Node "${label}": ${rx.error}`,
                nodeId: node.id,
                field: 'searchPattern',
                severity: 'error',
              });
            }
          }
        }

        if (nodeType === 'extract_text_patterns') {
          const etCfg = config as ExtractTextPatternsConfig;
          if (etCfg.preset === 'custom') {
            if (!etCfg.pattern) {
              errors.push({
                code: 'MISSING_REQUIRED_FIELD',
                message: `Node "${label}": Custom regex pattern cannot be empty.`,
                nodeId: node.id,
                field: 'pattern',
                severity: 'error',
              });
            } else {
              const rx = validateSafeRegex(etCfg.pattern, etCfg.flags || 'g');
              if (!rx.valid) {
                errors.push({
                  code: 'INVALID_REGEX',
                  message: `Node "${label}": ${rx.error}`,
                  nodeId: node.id,
                  field: 'pattern',
                  severity: 'error',
                });
              }
            }
          }
        }

        if (nodeType === 'convert_data_types') {
          const ctCfg = config as ConvertDataTypesConfig;
          if (!Array.isArray(ctCfg.rules) || ctCfg.rules.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Add at least one type conversion rule.`,
              nodeId: node.id,
              field: 'rules',
              severity: 'error',
            });
          }
        }

        if (nodeType === 'map_columns') {
          const mcCfg = config as MapColumnsConfig;
          if (!Array.isArray(mcCfg.mappings) || mcCfg.mappings.length === 0) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Add at least one column mapping.`,
              nodeId: node.id,
              field: 'mappings',
              severity: 'error',
            });
          } else {
            const seenOutputs = new Set<string>();
            for (const [idx, m] of mcCfg.mappings.entries()) {
              if (!m.outputField || !m.outputField.trim()) {
                errors.push({
                  code: 'MISSING_REQUIRED_FIELD',
                  message: `Node "${label}": Mapping #${idx + 1} requires an output field name.`,
                  nodeId: node.id,
                  field: 'mappings',
                  severity: 'error',
                });
              } else {
                const outCheck = validateFieldPathSyntax(m.outputField);
                if (!outCheck.valid) {
                  errors.push({
                    code: 'INVALID_FIELD_MAPPING',
                    message: `Node "${label}": ${outCheck.error}`,
                    nodeId: node.id,
                    field: 'mappings',
                    severity: 'error',
                  });
                }
                const normOut = m.outputField.trim();
                if (seenOutputs.has(normOut)) {
                  errors.push({
                    code: 'DUPLICATE_OUTPUT_FIELD',
                    message: `Node "${label}": Duplicate output field "${normOut}" in column mapping.`,
                    nodeId: node.id,
                    field: 'mappings',
                    severity: 'error',
                  });
                }
                seenOutputs.add(normOut);
              }
              if (m.sourceField && m.sourceField.trim()) {
                const srcCheck = validateFieldPathSyntax(m.sourceField);
                if (!srcCheck.valid) {
                  errors.push({
                    code: 'INVALID_FIELD_MAPPING',
                    message: `Node "${label}": ${srcCheck.error}`,
                    nodeId: node.id,
                    field: 'mappings',
                    severity: 'error',
                  });
                }
              }
            }
          }
        }

        if (nodeType === 'generate_csv' || nodeType === 'generate_json' || nodeType === 'generate_text_file') {
          const fnVal = String(tCfg.filename || '');
          const fnCheck = validateSafeFilename(fnVal);
          if (!fnCheck.valid) {
            errors.push({
              code: 'INVALID_FILENAME',
              message: `Node "${label}": ${fnCheck.error}`,
              nodeId: node.id,
              field: 'filename',
              severity: 'error',
            });
          }
          if (nodeType === 'generate_csv') {
            const csvCfg = config as GenerateCsvConfig;
            if (!csvCfg.delimiter || csvCfg.delimiter.length > 3) {
              errors.push({
                code: 'INVALID_NODE_CONFIG',
                message: `Node "${label}": CSV delimiter must be 1 to 3 characters.`,
                nodeId: node.id,
                field: 'delimiter',
                severity: 'error',
              });
            }
          }
          if (nodeType === 'generate_json') {
            const jCfg = config as GenerateJsonConfig;
            if (jCfg.indentSpaces !== undefined && (jCfg.indentSpaces < 0 || jCfg.indentSpaces > 8)) {
              errors.push({
                code: 'OUT_OF_RANGE_VALUE',
                message: `Node "${label}": JSON indent spaces must be between 0 and 8.`,
                nodeId: node.id,
                field: 'indentSpaces',
                severity: 'error',
              });
            }
            if (jCfg.rootMode === 'object' && (!jCfg.rootKey || !jCfg.rootKey.trim())) {
              errors.push({
                code: 'MISSING_REQUIRED_FIELD',
                message: `Node "${label}": Root key name is required when root mode is Object.`,
                nodeId: node.id,
                field: 'rootKey',
                severity: 'error',
              });
            }
          }
        }
        break;
      }

      case 'download_file': {
        const dl = config as DownloadFileConfig;
        const label = node.data.label || 'Download File';
        if (!dl.url || !dl.url.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Download URL is required.`,
            nodeId: node.id,
            field: 'url',
            severity: 'error',
          });
        } else {
          checkTemplateField(dl.url, node, 'url', errors);
          if (!hasDynamicReferences(dl.url)) {
            const trimmed = dl.url.trim();
            if (!trimmed.startsWith('/')) {
              const check = validateDownloadUrl(trimmed);
              if (!check.valid) {
                errors.push({
                  code: 'INVALID_URL_FORMAT',
                  message: `Node "${label}": ${check.error}`,
                  nodeId: node.id,
                  field: 'url',
                  severity: 'error',
                });
              }
            }
          }
        }
        if (dl.filename && dl.filename.trim() && !hasDynamicReferences(dl.filename)) {
          const pathRes = buildSafeDownloadRelativePath(dl.filename, dl.subfolder);
          if (!pathRes.valid) {
            errors.push({
              code: 'INVALID_FILENAME',
              message: `Node "${label}": ${pathRes.error}`,
              nodeId: node.id,
              field: 'filename',
              severity: 'error',
            });
          }
        } else if (dl.subfolder && dl.subfolder.trim() && !hasDynamicReferences(dl.subfolder)) {
          const subRes = validateSubfolderPath(dl.subfolder);
          if (!subRes.valid) {
            errors.push({
              code: 'INVALID_FILENAME',
              message: `Node "${label}": ${subRes.error}`,
              nodeId: node.id,
              field: 'subfolder',
              severity: 'error',
            });
          }
        }
        if (dl.filename) checkTemplateField(dl.filename, node, 'filename', errors);
        if (dl.subfolder) checkTemplateField(dl.subfolder, node, 'subfolder', errors);
        if (!dl.variableName || !isValidVariableName(dl.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (dl.idVariableName && dl.idVariableName.trim() && !isValidVariableName(dl.idVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Invalid ID variable name "${dl.idVariableName}".`,
            nodeId: node.id,
            field: 'idVariableName',
            severity: 'error',
          });
        }
        if (dl.timeoutMs !== undefined && (dl.timeoutMs < 500 || dl.timeoutMs > 600000)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Timeout must be between 500 and 600000 ms.`,
            nodeId: node.id,
            field: 'timeoutMs',
            severity: 'error',
          });
        }
        break;
      }

      case 'download_generated_file': {
        const dg = config as DownloadGeneratedFileConfig;
        const label = node.data.label || 'Download Generated File';
        if (dg.sourceMode === 'variable_content') {
          if (!dg.contentVariableName || !dg.contentVariableName.trim()) {
            errors.push({
              code: 'MISSING_REQUIRED_FIELD',
              message: `Node "${label}": Content variable name is required.`,
              nodeId: node.id,
              field: 'contentVariableName',
              severity: 'error',
            });
          }
        } else if (!dg.fileVariableName || !dg.fileVariableName.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Generated file variable name is required.`,
            nodeId: node.id,
            field: 'fileVariableName',
            severity: 'error',
          });
        }
        if (dg.filename && dg.filename.trim() && !hasDynamicReferences(dg.filename)) {
          const pathRes = buildSafeDownloadRelativePath(dg.filename, dg.subfolder);
          if (!pathRes.valid) {
            errors.push({
              code: 'INVALID_FILENAME',
              message: `Node "${label}": ${pathRes.error}`,
              nodeId: node.id,
              field: 'filename',
              severity: 'error',
            });
          }
        } else if (dg.subfolder && dg.subfolder.trim() && !hasDynamicReferences(dg.subfolder)) {
          const subRes = validateSubfolderPath(dg.subfolder);
          if (!subRes.valid) {
            errors.push({
              code: 'INVALID_FILENAME',
              message: `Node "${label}": ${subRes.error}`,
              nodeId: node.id,
              field: 'subfolder',
              severity: 'error',
            });
          }
        }
        if (dg.filename) checkTemplateField(dg.filename, node, 'filename', errors);
        if (dg.subfolder) checkTemplateField(dg.subfolder, node, 'subfolder', errors);
        if (!dg.variableName || !isValidVariableName(dg.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'download_multiple_files': {
        const dm = config as DownloadMultipleFilesConfig;
        const label = node.data.label || 'Download Multiple Files';
        if (!dm.sourceVariable || !dm.sourceVariable.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Source variable is required.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (dm.subfolder && dm.subfolder.trim() && !hasDynamicReferences(dm.subfolder)) {
          const subRes = validateSubfolderPath(dm.subfolder);
          if (!subRes.valid) {
            errors.push({
              code: 'INVALID_FILENAME',
              message: `Node "${label}": ${subRes.error}`,
              nodeId: node.id,
              field: 'subfolder',
              severity: 'error',
            });
          }
        }
        if (dm.maxConcurrency !== undefined && (dm.maxConcurrency < 1 || dm.maxConcurrency > 5)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Max concurrency must be between 1 and 5.`,
            nodeId: node.id,
            field: 'maxConcurrency',
            severity: 'error',
          });
        }
        if (!dm.variableName || !isValidVariableName(dm.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'wait_for_download': {
        const wd = config as WaitForDownloadConfig;
        const label = node.data.label || 'Wait for Download';
        if (!wd.downloadId || !wd.downloadId.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Download ID is required.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        } else {
          checkTemplateField(wd.downloadId, node, 'downloadId', errors);
        }
        if (wd.timeoutMs !== undefined && (wd.timeoutMs < 200 || wd.timeoutMs > 600000)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Timeout must be between 200 and 600000 ms.`,
            nodeId: node.id,
            field: 'timeoutMs',
            severity: 'error',
          });
        }
        if (!wd.variableName || !isValidVariableName(wd.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'cancel_download': {
        const cd = config as CancelDownloadConfig;
        const label = node.data.label || 'Cancel Download';
        if (!cd.downloadId || !cd.downloadId.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Download ID is required.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        } else {
          checkTemplateField(cd.downloadId, node, 'downloadId', errors);
        }
        break;
      }

      case 'get_download_info': {
        const gi = config as GetDownloadInfoConfig;
        const label = node.data.label || 'Get Download Info';
        if (!gi.downloadId || !gi.downloadId.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Download ID is required.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        } else {
          checkTemplateField(gi.downloadId, node, 'downloadId', errors);
        }
        if (!gi.variableName || !isValidVariableName(gi.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'list_recent_downloads': {
        const ld = config as ListRecentDownloadsConfig;
        const label = node.data.label || 'List Recent Downloads';
        if (ld.limit !== undefined && (ld.limit < 1 || ld.limit > 200)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Limit must be between 1 and 200.`,
            nodeId: node.id,
            field: 'limit',
            severity: 'error',
          });
        }
        if (!ld.variableName || !isValidVariableName(ld.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'delete_download_history': {
        const dd = config as DeleteDownloadHistoryConfig;
        const label = node.data.label || 'Delete Download History';
        if (dd.scope === 'single' && (!dd.downloadId || !dd.downloadId.trim())) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Download ID is required when scope is Single.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        }
        if (dd.scope === 'older_than' && (dd.olderThanHours === undefined || dd.olderThanHours <= 0)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": olderThanHours must be greater than 0.`,
            nodeId: node.id,
            field: 'olderThanHours',
            severity: 'error',
          });
        }
        break;
      }

      case 'on_download_started':
      case 'on_download_completed':
      case 'on_download_failed': {
        const ev = config as DownloadEventTriggerConfig;
        const label = node.data.label || nodeType;
        if (!ev.outputVariable || !isValidVariableName(ev.outputVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'outputVariable',
            severity: 'error',
          });
        }
        if (ev.filenameFilter) checkTemplateField(ev.filenameFilter, node, 'filenameFilter', errors);
        if (ev.urlFilter) checkTemplateField(ev.urlFilter, node, 'urlFilter', errors);
        break;
      }

      case 'select_file': {
        const sf = config as SelectFileConfig;
        const label = node.data.label || 'Select File';
        if (!sf.variableName || !isValidVariableName(sf.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (sf.filesVariableName && !isValidVariableName(sf.filesVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Files list variable name is invalid.`,
            nodeId: node.id,
            field: 'filesVariableName',
            severity: 'error',
          });
        }
        if (sf.metadataVariableName && !isValidVariableName(sf.metadataVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Metadata variable name is invalid.`,
            nodeId: node.id,
            field: 'metadataVariableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'read_text_file': {
        const rt = config as ReadTextFileConfig;
        const label = node.data.label || 'Read Text File';
        if (!rt.sourceVariable || !isValidVariableName(rt.sourceVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Source file variable name is required and must be valid.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (!rt.variableName || !isValidVariableName(rt.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output text variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (
          rt.encoding &&
          !['auto', 'utf-8', 'utf8', 'utf-16le', 'utf-16be'].includes(rt.encoding.toLowerCase())
        ) {
          errors.push({
            code: 'INVALID_NODE_CONFIG',
            message: `Node "${label}": Unsupported encoding "${rt.encoding}". Use auto, utf-8, utf-16le, or utf-16be.`,
            nodeId: node.id,
            field: 'encoding',
            severity: 'error',
          });
        }
        if (rt.maxFileSizeMb !== undefined && (rt.maxFileSizeMb <= 0 || rt.maxFileSizeMb > 200)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Max file size (MB) must be between 1 and 200.`,
            nodeId: node.id,
            field: 'maxFileSizeMb',
            severity: 'error',
          });
        }
        break;
      }

      case 'read_csv_file':
      case 'parse_csv_content': {
        const rc = config as ReadCsvFileConfig | ParseCsvContentConfig;
        const label = node.data.label || nodeType;
        if (!rc.sourceVariable || !isValidVariableName(rc.sourceVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Source variable name is required and must be valid.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (!rc.variableName || !isValidVariableName(rc.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output rows variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (rc.headersVariableName && !isValidVariableName(rc.headersVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Headers variable name is invalid.`,
            nodeId: node.id,
            field: 'headersVariableName',
            severity: 'error',
          });
        }
        if (rc.delimiter === 'custom' && (!rc.customDelimiter || rc.customDelimiter.length === 0)) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Custom delimiter character is required when delimiter is set to custom.`,
            nodeId: node.id,
            field: 'customDelimiter',
            severity: 'error',
          });
        }
        if (rc.maxRows !== undefined && (rc.maxRows < 1 || rc.maxRows > 250_000)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Max rows must be between 1 and 250000.`,
            nodeId: node.id,
            field: 'maxRows',
            severity: 'error',
          });
        }
        break;
      }

      case 'read_json_file':
      case 'parse_json_content': {
        const rj = config as ReadJsonFileConfig | ParseJsonContentConfig;
        const label = node.data.label || nodeType;
        if (!rj.sourceVariable || !isValidVariableName(rj.sourceVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Source variable name is required and must be valid.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (!rj.variableName || !isValidVariableName(rj.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output JSON variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (rj.jsonPath) {
          checkTemplateField(rj.jsonPath, node, 'jsonPath', errors);
        }
        if (rj.maxDepth !== undefined && (rj.maxDepth < 1 || rj.maxDepth > 500)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Max nesting depth must be between 1 and 500.`,
            nodeId: node.id,
            field: 'maxDepth',
            severity: 'error',
          });
        }
        break;
      }

      case 'get_file_metadata': {
        const gm = config as GetFileMetadataConfig;
        const label = node.data.label || 'Get File Metadata';
        if (!gm.sourceVariable || !isValidVariableName(gm.sourceVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Source file variable name is required and must be valid.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (!gm.variableName || !isValidVariableName(gm.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output metadata variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'validate_file': {
        const vf = config as ValidateFileConfig;
        const label = node.data.label || 'Validate File';
        if (!vf.sourceVariable || !isValidVariableName(vf.sourceVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Source file variable name is required and must be valid.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (!vf.variableName || !isValidVariableName(vf.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Validation output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (vf.minSizeBytes !== undefined && vf.minSizeBytes < 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Minimum size cannot be negative.`,
            nodeId: node.id,
            field: 'minSizeBytes',
            severity: 'error',
          });
        }
        if (vf.maxFileSizeMb !== undefined && (vf.maxFileSizeMb <= 0 || vf.maxFileSizeMb > 200)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Max file size (MB) must be between 1 and 200.`,
            nodeId: node.id,
            field: 'maxFileSizeMb',
            severity: 'error',
          });
        }
        break;
      }

      case 'read_downloaded_file': {
        const rd = config as ReadDownloadedFileConfig;
        const label = node.data.label || 'Read Downloaded File';
        if (!rd.variableName || !isValidVariableName(rd.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Selected file variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (rd.dataVariableName && !isValidVariableName(rd.dataVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Parsed data variable name is invalid.`,
            nodeId: node.id,
            field: 'dataVariableName',
            severity: 'error',
          });
        }
        if (rd.downloadId) checkTemplateField(rd.downloadId, node, 'downloadId', errors);
        if (rd.expectedFilename) checkTemplateField(rd.expectedFilename, node, 'expectedFilename', errors);
        if (rd.jsonPath) checkTemplateField(rd.jsonPath, node, 'jsonPath', errors);
        break;
      }

      case 'rename_download': {
        const rn = config as RenameDownloadConfig;
        const label = node.data.label || 'Rename Download';
        if (!rn.downloadId || !String(rn.downloadId).trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Target Download ID is required.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        } else {
          checkTemplateField(rn.downloadId, node, 'downloadId', errors);
        }
        if (!rn.newFilename || !String(rn.newFilename).trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": New filename is required.`,
            nodeId: node.id,
            field: 'newFilename',
            severity: 'error',
          });
        } else {
          checkTemplateField(rn.newFilename, node, 'newFilename', errors);
        }
        if (rn.subfolder) {
          checkTemplateField(rn.subfolder, node, 'subfolder', errors);
          const subRes = validateSubfolderPath(rn.subfolder);
          if (!hasDynamicReferences(rn.subfolder) && !subRes.valid) {
            errors.push({
              code: 'INVALID_NODE_CONFIG',
              message: `Node "${label}": ${subRes.error}`,
              nodeId: node.id,
              field: 'subfolder',
              severity: 'error',
            });
          }
        }
        if (!rn.variableName || !isValidVariableName(rn.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Result variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'generate_filename': {
        const gf = config as GenerateFilenameConfig;
        const label = node.data.label || 'Generate Dynamic Filename';
        if (!gf.template || !gf.template.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Filename template cannot be empty.`,
            nodeId: node.id,
            field: 'template',
            severity: 'error',
          });
        } else {
          const tplCheck = validateFilenameTemplate(gf.template);
          if (!tplCheck.valid) {
            errors.push({
              code: 'INVALID_NODE_CONFIG',
              message: `Node "${label}": ${tplCheck.error || 'Invalid filename template syntax.'}`,
              nodeId: node.id,
              field: 'template',
              severity: 'error',
            });
          }
        }
        if (gf.subfolder) {
          const subRes = validateSubfolderPath(gf.subfolder);
          if (!hasDynamicReferences(gf.subfolder) && !subRes.valid) {
            errors.push({
              code: 'INVALID_NODE_CONFIG',
              message: `Node "${label}": ${subRes.error}`,
              nodeId: node.id,
              field: 'subfolder',
              severity: 'error',
            });
          }
        }
        if (!gf.variableName || !isValidVariableName(gf.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output filename variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (gf.relativePathVariableName && !isValidVariableName(gf.relativePathVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Relative path variable name is invalid.`,
            nodeId: node.id,
            field: 'relativePathVariableName',
            severity: 'error',
          });
        }
        if (gf.maxLength !== undefined && (gf.maxLength < 16 || gf.maxLength > 240)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Max filename length must be between 16 and 240 characters.`,
            nodeId: node.id,
            field: 'maxLength',
            severity: 'error',
          });
        }
        break;
      }

      case 'resolve_filename_conflict': {
        const rc = config as ResolveFilenameConflictConfig;
        const label = node.data.label || 'Resolve Filename Conflict';
        if (!rc.filename || !rc.filename.trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Filename is required for conflict resolution.`,
            nodeId: node.id,
            field: 'filename',
            severity: 'error',
          });
        } else {
          checkTemplateField(rc.filename, node, 'filename', errors);
        }
        if (!rc.variableName || !isValidVariableName(rc.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output filename variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (rc.resultVariableName && !isValidVariableName(rc.resultVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Conflict resolution report variable name is invalid.`,
            nodeId: node.id,
            field: 'resultVariableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'organize_download_records': {
        const org = config as OrganizeDownloadRecordsConfig;
        const label = node.data.label || 'Organize Download Records';
        if (
          (!org.downloadId || !String(org.downloadId).trim()) &&
          (!org.downloadIdsVariable || !String(org.downloadIdsVariable).trim())
        ) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Specify a Download ID or Download IDs variable.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        }
        if (org.downloadId) checkTemplateField(org.downloadId, node, 'downloadId', errors);
        if (org.downloadIdsVariable && !isValidVariableName(org.downloadIdsVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Download IDs variable name is invalid.`,
            nodeId: node.id,
            field: 'downloadIdsVariable',
            severity: 'error',
          });
        }
        if (!org.variableName || !isValidVariableName(org.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'search_downloads': {
        const sd = config as SearchDownloadsConfig;
        const label = node.data.label || 'Search Downloads';
        if (sd.useRegex && sd.filenamePattern && !hasDynamicReferences(sd.filenamePattern)) {
          const rxCheck = validateSafeRegex(sd.filenamePattern);
          if (!rxCheck.valid) {
            errors.push({
              code: 'INVALID_REGEX',
              message: `Node "${label}": ${rxCheck.error}`,
              nodeId: node.id,
              field: 'filenamePattern',
              severity: 'error',
            });
          }
        }
        if (sd.limit !== undefined && (sd.limit < 1 || sd.limit > 500)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Result limit must be between 1 and 500.`,
            nodeId: node.id,
            field: 'limit',
            severity: 'error',
          });
        }
        if (!sd.variableName || !isValidVariableName(sd.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Results variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        if (sd.countVariableName && !isValidVariableName(sd.countVariableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Count variable name is invalid.`,
            nodeId: node.id,
            field: 'countVariableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'delete_download_history_entry': {
        const dh = config as DeleteDownloadHistoryEntryConfig;
        const label = node.data.label || 'Delete Download History Entry';
        if (!dh.downloadId || !String(dh.downloadId).trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Download ID is required.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        } else {
          checkTemplateField(dh.downloadId, node, 'downloadId', errors);
        }
        if (dh.variableName && !isValidVariableName(dh.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'remove_downloaded_file': {
        const rf = config as RemoveDownloadedFileConfig;
        const label = node.data.label || 'Remove Downloaded File';
        if (!rf.downloadId || !String(rf.downloadId).trim()) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Target Download ID is required.`,
            nodeId: node.id,
            field: 'downloadId',
            severity: 'error',
          });
        } else {
          checkTemplateField(rf.downloadId, node, 'downloadId', errors);
        }
        if (rf.variableName && !isValidVariableName(rf.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'clean_download_history': {
        const cl = config as CleanDownloadHistoryConfig;
        const label = node.data.label || 'Clean Download History';
        if (cl.olderThanDays !== undefined && cl.olderThanDays < 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": olderThanDays cannot be negative.`,
            nodeId: node.id,
            field: 'olderThanDays',
            severity: 'error',
          });
        }
        if (cl.keepMostRecent !== undefined && cl.keepMostRecent < 0) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": keepMostRecent cannot be negative.`,
            nodeId: node.id,
            field: 'keepMostRecent',
            severity: 'error',
          });
        }
        if (!cl.variableName || !isValidVariableName(cl.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'get_download_statistics': {
        const gs = config as GetDownloadStatisticsConfig;
        const label = node.data.label || 'Get Download Statistics';
        if (!gs.variableName || !isValidVariableName(gs.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Statistics output variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
            severity: 'error',
          });
        }
        break;
      }

      case 'batch_manage_downloads': {
        const bm = config as BatchManageDownloadsConfig;
        const label = node.data.label || 'Batch Manage Downloads';
        if (
          (!bm.sourceVariable || !bm.sourceVariable.trim()) &&
          (!bm.downloadIds ||
            (typeof bm.downloadIds === 'string' && !bm.downloadIds.trim()) ||
            (Array.isArray(bm.downloadIds) && bm.downloadIds.length === 0))
        ) {
          errors.push({
            code: 'MISSING_REQUIRED_FIELD',
            message: `Node "${label}": Provide a sourceVariable array or explicit downloadIds list.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (bm.sourceVariable && !isValidVariableName(bm.sourceVariable)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Source variable name is invalid.`,
            nodeId: node.id,
            field: 'sourceVariable',
            severity: 'error',
          });
        }
        if (bm.maxConcurrency !== undefined && (bm.maxConcurrency < 1 || bm.maxConcurrency > 10)) {
          errors.push({
            code: 'OUT_OF_RANGE_VALUE',
            message: `Node "${label}": Batch maxConcurrency must be between 1 and 10.`,
            nodeId: node.id,
            field: 'maxConcurrency',
            severity: 'error',
          });
        }
        if (!bm.variableName || !isValidVariableName(bm.variableName)) {
          errors.push({
            code: 'INVALID_VARIABLE_NAME',
            message: `Node "${label}": Batch result variable name is invalid or missing.`,
            nodeId: node.id,
            field: 'variableName',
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
    if (
      (sourceNode?.data?.nodeType === 'loop' || sourceNode?.data?.nodeType === 'pagination_loop') &&
      edge.sourceHandle
    ) {
      if (!loopOutgoingHandles.has(edge.source)) {
        loopOutgoingHandles.set(edge.source, new Set());
      }
      loopOutgoingHandles.get(edge.source)!.add(edge.sourceHandle);
    }
  }

  // Loop body scope computation & Break/Continue/Nesting validation
  const loopNodes = nodes.filter(
    (n) => n.data?.nodeType === 'loop' || n.data?.nodeType === 'pagination_loop'
  );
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

    if (type === 'loop' || type === 'pagination_loop') {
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
