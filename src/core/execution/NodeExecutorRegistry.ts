import { NodeType } from '../workflow/schema';
import { BrowserActionService } from './BrowserActionService';
import { ExecutionActionError } from './ContentScriptBridge';
import {
  createClickElementExecutor,
  createGetAttributeExecutor,
  createGetElementCountExecutor,
  createGetInputValueExecutor,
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
import {
  executeBreakNode,
  executeConditionNode,
  executeContinueNode,
  executeSetVariableNode,
} from './executors/logicExecutors';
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

export const PHASE6_SUPPORTED_NODE_TYPES = new Set<NodeType>([
  'trigger',
  'new_tab',
  'navigate',
  'wait',
  'click_element',
  'type_text',
  'get_text',
  'get_attribute',
  'get_input_value',
  'get_element_count',
  'set_variable',
  'condition',
  'loop',
  'break',
  'continue',
  'end',
]);

export class NodeExecutorRegistry {
  private readonly executors = new Map<NodeType, NodeExecutorFn>();

  constructor(public readonly actions: BrowserActionService) {
    this.executors.set('trigger', executeTriggerNode);
    this.executors.set('wait', createWaitNodeExecutor(actions));
    this.executors.set('end', createEndNodeExecutor(actions));
    this.executors.set('new_tab', createNewTabExecutor(actions));
    this.executors.set('navigate', createNavigateExecutor(actions));
    this.executors.set('click_element', createClickElementExecutor(actions));
    this.executors.set('type_text', createTypeTextExecutor(actions));
    this.executors.set('get_text', createGetTextExecutor(actions));
    this.executors.set('get_attribute', createGetAttributeExecutor(actions));
    this.executors.set('get_input_value', createGetInputValueExecutor(actions));
    this.executors.set('get_element_count', createGetElementCountExecutor(actions));
    this.executors.set('set_variable', executeSetVariableNode);
    this.executors.set('condition', executeConditionNode);
    this.executors.set('break', executeBreakNode);
    this.executors.set('continue', executeContinueNode);
  }

  hasExecutor(nodeType: NodeType): boolean {
    return this.executors.has(nodeType) || nodeType === 'loop';
  }

  getExecutor(nodeType: NodeType): NodeExecutorFn {
    const fn = this.executors.get(nodeType);
    if (!fn) {
      throw new ExecutionActionError(
        'UNSUPPORTED_NODE',
        `Unsupported workflow node type: "${String(nodeType)}".`
      );
    }
    return fn;
  }
}
