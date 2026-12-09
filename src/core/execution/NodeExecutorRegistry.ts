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
  createExtractAttributeExecutor,
  createExtractElementInfoExecutor,
  createExtractImageUrlExecutor,
  createExtractLinkExecutor,
  createExtractMultipleExecutor,
  createExtractTextExecutor,
} from './executors/extractionExecutors';
import {
  createExtractHtmlTableExecutor,
  createExtractJsonLdExecutor,
  createExtractMetaTagsExecutor,
  createExtractMicrodataExecutor,
  createExtractOpenGraphExecutor,
  createExtractRepeatingRecordsExecutor,
  createExtractTableColumnsExecutor,
  createExtractTableRowsExecutor,
  executeBuildStructuredObjectNode,
} from './executors/structuredExtractionExecutors';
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

export const SUPPORTED_EXECUTION_NODE_TYPES = new Set<NodeType>([
  ...PHASE6_SUPPORTED_NODE_TYPES,
  'extract_text',
  'extract_multiple',
  'extract_link',
  'extract_image_url',
  'extract_attribute',
  'extract_element_info',
  'extract_html_table',
  'extract_table_rows',
  'extract_table_columns',
  'extract_json_ld',
  'extract_microdata',
  'extract_open_graph',
  'extract_meta_tags',
  'extract_repeating_records',
  'build_structured_object',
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
    this.executors.set('extract_text', createExtractTextExecutor(actions));
    this.executors.set('extract_multiple', createExtractMultipleExecutor(actions));
    this.executors.set('extract_link', createExtractLinkExecutor(actions));
    this.executors.set('extract_image_url', createExtractImageUrlExecutor(actions));
    this.executors.set('extract_attribute', createExtractAttributeExecutor(actions));
    this.executors.set('extract_element_info', createExtractElementInfoExecutor(actions));
    this.executors.set('extract_html_table', createExtractHtmlTableExecutor(actions));
    this.executors.set('extract_table_rows', createExtractTableRowsExecutor(actions));
    this.executors.set('extract_table_columns', createExtractTableColumnsExecutor(actions));
    this.executors.set('extract_json_ld', createExtractJsonLdExecutor(actions));
    this.executors.set('extract_microdata', createExtractMicrodataExecutor(actions));
    this.executors.set('extract_open_graph', createExtractOpenGraphExecutor(actions));
    this.executors.set('extract_meta_tags', createExtractMetaTagsExecutor(actions));
    this.executors.set('extract_repeating_records', createExtractRepeatingRecordsExecutor(actions));
    this.executors.set('build_structured_object', executeBuildStructuredObjectNode);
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
