import { EndConfig, TriggerConfig, WaitConfig } from '../../workflow/schema';
import { BrowserActionService } from '../BrowserActionService';
import { ExecutionActionError } from '../ContentScriptBridge';
import { NodeActionResult, NodeExecutorContext } from '../types';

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
  };
}

export function createWaitNodeExecutor(actions: BrowserActionService) {
  return async function executeWaitNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<WaitConfig>;
    ctx.setStatus('waiting');

    if (cfg.waitType === 'element_visible') {
      const selector = (cfg.selector || '').trim();
      if (!selector) {
        throw new ExecutionActionError(
          'INVALID_SELECTOR',
          'Wait node is configured for element visibility without a CSS selector.'
        );
      }

      const timeoutMs = cfg.durationMs ?? (cfg.unit === 's' ? (cfg.duration || 5) * 1000 : cfg.duration || 5000);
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
    };
  };
}

export function createEndNodeExecutor(actions: BrowserActionService) {
  return async function executeEndNode(
    ctx: NodeExecutorContext
  ): Promise<NodeActionResult> {
    const cfg = (ctx.node.data.config || {}) as Partial<EndConfig>;

    if (cfg.closeTab && ctx.context.currentTabId !== null) {
      const tabToClose = ctx.context.currentTabId;
      await actions.closeTabIfOpen(tabToClose);
      ctx.log('info', `Closed execution tab #${tabToClose}.`);
      ctx.context.currentTabId = null;
    }

    const completionMsg = cfg.completionMessage || 'Workflow completed successfully.';
    ctx.context.completedAt = Date.now();
    ctx.log('success', completionMsg);

    return {
      ok: true,
      summary: completionMsg,
      data: {
        status: cfg.status || 'success',
        completedAt: ctx.context.completedAt,
      },
    };
  };
}
