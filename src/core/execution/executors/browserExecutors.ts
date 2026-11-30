import {
  ClickElementConfig,
  GetAttributeConfig,
  GetElementCountConfig,
  GetInputValueConfig,
  GetTextConfig,
  NavigateConfig,
  NewTabConfig,
  TypeTextConfig,
} from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import { sanitizeTypedTextForLog } from '../ExecutionLogger';
import { NodeActionResult, NodeExecutorContext } from '../types';
import {
  formatVariableForLog,
  hasDynamicReferences,
  isValidVariableName,
  resolveDynamicString,
  VariableManager,
} from '../variables';

function getVarManager(ctx: NodeExecutorContext): VariableManager {
  if (ctx.variableManager) return ctx.variableManager;
  const fallback = new VariableManager();
  for (const [k, v] of Object.entries(ctx.context.variables || {})) {
    fallback.setVariable(k, v);
  }
  return fallback;
}

function storeExtractedVariable(
  ctx: NodeExecutorContext,
  vm: VariableManager,
  variableName: string | undefined,
  value: unknown,
  explicitType?: 'string' | 'number' | 'boolean'
): void {
  ctx.context.lastActionOutput = value;
  const trimmed = (variableName || '').trim();
  if (!trimmed) return;

  if (!isValidVariableName(trimmed)) {
    throw new ExecutionActionError(
      'INVALID_VARIABLE',
      `Invalid target variable name "${variableName}". Use letters, numbers, and underscores only.`
    );
  }

  const existed = vm.hasVariable(trimmed);
  const entry = vm.setVariable(trimmed, value, {
    type: explicitType,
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

export function createNewTabExecutor(actions: BrowserActionService) {
  return async function executeNewTabNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<NewTabConfig>;
    const vm = getVarManager(ctx);
    const active = cfg.destinationMode ? cfg.destinationMode === 'foreground' : cfg.active !== false;
    const rawUrl = typeof cfg.url === 'string' ? cfg.url.trim() : '';
    const url = rawUrl && hasDynamicReferences(rawUrl) ? resolveDynamicString(rawUrl, vm).trim() : rawUrl;

    if (rawUrl && rawUrl !== url) {
      ctx.log('info', `Variable reference resolved for New Tab URL: ${url}`, undefined, 'variable');
    }

    ctx.log('info', url ? `Opening new browser tab at ${url}...` : 'Opening new blank browser tab...');
    const tab = await actions.createNewTab({ url: url || undefined, active }, ctx.signal);

    if (tab.id !== null) {
      ctx.context.currentTabId = tab.id;
      if (!ctx.context.createdTabIds.includes(tab.id)) {
        ctx.context.createdTabIds.push(tab.id);
      }
    }

    ctx.context.lastActionOutput = tab.url || '';
    ctx.log('success', `Browser action executed: opened tab #${tab.id}${tab.url ? ` (${tab.url})` : ''}.`);
    return {
      ok: true,
      summary: `Opened tab #${tab.id}`,
      data: { tabId: tab.id, url: tab.url, active },
    };
  };
}

export function createNavigateExecutor(actions: BrowserActionService) {
  return async function executeNavigateNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<NavigateConfig>;
    const vm = getVarManager(ctx);
    const rawUrl = typeof cfg.url === 'string' ? cfg.url.trim() : '';
    if (!rawUrl) {
      throw new ExecutionActionError('INVALID_URL', 'Navigate URL node requires a target URL.');
    }

    const url = hasDynamicReferences(rawUrl) ? resolveDynamicString(rawUrl, vm).trim() : rawUrl;
    if (rawUrl !== url) {
      ctx.log('info', `Variable reference resolved for Navigate URL: ${url}`, undefined, 'variable');
    }

    const waitForLoad = cfg.waitForLoad !== false;
    const timeoutMs = typeof cfg.timeoutMs === 'number' && cfg.timeoutMs > 0 ? cfg.timeoutMs : 15000;

    let targetTabId: number;
    if (cfg.targetTab === 'new') {
      const created = await actions.createNewTab({ url, active: true }, ctx.signal);
      if (created.id === null) {
        throw new ExecutionActionError('BROWSER_API_FAILURE', 'Failed to create tab for navigation.');
      }
      targetTabId = created.id;
      ctx.context.currentTabId = targetTabId;
      if (!ctx.context.createdTabIds.includes(targetTabId)) {
        ctx.context.createdTabIds.push(targetTabId);
      }
    } else {
      targetTabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
      ctx.context.currentTabId = targetTabId;
    }

    ctx.log(
      'info',
      `Navigating tab #${targetTabId} to ${url} (${waitForLoad ? 'wait for load' : 'navigation initiated'})...`
    );

    const updatedTab = await actions.navigateTab(
      targetTabId,
      url,
      waitForLoad,
      timeoutMs,
      ctx.signal
    );

    ctx.context.lastActionOutput = updatedTab.url || url;
    ctx.log('success', `Navigation completed on tab #${targetTabId}: ${updatedTab.url || url}`);
    return {
      ok: true,
      summary: `Navigated tab #${targetTabId} to ${url}`,
      data: { tabId: targetTabId, url: updatedTab.url || url, waitForLoad },
    };
  };
}

export function createClickElementExecutor(actions: BrowserActionService) {
  return async function executeClickElementNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<ClickElementConfig>;
    const vm = getVarManager(ctx);
    const rawSelector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!rawSelector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Click Element node requires a CSS selector.');
    }

    const selector = hasDynamicReferences(rawSelector)
      ? resolveDynamicString(rawSelector, vm).trim()
      : rawSelector;
    if (rawSelector !== selector) {
      ctx.log('info', `Variable reference resolved for selector: ${selector}`, undefined, 'variable');
    }

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Clicking element "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeClick(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        clickType: cfg.clickType || 'single',
        waitForElement: cfg.waitForElement !== false,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
        delayBeforeMs: typeof cfg.delayBeforeMs === 'number' ? cfg.delayBeforeMs : 0,
      },
      ctx.signal
    );

    ctx.context.lastActionOutput = res.textPreview ?? '';
    ctx.log('success', `Browser action executed: clicked <${res.tagName || 'element'}> matching "${selector}".`);
    return {
      ok: true,
      summary: `Clicked "${selector}"`,
      data: { tabId, selector, tagName: res.tagName, textPreview: res.textPreview },
    };
  };
}

export function createTypeTextExecutor(actions: BrowserActionService) {
  return async function executeTypeTextNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<TypeTextConfig>;
    const vm = getVarManager(ctx);
    const rawSelector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!rawSelector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Type Text node requires a CSS selector.');
    }

    const selector = hasDynamicReferences(rawSelector)
      ? resolveDynamicString(rawSelector, vm).trim()
      : rawSelector;
    const rawText = typeof cfg.text === 'string' ? cfg.text : '';
    const text = hasDynamicReferences(rawText) ? resolveDynamicString(rawText, vm) : rawText;

    const sensitiveVarNames = new Set(
      vm
        .listVariables()
        .filter((v) => v.sensitive)
        .map((v) => v.name)
    );
    const referencesSensitiveVar = Array.from(sensitiveVarNames).some((name) =>
      new RegExp(`\\{\\{\\s*${name}(?:\\.|\\s|\\}\\})`).test(rawText)
    );

    if (rawText !== text) {
      ctx.log('info', `Variable reference resolved for Type Text input (${text.length} chars).`, undefined, 'variable');
    }

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    const safePreview = referencesSensitiveVar
      ? '[REDACTED (sensitive variable)]'
      : sanitizeTypedTextForLog(selector, text);
    ctx.log('info', `Typing ${safePreview} into "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeType(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        text,
        clearExisting: cfg.clearExisting !== false,
        typingDelayMs: typeof cfg.typingDelayMs === 'number' ? cfg.typingDelayMs : 0,
        waitForElement: true,
        timeoutMs: 5000,
      },
      ctx.signal
    );

    ctx.context.lastActionOutput = referencesSensitiveVar ? '[REDACTED]' : text;
    ctx.log('success', `Browser action executed: entered ${text.length} character(s) into "${selector}".`);
    return {
      ok: true,
      summary: `Typed ${text.length} chars into "${selector}"`,
      data: { tabId, selector, length: text.length, tagName: res.tagName },
    };
  };
}

export function createGetTextExecutor(actions: BrowserActionService) {
  return async function executeGetTextNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<GetTextConfig>;
    const vm = getVarManager(ctx);
    const rawSelector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!rawSelector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Get Text node requires a CSS selector.');
    }

    const selector = hasDynamicReferences(rawSelector)
      ? resolveDynamicString(rawSelector, vm).trim()
      : rawSelector;

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting text from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeGetText(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        extractAttribute: cfg.extractAttribute || 'innerText',
        trimWhitespace: cfg.trimWhitespace !== false,
        waitForElement: true,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
      },
      ctx.signal
    );

    const extractedValue = res.value ?? '';
    storeExtractedVariable(ctx, vm, cfg.variableName, extractedValue, 'string');

    const preview = extractedValue.length > 80 ? `${extractedValue.slice(0, 77)}...` : extractedValue;
    ctx.log('success', `Extracted text from "${selector}": "${preview}"`);

    return {
      ok: true,
      summary: `Extracted "${preview}"`,
      data: {
        tabId,
        selector,
        value: extractedValue,
        variableName: cfg.variableName,
        length: extractedValue.length,
        tagName: res.tagName,
      },
    };
  };
}

export function createGetAttributeExecutor(actions: BrowserActionService) {
  return async function executeGetAttributeNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<GetAttributeConfig>;
    const vm = getVarManager(ctx);
    const rawSelector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    const attributeName = typeof cfg.attributeName === 'string' ? cfg.attributeName.trim() : '';
    if (!rawSelector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Get Attribute node requires a CSS selector.');
    }
    if (!attributeName) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Get Attribute node requires an attribute name.');
    }

    const selector = hasDynamicReferences(rawSelector)
      ? resolveDynamicString(rawSelector, vm).trim()
      : rawSelector;

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Extracting attribute "${attributeName}" from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeGetAttribute(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        attributeName,
        trimWhitespace: cfg.trimWhitespace !== false,
        waitForElement: true,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
      },
      ctx.signal
    );

    const extractedValue = res.value ?? '';
    storeExtractedVariable(ctx, vm, cfg.variableName, extractedValue, 'string');

    const preview = extractedValue.length > 80 ? `${extractedValue.slice(0, 77)}...` : extractedValue;
    ctx.log('success', `Extracted [${attributeName}] from "${selector}": "${preview}"`);

    return {
      ok: true,
      summary: `${attributeName}="${preview}"`,
      data: {
        tabId,
        selector,
        attributeName,
        value: extractedValue,
        variableName: cfg.variableName,
        tagName: res.tagName,
      },
    };
  };
}

export function createGetInputValueExecutor(actions: BrowserActionService) {
  return async function executeGetInputValueNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<GetInputValueConfig>;
    const vm = getVarManager(ctx);
    const rawSelector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!rawSelector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Get Input Value node requires a CSS selector.');
    }

    const selector = hasDynamicReferences(rawSelector)
      ? resolveDynamicString(rawSelector, vm).trim()
      : rawSelector;

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Reading form input value from "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeGetInputValue(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
        trimWhitespace: cfg.trimWhitespace !== false,
        waitForElement: true,
        timeoutMs: typeof cfg.timeoutMs === 'number' ? cfg.timeoutMs : 5000,
      },
      ctx.signal
    );

    const finalValue = typeof res.checked === 'boolean' ? res.checked : (res.value ?? '');
    const explicitType = typeof finalValue === 'boolean' ? 'boolean' : 'string';
    storeExtractedVariable(ctx, vm, cfg.variableName, finalValue, explicitType);

    ctx.log('success', `Extracted input value from "${selector}": ${formatVariableForLog(finalValue)}`);

    return {
      ok: true,
      summary: `Input value = ${formatVariableForLog(finalValue)}`,
      data: {
        tabId,
        selector,
        value: finalValue,
        checked: res.checked,
        variableName: cfg.variableName,
        tagName: res.tagName,
      },
    };
  };
}

export function createGetElementCountExecutor(actions: BrowserActionService) {
  return async function executeGetElementCountNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<GetElementCountConfig>;
    const vm = getVarManager(ctx);
    const rawSelector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!rawSelector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Get Element Count node requires a CSS selector.');
    }

    const selector = hasDynamicReferences(rawSelector)
      ? resolveDynamicString(rawSelector, vm).trim()
      : rawSelector;

    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    ctx.log('info', `Counting elements matching "${selector}" on tab #${tabId}...`);

    const res = await actions.contentBridge.executeGetElementCount(
      tabId,
      {
        selector,
        selectorType: cfg.selectorType || 'css',
      },
      ctx.signal
    );

    const count = typeof res.count === 'number' ? res.count : 0;
    storeExtractedVariable(ctx, vm, cfg.variableName, count, 'number');

    ctx.log('success', `Element count for "${selector}": ${count}`);

    return {
      ok: true,
      summary: `Found ${count} element(s)`,
      data: {
        tabId,
        selector,
        count,
        variableName: cfg.variableName,
      },
    };
  };
}
