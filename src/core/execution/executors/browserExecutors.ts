import {
  ClickElementConfig,
  GetTextConfig,
  NavigateConfig,
  NewTabConfig,
  TypeTextConfig,
} from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import { sanitizeTypedTextForLog } from '../ExecutionLogger';
import { NodeActionResult, NodeExecutorContext } from '../types';

export function createNewTabExecutor(actions: BrowserActionService) {
  return async function executeNewTabNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<NewTabConfig>;
    const active = cfg.destinationMode ? cfg.destinationMode === 'foreground' : cfg.active !== false;
    const url = typeof cfg.url === 'string' ? cfg.url.trim() : '';

    ctx.log('info', url ? `Opening new browser tab at ${url}...` : 'Opening new blank browser tab...');
    const tab = await actions.createNewTab({ url: url || undefined, active }, ctx.signal);

    if (tab.id !== null) {
      ctx.context.currentTabId = tab.id;
      if (!ctx.context.createdTabIds.includes(tab.id)) {
        ctx.context.createdTabIds.push(tab.id);
      }
    }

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
    const url = typeof cfg.url === 'string' ? cfg.url.trim() : '';
    if (!url) {
      throw new ExecutionActionError('INVALID_URL', 'Navigate URL node requires a target URL.');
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
    const selector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!selector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Click Element node requires a CSS selector.');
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
    const selector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!selector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Type Text node requires a CSS selector.');
    }

    const text = typeof cfg.text === 'string' ? cfg.text : '';
    const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
    ctx.context.currentTabId = tabId;

    const safePreview = sanitizeTypedTextForLog(selector, text);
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
    const selector = typeof cfg.selector === 'string' ? cfg.selector.trim() : '';
    if (!selector) {
      throw new ExecutionActionError('INVALID_SELECTOR', 'Get Text node requires a CSS selector.');
    }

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
        timeoutMs: 5000,
      },
      ctx.signal
    );

    const extractedValue = res.value ?? '';
    const preview = extractedValue.length > 80 ? `${extractedValue.slice(0, 77)}...` : extractedValue;
    ctx.log('success', `Extracted text from "${selector}": "${preview}"`);

    return {
      ok: true,
      summary: `Extracted "${preview}"`,
      data: {
        tabId,
        selector,
        value: extractedValue,
        length: extractedValue.length,
        tagName: res.tagName,
      },
    };
  };
}
