import {
  ExtractAttributeConfig,
  ExtractElementInfoConfig,
  ExtractImageUrlConfig,
  ExtractLinkConfig,
  ExtractMultipleConfig,
  ExtractTextConfig,
  VariableType,
} from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import { NodeActionResult, NodeExecutorContext } from '../types';
import {
  formatVariableForLog,
  hasDynamicReferences,
  inferVariableType,
  isValidVariableName,
  resolveDynamicString,
  VariableManager,
} from '../variables';

export function getVarManager(ctx: NodeExecutorContext): VariableManager {
  if (ctx.variableManager) return ctx.variableManager;
  const fallback = new VariableManager();
  for (const [k, v] of Object.entries(ctx.context.variables || {})) {
    fallback.setVariable(k, v);
  }
  return fallback;
}

export function storeExtractionResult(
  ctx: NodeExecutorContext,
  vm: VariableManager,
  variableName: string | undefined,
  value: unknown,
  explicitType?: VariableType
): void {
  ctx.context.lastActionOutput = value;
  const trimmed = (variableName || '').trim();
  if (!trimmed) {
    throw new ExecutionActionError(
      'INVALID_VARIABLE',
      'Extraction block requires a valid target variable name.'
    );
  }

  if (!isValidVariableName(trimmed)) {
    throw new ExecutionActionError(
      'INVALID_VARIABLE',
      `Invalid target variable name "${variableName}". Use letters, numbers, and underscores only (quickflow_* reserved).`
    );
  }

  const existed = vm.hasVariable(trimmed);
  const resolvedType = explicitType ?? inferVariableType(value);
  const entry = vm.setVariable(trimmed, value, {
    type: resolvedType,
    sourceNodeId: ctx.node.id,
  });
  ctx.context.variables = vm.toRecord();
  ctx.context.variableEntries = vm.toEntryRecord();

  ctx.log(
    'info',
    `Variable ${existed ? 'updated' : 'created'}: "${entry.name}" (${entry.type}) = ${formatVariableForLog(entry.value, entry.sensitive)}`,
    undefined,
    'variable'
  );
}

export function resolveSelector(
  rawSelector: unknown,
  label: string,
  vm: VariableManager,
  ctx: NodeExecutorContext
): string {
  const raw = typeof rawSelector === 'string' ? rawSelector.trim() : '';
  if (!raw) {
    throw new ExecutionActionError('INVALID_SELECTOR', `${label} node requires a selector.`);
  }
  const resolved = hasDynamicReferences(raw) ? resolveDynamicString(raw, vm).trim() : raw;
  if (!resolved) {
    throw new ExecutionActionError(
      'INVALID_SELECTOR',
      `${label} dynamic selector "${raw}" resolved to empty string.`
    );
  }
  if (raw !== resolved) {
    ctx.log('info', `Resolved dynamic selector for ${label}: ${resolved}`, undefined, 'variable');
  }
  return resolved;
}

export function createExtractTextExecutor(actions: BrowserActionService) {
  return async function executeExtractTextNode(ctx: NodeExecutorContext): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractTextConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Text', vm, ctx);

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting text (${cfg.mode || 'innerText'}) from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractText(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        mode: cfg.mode === 'textContent' ? 'textContent' : 'innerText',
        trimWhitespace: cfg.trimWhitespace !== false,
        normalizeWhitespace: cfg.normalizeWhitespace !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    const text = typeof res.extractedValue === 'string' ? res.extractedValue : String(res.value ?? '');
    storeExtractionResult(ctx, vm, cfg.variableName, text, 'string');

    const preview = text.length > 80 ? `${text.slice(0, 77)}...` : text;
    ctx.log(
      'success',
      `Extract Text -> $${cfg.variableName} (${res.matchCount ?? 0} match(es)): "${preview}"`
    );

    return {
      ok: true,
      summary: `Extracted "${preview}"`,
      data: {
        tabId,
        selector,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
        value: text,
        tagName: res.tagName,
      },
    };
  };
}

export function createExtractMultipleExecutor(actions: BrowserActionService) {
  return async function executeExtractMultipleNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractMultipleConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Multiple Elements', vm, ctx);

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting multiple elements matching "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractMultiple(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        mode: cfg.mode === 'textContent' ? 'textContent' : 'innerText',
        maxElements: typeof cfg.maxElements === 'number' ? cfg.maxElements : 50,
        trimWhitespace: cfg.trimWhitespace !== false,
        normalizeWhitespace: cfg.normalizeWhitespace !== false,
        waitForElement: Boolean(cfg.waitForElement),
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: Boolean(cfg.required),
      },
      ctx.signal
    );

    const items = Array.isArray(res.extractedValue) ? res.extractedValue : [];
    storeExtractionResult(ctx, vm, cfg.variableName, items, 'array');

    ctx.log(
      'success',
      `Extract Multiple Elements -> $${cfg.variableName} (${items.length} item(s), ${res.matchCount ?? items.length} matched)`
    );

    return {
      ok: true,
      summary: `Extracted ${items.length} item(s)`,
      data: {
        tabId,
        selector,
        count: items.length,
        matchCount: res.matchCount ?? items.length,
        variableName: cfg.variableName,
        items,
      },
    };
  };
}

export function createExtractLinkExecutor(actions: BrowserActionService) {
  return async function executeExtractLinkNode(ctx: NodeExecutorContext): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractLinkConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Link', vm, ctx);

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting link data from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractLink(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        includeText: cfg.includeText !== false,
        includeUrl: cfg.includeUrl !== false,
        includeHref: cfg.includeHref !== false,
        trimWhitespace: cfg.trimWhitespace !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    const linkData =
      res.extractedValue !== undefined && res.extractedValue !== null
        ? res.extractedValue
        : null;
    storeExtractionResult(ctx, vm, cfg.variableName, linkData, linkData === null ? 'null' : 'object');

    ctx.log(
      'success',
      `Extract Link -> $${cfg.variableName} (${res.matchCount ?? 0} match(es)): ${res.textPreview || 'null'}`
    );

    return {
      ok: true,
      summary: res.textPreview ? `Link: ${res.textPreview}` : 'No link found',
      data: {
        tabId,
        selector,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
        extractedValue: linkData,
      },
    };
  };
}

export function createExtractImageUrlExecutor(actions: BrowserActionService) {
  return async function executeExtractImageUrlNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractImageUrlConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Image URL', vm, ctx);
    const rawLazy = typeof cfg.lazyAttribute === 'string' ? cfg.lazyAttribute.trim() : '';
    const lazyAttribute =
      rawLazy && hasDynamicReferences(rawLazy) ? resolveDynamicString(rawLazy, vm).trim() : rawLazy;

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting image URL(s) from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractImageUrl(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        includeSrc: cfg.includeSrc !== false,
        includeRawSrc: cfg.includeRawSrc !== false,
        includeAlt: cfg.includeAlt !== false,
        includeTitle: Boolean(cfg.includeTitle),
        lazyAttribute,
        multiple: Boolean(cfg.multiple),
        maxElements: typeof cfg.maxElements === 'number' ? cfg.maxElements : 50,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    const extracted =
      res.extractedValue !== undefined
        ? res.extractedValue
        : cfg.multiple
        ? []
        : null;
    const varType: VariableType = Array.isArray(extracted)
      ? 'array'
      : extracted === null
      ? 'null'
      : 'object';
    storeExtractionResult(ctx, vm, cfg.variableName, extracted, varType);

    ctx.log(
      'success',
      `Extract Image URL -> $${cfg.variableName} (${res.count ?? 0} image(s), ${res.matchCount ?? 0} matched)`
    );

    return {
      ok: true,
      summary: cfg.multiple
        ? `Extracted ${Array.isArray(extracted) ? extracted.length : 0} image(s)`
        : res.textPreview || 'No image found',
      data: {
        tabId,
        selector,
        count: res.count ?? 0,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
        extractedValue: extracted,
      },
    };
  };
}

export function createExtractAttributeExecutor(actions: BrowserActionService) {
  return async function executeExtractAttributeNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractAttributeConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Attribute', vm, ctx);

    const rawAttr = typeof cfg.attributeName === 'string' ? cfg.attributeName.trim() : '';
    const attributeName =
      rawAttr && hasDynamicReferences(rawAttr) ? resolveDynamicString(rawAttr, vm).trim() : rawAttr;
    if (!attributeName) {
      throw new ExecutionActionError(
        'INVALID_ATTRIBUTE',
        'Extract Attribute node requires a non-empty attribute name.'
      );
    }

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting attribute "@${attributeName}" from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractAttribute(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        attributeName,
        multiple: Boolean(cfg.multiple),
        maxElements: typeof cfg.maxElements === 'number' ? cfg.maxElements : 50,
        trimWhitespace: cfg.trimWhitespace !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    const extracted =
      res.extractedValue !== undefined
        ? res.extractedValue
        : cfg.multiple
        ? []
        : null;
    const varType: VariableType = Array.isArray(extracted)
      ? 'array'
      : extracted === null
      ? 'null'
      : 'string';
    storeExtractionResult(ctx, vm, cfg.variableName, extracted, varType);

    ctx.log(
      'success',
      `Extract Attribute @${attributeName} -> $${cfg.variableName} (${res.matchCount ?? 0} match(es)): ${res.textPreview || 'null'}`
    );

    return {
      ok: true,
      summary: `@${attributeName} -> ${res.textPreview || 'null'}`,
      data: {
        tabId,
        selector,
        attributeName,
        count: res.count ?? 0,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
        extractedValue: extracted,
      },
    };
  };
}

export function createExtractElementInfoExecutor(actions: BrowserActionService) {
  return async function executeExtractElementInfoNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ExtractElementInfoConfig>;
    const vm = getVarManager(ctx);
    const selector = resolveSelector(cfg.selector, 'Extract Element Information', vm, ctx);

    const rawAttrs = Array.isArray(cfg.attributeNames)
      ? cfg.attributeNames.map((a) => String(a).trim()).filter(Boolean)
      : typeof cfg.attributeNames === 'string'
      ? cfg.attributeNames
          .split(',')
          .map((a) => a.trim())
          .filter(Boolean)
      : undefined;

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting element metadata from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeExtractElementInfo(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        includeTagName: cfg.includeTagName !== false,
        includeText: cfg.includeText !== false,
        includeId: cfg.includeId !== false,
        includeClasses: cfg.includeClasses !== false,
        includeAttributes: cfg.includeAttributes !== false,
        attributeNames: rawAttrs,
        includeUrl: cfg.includeUrl !== false,
        trimWhitespace: cfg.trimWhitespace !== false,
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        required: cfg.required !== false,
      },
      ctx.signal
    );

    const info =
      res.extractedValue !== undefined && res.extractedValue !== null
        ? res.extractedValue
        : null;
    storeExtractionResult(ctx, vm, cfg.variableName, info, info === null ? 'null' : 'object');

    ctx.log(
      'success',
      `Extract Element Info -> $${cfg.variableName} (${res.matchCount ?? 0} match(es)): ${res.textPreview || 'null'}`
    );

    return {
      ok: true,
      summary: res.textPreview || 'Element info captured',
      data: {
        tabId,
        selector,
        matchCount: res.matchCount ?? 0,
        variableName: cfg.variableName,
        extractedValue: info,
      },
    };
  };
}
