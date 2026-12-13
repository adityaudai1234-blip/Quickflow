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
    case 'clean_text':
      return {
        sourceVariable: cfg.sourceVariable,
        targetFields: cfg.targetFields || undefined,
        caseTransform: cfg.caseTransform || 'none',
        stripMode: cfg.stripMode || 'none',
        targetVariable: cfg.variableName,
      };
    case 'remove_empty_values':
      return {
        sourceVariable: cfg.sourceVariable,
        targetFields: cfg.targetFields || undefined,
        recursive: cfg.recursive !== false,
        preserveZero: cfg.preserveZero !== false,
        preserveFalse: cfg.preserveFalse !== false,
        targetVariable: cfg.variableName,
      };
    case 'remove_empty_records':
      return {
        sourceVariable: cfg.sourceVariable,
        checkMode: cfg.checkMode || 'all_fields_empty',
        requiredFields: cfg.requiredFields || undefined,
        targetVariable: cfg.variableName,
      };
    case 'normalize_data':
      return {
        sourceVariable: cfg.sourceVariable,
        normalizeNumbers: Boolean(cfg.normalizeNumbers),
        normalizeDates: Boolean(cfg.normalizeDates),
        normalizeBooleans: Boolean(cfg.normalizeBooleans),
        normalizeUrls: Boolean(cfg.normalizeUrls),
        unicodeForm: cfg.unicodeForm || 'NFC',
        targetVariable: cfg.variableName,
      };
    case 'filter_records':
      return {
        sourceVariable: cfg.sourceVariable,
        logicOperator: cfg.logicOperator || 'AND',
        ruleCount: Array.isArray(cfg.rules) ? cfg.rules.length : 0,
        targetVariable: cfg.variableName,
      };
    case 'sort_records':
      return {
        sourceVariable: cfg.sourceVariable,
        ruleCount: Array.isArray(cfg.sortRules) ? cfg.sortRules.length : 0,
        targetVariable: cfg.variableName,
      };
    case 'select_fields':
      return {
        sourceVariable: cfg.sourceVariable,
        fieldCount: Array.isArray(cfg.fields) ? cfg.fields.length : 0,
        preserveNestedStructure: Boolean(cfg.preserveNestedStructure),
        targetVariable: cfg.variableName,
      };
    case 'rename_fields':
      return {
        sourceVariable: cfg.sourceVariable,
        mappingCount: Array.isArray(cfg.mappings) ? cfg.mappings.length : 0,
        conflictPolicy: cfg.conflictPolicy || 'overwrite',
        targetVariable: cfg.variableName,
      };
    case 'merge_objects':
      return {
        sourceVariables: cfg.sourceVariables,
        mergeMode: cfg.mergeMode || 'deep_object',
        conflictStrategy: cfg.conflictStrategy || 'keep_last',
        matchKey: cfg.matchKey || undefined,
        targetVariable: cfg.variableName,
      };
    case 'split_data':
      return {
        sourceVariable: cfg.sourceVariable,
        splitMode: cfg.splitMode || 'fixed_size',
        chunkSize: cfg.chunkSize,
        groupCount: cfg.groupCount,
        splitField: cfg.splitField,
        targetVariable: cfg.variableName,
      };
    case 'group_records':
      return {
        sourceVariable: cfg.sourceVariable,
        groupByFields: cfg.groupByFields,
        nestedGrouping: Boolean(cfg.nestedGrouping),
        includeCounts: Boolean(cfg.includeCounts),
        targetVariable: cfg.variableName,
      };
    case 'aggregate_data':
      return {
        sourceVariable: cfg.sourceVariable,
        groupByField: cfg.groupByField || undefined,
        metricCount: Array.isArray(cfg.metrics) ? cfg.metrics.length : 0,
        targetVariable: cfg.variableName,
      };
    case 'format_numbers':
      return {
        sourceVariable: cfg.sourceVariable,
        targetFields: cfg.targetFields || undefined,
        style: cfg.style || 'decimal',
        decimals: cfg.decimals ?? 2,
        locale: cfg.locale || 'en-US',
        targetVariable: cfg.variableName,
      };
    case 'format_dates':
      return {
        sourceVariable: cfg.sourceVariable,
        targetFields: cfg.targetFields || undefined,
        inputFormat: cfg.inputFormat || 'iso',
        outputFormat: cfg.outputFormat || 'date_only',
        timezone: cfg.timezone || 'UTC',
        targetVariable: cfg.variableName,
      };
    case 'replace_text':
      return {
        sourceVariable: cfg.sourceVariable,
        matchMode: cfg.matchMode || 'exact',
        searchPattern: cfg.searchPattern,
        replaceAll: cfg.replaceAll !== false,
        targetVariable: cfg.variableName,
      };
    case 'extract_text_patterns':
      return {
        sourceVariable: cfg.sourceVariable,
        preset: cfg.preset || 'custom',
        outputMode: cfg.outputMode || 'matches',
        extractAll: cfg.extractAll !== false,
        targetVariable: cfg.variableName,
      };
    case 'convert_data_types':
      return {
        sourceVariable: cfg.sourceVariable,
        ruleCount: Array.isArray(cfg.rules) ? cfg.rules.length : 0,
        emptyValuePolicy: cfg.emptyValuePolicy || 'keep_null',
        targetVariable: cfg.variableName,
      };
    case 'map_columns':
      return {
        sourceVariable: cfg.sourceVariable,
        columnCount: Array.isArray(cfg.mappings) ? cfg.mappings.length : 0,
        includeUnmappedFields: Boolean(cfg.includeUnmappedFields),
        targetVariable: cfg.variableName,
      };
    case 'generate_csv':
      return {
        sourceVariable: cfg.sourceVariable,
        filename: safeResolveString(cfg.filename || 'export.csv'),
        delimiter: cfg.delimiter || ',',
        includeHeaders: cfg.includeHeaders !== false,
        includeBom: Boolean(cfg.includeBom),
        targetVariable: cfg.variableName,
        fileVariableName: cfg.fileVariableName || 'generatedFile',
      };
    case 'generate_json':
      return {
        sourceVariable: cfg.sourceVariable,
        filename: safeResolveString(cfg.filename || 'export.json'),
        prettyPrint: cfg.prettyPrint !== false,
        rootMode: cfg.rootMode || 'preserve',
        targetVariable: cfg.variableName,
        fileVariableName: cfg.fileVariableName || 'generatedFile',
      };
    case 'generate_text_file':
      return {
        sourceVariable: cfg.sourceVariable || undefined,
        filename: safeResolveString(cfg.filename || 'export.txt'),
        contentMode: cfg.contentMode || 'records',
        lineEnding: cfg.lineEnding || '\n',
        targetVariable: cfg.variableName,
        fileVariableName: cfg.fileVariableName || 'generatedFile',
      };
    case 'download_file':
      return {
        url: safeResolveString(cfg.url || ''),
        filename: cfg.filename ? safeResolveString(cfg.filename) : undefined,
        subfolder: cfg.subfolder ? safeResolveString(cfg.subfolder) : undefined,
        conflictAction: cfg.conflictAction || 'uniquify',
        waitForCompletion: cfg.waitForCompletion !== false,
        targetVariable: cfg.variableName || 'downloadResult',
      };
    case 'download_generated_file':
      return {
        sourceMode: cfg.sourceMode || 'generated_file',
        fileVariableName: cfg.fileVariableName || 'generatedFile',
        contentVariableName: cfg.contentVariableName || undefined,
        filename: cfg.filename ? safeResolveString(cfg.filename) : undefined,
        subfolder: cfg.subfolder ? safeResolveString(cfg.subfolder) : undefined,
        waitForCompletion: cfg.waitForCompletion !== false,
        targetVariable: cfg.variableName || 'downloadResult',
      };
    case 'download_multiple_files':
      return {
        sourceVariable: cfg.sourceVariable,
        urlField: cfg.urlField || undefined,
        subfolder: cfg.subfolder ? safeResolveString(cfg.subfolder) : undefined,
        maxConcurrency: cfg.maxConcurrency ?? 2,
        failurePolicy: cfg.failurePolicy || 'continue',
        targetVariable: cfg.variableName || 'multipleDownloadResults',
      };
    case 'wait_for_download':
      return {
        downloadId: safeResolveString(cfg.downloadId || ''),
        timeoutMs: cfg.timeoutMs ?? 60000,
        failOnError: cfg.failOnError !== false,
        targetVariable: cfg.variableName || 'downloadResult',
      };
    case 'cancel_download':
      return {
        downloadId: safeResolveString(cfg.downloadId || ''),
        ignoreIfCompleted: cfg.ignoreIfCompleted !== false,
        targetVariable: cfg.variableName,
      };
    case 'get_download_info':
      return {
        downloadId: safeResolveString(cfg.downloadId || ''),
        targetVariable: cfg.variableName || 'downloadInfo',
      };
    case 'list_recent_downloads':
      return {
        limit: cfg.limit ?? 20,
        stateFilter: cfg.stateFilter || 'all',
        workflowOnly: Boolean(cfg.workflowOnly),
        includeBrowserHistory: Boolean(cfg.includeBrowserHistory),
        targetVariable: cfg.variableName || 'downloadHistory',
      };
    case 'delete_download_history':
      return {
        scope: cfg.scope || 'completed',
        downloadId: cfg.downloadId ? safeResolveString(cfg.downloadId) : undefined,
        olderThanHours: cfg.olderThanHours,
        eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
      };
    case 'on_download_started':
    case 'on_download_completed':
    case 'on_download_failed':
      return {
        enabled: cfg.enabled !== false,
        filenameFilter: cfg.filenameFilter ? safeResolveString(cfg.filenameFilter) : undefined,
        urlFilter: cfg.urlFilter ? safeResolveString(cfg.urlFilter) : undefined,
        onlyQuickFlowDownloads: cfg.onlyQuickFlowDownloads !== false,
        outputVariable: cfg.outputVariable || 'downloadEvent',
      };
    case 'select_file':
      return {
        acceptedTypes: cfg.acceptedTypes,
        multiple: Boolean(cfg.multiple),
        required: cfg.required !== false,
        targetVariable: cfg.variableName || 'selectedFile',
      };
    case 'read_text_file':
      return {
        sourceVariable: cfg.sourceVariable || 'selectedFile',
        encoding: cfg.encoding || 'utf-8',
        lineEndings: cfg.lineEndings || 'preserve',
        maxChars: cfg.maxChars,
        targetVariable: cfg.variableName || 'fileText',
      };
    case 'read_csv_file':
      return {
        sourceVariable: cfg.sourceVariable || 'selectedFile',
        delimiter: cfg.delimiter || ',',
        firstRowHeaders: cfg.firstRowHeaders !== false,
        outputFormat: cfg.outputFormat || 'objects',
        maxRows: cfg.maxRows ?? 50000,
        targetVariable: cfg.variableName || 'csvRows',
      };
    case 'read_json_file':
      return {
        sourceVariable: cfg.sourceVariable || 'selectedFile',
        jsonPath: cfg.jsonPath ? safeResolveString(cfg.jsonPath) : undefined,
        expectedRootType: cfg.expectedRootType || 'any',
        maxDepth: cfg.maxDepth ?? 100,
        targetVariable: cfg.variableName || 'jsonData',
      };
    case 'parse_csv_content':
      return {
        sourceVariable: cfg.sourceVariable,
        delimiter: cfg.delimiter || ',',
        firstRowHeaders: cfg.firstRowHeaders !== false,
        outputFormat: cfg.outputFormat || 'objects',
        maxRows: cfg.maxRows ?? 50000,
        targetVariable: cfg.variableName || 'parsedData',
      };
    case 'parse_json_content':
      return {
        sourceVariable: cfg.sourceVariable,
        jsonPath: cfg.jsonPath ? safeResolveString(cfg.jsonPath) : undefined,
        expectedRootType: cfg.expectedRootType || 'any',
        maxDepth: cfg.maxDepth ?? 100,
        targetVariable: cfg.variableName || 'parsedData',
      };
    case 'get_file_metadata':
      return {
        sourceVariable: cfg.sourceVariable || 'selectedFile',
        targetVariable: cfg.variableName || 'fileMetadata',
      };
    case 'validate_file':
      return {
        sourceVariable: cfg.sourceVariable || 'selectedFile',
        expectedFormat: cfg.expectedFormat || 'auto',
        acceptedExtensions: cfg.acceptedExtensions,
        failOnInvalid: Boolean(cfg.failOnInvalid),
        targetVariable: cfg.variableName || 'validationResult',
      };
    case 'read_downloaded_file':
      return {
        downloadId: cfg.downloadId ? safeResolveString(cfg.downloadId) : undefined,
        expectedFilename: cfg.expectedFilename ? safeResolveString(cfg.expectedFilename) : undefined,
        parseMode: cfg.parseMode || 'auto',
        failOnMismatch: Boolean(cfg.failOnMismatch),
        targetVariable: cfg.variableName || 'selectedFile',
        dataVariableName: cfg.dataVariableName || 'downloadedFileData',
      };
    case 'rename_download':
      return {
        downloadId: safeResolveString(cfg.downloadId || ''),
        newFilename: safeResolveString(cfg.newFilename || ''),
        strategy: cfg.strategy || 'attempt_browser_rename',
        targetVariable: cfg.variableName || 'renameResult',
      };
    case 'generate_filename':
      return {
        template: cfg.template || '',
        baseFilename: cfg.baseFilename ? safeResolveString(cfg.baseFilename) : undefined,
        extension: cfg.extension ? safeResolveString(cfg.extension) : undefined,
        subfolder: cfg.subfolder ? safeResolveString(cfg.subfolder) : undefined,
        targetVariable: cfg.variableName || 'generatedFilename',
        relativePathVariableName: cfg.relativePathVariableName || 'generatedRelativePath',
      };
    case 'resolve_filename_conflict':
      return {
        filename: safeResolveString(cfg.filename || ''),
        subfolder: cfg.subfolder ? safeResolveString(cfg.subfolder) : undefined,
        strategy: cfg.strategy || 'numeric_suffix',
        targetVariable: cfg.variableName || 'resolvedFilename',
      };
    case 'organize_download_records':
      return {
        downloadId: cfg.downloadId ? safeResolveString(cfg.downloadId) : undefined,
        downloadIdsVariable: cfg.downloadIdsVariable || undefined,
        category: cfg.category ? safeResolveString(cfg.category) : undefined,
        targetVariable: cfg.variableName || 'organizedDownloads',
      };
    case 'search_downloads':
      return {
        query: cfg.query ? safeResolveString(cfg.query) : undefined,
        filenamePattern: cfg.filenamePattern ? safeResolveString(cfg.filenamePattern) : undefined,
        status: cfg.status || 'all',
        category: cfg.category ? safeResolveString(cfg.category) : undefined,
        targetVariable: cfg.variableName || 'matchedDownloads',
      };
    case 'delete_download_history_entry':
      return {
        downloadId: safeResolveString(cfg.downloadId || ''),
        eraseBrowserHistory: Boolean(cfg.eraseBrowserHistory),
        targetVariable: cfg.variableName || 'deleteHistoryResult',
      };
    case 'remove_downloaded_file':
      return {
        downloadId: safeResolveString(cfg.downloadId || ''),
        alsoDeleteHistoryEntry: Boolean(cfg.alsoDeleteHistoryEntry),
        targetVariable: cfg.variableName || 'removedFileResult',
      };
    case 'clean_download_history':
      return {
        olderThanDays: cfg.olderThanDays,
        keepMostRecent: cfg.keepMostRecent,
        dryRun: cfg.dryRun !== false,
        removeFilesFromDisk: Boolean(cfg.removeFilesFromDisk),
        targetVariable: cfg.variableName || 'cleanupResult',
      };
    case 'get_download_statistics':
      return {
        status: cfg.status || 'all',
        category: cfg.category ? safeResolveString(cfg.category) : undefined,
        targetVariable: cfg.variableName || 'downloadStatistics',
      };
    case 'batch_manage_downloads':
      return {
        sourceVariable: cfg.sourceVariable || undefined,
        operation: cfg.operation || 'assign_category',
        maxConcurrency: cfg.maxConcurrency ?? 5,
        targetVariable: cfg.variableName || 'batchManageResult',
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
    cfg.statsVariableName,
    cfg.fileVariableName,
    cfg.idVariableName,
    cfg.statusVariableName,
    cfg.progressVariableName,
    cfg.completedVariableName,
    cfg.failedVariableName,
    cfg.contentVariableName,
    cfg.outputVariable,
    cfg.filesVariableName,
    cfg.metadataVariableName,
    cfg.headersVariableName,
    cfg.dataVariableName,
    cfg.matchVariableName,
    cfg.relativePathVariableName,
    cfg.resultVariableName,
    cfg.downloadIdsVariable,
    cfg.countVariableName,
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
