import { WorkflowNode } from '../workflow/schema';
import { sanitizeTypedTextForLog } from './ExecutionLogger';
import { hasDynamicReferences, resolveDynamicString, resolveDynamicValue, VariableManager } from './variables';

const SENSITIVE_VAR_PATTERN = /(password|passwd|pwd|secret|token|apikey|api_key|auth|credential|cvv|ssn)/i;

/**
 * Resolves and sanitizes a node's runtime inputs right before execution
 * so the Node Inspector displays exact evaluated parameters without leaking secrets.
 */
export function resolveSafeNodeInputs(
  node: WorkflowNode,
  variableManager: VariableManager,
  contextMeta?: { currentTabId: number | null }
): Record<string, unknown> {
  const cfg = (node.data.config || {}) as Record<string, unknown>;
  const nodeType = node.data.nodeType;
  const sensitiveNames = new Set(
    variableManager
      .listVariables()
      .filter((v) => v.sensitive)
      .map((v) => v.name)
  );

  const safeResolveString = (raw: unknown): string => {
    if (typeof raw !== 'string') return '';
    if (!hasDynamicReferences(raw)) return raw;
    try {
      // If referencing a sensitive variable, mask the reference output
      const matches = raw.match(/\{\{\s*([^}]+)\s*\}\}/g);
      if (matches) {
        for (const m of matches) {
          const inner = m.slice(2, -2).trim().split('.')[0].split('[')[0];
          if (sensitiveNames.has(inner) || SENSITIVE_VAR_PATTERN.test(inner)) {
            return '[REDACTED]';
          }
        }
      }
      return resolveDynamicString(raw, variableManager);
    } catch {
      return raw;
    }
  };

  switch (nodeType) {
    case 'trigger':
      return {
        triggerType: cfg.triggerType || 'manual',
      };
    case 'new_tab':
      return {
        url: safeResolveString(cfg.url || '') || 'about:blank',
        active: cfg.active !== false,
        inBackground: Boolean(cfg.inBackground),
      };
    case 'navigate':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        url: safeResolveString(cfg.url || ''),
        waitForLoad: cfg.waitForLoad !== false,
        timeoutMs: cfg.timeoutMs ?? 15000,
      };
    case 'wait':
      return {
        waitType: cfg.waitType || 'fixed',
        durationMs: cfg.durationMs ?? 1000,
        selector: cfg.selector ? safeResolveString(cfg.selector) : undefined,
        timeoutMs: cfg.timeoutMs,
      };
    case 'click_element':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        selectorType: cfg.selectorType || 'css',
        clickType: cfg.clickType || 'single',
        waitForElement: cfg.waitForElement !== false,
      };
    case 'type_text': {
      const selector = safeResolveString(cfg.selector || '');
      const rawText = typeof cfg.text === 'string' ? cfg.text : '';
      const resolvedText = safeResolveString(rawText);
      const masked =
        resolvedText === '[REDACTED]'
          ? '[REDACTED]'
          : sanitizeTypedTextForLog(selector, resolvedText);
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector,
        selectorType: cfg.selectorType || 'css',
        text: masked,
        clearExisting: cfg.clearExisting !== false,
        typingDelayMs: cfg.typingDelayMs ?? 0,
      };
    }
    case 'get_text':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        selectorType: cfg.selectorType || 'css',
        extractAttribute: cfg.extractAttribute || 'innerText',
        targetVariable: cfg.variableName,
      };
    case 'get_attribute':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        attributeName: cfg.attributeName,
        targetVariable: cfg.variableName,
      };
    case 'get_input_value':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        targetVariable: cfg.variableName,
      };
    case 'get_element_count':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        targetVariable: cfg.variableName,
      };
    case 'extract_text':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        mode: cfg.mode || 'innerText',
        targetVariable: cfg.variableName,
        required: cfg.required !== false,
      };
    case 'extract_multiple':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        mode: cfg.mode || 'innerText',
        maxElements: cfg.maxElements ?? 50,
        targetVariable: cfg.variableName,
        required: Boolean(cfg.required),
      };
    case 'extract_link':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        targetVariable: cfg.variableName,
        required: cfg.required !== false,
      };
    case 'extract_image_url':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        lazyAttribute: cfg.lazyAttribute ? safeResolveString(cfg.lazyAttribute) : '',
        multiple: Boolean(cfg.multiple),
        targetVariable: cfg.variableName,
        required: cfg.required !== false,
      };
    case 'extract_attribute':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        attributeName: safeResolveString(cfg.attributeName || ''),
        multiple: Boolean(cfg.multiple),
        targetVariable: cfg.variableName,
        required: cfg.required !== false,
      };
    case 'extract_element_info':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        attributeNames: cfg.attributeNames,
        targetVariable: cfg.variableName,
        required: cfg.required !== false,
      };
    case 'extract_html_table':
    case 'extract_table_rows':
    case 'extract_table_columns':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        hasHeaders: cfg.hasHeaders !== false,
        maxRows: cfg.maxRows ?? 200,
        targetVariable: cfg.variableName,
      };
    case 'extract_json_ld':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        schemaType: cfg.schemaType ? safeResolveString(cfg.schemaType) : '',
        jsonPath: cfg.jsonPath ? safeResolveString(cfg.jsonPath) : '',
        extractAll: Boolean(cfg.extractAll),
        targetVariable: cfg.variableName,
      };
    case 'extract_microdata':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        itemTypeFilter: cfg.itemTypeFilter || '',
        rootSelector: cfg.rootSelector ? safeResolveString(cfg.rootSelector) : '',
        multiple: cfg.multiple !== false,
        targetVariable: cfg.variableName,
      };
    case 'extract_open_graph':
    case 'extract_meta_tags':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        targetVariable: cfg.variableName,
      };
    case 'extract_repeating_records':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        containerSelector: safeResolveString(cfg.containerSelector || ''),
        fieldCount: Array.isArray(cfg.fields) ? cfg.fields.length : 0,
        maxRecords: cfg.maxRecords ?? 50,
        targetVariable: cfg.variableName,
      };
    case 'build_structured_object':
      return {
        sourceMode: cfg.sourceMode || 'fields',
        fieldCount: Array.isArray(cfg.fields) ? cfg.fields.length : 0,
        targetVariable: cfg.variableName,
      };
    case 'pagination_loop':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        paginationMethod: cfg.paginationMethod || 'next_button',
        startPage: cfg.startPage ?? 1,
        maxPages: cfg.maxPages ?? 5,
        nextButtonSelector: cfg.nextButtonSelector
          ? safeResolveString(cfg.nextButtonSelector)
          : undefined,
        urlPattern: cfg.urlPattern ? safeResolveString(cfg.urlPattern) : undefined,
      };
    case 'click_next_page':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        selector: safeResolveString(cfg.selector || ''),
        waitCondition: cfg.waitCondition || 'dom_content_changed',
        targetVariable: cfg.variableName,
      };
    case 'navigate_next_page':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        sourceMode: cfg.sourceMode || 'auto_detect',
        selector: cfg.selector ? safeResolveString(cfg.selector) : undefined,
        urlPattern: cfg.urlPattern ? safeResolveString(cfg.urlPattern) : undefined,
        pageNumber: cfg.pageNumber ? safeResolveString(String(cfg.pageNumber)) : undefined,
        targetVariable: cfg.variableName,
      };
    case 'wait_for_page_change':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        condition: cfg.condition || 'dom_content_changed',
        selector: cfg.selector ? safeResolveString(cfg.selector) : undefined,
        timeoutMs: cfg.timeoutMs ?? 10000,
      };
    case 'detect_pagination':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        nextSelectorHint: cfg.nextSelectorHint ? safeResolveString(cfg.nextSelectorHint) : undefined,
        targetVariable: cfg.variableName,
      };
    case 'extract_across_pages':
      return {
        tabId: contextMeta?.currentTabId ?? 'active',
        extractionTarget: cfg.extractionTarget || 'repeating_records',
        paginationMethod: cfg.paginationMethod || 'next_button',
        containerSelector: safeResolveString(cfg.containerSelector || ''),
        maxPages: cfg.maxPages ?? 5,
        maxRecords: cfg.maxRecords ?? 500,
        outputMode: cfg.outputMode || 'combined',
        targetVariable: cfg.variableName,
      };
    case 'combine_extracted_results':
      return {
        sourceVariables: cfg.sourceVariables,
        combineMode: cfg.combineMode || 'append_arrays',
        deduplicate: Boolean(cfg.deduplicate),
        targetVariable: cfg.variableName,
      };
    case 'remove_duplicate_records':
      return {
        sourceVariable: cfg.sourceVariable,
        strategy: cfg.strategy || 'exact',
        conflictResolution: cfg.conflictResolution || 'keep_first',
        targetVariable: cfg.variableName,
      };
    case 'set_variable': {
      const isSensitive = Boolean(cfg.sensitive);
      let previewValue: unknown = cfg.value;
      if (isSensitive) {
        previewValue = '[REDACTED]';
      } else if (cfg.valueSource === 'variable') {
        const refName = String(cfg.value || '').trim();
        if (sensitiveNames.has(refName)) {
          previewValue = '[REDACTED]';
        } else {
          try {
            previewValue = variableManager.resolvePath(refName).value;
          } catch {
            previewValue = cfg.value;
          }
        }
      } else if (typeof cfg.value === 'string' && hasDynamicReferences(cfg.value)) {
        try {
          previewValue = resolveDynamicValue(cfg.value, variableManager, {
            preserveSingleReferenceType: true,
          });
        } catch {
          previewValue = cfg.value;
        }
      }

      return {
        variableName: cfg.variableName,
        variableType: cfg.variableType || 'string',
        valueSource: cfg.valueSource || 'literal',
        resolvedValue: previewValue,
        sensitive: isSensitive,
      };
    }
    case 'condition':
      return {
        conditionMode: cfg.conditionMode || 'simple',
        variableName: cfg.variableName,
        operator: cfg.operator,
        compareValue:
          typeof cfg.compareValue === 'string'
            ? safeResolveString(cfg.compareValue)
            : cfg.compareValue,
        expression: cfg.expression,
        logicOperator: cfg.logicOperator,
      };
    case 'loop':
      return {
        loopType: cfg.loopType || 'count',
        count: cfg.count,
        elementsSelector: cfg.elementsSelector
          ? safeResolveString(cfg.elementsSelector)
          : undefined,
        arrayVariableName: cfg.arrayVariableName,
        whileCondition: cfg.whileCondition,
        maxIterations: cfg.maxIterations ?? 100,
      };
    case 'break':
    case 'continue':
      return {
        reason: cfg.reason || undefined,
      };
    case 'end':
      return {
        status: cfg.status || 'success',
        completionMessage: safeResolveString(cfg.completionMessage || ''),
        closeTab: Boolean(cfg.closeTab),
      };
    default:
      return {};
  }
}

/**
 * Extracts all variable names referenced by a node (configs, selectors, target variables)
 * so the Variable Inspector can highlight variables relevant to the selected node.
 */
export function getVariablesReferencedByNode(node: WorkflowNode | null): Set<string> {
  const vars = new Set<string>();
  if (!node) return vars;

  const cfg = (node.data.config || {}) as Record<string, unknown>;
  const directFields = [
    cfg.variableName,
    cfg.arrayVariableName,
    cfg.itemVariableName,
    cfg.indexVariableName,
    cfg.pageVariableName,
    cfg.outputVariableName,
    cfg.pageResultsVariableName,
    cfg.sourceVariable,
  ];
  for (const field of directFields) {
    if (typeof field === 'string' && field.trim()) {
      vars.add(field.trim());
    }
  }

  if (Array.isArray(cfg.sourceVariables)) {
    for (const s of cfg.sourceVariables) {
      if (typeof s === 'string' && s.trim()) {
        vars.add(s.trim().split('.')[0].split('[')[0]);
      }
    }
  } else if (typeof cfg.sourceVariables === 'string') {
    for (const s of cfg.sourceVariables.split(',')) {
      if (s.trim()) vars.add(s.trim().split('.')[0].split('[')[0]);
    }
  }

  if (cfg.valueSource === 'variable' && typeof cfg.value === 'string' && cfg.value.trim()) {
    vars.add(cfg.value.trim().split('.')[0].split('[')[0]);
  }

  const scanString = (str: string) => {
    const matches = str.matchAll(/\{\{\s*([A-Za-z_][A-Za-z0-9_]*)(?:[.[][^}]*)?\s*\}\}/g);
    for (const m of matches) {
      if (m[1]) vars.add(m[1]);
    }
  };

  for (const val of Object.values(cfg)) {
    if (typeof val === 'string') {
      scanString(val);
    } else if (Array.isArray(val)) {
      for (const item of val) {
        if (item && typeof item === 'object') {
          const r = item as Record<string, unknown>;
          if (typeof r.leftOperand === 'string') scanString(r.leftOperand);
          if (typeof r.rightOperand === 'string') scanString(r.rightOperand);
          if (typeof r.valueTemplate === 'string') scanString(r.valueTemplate);
          if (typeof r.selector === 'string') scanString(r.selector);
          if (typeof r.leftOperand === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(r.leftOperand.trim())) {
            vars.add(r.leftOperand.trim());
          }
        }
      }
    }
  }

  if (typeof cfg.expression === 'string') {
    const ids = cfg.expression.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g);
    for (const m of ids) {
      if (m[1] && !['true', 'false', 'null', 'and', 'or', 'not'].includes(m[1].toLowerCase())) {
        vars.add(m[1]);
      }
    }
  }

  return vars;
}
