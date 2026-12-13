import { describe, it, expect } from 'vitest';
import {
  NODE_REGISTRY,
  getAllNodeDefinitions,
  getNodeDefinition,
  isValidNodeType,
} from '../core/workflow/nodeRegistry';
import { NodeType } from '../core/workflow/schema';

describe('Node Registry', () => {
  const expectedTypes: NodeType[] = [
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
    'set_variable',
    'condition',
    'loop',
    'break',
    'continue',
    'end',
  ];

  it('contains all 90 node types registered through Phase 17', () => {
    const registeredTypes = Object.keys(NODE_REGISTRY);
    expect(registeredTypes).toHaveLength(90);
    expectedTypes.forEach((type) => {
      expect(registeredTypes).toContain(type);
      expect(isValidNodeType(type)).toBe(true);
    });
  });

  it('rejects invalid node types', () => {
    expect(isValidNodeType('invalid_node_xyz')).toBe(false);
    expect(() => getNodeDefinition('invalid_node_xyz' as NodeType)).toThrow();
  });

  it('defines valid connection handles according to workflow rules', () => {
    const triggerDef = getNodeDefinition('trigger');
    expect(triggerDef.handles.inputs).toHaveLength(0); // Trigger has no inputs
    expect(triggerDef.handles.outputs.length).toBeGreaterThan(0);

    const endDef = getNodeDefinition('end');
    expect(endDef.handles.inputs.length).toBeGreaterThan(0);
    expect(endDef.handles.outputs).toHaveLength(0); // End has no outputs

    const breakDef = getNodeDefinition('break');
    expect(breakDef.handles.inputs.length).toBeGreaterThan(0);
    expect(breakDef.handles.outputs).toHaveLength(0);

    const continueDef = getNodeDefinition('continue');
    expect(continueDef.handles.inputs.length).toBeGreaterThan(0);
    expect(continueDef.handles.outputs).toHaveLength(0);

    const conditionDef = getNodeDefinition('condition');
    expect(conditionDef.handles.outputs.length).toBe(2); // True and False outputs
    expect(conditionDef.handles.outputs.map((h) => h.id)).toEqual(['true', 'false']);

    const loopDef = getNodeDefinition('loop');
    expect(loopDef.handles.outputs.length).toBe(2); // Body and Complete outputs
    expect(loopDef.handles.outputs.map((h) => h.id)).toEqual(['body', 'complete']);

    const paginationLoopDef = getNodeDefinition('pagination_loop');
    expect(paginationLoopDef.handles.inputs.length).toBeGreaterThan(0);
    expect(paginationLoopDef.handles.outputs.length).toBe(2);
    expect(paginationLoopDef.handles.outputs.map((h) => h.id)).toEqual(['body', 'complete']);
  });

  it('has functional summary formatters for all 90 node types', () => {
    getAllNodeDefinitions().forEach((def) => {
      expect(typeof def.summaryFormatter).toBe('function');
      const summary = def.summaryFormatter(def.defaultConfig);
      expect(typeof summary).toBe('string');
      expect(summary.length).toBeGreaterThan(0);
    });
  });

  it('organizes nodes into workflow categories including data_extraction, structured_data, pagination, and data_transformation', () => {
    expect(getNodeDefinition('trigger').category).toBe('flow');
    expect(getNodeDefinition('wait').category).toBe('flow');
    expect(getNodeDefinition('end').category).toBe('flow');

    expect(getNodeDefinition('new_tab').category).toBe('browser');
    expect(getNodeDefinition('navigate').category).toBe('browser');
    expect(getNodeDefinition('click_element').category).toBe('browser');
    expect(getNodeDefinition('type_text').category).toBe('browser');

    expect(getNodeDefinition('get_text').category).toBe('data');
    expect(getNodeDefinition('get_attribute').category).toBe('data');
    expect(getNodeDefinition('get_input_value').category).toBe('data');
    expect(getNodeDefinition('get_element_count').category).toBe('data');
    expect(getNodeDefinition('set_variable').category).toBe('data');

    expect(getNodeDefinition('extract_text').category).toBe('data_extraction');
    expect(getNodeDefinition('extract_multiple').category).toBe('data_extraction');
    expect(getNodeDefinition('extract_link').category).toBe('data_extraction');
    expect(getNodeDefinition('extract_image_url').category).toBe('data_extraction');
    expect(getNodeDefinition('extract_attribute').category).toBe('data_extraction');
    expect(getNodeDefinition('extract_element_info').category).toBe('data_extraction');

    expect(getNodeDefinition('extract_html_table').category).toBe('structured_data');
    expect(getNodeDefinition('extract_table_rows').category).toBe('structured_data');
    expect(getNodeDefinition('extract_table_columns').category).toBe('structured_data');
    expect(getNodeDefinition('extract_json_ld').category).toBe('structured_data');
    expect(getNodeDefinition('extract_microdata').category).toBe('structured_data');
    expect(getNodeDefinition('extract_open_graph').category).toBe('structured_data');
    expect(getNodeDefinition('extract_meta_tags').category).toBe('structured_data');
    expect(getNodeDefinition('extract_repeating_records').category).toBe('structured_data');
    expect(getNodeDefinition('build_structured_object').category).toBe('structured_data');

    expect(getNodeDefinition('pagination_loop').category).toBe('pagination');
    expect(getNodeDefinition('click_next_page').category).toBe('pagination');
    expect(getNodeDefinition('navigate_next_page').category).toBe('pagination');
    expect(getNodeDefinition('wait_for_page_change').category).toBe('pagination');
    expect(getNodeDefinition('detect_pagination').category).toBe('pagination');
    expect(getNodeDefinition('extract_across_pages').category).toBe('pagination');
    expect(getNodeDefinition('combine_extracted_results').category).toBe('pagination');
    expect(getNodeDefinition('remove_duplicate_records').category).toBe('pagination');

    const phase14Types: NodeType[] = [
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
    ];
    phase14Types.forEach((t) => {
      expect(getNodeDefinition(t).category).toBe('data_transformation');
    });

    const phase15Types: NodeType[] = [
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
    ];
    phase15Types.forEach((t) => {
      expect(getNodeDefinition(t).category).toBe('file_operations');
    });

    const phase16Types: NodeType[] = [
      'select_file',
      'read_text_file',
      'read_csv_file',
      'read_json_file',
      'parse_csv_content',
      'parse_json_content',
      'get_file_metadata',
      'validate_file',
      'read_downloaded_file',
    ];
    phase16Types.forEach((t) => {
      expect(getNodeDefinition(t).category).toBe('file_reading');
    });

    const phase17Types: NodeType[] = [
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
    ];
    phase17Types.forEach((t) => {
      expect(getNodeDefinition(t).category).toBe('advanced_file_management');
    });

    expect(getNodeDefinition('condition').category).toBe('logic');
    expect(getNodeDefinition('loop').category).toBe('logic');
    expect(getNodeDefinition('break').category).toBe('logic');
    expect(getNodeDefinition('continue').category).toBe('logic');
  });
});
