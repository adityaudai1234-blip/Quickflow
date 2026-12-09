import {
  BuildStructuredObjectConfig,
  ExtractHtmlTableConfig,
  ExtractJsonLdConfig,
  ExtractMetaTagsConfig,
  ExtractMicrodataConfig,
  ExtractOpenGraphConfig,
  ExtractRepeatingRecordsConfig,
  ExtractTableColumnsConfig,
  ExtractTableRowsConfig,
  VariableType,
} from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { NodeActionResult, NodeExecutorContext } from '../types';
import { hasDynamicReferences, resolveDynamicString } from '../variables';
import {
  getVarManager,
  resolveSelector,
  storeExtractionResult,
} from './extractionExecutors';
import { buildStructuredObject } from './StructuredObjectBuilder';

function splitCsvOrArray(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim()).filter(Boolean);
  }
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function logWarningsIfAny(ctx: NodeExecutorContext, label: string, warnings?: string[]): void {
  if (!Array.isArray(warnings) || warnings.length === 0) return;
  for (const w of warnings.slice(0, 5)) {
    ctx.log('warning', `${label}: ${w}`);
  }
}

export function createExtractHtmlTableExecutor(actions: BrowserActionService) {
  return async function executeExtractHtmlTableNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractHtmlTableConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract HTML Table', vm, ctx);

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting HTML table from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractHtmlTable(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        hasHeaders: cfg.hasHeaders !== false,
        headerRowIndex: typeof cfg.headerRowIndex === 'number' ? cfg.headerRowIndex : 0,
        includeFooter: Boolean(cfg.includeFooter),
        outputFormat:
          cfg.outputFormat === 'objects' || cfg.outputFormat === 'arrays'
            ? cfg.outputFormat
            : 'structured',
        maxRows: typeof cfg.maxRows === 'number' ? cfg.maxRows : 200,
        trimWhitespace: cfg.trimWhitespace !== false,
        normalizeWhitespace: cfg.normalizeWhitespace !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract HTML Table', res.warnings);

    const value = res.extractedValue ?? null;
    const varType: VariableType = Array.isArray(value)
      ? 'array'
      : value === null
      ? 'null'
      : 'object';
    storeExtractionResult(ctx, vm, cfg.variableName, value, varType);

    ctx.log(
      'success',
      `Extract HTML Table -> $${cfg.variableName} (${res.count ?? 0} rows, ${(res.headers || []).length} columns)`
    );

    return {
      ok: true,
      summary: res.textPreview || `Extracted ${res.count ?? 0} table rows`,
      data: {
        tabId,
        selector,
        count: res.count ?? 0,
        headers: res.headers || [],
        warnings: res.warnings || [],
        variableName: cfg.variableName,
      },
    };
  };
}

export function createExtractTableRowsExecutor(actions: BrowserActionService) {
  return async function executeExtractTableRowsNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractTableRowsConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Table Rows', vm, ctx);

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting table rows from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractTableRows(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        hasHeaders: cfg.hasHeaders !== false,
        headerRowIndex: typeof cfg.headerRowIndex === 'number' ? cfg.headerRowIndex : 0,
        startRow: typeof cfg.startRow === 'number' ? cfg.startRow : 0,
        maxRows: typeof cfg.maxRows === 'number' ? cfg.maxRows : 100,
        rowFormat: cfg.rowFormat === 'arrays' ? 'arrays' : 'objects',
        trimWhitespace: cfg.trimWhitespace !== false,
        normalizeWhitespace: cfg.normalizeWhitespace !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract Table Rows', res.warnings);

    const rows = Array.isArray(res.extractedValue) ? res.extractedValue : [];
    storeExtractionResult(ctx, vm, cfg.variableName, rows, 'array');

    ctx.log(
      'success',
      `Extract Table Rows -> $${cfg.variableName} (${rows.length} row(s))`
    );

    return {
      ok: true,
      summary: `Extracted ${rows.length} row(s)`,
      data: {
        tabId,
        selector,
        count: rows.length,
        headers: res.headers || [],
        warnings: res.warnings || [],
        variableName: cfg.variableName,
      },
    };
  };
}

export function createExtractTableColumnsExecutor(actions: BrowserActionService) {
  return async function executeExtractTableColumnsNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractTableColumnsConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Table Columns', vm, ctx);

    const columnNames = splitCsvOrArray(cfg.columnNames).map((c) =>
      hasDynamicReferences(c) ? resolveDynamicString(c, vm).trim() : c
    );

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting table columns from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractTableColumns(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        columnNames,
        hasHeaders: cfg.hasHeaders !== false,
        headerRowIndex: typeof cfg.headerRowIndex === 'number' ? cfg.headerRowIndex : 0,
        maxRows: typeof cfg.maxRows === 'number' ? cfg.maxRows : 200,
        outputMode: cfg.outputMode === 'single_array' ? 'single_array' : 'map',
        trimWhitespace: cfg.trimWhitespace !== false,
        normalizeWhitespace: cfg.normalizeWhitespace !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract Table Columns', res.warnings);

    const val = res.extractedValue ?? (cfg.outputMode === 'single_array' ? [] : {});
    const varType: VariableType = Array.isArray(val) ? 'array' : 'object';
    storeExtractionResult(ctx, vm, cfg.variableName, val, varType);

    ctx.log(
      'success',
      `Extract Table Columns -> $${cfg.variableName} (${(res.headers || []).length} col(s), ${res.count ?? 0} rows)`
    );

    return {
      ok: true,
      summary: res.textPreview || `Extracted ${(res.headers || []).length} column(s)`,
      data: {
        tabId,
        selector,
        count: res.count ?? 0,
        headers: res.headers || [],
        warnings: res.warnings || [],
        variableName: cfg.variableName,
      },
    };
  };
}

export function createExtractJsonLdExecutor(actions: BrowserActionService) {
  return async function executeExtractJsonLdNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractJsonLdConfig>;
    const vm = getVarManager(ctx);

    const schemaType =
      typeof cfg.schemaType === 'string' && hasDynamicReferences(cfg.schemaType)
        ? resolveDynamicString(cfg.schemaType, vm).trim()
        : (cfg.schemaType || '').trim();

    const jsonPath =
      typeof cfg.jsonPath === 'string' && hasDynamicReferences(cfg.jsonPath)
        ? resolveDynamicString(cfg.jsonPath, vm).trim()
        : (cfg.jsonPath || '').trim();

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting JSON-LD structured data on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractJsonLd(
      tabId,
      {
        schemaType,
        index: typeof cfg.index === 'number' ? cfg.index : 0,
        extractAll: Boolean(cfg.extractAll),
        jsonPath,
        selectedFields: splitCsvOrArray(cfg.selectedFields),
        flattenGraph: cfg.flattenGraph !== false,
        maxOutputBytes: typeof cfg.maxOutputBytes === 'number' ? cfg.maxOutputBytes : 262144,
        required: Boolean(cfg.required),
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract JSON-LD', res.warnings);

    const val = res.extractedValue !== undefined ? res.extractedValue : null;
    storeExtractionResult(ctx, vm, cfg.variableName, val);

    ctx.log(
      'success',
      `Extract JSON-LD -> $${cfg.variableName} (${res.matchCount ?? 0} block(s) matched)`
    );

    return {
      ok: true,
      summary: res.found
        ? `Extracted JSON-LD (${res.matchCount ?? 1} match(es))`
        : 'No matching JSON-LD found',
      data: {
        tabId,
        matchCount: res.matchCount ?? 0,
        warnings: res.warnings || [],
        variableName: cfg.variableName,
      },
    };
  };
}

export function createExtractMicrodataExecutor(actions: BrowserActionService) {
  return async function executeExtractMicrodataNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractMicrodataConfig>;
    const vm = getVarManager(ctx);

    const rootSelector =
      typeof cfg.rootSelector === 'string' && hasDynamicReferences(cfg.rootSelector)
        ? resolveDynamicString(cfg.rootSelector, vm).trim()
        : (cfg.rootSelector || '').trim();

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting HTML Microdata on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractMicrodata(
      tabId,
      {
        itemTypeFilter: (cfg.itemTypeFilter || '').trim(),
        rootSelector,
        multiple: cfg.multiple !== false,
        maxItems: typeof cfg.maxItems === 'number' ? cfg.maxItems : 50,
        includeAttributes: cfg.includeAttributes !== false,
        trimWhitespace: cfg.trimWhitespace !== false,
        required: Boolean(cfg.required),
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract Microdata', res.warnings);

    const val = res.extractedValue ?? (cfg.multiple !== false ? [] : null);
    storeExtractionResult(ctx, vm, cfg.variableName, val);

    ctx.log(
      'success',
      `Extract Microdata -> $${cfg.variableName} (${res.count ?? 0} item(s))`
    );

    return {
      ok: true,
      summary: `Extracted ${res.count ?? 0} Microdata item(s)`,
      data: {
        tabId,
        count: res.count ?? 0,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
      },
    };
  };
}

export function createExtractOpenGraphExecutor(actions: BrowserActionService) {
  return async function executeExtractOpenGraphNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractOpenGraphConfig>;
    const vm = getVarManager(ctx);

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting Open Graph metadata on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractOpenGraph(
      tabId,
      {
        properties: splitCsvOrArray(cfg.properties),
        resolveUrls: cfg.resolveUrls !== false,
        stripPrefix: Boolean(cfg.stripPrefix),
        required: Boolean(cfg.required),
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract Open Graph Metadata', res.warnings);

    const val = res.extractedValue && typeof res.extractedValue === 'object' ? res.extractedValue : {};
    storeExtractionResult(ctx, vm, cfg.variableName, val, 'object');

    ctx.log(
      'success',
      `Extract Open Graph -> $${cfg.variableName} (${res.count ?? 0} key(s))`
    );

    return {
      ok: true,
      summary: `Extracted ${res.count ?? 0} Open Graph tag(s)`,
      data: {
        tabId,
        count: res.count ?? 0,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
      },
    };
  };
}

export function createExtractMetaTagsExecutor(actions: BrowserActionService) {
  return async function executeExtractMetaTagsNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractMetaTagsConfig>;
    const vm = getVarManager(ctx);

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting page <meta> tags on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractMetaTags(
      tabId,
      {
        filterNames: splitCsvOrArray(cfg.filterNames),
        includeStandard: cfg.includeStandard !== false,
        includeProperty: cfg.includeProperty !== false,
        includeHttpEquiv: Boolean(cfg.includeHttpEquiv),
        preserveMultiple: cfg.preserveMultiple !== false,
        required: Boolean(cfg.required),
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract Meta Tags', res.warnings);

    const val = res.extractedValue && typeof res.extractedValue === 'object' ? res.extractedValue : {};
    storeExtractionResult(ctx, vm, cfg.variableName, val, 'object');

    ctx.log(
      'success',
      `Extract Meta Tags -> $${cfg.variableName} (${res.count ?? 0} key(s))`
    );

    return {
      ok: true,
      summary: `Extracted ${res.count ?? 0} meta tag key(s)`,
      data: {
        tabId,
        count: res.count ?? 0,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
      },
    };
  };
}

export function createExtractRepeatingRecordsExecutor(actions: BrowserActionService) {
  return async function executeExtractRepeatingRecordsNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractRepeatingRecordsConfig>;
    const vm = getVarManager(ctx);
    const containerSelector = resolveSelector(
      cfg.containerSelector,
      'Extract Repeating Records',
      vm,
      ctx
    );

    const resolvedFields = Array.isArray(cfg.fields)
      ? cfg.fields.map((f) => ({
          ...f,
          selector:
            typeof f.selector === 'string' && hasDynamicReferences(f.selector)
              ? resolveDynamicString(f.selector, vm).trim()
              : f.selector,
          attributeName:
            typeof f.attributeName === 'string' && hasDynamicReferences(f.attributeName)
              ? resolveDynamicString(f.attributeName, vm).trim()
              : f.attributeName,
        }))
      : [];

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log(
      'info',
      `Extracting repeating records (${resolvedFields.length} fields) from "${containerSelector}" on tab #${tabId}...`
    );

    const res = await actions.contentBridge.executeExtractRepeatingRecords(
      tabId,
      {
        containerSelector,
        containerSelectorType: cfg.containerSelectorType || 'css',
        fields: resolvedFields,
        maxRecords: typeof cfg.maxRecords === 'number' ? cfg.maxRecords : 50,
        skipEmptyRecords: cfg.skipEmptyRecords !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: Boolean(cfg.required),
      },
      ctx.signal
    );

    logWarningsIfAny(ctx, 'Extract Repeating Records', res.warnings);

    const records = Array.isArray(res.extractedValue) ? res.extractedValue : [];
    storeExtractionResult(ctx, vm, cfg.variableName, records, 'array');

    ctx.log(
      'success',
      `Extract Repeating Records -> $${cfg.variableName} (${records.length} record(s) from ${res.matchCount ?? 0} container(s))`
    );

    return {
      ok: true,
      summary: `Extracted ${records.length} record(s)`,
      data: {
        tabId,
        selector: containerSelector,
        count: records.length,
        matchCount: res.matchCount ?? 0,
        headers: res.headers || [],
        warnings: res.warnings || [],
        variableName: cfg.variableName,
      },
    };
  };
}

export async function executeBuildStructuredObjectNode(
  ctx: NodeExecutorContext
): Promise<NodeActionResult> {
  const cfg = (ctx.node.data.config || {}) as Partial<BuildStructuredObjectConfig>;
  const vm = getVarManager(ctx);

  const built = buildStructuredObject(cfg, vm, { allowMissingAsNull: false });
  logWarningsIfAny(ctx, 'Build Structured Object', built.warnings);

  const varType: VariableType = Array.isArray(built.value)
    ? 'array'
    : built.value === null
    ? 'null'
    : typeof built.value === 'object'
    ? 'object'
    : (typeof built.value as VariableType);

  storeExtractionResult(ctx, vm, cfg.variableName, built.value, varType);

  ctx.log(
    'success',
    `Build Structured Object -> $${cfg.variableName} (${built.fieldCount} fields, ${built.byteSize} bytes)`
  );

  return {
    ok: true,
    summary: `Built ${varType} (${built.fieldCount} fields)`,
    data: {
      variableName: cfg.variableName,
      fieldCount: built.fieldCount,
      byteSize: built.byteSize,
      warnings: built.warnings,
    },
  };
}
