import { EndConfig, TriggerConfig, WaitConfig } from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import { NodeActionResult, NodeExecutorContext } from '../types';
import { hasDynamicReferences, resolveDynamicString, VariableManager } from '../variables';

function getVarManager(ctx: NodeExecutorContext): VariableManager {
  if (ctx.variableManager) return ctx.variableManager;
  const fallback = new VariableManager();
  for (const [k, v] of Object.entries(ctx.context.variables || {})) {
    fallback.setVariable(k, v);
  }
  return fallback;
}

export async function executeTriggerNode(
  ctx: NodeExecutorContext
): Promise<NodeActionResult> {
  const cfg = (ctx.node.data.config || {}) as Partial<TriggerConfig>;
  const triggerType = cfg.triggerType || 'manual';
  ctx.log('info', `Trigger activated (${triggerType}).`);
  return {
    ok: true,
    summary: `Workflow triggered (${triggerType})`,
    data: { triggerType },
    signal: { type: 'NEXT' },
  };
}

export function createWaitNodeExecutor(actions: BrowserActionService) {
  return async function executeWaitNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<WaitConfig>;
    const vm = getVarManager(ctx);
    ctx.setStatus('waiting');

    if (cfg.waitType === 'element_visible') {
      const rawSelector = (cfg.selector || '').trim();
      if (!rawSelector) {
        throw new ExecutionActionError(
          'INVALID_SELECTOR',
          'Wait node is configured for element visibility without a CSS selector.'
        );
      }

      const selector = hasDynamicReferences(rawSelector)
        ? resolveDynamicString(rawSelector, vm).trim()
        : rawSelector;

      const timeoutMs =
        cfg.durationMs ?? (cfg.unit === 's' ? (cfg.duration || 5) * 1000 : cfg.duration || 5000);
      const tabId = await actions.resolveExecutionTabId(ctx.context.currentTabId, ctx.signal);
      ctx.context.currentTabId = tabId;

      ctx.log('info', `Waiting up to ${timeoutMs}ms for element "${selector}" on tab #${tabId}.`);
      const res = await actions.contentBridge.waitForElement(
        tabId,
        { selector, timeoutMs },
        ctx.signal
      );

      ctx.log('success', `Element "${selector}" appeared on page.`);
      return {
        ok: true,
        summary: `Element "${selector}" located`,
        data: { selector, tabId, tagName: res.tagName },
        signal: { type: 'NEXT' },
      };
    }

    const baseMs =
      typeof cfg.durationMs === 'number'
        ? cfg.durationMs
        : cfg.unit === 's'
        ? (cfg.duration || 1) * 1000
        : cfg.duration ?? 1000;

    let finalMs = baseMs;
    if (cfg.waitType === 'random' && typeof cfg.jitterMs === 'number' && cfg.jitterMs > 0) {
      finalMs += Math.round(Math.random() * cfg.jitterMs);
    }

    const boundedMs = Math.min(Math.max(finalMs, 0), 300000);
    ctx.log('info', `Waiting started for ${boundedMs}ms.`);
    const waited = await actions.waitDelay(boundedMs, ctx.signal);
    ctx.log('success', `Waiting completed (${waited}ms).`);

    return {
      ok: true,
      summary: `Waited ${waited}ms`,
      data: { durationMs: waited },
      signal: { type: 'NEXT' },
    };
  };
}

export function createEndNodeExecutor(actions: BrowserActionService) {
  return async function executeEndNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<EndConfig>;
    const vm = getVarManager(ctx);

    if (cfg.closeTab && ctx.context.currentTabId !== null) {
      const tabToClose = ctx.context.currentTabId;
      await actions.closeTabIfOpen(tabToClose);
      ctx.log('info', `Closed execution tab #${tabToClose}.`);
      ctx.context.currentTabId = null;
    }

    const rawMsg = cfg.completionMessage || 'Workflow completed successfully.';
    const completionMsg = hasDynamicReferences(rawMsg)
      ? resolveDynamicString(rawMsg, vm)
      : rawMsg;

    ctx.context.completedAt = Date.now();
    ctx.log('success', completionMsg);

    return {
      ok: true,
      summary: completionMsg,
      data: {
        status: cfg.status || 'success',
        completedAt: ctx.context.completedAt,
      },
      signal: { type: 'END' },
    };
  };
}
