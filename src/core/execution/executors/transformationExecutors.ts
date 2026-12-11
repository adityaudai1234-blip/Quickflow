import {
  dataCleaningService,
  dataExportService,
  dataFormattingService,
  dataManipulationService,
  DataTransformationError,
  TransformationServiceResult,
} from '../../transformation';
import {
  AggregateDataConfig,
  CleanTextConfig,
  ConvertDataTypesConfig,
  ExtractTextPatternsConfig,
  FilterRecordsConfig,
  FormatDatesConfig,
  FormatNumbersConfig,
  GenerateCsvConfig,
  GenerateJsonConfig,
  GenerateTextFileConfig,
  GroupRecordsConfig,
  MapColumnsConfig,
  MergeObjectsConfig,
  NormalizeDataConfig,
  RemoveEmptyRecordsConfig,
  RemoveEmptyValuesConfig,
  RenameFieldsConfig,
  ReplaceTextConfig,
  SelectFieldsConfig,
  SortRecordsConfig,
  SplitDataConfig,
  VariableType,
} from '../../workflow/schema';
import { ExecutionActionError } from '../ContentScriptBridge';
import { NodeActionResult, NodeExecutorContext, NodeExecutorFn } from '../types';
import {
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicString,
} from '../variables';

function inferVarType(value: unknown): VariableType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  switch (typeof value) {
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'object':
      return 'object';
    default:
      return 'string';
  }
}

function setVariableIfValid(
  ctx: NodeExecutorContext,
  name: string | undefined,
  value: unknown,
  type?: VariableType
): void {
  const trimmed = (name || '').trim();
  if (!trimmed || !isValidVariableName(trimmed)) return;
  const resolvedType = type ?? inferVarType(value);
  if (ctx.variableManager) {
    ctx.variableManager.setVariable(trimmed, value, {
      type: resolvedType,
      sourceNodeId: ctx.node.id,
    });
    ctx.context.variables = ctx.variableManager.toRecord();
    ctx.context.variableEntries = ctx.variableManager.toEntryRecord();
  } else {
    ctx.context.variables[trimmed] = value;
  }
}

function resolveSourceVariableValue(
  ctx: NodeExecutorContext,
  rawName: string | undefined,
  blockLabel: string
): { name: string; value: unknown } {
  const cleanName = (rawName || '').trim().replace(/^\{\{\s*|\s*\}\}$/g, '');
  if (!cleanName) {
    throw new ExecutionActionError(
      'MISSING_VARIABLE',
      `${blockLabel} requires a source variable name.`
    );
  }

  if (ctx.variableManager) {
    const resolved = ctx.variableManager.resolvePath(cleanName);
    if (!resolved.found) {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        `Source variable "${cleanName}" in ${blockLabel} was not found.`
      );
    }
    return { name: cleanName, value: resolved.value };
  }

  if (!(cleanName in ctx.context.variables)) {
    throw new ExecutionActionError(
      'MISSING_VARIABLE',
      `Source variable "${cleanName}" in ${blockLabel} was not found.`
    );
  }
  return { name: cleanName, value: ctx.context.variables[cleanName] };
}

function resolveDynamicFilename(raw: string | undefined, fallback: string, ctx: NodeExecutorContext): string {
  const base = (raw || fallback).trim() || fallback;
  if (ctx.variableManager && hasDynamicReferences(base)) {
    return resolveDynamicString(base, ctx.variableManager);
  }
  return base;
}

function rethrowTransformationError(err: unknown): never {
  if (err instanceof ExecutionActionError) throw err;
  if (err instanceof DataTransformationError) {
    throw new ExecutionActionError(err.code, err.message, false);
  }
  throw err;
}

function finalizeTransformationNode(
  ctx: NodeExecutorContext,
  outVarRaw: string | undefined,
  defaultOutVar: string,
  statsVarRaw: string | undefined,
  result: TransformationServiceResult,
  logCategory: 'transformation' | 'export' = 'transformation'
): NodeActionResult {
  const outVar = (outVarRaw || defaultOutVar).trim() || defaultOutVar;
  setVariableIfValid(ctx, outVar, result.data);
  if (statsVarRaw && statsVarRaw.trim()) {
    setVariableIfValid(ctx, statsVarRaw.trim(), result.stats, 'object');
  }
  ctx.context.lastActionOutput = result.data;

  ctx.log('success', result.summary, undefined, logCategory, {
    variableName: outVar,
    ...result.stats,
  });

  return {
    ok: true,
    summary: result.summary,
    data: {
      variableName: outVar,
      ...result.stats,
    },
    signal: { type: 'NEXT' },
  };
}

// ============================================================================
// Cleaning Executors
// ============================================================================

export const executeCleanTextNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<CleanTextConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Clean Text');
  try {
    const result = dataCleaningService.cleanText(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'cleanedData',
        trimWhitespace: cfg.trimWhitespace !== false,
        collapseSpaces: cfg.collapseSpaces !== false,
        removeLineBreaks: Boolean(cfg.removeLineBreaks),
        stripHtmlTags: Boolean(cfg.stripHtmlTags),
        decodeHtmlEntities: cfg.decodeHtmlEntities !== false,
        caseTransform: cfg.caseTransform || 'none',
        unicodeNormalize: cfg.unicodeNormalize || 'NFC',
        stripMode: cfg.stripMode || 'none',
        stripCharacters: cfg.stripCharacters || '',
        stripPattern: cfg.stripPattern || '',
        targetFields: cfg.targetFields || '',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(ctx, cfg.variableName, 'cleanedData', cfg.statsVariableName, result);
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeRemoveEmptyValuesNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<RemoveEmptyValuesConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Remove Empty Values');
  try {
    const result = dataCleaningService.removeEmptyValues(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'cleanedData',
        removeNull: cfg.removeNull !== false,
        removeUndefined: cfg.removeUndefined !== false,
        removeEmptyStrings: cfg.removeEmptyStrings !== false,
        removeWhitespaceStrings: cfg.removeWhitespaceStrings !== false,
        removeEmptyArrays: Boolean(cfg.removeEmptyArrays),
        removeEmptyObjects: Boolean(cfg.removeEmptyObjects),
        preserveZero: cfg.preserveZero !== false,
        preserveFalse: cfg.preserveFalse !== false,
        recursive: cfg.recursive !== false,
        targetFields: cfg.targetFields || '',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(ctx, cfg.variableName, 'cleanedData', cfg.statsVariableName, result);
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeRemoveEmptyRecordsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<RemoveEmptyRecordsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Remove Empty Records');
  try {
    const result = dataCleaningService.removeEmptyRecords(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'nonEmptyRecords',
        checkMode:
          cfg.checkMode === 'any_required_empty' ? 'any_required_empty' : 'all_fields_empty',
        requiredFields: cfg.requiredFields || '',
        preserveZero: cfg.preserveZero !== false,
        preserveFalse: cfg.preserveFalse !== false,
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'nonEmptyRecords',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeNormalizeDataNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<NormalizeDataConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Normalize Data');
  try {
    const result = dataCleaningService.normalizeData(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'normalizedData',
        trimFieldNames: cfg.trimFieldNames !== false,
        normalizeStrings: cfg.normalizeStrings !== false,
        normalizeBooleans: Boolean(cfg.normalizeBooleans),
        normalizeNumbers: Boolean(cfg.normalizeNumbers),
        normalizeDates: Boolean(cfg.normalizeDates),
        dateOutputFormat: cfg.dateOutputFormat || 'iso',
        normalizeUrls: Boolean(cfg.normalizeUrls),
        baseUrl: cfg.baseUrl || '',
        unicodeForm: cfg.unicodeForm || 'NFC',
        targetFields: cfg.targetFields || '',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'normalizedData',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

// ============================================================================
// Manipulation Executors
// ============================================================================

export const executeFilterRecordsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<FilterRecordsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Filter Records');
  try {
    const result = dataManipulationService.filterRecords(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'filteredRecords',
        logicOperator: cfg.logicOperator || 'AND',
        rules: cfg.rules || [],
        groups: cfg.groups,
        groupLogicOperator: cfg.groupLogicOperator || 'AND',
        caseSensitive: Boolean(cfg.caseSensitive),
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'filteredRecords',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeSortRecordsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<SortRecordsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Sort Records');
  try {
    const result = dataManipulationService.sortRecords(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'sortedRecords',
        sortRules: cfg.sortRules || [],
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'sortedRecords',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeSelectFieldsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<SelectFieldsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Select Fields');
  try {
    const result = dataManipulationService.selectFields(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'selectedData',
        fields: cfg.fields || [],
        preserveNestedStructure: Boolean(cfg.preserveNestedStructure),
        missingFieldBehavior: cfg.missingFieldBehavior || 'omit',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'selectedData',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeRenameFieldsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<RenameFieldsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Rename Fields');
  try {
    const result = dataManipulationService.renameFields(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'renamedData',
        mappings: cfg.mappings || [],
        conflictPolicy: cfg.conflictPolicy || 'overwrite',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'renamedData',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeMergeObjectsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<MergeObjectsConfig>;
  const sourceList = Array.isArray(cfg.sourceVariables)
    ? cfg.sourceVariables
    : typeof cfg.sourceVariables === 'string'
    ? String(cfg.sourceVariables)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  if (sourceList.length < 2) {
    throw new ExecutionActionError(
      'MISSING_VARIABLE',
      'Merge Objects requires at least two source variables.'
    );
  }

  const inputs = sourceList.map((name) => resolveSourceVariableValue(ctx, name, 'Merge Objects').value);

  try {
    const result = dataManipulationService.mergeObjects(
      inputs,
      {
        sourceVariables: sourceList,
        variableName: cfg.variableName || 'mergedData',
        mergeMode: cfg.mergeMode || 'deep_object',
        conflictStrategy: cfg.conflictStrategy || 'keep_last',
        arrayMergePolicy: cfg.arrayMergePolicy || 'concat',
        matchKey: cfg.matchKey || '',
        selectedFields: cfg.selectedFields || '',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'mergedData',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeSplitDataNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<SplitDataConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Split Data');
  try {
    const result = dataManipulationService.splitData(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'splitGroups',
        splitMode: cfg.splitMode || 'fixed_size',
        chunkSize: cfg.chunkSize ?? 10,
        groupCount: cfg.groupCount ?? 2,
        splitField: cfg.splitField || '',
        emptyFieldGroupName: cfg.emptyFieldGroupName || 'Uncategorized',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'splitGroups',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeGroupRecordsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<GroupRecordsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Group Records');
  try {
    const result = dataManipulationService.groupRecords(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'groupedRecords',
        groupByFields: cfg.groupByFields || '',
        nestedGrouping: Boolean(cfg.nestedGrouping),
        missingValueLabel: cfg.missingValueLabel || 'Missing',
        includeCounts: Boolean(cfg.includeCounts),
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'groupedRecords',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeAggregateDataNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<AggregateDataConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Aggregate Data');
  try {
    const result = dataManipulationService.aggregateData(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'aggregatedMetrics',
        groupByField: cfg.groupByField || '',
        metrics: cfg.metrics || [],
        invalidNumericPolicy: cfg.invalidNumericPolicy || 'ignore',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'aggregatedMetrics',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

// ============================================================================
// Formatting & Mapping Executors
// ============================================================================

export const executeFormatNumbersNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<FormatNumbersConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Format Numbers');
  try {
    const result = dataFormattingService.formatNumbers(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'formattedNumbers',
        targetFields: cfg.targetFields || '',
        style: cfg.style || 'decimal',
        decimals: cfg.decimals ?? 2,
        locale: cfg.locale || 'en-US',
        currencyCode: cfg.currencyCode || 'USD',
        useGrouping: cfg.useGrouping !== false,
        prefix: cfg.prefix || '',
        suffix: cfg.suffix || '',
        keepOriginalField: Boolean(cfg.keepOriginalField),
        originalSuffix: cfg.originalSuffix || '_raw',
        invalidValueBehavior: cfg.invalidValueBehavior || 'keep',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'formattedNumbers',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeFormatDatesNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<FormatDatesConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Format Dates');
  try {
    const result = dataFormattingService.formatDates(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'formattedDates',
        targetFields: cfg.targetFields || '',
        inputFormat: cfg.inputFormat || 'iso',
        outputFormat: cfg.outputFormat || 'date_only',
        timezone: cfg.timezone || 'UTC',
        locale: cfg.locale || 'en-US',
        invalidDateBehavior: cfg.invalidDateBehavior || 'fail',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'formattedDates',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeReplaceTextNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<ReplaceTextConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Replace Text');
  try {
    const result = dataFormattingService.replaceText(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'replacedData',
        targetFields: cfg.targetFields || '',
        matchMode: cfg.matchMode === 'regex' ? 'regex' : 'exact',
        searchPattern: cfg.searchPattern || '',
        replaceWith: cfg.replaceWith ?? '',
        replaceAll: cfg.replaceAll !== false,
        caseSensitive: Boolean(cfg.caseSensitive),
        regexFlags: cfg.regexFlags || '',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'replacedData',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeExtractTextPatternsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<ExtractTextPatternsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Extract Text Patterns');
  try {
    const result = dataFormattingService.extractTextPatterns(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'extractedPatterns',
        preset: cfg.preset || 'custom',
        pattern: cfg.pattern || '',
        flags: cfg.flags || 'gi',
        captureGroup: cfg.captureGroup ?? 0,
        includeNamedGroups: Boolean(cfg.includeNamedGroups),
        extractAll: cfg.extractAll !== false,
        outputMode: cfg.outputMode || 'matches',
        sourceField: cfg.sourceField || '',
        outputFieldName: cfg.outputFieldName || 'matches',
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'extractedPatterns',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeConvertDataTypesNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<ConvertDataTypesConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Convert Data Types');
  try {
    const result = dataFormattingService.convertDataTypes(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'convertedData',
        rules: cfg.rules || [],
        emptyValuePolicy: cfg.emptyValuePolicy || 'keep_null',
        strictValidation: cfg.strictValidation !== false,
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'convertedData',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeMapColumnsNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<MapColumnsConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Map Columns');
  try {
    const result = dataFormattingService.mapColumns(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'mappedRecords',
        mappings: cfg.mappings || [],
        includeUnmappedFields: Boolean(cfg.includeUnmappedFields),
        overwriteExisting: cfg.overwriteExisting !== false,
        statsVariableName: cfg.statsVariableName,
      },
      ctx.signal
    );
    return finalizeTransformationNode(
      ctx,
      cfg.variableName,
      'mappedRecords',
      cfg.statsVariableName,
      result
    );
  } catch (err) {
    rethrowTransformationError(err);
  }
};

// ============================================================================
// Export Content Generation Executors (NO browser download API calls)
// ============================================================================

export const executeGenerateCsvNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<GenerateCsvConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Generate CSV');
  const filename = resolveDynamicFilename(cfg.filename, 'export.csv', ctx);

  try {
    const res = dataExportService.generateCsv(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'csvContent',
        fileVariableName: cfg.fileVariableName || 'generatedFile',
        filename,
        delimiter: cfg.delimiter || ',',
        quoteChar: cfg.quoteChar || '"',
        lineEnding: cfg.lineEnding || '\r\n',
        includeHeaders: cfg.includeHeaders !== false,
        includeBom: Boolean(cfg.includeBom),
        flattenNestedObjects: cfg.flattenNestedObjects !== false,
        arrayPolicy: cfg.arrayPolicy || 'json',
        emptyValueBehavior: cfg.emptyValueBehavior || 'empty_string',
        columns: cfg.columns || [],
      },
      ctx.signal
    );

    const outVar = (cfg.variableName || 'csvContent').trim() || 'csvContent';
    const fileVar = (cfg.fileVariableName || 'generatedFile').trim() || 'generatedFile';

    setVariableIfValid(ctx, outVar, res.file.content, 'string');
    setVariableIfValid(ctx, fileVar, res.file, 'object');
    ctx.context.generatedFiles ??= {};
    ctx.context.generatedFiles[outVar] = res.file;
    ctx.context.generatedFiles[fileVar] = res.file;
    ctx.context.lastActionOutput = res.file;

    // Never log raw multi-MB file content — log metadata only
    const meta = {
      filename: res.file.filename,
      mimeType: res.file.mimeType,
      size: res.file.size,
      format: res.file.format,
      encoding: res.file.encoding,
      recordCount: res.recordCount,
      columnCount: res.columnCount,
      variableName: outVar,
      fileVariableName: fileVar,
    };

    ctx.log('success', res.summary, undefined, 'export', meta);

    return {
      ok: true,
      summary: res.summary,
      data: meta,
      signal: { type: 'NEXT' },
    };
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeGenerateJsonNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<GenerateJsonConfig>;
  const { value } = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Generate JSON');
  const filename = resolveDynamicFilename(cfg.filename, 'export.json', ctx);

  try {
    const res = dataExportService.generateJson(
      value,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'jsonContent',
        fileVariableName: cfg.fileVariableName || 'generatedFile',
        filename,
        prettyPrint: cfg.prettyPrint !== false,
        indentSpaces: cfg.indentSpaces ?? 2,
        rootMode: cfg.rootMode || 'preserve',
        rootKey: cfg.rootKey || 'records',
        includeFields: cfg.includeFields || '',
        excludeFields: cfg.excludeFields || '',
        flattenNestedObjects: Boolean(cfg.flattenNestedObjects),
      },
      ctx.signal
    );

    const outVar = (cfg.variableName || 'jsonContent').trim() || 'jsonContent';
    const fileVar = (cfg.fileVariableName || 'generatedFile').trim() || 'generatedFile';

    setVariableIfValid(ctx, outVar, res.file.content, 'string');
    setVariableIfValid(ctx, fileVar, res.file, 'object');
    ctx.context.generatedFiles ??= {};
    ctx.context.generatedFiles[outVar] = res.file;
    ctx.context.generatedFiles[fileVar] = res.file;
    ctx.context.lastActionOutput = res.file;

    const meta = {
      filename: res.file.filename,
      mimeType: res.file.mimeType,
      size: res.file.size,
      format: res.file.format,
      encoding: res.file.encoding,
      recordCount: res.recordCount,
      variableName: outVar,
      fileVariableName: fileVar,
    };

    ctx.log('success', res.summary, undefined, 'export', meta);

    return {
      ok: true,
      summary: res.summary,
      data: meta,
      signal: { type: 'NEXT' },
    };
  } catch (err) {
    rethrowTransformationError(err);
  }
};

export const executeGenerateTextFileNode: NodeExecutorFn = async (ctx) => {
  const cfg = (ctx.node.data.config || {}) as Partial<GenerateTextFileConfig>;
  const mode = cfg.contentMode || 'records';
  let sourceVal: unknown = undefined;

  if (mode === 'variable' || mode === 'records') {
    if ((cfg.sourceVariable || '').trim()) {
      sourceVal = resolveSourceVariableValue(ctx, cfg.sourceVariable, 'Generate Text File').value;
    } else if (mode === 'variable') {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        'Generate Text File requires a source variable when contentMode is "variable".'
      );
    } else {
      throw new ExecutionActionError(
        'MISSING_VARIABLE',
        'Generate Text File requires a source variable when contentMode is "records".'
      );
    }
  }

  const filename = resolveDynamicFilename(cfg.filename, 'export.txt', ctx);

  try {
    const res = dataExportService.generateTextFile(
      sourceVal,
      {
        sourceVariable: cfg.sourceVariable || '',
        variableName: cfg.variableName || 'textContent',
        fileVariableName: cfg.fileVariableName || 'generatedFile',
        filename,
        contentMode: mode,
        staticContent: cfg.staticContent || '',
        templateContent: cfg.templateContent || '',
        recordTemplate: cfg.recordTemplate || '',
        recordSeparator: cfg.recordSeparator ?? '\n',
        headerText: cfg.headerText || '',
        footerText: cfg.footerText || '',
        lineEnding: cfg.lineEnding || '\n',
      },
      ctx.variableManager,
      ctx.signal
    );

    const outVar = (cfg.variableName || 'textContent').trim() || 'textContent';
    const fileVar = (cfg.fileVariableName || 'generatedFile').trim() || 'generatedFile';

    setVariableIfValid(ctx, outVar, res.file.content, 'string');
    setVariableIfValid(ctx, fileVar, res.file, 'object');
    ctx.context.generatedFiles ??= {};
    ctx.context.generatedFiles[outVar] = res.file;
    ctx.context.generatedFiles[fileVar] = res.file;
    ctx.context.lastActionOutput = res.file;

    const meta = {
      filename: res.file.filename,
      mimeType: res.file.mimeType,
      size: res.file.size,
      format: res.file.format,
      encoding: res.file.encoding,
      recordCount: res.recordCount,
      variableName: outVar,
      fileVariableName: fileVar,
    };

    ctx.log('success', res.summary, undefined, 'export', meta);

    return {
      ok: true,
      summary: res.summary,
      data: meta,
      signal: { type: 'NEXT' },
    };
  } catch (err) {
    rethrowTransformationError(err);
  }
};
