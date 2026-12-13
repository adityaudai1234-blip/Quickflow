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
import {
  createClickNextPageExecutor,
  createDetectPaginationExecutor,
  createExtractAcrossPagesExecutor,
  createNavigateNextPageExecutor,
  createWaitForPageChangeExecutor,
  executeCombineExtractedResultsNode,
  executeRemoveDuplicateRecordsNode,
} from './executors/paginationExecutors';
import {
  executeAggregateDataNode,
  executeCleanTextNode,
  executeConvertDataTypesNode,
  executeExtractTextPatternsNode,
  executeFilterRecordsNode,
  executeFormatDatesNode,
  executeFormatNumbersNode,
  executeGenerateCsvNode,
  executeGenerateJsonNode,
  executeGenerateTextFileNode,
  executeGroupRecordsNode,
  executeMapColumnsNode,
  executeMergeObjectsNode,
  executeNormalizeDataNode,
  executeRemoveEmptyRecordsNode,
  executeRemoveEmptyValuesNode,
  executeRenameFieldsNode,
  executeReplaceTextNode,
  executeSelectFieldsNode,
  executeSortRecordsNode,
  executeSplitDataNode,
} from './executors/transformationExecutors';
import {
  createCancelDownloadExecutor,
  createDeleteDownloadHistoryExecutor,
  createDownloadEventNodeExecutor,
  createDownloadFileExecutor,
  createDownloadGeneratedFileExecutor,
  createDownloadMultipleFilesExecutor,
  createGetDownloadInfoExecutor,
  createListRecentDownloadsExecutor,
  createWaitForDownloadExecutor,
} from './executors/fileOperationsExecutors';
import {
  createGetFileMetadataExecutor,
  createParseCsvContentExecutor,
  createParseJsonContentExecutor,
  createReadCsvFileExecutor,
  createReadDownloadedFileExecutor,
  createReadJsonFileExecutor,
  createReadTextFileExecutor,
  createSelectFileExecutor,
  createValidateFileExecutor,
} from './executors/fileReadingExecutors';
import {
  createBatchManageDownloadsExecutor,
  createCleanDownloadHistoryExecutor,
  createDeleteDownloadHistoryEntryExecutor,
  createGenerateFilenameExecutor,
  createGetDownloadStatisticsExecutor,
  createOrganizeDownloadRecordsExecutor,
  createRemoveDownloadedFileExecutor,
  createRenameDownloadExecutor,
  createResolveFilenameConflictExecutor,
  createSearchDownloadsExecutor,
} from './executors/advancedFileManagementExecutors';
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
  'pagination_loop',
  'click_next_page',
  'navigate_next_page',
  'wait_for_page_change',
  'detect_pagination',
  'extract_across_pages',
  'combine_extracted_results',
  'remove_duplicate_records',
  'clean_text',
  'remove_empty_values',
  'remove_empty_records',
  'normalize_data',
  'filter_records',
  'sort_records',
  'select_fields',
  'rename_fields',
  'merge_objects',
  'split_data',
  'group_records',
  'aggregate_data',
  'format_numbers',
  'format_dates',
  'replace_text',
  'extract_text_patterns',
  'convert_data_types',
  'map_columns',
  'generate_csv',
  'generate_json',
  'generate_text_file',
  'download_file',
  'download_generated_file',
  'download_multiple_files',
  'wait_for_download',
  'cancel_download',
  'get_download_info',
  'list_recent_downloads',
  'delete_download_history',
  'on_download_started',
  'on_download_completed',
  'on_download_failed',
  'select_file',
  'read_text_file',
  'read_csv_file',
  'read_json_file',
  'parse_csv_content',
  'parse_json_content',
  'get_file_metadata',
  'validate_file',
  'read_downloaded_file',
  'rename_download',
  'generate_filename',
  'resolve_filename_conflict',
  'organize_download_records',
  'search_downloads',
  'delete_download_history_entry',
  'remove_downloaded_file',
  'clean_download_history',
  'get_download_statistics',
  'batch_manage_downloads',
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
    this.executors.set('click_next_page', createClickNextPageExecutor(actions));
    this.executors.set('navigate_next_page', createNavigateNextPageExecutor(actions));
    this.executors.set('wait_for_page_change', createWaitForPageChangeExecutor(actions));
    this.executors.set('detect_pagination', createDetectPaginationExecutor(actions));
    this.executors.set('extract_across_pages', createExtractAcrossPagesExecutor(actions));
    this.executors.set('combine_extracted_results', executeCombineExtractedResultsNode);
    this.executors.set('remove_duplicate_records', executeRemoveDuplicateRecordsNode);
    this.executors.set('clean_text', executeCleanTextNode);
    this.executors.set('remove_empty_values', executeRemoveEmptyValuesNode);
    this.executors.set('remove_empty_records', executeRemoveEmptyRecordsNode);
    this.executors.set('normalize_data', executeNormalizeDataNode);
    this.executors.set('filter_records', executeFilterRecordsNode);
    this.executors.set('sort_records', executeSortRecordsNode);
    this.executors.set('select_fields', executeSelectFieldsNode);
    this.executors.set('rename_fields', executeRenameFieldsNode);
    this.executors.set('merge_objects', executeMergeObjectsNode);
    this.executors.set('split_data', executeSplitDataNode);
    this.executors.set('group_records', executeGroupRecordsNode);
    this.executors.set('aggregate_data', executeAggregateDataNode);
    this.executors.set('format_numbers', executeFormatNumbersNode);
    this.executors.set('format_dates', executeFormatDatesNode);
    this.executors.set('replace_text', executeReplaceTextNode);
    this.executors.set('extract_text_patterns', executeExtractTextPatternsNode);
    this.executors.set('convert_data_types', executeConvertDataTypesNode);
    this.executors.set('map_columns', executeMapColumnsNode);
    this.executors.set('generate_csv', executeGenerateCsvNode);
    this.executors.set('generate_json', executeGenerateJsonNode);
    this.executors.set('generate_text_file', executeGenerateTextFileNode);
    this.executors.set('download_file', createDownloadFileExecutor(actions));
    this.executors.set('download_generated_file', createDownloadGeneratedFileExecutor(actions));
    this.executors.set('download_multiple_files', createDownloadMultipleFilesExecutor(actions));
    this.executors.set('wait_for_download', createWaitForDownloadExecutor(actions));
    this.executors.set('cancel_download', createCancelDownloadExecutor(actions));
    this.executors.set('get_download_info', createGetDownloadInfoExecutor(actions));
    this.executors.set('list_recent_downloads', createListRecentDownloadsExecutor(actions));
    this.executors.set('delete_download_history', createDeleteDownloadHistoryExecutor(actions));
    this.executors.set('on_download_started', createDownloadEventNodeExecutor(actions, 'download_started'));
    this.executors.set('on_download_completed', createDownloadEventNodeExecutor(actions, 'download_completed'));
    this.executors.set('on_download_failed', createDownloadEventNodeExecutor(actions, 'download_failed'));
    this.executors.set('select_file', createSelectFileExecutor(actions));
    this.executors.set('read_text_file', createReadTextFileExecutor(actions));
    this.executors.set('read_csv_file', createReadCsvFileExecutor(actions));
    this.executors.set('read_json_file', createReadJsonFileExecutor(actions));
    this.executors.set('parse_csv_content', createParseCsvContentExecutor(actions));
    this.executors.set('parse_json_content', createParseJsonContentExecutor(actions));
    this.executors.set('get_file_metadata', createGetFileMetadataExecutor(actions));
    this.executors.set('validate_file', createValidateFileExecutor(actions));
    this.executors.set('read_downloaded_file', createReadDownloadedFileExecutor(actions));
    this.executors.set('rename_download', createRenameDownloadExecutor(actions));
    this.executors.set('generate_filename', createGenerateFilenameExecutor(actions));
    this.executors.set('resolve_filename_conflict', createResolveFilenameConflictExecutor(actions));
    this.executors.set('organize_download_records', createOrganizeDownloadRecordsExecutor(actions));
    this.executors.set('search_downloads', createSearchDownloadsExecutor(actions));
    this.executors.set('delete_download_history_entry', createDeleteDownloadHistoryEntryExecutor(actions));
    this.executors.set('remove_downloaded_file', createRemoveDownloadedFileExecutor(actions));
    this.executors.set('clean_download_history', createCleanDownloadHistoryExecutor(actions));
    this.executors.set('get_download_statistics', createGetDownloadStatisticsExecutor(actions));
    this.executors.set('batch_manage_downloads', createBatchManageDownloadsExecutor(actions));
  }

  hasExecutor(nodeType: NodeType): boolean {
    return this.executors.has(nodeType) || nodeType === 'loop' || nodeType === 'pagination_loop';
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
