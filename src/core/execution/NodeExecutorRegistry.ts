import { NodeType } from '../workflow/schema';
import { BrowserActionService } from './BrowserActionService';
import { ExecutionActionError } from './ContentScriptBridge';
import {
  createClickElementExecutor,
  createGetTextExecutor,
  createNavigateExecutor,
  createNewTabExecutor,
  createTypeTextExecutor,
} from './executors/browserExecutors';
import {
  createEndNodeExecutor,
  createWaitNodeExecutor,
  executeTriggerNode,
} from './executors/flowExecutors';
import { NodeExecutorFn } from './types';

export const PHASE5_SUPPORTED_NODE_TYPES = new Set<NodeType>([
  'trigger',
  'new_tab',
  'navigate',
  'wait',
  'click_element',
  'type_text',
  'get_text',
  'end',
]);

export class NodeExecutorRegistry {
  private readonly executors = new Map<NodeType, NodeExecutorFn>();

  constructor(actions: BrowserActionService) {
    this.executors.set('trigger', executeTriggerNode);
    this.executors.set('wait', createWaitNodeExecutor(actions));
    this.executors.set('end', createEndNodeExecutor(actions));
    this.executors.set('new_tab', createNewTabExecutor(actions));
    this.executors.set('navigate', createNavigateExecutor(actions));
    this.executors.set('click_element', createClickElementExecutor(actions));
    this.executors.set('type_text', createTypeTextExecutor(actions));
    this.executors.set('get_text', createGetTextExecutor(actions));
  }

  hasExecutor(nodeType: NodeType): boolean {
    return this.executors.has(nodeType);
  }

  getExecutor(nodeType: NodeType): NodeExecutorFn {
    const fn = this.executors.get(nodeType);
    if (!fn) {
      if (nodeType === 'condition' || nodeType === 'loop') {
        throw new ExecutionActionError(
          'UNSUPPORTED_NODE',
          `Node type "${nodeType}" requires Phase 6 logic engine support and cannot execute in Phase 5.`
        );
      }
      throw new ExecutionActionError(
        'UNSUPPORTED_NODE',
        `Unsupported workflow node type: "${String(nodeType)}".`
      );
    }
    return fn;
  }
}
