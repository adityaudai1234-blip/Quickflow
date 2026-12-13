/**
 * QuickFlow - Workflow Data Model & Schema Definitions
 * Versioned schema for node-based automation workflows (Phases 1–6)
 */

export type BrowserTarget = 'chrome' | 'firefox' | 'universal';

/**
 * Phase 2 4-category taxonomy with backward compatibility aliases
 */
export type NodeCategory =
  | 'flow'
  | 'browser'
  | 'data'
  | 'data_extraction'
  | 'structured_data'
  | 'pagination'
  | 'data_transformation'
  | 'file_operations'
  | 'file_reading'
  | 'advanced_file_management'
  | 'logic'
  | 'trigger'
  | 'actions'
  | 'control'
  | 'terminal';

export type NodeType =
  | 'trigger'
  | 'new_tab'
  | 'navigate'
  | 'wait'
  | 'click_element'
  | 'type_text'
  | 'get_text'
  | 'get_attribute'
  | 'get_input_value'
  | 'get_element_count'
  | 'extract_text'
  | 'extract_multiple'
  | 'extract_link'
  | 'extract_image_url'
  | 'extract_attribute'
  | 'extract_element_info'
  | 'extract_html_table'
  | 'extract_table_rows'
  | 'extract_table_columns'
  | 'extract_json_ld'
  | 'extract_microdata'
  | 'extract_open_graph'
  | 'extract_meta_tags'
  | 'extract_repeating_records'
  | 'build_structured_object'
  | 'pagination_loop'
  | 'click_next_page'
  | 'navigate_next_page'
  | 'wait_for_page_change'
  | 'detect_pagination'
  | 'extract_across_pages'
  | 'combine_extracted_results'
  | 'remove_duplicate_records'
  | 'clean_text'
  | 'remove_empty_values'
  | 'remove_empty_records'
  | 'normalize_data'
  | 'filter_records'
  | 'sort_records'
  | 'select_fields'
  | 'rename_fields'
  | 'merge_objects'
  | 'split_data'
  | 'group_records'
  | 'aggregate_data'
  | 'format_numbers'
  | 'format_dates'
  | 'replace_text'
  | 'extract_text_patterns'
  | 'convert_data_types'
  | 'map_columns'
  | 'generate_csv'
  | 'generate_json'
  | 'generate_text_file'
  | 'download_file'
  | 'download_generated_file'
  | 'download_multiple_files'
  | 'wait_for_download'
  | 'cancel_download'
  | 'get_download_info'
  | 'list_recent_downloads'
  | 'delete_download_history'
  | 'on_download_started'
  | 'on_download_completed'
  | 'on_download_failed'
  | 'select_file'
  | 'read_text_file'
  | 'read_csv_file'
  | 'read_json_file'
  | 'parse_csv_content'
  | 'parse_json_content'
  | 'get_file_metadata'
  | 'validate_file'
  | 'read_downloaded_file'
  | 'rename_download'
  | 'generate_filename'
  | 'resolve_filename_conflict'
  | 'organize_download_records'
  | 'search_downloads'
  | 'delete_download_history_entry'
  | 'remove_downloaded_file'
  | 'clean_download_history'
  | 'get_download_statistics'
  | 'batch_manage_downloads'
  | 'set_variable'
  | 'condition'
  | 'loop'
  | 'break'
  | 'continue'
  | 'end';

export interface WorkflowPosition {
  x: number;
  y: number;
}

export type VariableType = 'string' | 'number' | 'boolean' | 'array' | 'object' | 'null';

export interface VariableDefinition {
  name: string;
  type: VariableType;
  value: unknown;
  description?: string;
  sensitive?: boolean;
}

/**
 * Node-specific configuration data payloads
 */
export interface TriggerConfig {
  triggerType: 'manual' | 'page_load' | 'shortcut' | 'interval';
  shortcutKey?: string;
  intervalMinutes?: number;
  urlMatchPattern?: string;
  description?: string;
}

export interface NewTabConfig {
  url: string;
  destinationMode?: 'foreground' | 'background';
  active: boolean;
  inBackground: boolean;
}

export interface NavigateConfig {
  url: string;
  targetTab?: 'current' | 'new';
  waitForLoad: boolean;
  timeoutMs: number;
}

export interface WaitConfig {
  duration: number;
  unit: 'ms' | 's';
  durationMs: number;
  jitterMs?: number;
  waitType: 'fixed' | 'random' | 'element_visible';
  selector?: string;
}

export interface ClickElementConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  clickType: 'single' | 'double' | 'right';
  delayBeforeMs: number;
  timeoutMs?: number;
  waitForElement: boolean;
}

export interface TypeTextConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  text: string;
  clearExisting: boolean;
  typingDelayMs: number;
}

export interface GetTextConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  variableName: string;
  extractAttribute: string; // 'innerText' or attribute name
  trimWhitespace: boolean;
  timeoutMs?: number;
}

export interface GetAttributeConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  attributeName: string;
  variableName: string;
  trimWhitespace?: boolean;
  timeoutMs?: number;
}

export interface GetInputValueConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  variableName: string;
  trimWhitespace?: boolean;
  timeoutMs?: number;
}

export interface GetElementCountConfig {
  selector: string;
  selectorType: 'css' | 'xpath';
  variableName: string;
  timeoutMs?: number;
}

export interface ExtractTextConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  mode: 'textContent' | 'innerText';
  variableName: string;
  trimWhitespace: boolean;
  normalizeWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractMultipleConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  mode: 'textContent' | 'innerText';
  maxElements: number;
  variableName: string;
  trimWhitespace: boolean;
  normalizeWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractLinkConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  includeText: boolean;
  includeUrl: boolean;
  includeHref: boolean;
  trimWhitespace?: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractImageUrlConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  includeSrc: boolean;
  includeRawSrc: boolean;
  includeAlt: boolean;
  includeTitle: boolean;
  lazyAttribute: string;
  multiple: boolean;
  maxElements: number;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractAttributeConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  attributeName: string;
  variableName: string;
  multiple: boolean;
  maxElements: number;
  trimWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractElementInfoConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  includeTagName: boolean;
  includeText: boolean;
  includeId: boolean;
  includeClasses: boolean;
  includeAttributes: boolean;
  attributeNames: string[] | string;
  includeUrl: boolean;
  trimWhitespace?: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractHtmlTableConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  hasHeaders: boolean;
  headerRowIndex?: number;
  includeFooter?: boolean;
  outputFormat: 'structured' | 'objects' | 'arrays';
  maxRows: number;
  trimWhitespace: boolean;
  normalizeWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractTableRowsConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  hasHeaders: boolean;
  headerRowIndex?: number;
  startRow?: number;
  maxRows: number;
  rowFormat: 'objects' | 'arrays';
  trimWhitespace: boolean;
  normalizeWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractTableColumnsConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  variableName: string;
  columnNames: string[] | string;
  hasHeaders: boolean;
  headerRowIndex?: number;
  maxRows: number;
  outputMode: 'map' | 'single_array';
  trimWhitespace: boolean;
  normalizeWhitespace: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface ExtractJsonLdConfig {
  variableName: string;
  schemaType?: string;
  index?: number;
  extractAll: boolean;
  jsonPath?: string;
  selectedFields?: string[] | string;
  flattenGraph?: boolean;
  maxOutputBytes?: number;
  required: boolean;
}

export interface ExtractMicrodataConfig {
  variableName: string;
  itemTypeFilter?: string;
  rootSelector?: string;
  multiple: boolean;
  maxItems: number;
  includeAttributes: boolean;
  trimWhitespace: boolean;
  required: boolean;
}

export interface ExtractOpenGraphConfig {
  variableName: string;
  properties?: string[] | string;
  resolveUrls: boolean;
  stripPrefix: boolean;
  required: boolean;
}

export interface ExtractMetaTagsConfig {
  variableName: string;
  filterNames?: string[] | string;
  includeStandard: boolean;
  includeProperty: boolean;
  includeHttpEquiv: boolean;
  preserveMultiple: boolean;
  required: boolean;
}

export interface RepeatingRecordFieldConfig {
  id: string;
  fieldName: string;
  selector: string;
  selectorType?: 'css' | 'xpath';
  extractionType: 'text' | 'innerText' | 'attribute' | 'link_url' | 'image_url';
  attributeName?: string;
  required?: boolean;
  trimWhitespace?: boolean;
  normalizeWhitespace?: boolean;
  defaultValue?: string;
}

export interface ExtractRepeatingRecordsConfig {
  containerSelector: string;
  containerSelectorType?: 'css' | 'xpath';
  variableName: string;
  fields: RepeatingRecordFieldConfig[];
  maxRecords: number;
  skipEmptyRecords: boolean;
  waitForElement: boolean;
  timeoutMs: number;
  required: boolean;
}

export interface StructuredObjectFieldConfig {
  id: string;
  key: string;
  valueTemplate: string;
  valueType: 'auto' | 'string' | 'number' | 'boolean' | 'json';
}

export interface BuildStructuredObjectConfig {
  variableName: string;
  sourceMode: 'fields' | 'json_template';
  fields: StructuredObjectFieldConfig[];
  jsonTemplate?: string;
  ignoreEmptyFields?: boolean;
  maxDepth?: number;
}

export type PaginationMethod = 'next_button' | 'next_url' | 'url_pattern' | 'infinite_scroll';

export type PageChangeConditionType =
  | 'url_changed'
  | 'title_changed'
  | 'element_appeared'
  | 'element_disappeared'
  | 'element_text_changed'
  | 'dom_content_changed'
  | 'selector_available';

export type DeduplicationStrategy =
  | 'exact'
  | 'selected_fields'
  | 'unique_id'
  | 'url'
  | 'composite_key';

export type DuplicateConflictResolution = 'keep_first' | 'keep_last' | 'most_complete';

export interface PaginationLoopConfig {
  paginationMethod: PaginationMethod;
  nextButtonSelector?: string;
  selectorType?: 'css' | 'xpath';
  nextUrlSelector?: string;
  urlPattern?: string;
  startPage: number;
  maxPages: number;
  delayBetweenPagesMs: number;
  waitForChangeCondition?: PageChangeConditionType | 'none';
  waitForChangeSelector?: string;
  waitForChangeTimeoutMs?: number;
  maxDurationMs?: number;
  maxRetries?: number;
  stopOnNoNewContent: boolean;
  stopOnRepeatedUrl: boolean;
  stopOnSelector?: string;
  scrollMode?: 'bottom' | 'distance' | 'container';
  scrollDistancePx?: number;
  scrollContainerSelector?: string;
  itemsSelector?: string;
  pageVariableName?: string;
  indexVariableName?: string;
  outputVariableName?: string;
}

export interface ClickNextPageConfig {
  selector: string;
  selectorType?: 'css' | 'xpath';
  textMatch?: string;
  waitBeforeClickMs: number;
  waitForChange: boolean;
  waitCondition: PageChangeConditionType;
  waitSelector?: string;
  timeoutMs: number;
  failIfMissing: boolean;
  failIfDisabled: boolean;
  preventDuplicateClick: boolean;
  variableName?: string;
}

export interface NavigateNextPageConfig {
  sourceMode: 'auto_detect' | 'selector_href' | 'url_pattern';
  selector?: string;
  selectorType?: 'css' | 'xpath';
  urlPattern?: string;
  pageNumber?: number | string;
  waitForLoad: boolean;
  timeoutMs: number;
  stopOnRepeatedUrl: boolean;
  failIfMissing: boolean;
  variableName?: string;
}

export interface WaitForPageChangeConfig {
  condition: PageChangeConditionType;
  selector?: string;
  selectorType?: 'css' | 'xpath';
  previousValue?: string;
  timeoutMs: number;
  pollIntervalMs: number;
  variableName?: string;
}

export interface DetectPaginationConfig {
  nextSelectorHint?: string;
  containerSelectorHint?: string;
  variableName: string;
  required: boolean;
}

export interface ExtractAcrossPagesConfig {
  extractionTarget:
    | 'repeating_records'
    | 'html_table'
    | 'json_ld'
    | 'microdata'
    | 'multiple_elements'
    | 'text';
  paginationMethod: PaginationMethod;
  containerSelector: string;
  selectorType?: 'css' | 'xpath';
  fields?: RepeatingRecordFieldConfig[];
  hasHeaders?: boolean;
  schemaType?: string;
  extractMode?: 'textContent' | 'innerText';
  nextButtonSelector?: string;
  nextUrlSelector?: string;
  urlPattern?: string;
  startPage?: number;
  scrollMode?: 'bottom' | 'distance' | 'container';
  scrollDistancePx?: number;
  scrollContainerSelector?: string;
  itemsSelector?: string;
  maxPages: number;
  maxRecords: number;
  maxDurationMs: number;
  delayBetweenPagesMs: number;
  timeoutMs: number;
  waitCondition?: PageChangeConditionType | 'none';
  waitSelector?: string;
  stopOnNoNewContent: boolean;
  stopOnRepeatedUrl: boolean;
  stopOnSelector?: string;
  includePageMetadata: boolean;
  outputMode: 'combined' | 'grouped_by_page';
  deduplicate: boolean;
  dedupeStrategy?: DeduplicationStrategy;
  dedupeFields?: string[] | string;
  conflictResolution?: DuplicateConflictResolution;
  variableName: string;
  pageResultsVariableName?: string;
}

export interface CombineExtractedResultsConfig {
  sourceVariables: string[] | string;
  combineMode: 'append_arrays' | 'merge_arrays' | 'flatten_grouped_pages' | 'merge_objects_by_key';
  mergeKey?: string;
  preservePageMetadata: boolean;
  deduplicate: boolean;
  dedupeStrategy?: DeduplicationStrategy;
  dedupeFields?: string[] | string;
  conflictResolution?: DuplicateConflictResolution;
  variableName: string;
}

export interface RemoveDuplicateRecordsConfig {
  sourceVariable: string;
  strategy: DeduplicationStrategy;
  keyFields?: string[] | string;
  idField?: string;
  urlField?: string;
  caseSensitive: boolean;
  trimWhitespace: boolean;
  normalizeUrls: boolean;
  ignoreEmptyKeys: boolean;
  conflictResolution: DuplicateConflictResolution;
  variableName: string;
}

export type FilterRecordOperator =
  | 'equals'
  | 'not_equals'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'greater_than'
  | 'greater_than_or_equal'
  | 'less_than'
  | 'less_than_or_equal'
  | 'is_empty'
  | 'is_not_empty'
  | 'is_true'
  | 'is_false'
  | 'matches_regex';

export type InlineColumnTransform =
  | 'none'
  | 'trim'
  | 'collapse_whitespace'
  | 'lowercase'
  | 'uppercase'
  | 'titlecase'
  | 'keep_text'
  | 'resolve_url'
  | 'to_number'
  | 'to_integer'
  | 'to_boolean'
  | 'to_string';

export type FilterOperator = FilterRecordOperator;

export interface CleanTextConfig {
  sourceVariable: string;
  variableName: string;
  targetFields?: string[] | string;
  trimWhitespace: boolean;
  collapseSpaces: boolean;
  removeLineBreaks: boolean;
  stripHtmlTags: boolean;
  decodeHtmlEntities: boolean;
  unicodeNormalize?: 'none' | 'NFC' | 'NFKC';
  caseTransform: 'none' | 'lowercase' | 'uppercase' | 'titlecase';
  stripMode?: 'none' | 'regex' | 'characters';
  stripPattern?: string;
  stripCharacters?: string;
  statsVariableName?: string;
}

export interface RemoveEmptyValuesConfig {
  sourceVariable: string;
  variableName: string;
  targetFields?: string[] | string;
  removeNull: boolean;
  removeUndefined: boolean;
  removeEmptyStrings: boolean;
  removeWhitespaceStrings: boolean;
  removeEmptyArrays: boolean;
  removeEmptyObjects: boolean;
  preserveZero: boolean;
  preserveFalse: boolean;
  recursive: boolean;
  statsVariableName?: string;
}

export interface RemoveEmptyRecordsConfig {
  sourceVariable: string;
  variableName: string;
  checkMode: 'all_fields_empty' | 'any_required_empty';
  requiredFields?: string[] | string;
  preserveZero: boolean;
  preserveFalse: boolean;
  statsVariableName?: string;
}

export interface NormalizeDataConfig {
  sourceVariable: string;
  variableName: string;
  targetFields?: string[] | string;
  normalizeStrings: boolean;
  unicodeForm: 'NFC' | 'NFKC' | 'none';
  normalizeNumbers: boolean;
  normalizeDates: boolean;
  dateInputFormat?: string;
  dateOutputFormat?: 'iso' | 'date_only' | 'timestamp_ms';
  dateTimezone?: string;
  normalizeBooleans: boolean;
  normalizeUrls: boolean;
  baseUrl?: string;
  trimFieldNames: boolean;
  statsVariableName?: string;
}

export interface FilterRecordRule {
  id: string;
  field: string;
  operator: FilterRecordOperator;
  value?: string;
  caseSensitive?: boolean;
}

export interface FilterRecordGroup {
  id: string;
  logicOperator: 'AND' | 'OR';
  rules: FilterRecordRule[];
}

export interface FilterRecordsConfig {
  sourceVariable: string;
  variableName: string;
  logicOperator: 'AND' | 'OR';
  rules: FilterRecordRule[];
  groups?: FilterRecordGroup[];
  groupLogicOperator?: 'AND' | 'OR';
  caseSensitive?: boolean;
  statsVariableName?: string;
}

export interface SortRuleConfig {
  id: string;
  field: string;
  direction: 'asc' | 'desc';
  dataType: 'auto' | 'text' | 'number' | 'date';
  caseInsensitive?: boolean;
  missingPosition?: 'first' | 'last';
}

export type SortRule = SortRuleConfig;

export interface SortRecordsConfig {
  sourceVariable: string;
  variableName: string;
  sortRules: SortRuleConfig[];
  statsVariableName?: string;
}

export interface FieldSelectionRule {
  id: string;
  sourceField: string;
  alias?: string;
}

export type SelectFieldRule = FieldSelectionRule;

export interface SelectFieldsConfig {
  sourceVariable: string;
  variableName: string;
  fields: FieldSelectionRule[];
  missingFieldBehavior: 'omit' | 'null' | 'empty_string' | 'error';
  preserveNestedStructure: boolean;
  statsVariableName?: string;
}

export interface FieldRenameMapping {
  id: string;
  from: string;
  to: string;
}

export type RenameFieldRule = FieldRenameMapping;

export interface RenameFieldsConfig {
  sourceVariable: string;
  variableName: string;
  mappings: FieldRenameMapping[];
  conflictPolicy: 'error' | 'skip' | 'overwrite';
  statsVariableName?: string;
}

export interface MergeObjectsConfig {
  sourceVariables: string[] | string;
  variableName: string;
  mergeMode: 'deep_object' | 'shallow_object' | 'records_by_key' | 'append_arrays';
  matchKey?: string;
  selectedFields?: string[] | string;
  arrayMergePolicy: 'replace' | 'concat' | 'unique';
  conflictStrategy: 'keep_first' | 'keep_last' | 'prefer_non_empty' | 'error';
  statsVariableName?: string;
}

export interface SplitDataConfig {
  sourceVariable: string;
  variableName: string;
  splitMode: 'fixed_size' | 'group_count' | 'by_field';
  chunkSize?: number;
  groupCount?: number;
  splitField?: string;
  emptyFieldGroupName?: string;
  statsVariableName?: string;
}

export interface GroupRecordsConfig {
  sourceVariable: string;
  variableName: string;
  groupByFields: string[] | string;
  nestedGrouping: boolean;
  missingValueLabel: string;
  includeCounts?: boolean;
  statsVariableName?: string;
}

export type AggregationOperation =
  | 'count'
  | 'sum'
  | 'average'
  | 'minimum'
  | 'maximum'
  | 'median'
  | 'unique_count';

export interface AggregationMetricConfig {
  id: string;
  operation: AggregationOperation;
  field: string;
  outputField: string;
}

export type AggregationMetricRule = AggregationMetricConfig;

export interface AggregateDataConfig {
  sourceVariable: string;
  variableName: string;
  metrics: AggregationMetricConfig[];
  groupByField?: string;
  invalidNumericPolicy: 'ignore' | 'fail';
  statsVariableName?: string;
}

export interface FormatNumbersConfig {
  sourceVariable: string;
  variableName: string;
  targetFields?: string[] | string;
  locale: string;
  style: 'decimal' | 'currency' | 'percent';
  currencyCode?: string;
  decimals: number;
  useGrouping: boolean;
  prefix?: string;
  suffix?: string;
  keepOriginalField?: boolean;
  originalSuffix?: string;
  invalidValueBehavior: 'keep' | 'null' | 'fail';
  statsVariableName?: string;
}

export interface FormatDatesConfig {
  sourceVariable: string;
  variableName: string;
  targetFields?: string[] | string;
  inputFormat:
    | 'iso'
    | 'yyyy-mm-dd'
    | 'dd/mm/yyyy'
    | 'mm/dd/yyyy'
    | 'yyyy-mm-dd_hh_mm_ss'
    | 'timestamp_ms'
    | 'timestamp_s';
  outputFormat:
    | 'iso'
    | 'date_only'
    | 'time_only'
    | 'datetime'
    | 'long_date'
    | 'timestamp_ms';
  timezone: string;
  locale: string;
  invalidDateBehavior: 'keep' | 'null' | 'fail';
  statsVariableName?: string;
}

export interface ReplaceTextConfig {
  sourceVariable: string;
  variableName: string;
  targetFields?: string[] | string;
  searchPattern: string;
  replaceWith: string;
  matchMode: 'exact' | 'regex';
  replaceAll: boolean;
  caseSensitive: boolean;
  regexFlags?: string;
  statsVariableName?: string;
}

export interface ExtractTextPatternsConfig {
  sourceVariable: string;
  variableName: string;
  sourceField?: string;
  preset: 'custom' | 'emails' | 'urls' | 'numbers';
  pattern: string;
  flags?: string;
  extractAll: boolean;
  captureGroup?: number | string;
  includeNamedGroups: boolean;
  outputMode: 'matches' | 'attach_to_records';
  outputFieldName?: string;
  statsVariableName?: string;
}

export type DataConversionTargetType =
  | 'string'
  | 'number'
  | 'integer'
  | 'boolean'
  | 'null'
  | 'array'
  | 'object';

export interface TypeConversionRule {
  id: string;
  field: string;
  targetType: DataConversionTargetType;
  preserveOriginal?: boolean;
  originalFieldName?: string;
}

export interface ConvertDataTypesConfig {
  sourceVariable: string;
  variableName: string;
  rules: TypeConversionRule[];
  emptyValuePolicy: 'keep_null' | 'use_default' | 'fail';
  strictValidation: boolean;
  statsVariableName?: string;
}

export interface ColumnMappingRule {
  id: string;
  sourceField: string;
  outputField: string;
  defaultValue?: string;
  transform: InlineColumnTransform;
  baseUrl?: string;
  required?: boolean;
}

export interface MapColumnsConfig {
  sourceVariable: string;
  variableName: string;
  mappings: ColumnMappingRule[];
  includeUnmappedFields?: boolean;
  overwriteExisting?: boolean;
  statsVariableName?: string;
}

export interface CsvColumnConfig {
  id: string;
  sourceField: string;
  headerName: string;
  enabled?: boolean;
}

export interface GenerateCsvConfig {
  sourceVariable: string;
  variableName: string;
  fileVariableName?: string;
  filename: string;
  includeHeaders: boolean;
  columns: CsvColumnConfig[];
  delimiter: ',' | ';' | '\t' | '|' | string;
  quoteChar: '"' | "'";
  lineEnding: '\n' | '\r\n';
  includeBom: boolean;
  emptyValueBehavior: 'empty_string' | 'null_text' | 'na_text';
  flattenNestedObjects: boolean;
  arrayPolicy?: 'json' | 'join';
}

export interface GenerateJsonConfig {
  sourceVariable: string;
  variableName: string;
  fileVariableName?: string;
  filename: string;
  prettyPrint: boolean;
  indentSpaces: number;
  includeFields?: string[] | string;
  excludeFields?: string[] | string;
  flattenNestedObjects: boolean;
  rootMode: 'array' | 'object' | 'preserve';
  rootKey?: string;
}

export interface GenerateTextFileConfig {
  sourceVariable?: string;
  variableName: string;
  fileVariableName?: string;
  filename: string;
  contentMode: 'static' | 'variable' | 'template' | 'records';
  staticContent?: string;
  templateContent?: string;
  recordTemplate?: string;
  recordSeparator: '\n' | '\r\n' | '\n---\n' | string;
  headerText?: string;
  footerText?: string;
  lineEnding: '\n' | '\r\n';
}

export type DownloadConflictActionConfig = 'uniquify' | 'overwrite' | 'prompt';

export interface DownloadFileConfig {
  url: string;
  filename?: string;
  subfolder?: string;
  conflictAction: DownloadConflictActionConfig;
  saveAs: boolean;
  waitForCompletion: boolean;
  timeoutMs?: number;
  variableName: string;
  idVariableName?: string;
}

export interface DownloadGeneratedFileConfig {
  sourceMode: 'generated_file' | 'variable_content';
  fileVariableName: string;
  contentVariableName?: string;
  format?: 'csv' | 'json' | 'txt';
  filename?: string;
  subfolder?: string;
  includeBom?: boolean;
  conflictAction: DownloadConflictActionConfig;
  saveAs: boolean;
  waitForCompletion: boolean;
  timeoutMs?: number;
  variableName: string;
  idVariableName?: string;
}

export interface DownloadMultipleFilesConfig {
  sourceVariable: string;
  urlField?: string;
  filenameField?: string;
  subfolder?: string;
  conflictAction: DownloadConflictActionConfig;
  maxConcurrency: number;
  waitForAll: boolean;
  timeoutMs?: number;
  failurePolicy: 'continue' | 'stop' | 'fail_workflow';
  deduplicateUrls?: boolean;
  variableName: string;
  completedVariableName?: string;
  failedVariableName?: string;
}

export interface WaitForDownloadConfig {
  downloadId: string;
  timeoutMs: number;
  failOnError: boolean;
  variableName: string;
  statusVariableName?: string;
}

export interface CancelDownloadConfig {
  downloadId: string;
  variableName?: string;
  ignoreIfCompleted?: boolean;
}

export interface GetDownloadInfoConfig {
  downloadId: string;
  variableName: string;
  progressVariableName?: string;
  statusVariableName?: string;
}

export interface ListRecentDownloadsConfig {
  limit: number;
  stateFilter: 'all' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  workflowOnly: boolean;
  includeBrowserHistory?: boolean;
  variableName: string;
}

export interface DeleteDownloadHistoryConfig {
  scope: 'single' | 'completed' | 'older_than' | 'all_quickflow';
  downloadId?: string;
  olderThanHours?: number;
  eraseBrowserHistory?: boolean;
  variableName?: string;
}

export interface DownloadEventTriggerConfig {
  enabled: boolean;
  filenameFilter?: string;
  urlFilter?: string;
  onlyQuickFlowDownloads: boolean;
  timeoutMs?: number;
  outputVariable: string;
}

export interface SelectFileConfig {
  acceptedTypes: string[] | string;
  multiple: boolean;
  variableName: string;
  filesVariableName?: string;
  metadataVariableName?: string;
  required: boolean;
  promptMessage?: string;
}

export interface ReadTextFileConfig {
  sourceVariable: string;
  encoding: string;
  maxFileSizeMb?: number;
  maxChars?: number;
  lineEndings: 'preserve' | 'lf' | 'crlf';
  trimWhitespace: boolean;
  stripBom: boolean;
  variableName: string;
  metadataVariableName?: string;
}

export interface ReadCsvFileConfig {
  sourceVariable: string;
  delimiter: ',' | ';' | '\t' | 'custom';
  customDelimiter?: string;
  firstRowHeaders: boolean;
  customHeaders?: string[] | string;
  quoteChar: '"' | "'";
  escapeChar: '"' | '\\';
  skipEmptyRows: boolean;
  trimCellValues: boolean;
  maxRows: number;
  maxFileSizeMb?: number;
  outputFormat: 'objects' | 'arrays';
  encoding: string;
  variableName: string;
  headersVariableName?: string;
  metadataVariableName?: string;
}

export interface ReadJsonFileConfig {
  sourceVariable: string;
  jsonPath?: string;
  expectedRootType: 'any' | 'object' | 'array';
  maxDepth: number;
  maxFileSizeMb?: number;
  encoding: string;
  variableName: string;
  metadataVariableName?: string;
}

export interface ParseCsvContentConfig {
  sourceVariable: string;
  delimiter: ',' | ';' | '\t' | 'custom';
  customDelimiter?: string;
  firstRowHeaders: boolean;
  customHeaders?: string[] | string;
  quoteChar: '"' | "'";
  escapeChar: '"' | '\\';
  skipEmptyRows: boolean;
  trimCellValues: boolean;
  maxRows: number;
  outputFormat: 'objects' | 'arrays';
  variableName: string;
  headersVariableName?: string;
}

export interface ParseJsonContentConfig {
  sourceVariable: string;
  jsonPath?: string;
  expectedRootType: 'any' | 'object' | 'array';
  maxDepth: number;
  variableName: string;
}

export interface GetFileMetadataConfig {
  sourceVariable: string;
  acceptedTypes?: string[] | string;
  variableName: string;
}

export interface ValidateFileConfig {
  sourceVariable: string;
  acceptedExtensions: string[] | string;
  acceptedMimeTypes?: string[] | string;
  expectedFormat: 'auto' | 'text' | 'csv' | 'json';
  minSizeBytes?: number;
  maxFileSizeMb?: number;
  allowEmpty: boolean;
  requiredCsvColumns?: string[] | string;
  requiredJsonKeys?: string[] | string;
  delimiter?: ',' | ';' | '\t' | 'custom';
  customDelimiter?: string;
  encoding?: string;
  failOnInvalid: boolean;
  variableName: string;
}

export interface ReadDownloadedFileConfig {
  downloadId?: string;
  expectedFilename?: string;
  parseMode: 'auto' | 'none' | 'text' | 'csv' | 'json';
  delimiter?: ',' | ';' | '\t' | 'custom';
  customDelimiter?: string;
  firstRowHeaders?: boolean;
  jsonPath?: string;
  encoding?: string;
  failOnMismatch: boolean;
  required: boolean;
  variableName: string;
  dataVariableName?: string;
  metadataVariableName?: string;
  matchVariableName?: string;
}

export interface RenameDownloadConfig {
  downloadId: string;
  newFilename: string;
  subfolder?: string;
  strategy: 'attempt_browser_rename' | 'redownload_with_new_name' | 'reject';
  variableName: string;
}

export interface GenerateFilenameConfig {
  template: string;
  baseFilename?: string;
  extension?: string;
  subfolder?: string;
  workflowName?: string;
  counter?: number | string;
  counterPadWidth?: number;
  counterIncrementKey?: string;
  maxLength?: number;
  caseStyle?: 'preserve' | 'lowercase' | 'kebab' | 'snake';
  sanitizeInvalidChars?: boolean;
  variableName: string;
  relativePathVariableName?: string;
}

export interface ResolveFilenameConflictConfig {
  filename: string;
  subfolder?: string;
  strategy: 'numeric_suffix' | 'timestamp' | 'unique_id' | 'replace' | 'skip' | 'error';
  variableName: string;
  resultVariableName?: string;
}

export interface OrganizeDownloadRecordsConfig {
  downloadId?: string;
  downloadIdsVariable?: string;
  category?: string;
  addTags?: string[] | string;
  removeTags?: string[] | string;
  notes?: string;
  pinned?: boolean;
  displayLabel?: string;
  variableName: string;
}

export interface SearchDownloadsConfig {
  query?: string;
  filenamePattern?: string;
  useRegex?: boolean;
  status?: 'all' | 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  sourceType?: 'all' | 'url' | 'generated_file';
  workflowId?: string;
  category?: string;
  tags?: string[] | string;
  pinnedOnly?: boolean;
  extension?: string;
  dateAfterDays?: number;
  minBytes?: number;
  maxBytes?: number;
  sortBy?: 'newest' | 'oldest' | 'largest' | 'smallest' | 'filename_az';
  limit?: number;
  includeBrowserHistory?: boolean;
  variableName: string;
  countVariableName?: string;
}

export interface DeleteDownloadHistoryEntryConfig {
  downloadId: string;
  eraseBrowserHistory?: boolean;
  requireConfirmation?: boolean;
  confirmed?: boolean;
  variableName?: string;
}

export interface RemoveDownloadedFileConfig {
  downloadId: string;
  requireConfirmation: boolean;
  confirmed?: boolean;
  alsoDeleteHistoryEntry?: boolean;
  failIfUnsupported?: boolean;
  variableName?: string;
}

export interface CleanDownloadHistoryConfig {
  olderThanDays?: number;
  statusFilter?: Array<'completed' | 'failed' | 'cancelled'>;
  category?: string;
  tags?: string[] | string;
  keepMostRecent?: number;
  includeMissingFilesOnly?: boolean;
  includePinned?: boolean;
  dryRun?: boolean;
  eraseBrowserHistory?: boolean;
  removeFilesFromDisk?: boolean;
  requireConfirmation?: boolean;
  confirmed?: boolean;
  variableName: string;
}

export interface GetDownloadStatisticsConfig {
  status?: 'all' | 'queued' | 'in_progress' | 'completed' | 'failed' | 'cancelled';
  category?: string;
  workflowId?: string;
  includeBrowserHistory?: boolean;
  variableName: string;
}

export interface BatchManageDownloadsConfig {
  sourceVariable?: string;
  downloadIds?: string[] | string;
  operation:
    | 'assign_category'
    | 'add_tags'
    | 'remove_tags'
    | 'set_pinned'
    | 'delete_history_entries'
    | 'remove_downloaded_files'
    | 'resolve_conflicts';
  category?: string;
  tags?: string[] | string;
  pinned?: boolean;
  conflictStrategy?: 'numeric_suffix' | 'timestamp' | 'unique_id' | 'replace' | 'skip' | 'error';
  eraseBrowserHistory?: boolean;
  maxConcurrency?: number;
  failurePolicy?: 'continue' | 'fail_fast' | 'fail_workflow';
  confirmed?: boolean;
  variableName: string;
}

export interface SetVariableConfig {
  variableName: string;
  variableType: VariableType;
  valueSource: 'literal' | 'variable' | 'action_result' | 'expression';
  value: string;
  sensitive?: boolean;
}

export type ConditionOperator =
  | 'equals'
  | 'not_equals'
  | 'greater_than'
  | 'less_than'
  | 'greater_than_or_equal'
  | 'less_than_or_equal'
  | 'contains'
  | 'not_contains'
  | 'starts_with'
  | 'ends_with'
  | 'matches_regex'
  | 'is_true'
  | 'is_false'
  | 'exists'
  | 'not_exists'
  | 'is_empty'
  | 'is_not_empty'
  | 'contains_item'
  | 'not_contains_item'
  | 'length_equals'
  | 'length_greater_than'
  | 'length_less_than';

export interface ConditionRule {
  id: string;
  leftOperand: string;
  operandType?: 'auto' | 'string' | 'number' | 'boolean' | 'array';
  operator: ConditionOperator;
  rightOperand?: string;
  rightValueType?: 'auto' | 'string' | 'number' | 'boolean';
}

export interface ConditionGroup {
  id: string;
  logicOperator: 'AND' | 'OR';
  rules: ConditionRule[];
}

export interface ConditionConfig {
  variableName: string; // Left operand (legacy / simple mode)
  operator: ConditionOperator;
  compareValue: string; // Right operand (legacy / simple mode)
  conditionMode?: 'simple' | 'group' | 'expression';
  operandType?: 'auto' | 'string' | 'number' | 'boolean' | 'array';
  rightValueType?: 'auto' | 'string' | 'number' | 'boolean';
  logicOperator?: 'AND' | 'OR';
  conditions?: ConditionRule[];
  groups?: ConditionGroup[];
  groupLogicOperator?: 'AND' | 'OR';
  expression?: string;
}

export interface LoopConfig {
  loopType: 'count' | 'elements' | 'while' | 'for_each';
  count?: number | string;
  elementsSelector?: string;
  arrayVariableName?: string;
  whileCondition?: string;
  whileLogicOperator?: 'AND' | 'OR';
  whileRules?: ConditionRule[];
  maxIterations: number;
  itemVariableName?: string;
  indexVariableName?: string;
}

export interface BreakConfig {
  reason?: string;
}

export interface ContinueConfig {
  reason?: string;
}

export interface EndConfig {
  status: 'success' | 'warning' | 'error';
  completionMessage: string;
  completionLabel?: string;
  closeTab: boolean;
}

export type NodeConfiguration =
  | { type: 'trigger'; data: TriggerConfig }
  | { type: 'new_tab'; data: NewTabConfig }
  | { type: 'navigate'; data: NavigateConfig }
  | { type: 'wait'; data: WaitConfig }
  | { type: 'click_element'; data: ClickElementConfig }
  | { type: 'type_text'; data: TypeTextConfig }
  | { type: 'get_text'; data: GetTextConfig }
  | { type: 'get_attribute'; data: GetAttributeConfig }
  | { type: 'get_input_value'; data: GetInputValueConfig }
  | { type: 'get_element_count'; data: GetElementCountConfig }
  | { type: 'extract_text'; data: ExtractTextConfig }
  | { type: 'extract_multiple'; data: ExtractMultipleConfig }
  | { type: 'extract_link'; data: ExtractLinkConfig }
  | { type: 'extract_image_url'; data: ExtractImageUrlConfig }
  | { type: 'extract_attribute'; data: ExtractAttributeConfig }
  | { type: 'extract_element_info'; data: ExtractElementInfoConfig }
  | { type: 'extract_html_table'; data: ExtractHtmlTableConfig }
  | { type: 'extract_table_rows'; data: ExtractTableRowsConfig }
  | { type: 'extract_table_columns'; data: ExtractTableColumnsConfig }
  | { type: 'extract_json_ld'; data: ExtractJsonLdConfig }
  | { type: 'extract_microdata'; data: ExtractMicrodataConfig }
  | { type: 'extract_open_graph'; data: ExtractOpenGraphConfig }
  | { type: 'extract_meta_tags'; data: ExtractMetaTagsConfig }
  | { type: 'extract_repeating_records'; data: ExtractRepeatingRecordsConfig }
  | { type: 'build_structured_object'; data: BuildStructuredObjectConfig }
  | { type: 'pagination_loop'; data: PaginationLoopConfig }
  | { type: 'click_next_page'; data: ClickNextPageConfig }
  | { type: 'navigate_next_page'; data: NavigateNextPageConfig }
  | { type: 'wait_for_page_change'; data: WaitForPageChangeConfig }
  | { type: 'detect_pagination'; data: DetectPaginationConfig }
  | { type: 'extract_across_pages'; data: ExtractAcrossPagesConfig }
  | { type: 'combine_extracted_results'; data: CombineExtractedResultsConfig }
  | { type: 'remove_duplicate_records'; data: RemoveDuplicateRecordsConfig }
  | { type: 'clean_text'; data: CleanTextConfig }
  | { type: 'remove_empty_values'; data: RemoveEmptyValuesConfig }
  | { type: 'remove_empty_records'; data: RemoveEmptyRecordsConfig }
  | { type: 'normalize_data'; data: NormalizeDataConfig }
  | { type: 'filter_records'; data: FilterRecordsConfig }
  | { type: 'sort_records'; data: SortRecordsConfig }
  | { type: 'select_fields'; data: SelectFieldsConfig }
  | { type: 'rename_fields'; data: RenameFieldsConfig }
  | { type: 'merge_objects'; data: MergeObjectsConfig }
  | { type: 'split_data'; data: SplitDataConfig }
  | { type: 'group_records'; data: GroupRecordsConfig }
  | { type: 'aggregate_data'; data: AggregateDataConfig }
  | { type: 'format_numbers'; data: FormatNumbersConfig }
  | { type: 'format_dates'; data: FormatDatesConfig }
  | { type: 'replace_text'; data: ReplaceTextConfig }
  | { type: 'extract_text_patterns'; data: ExtractTextPatternsConfig }
  | { type: 'convert_data_types'; data: ConvertDataTypesConfig }
  | { type: 'map_columns'; data: MapColumnsConfig }
  | { type: 'generate_csv'; data: GenerateCsvConfig }
  | { type: 'generate_json'; data: GenerateJsonConfig }
  | { type: 'generate_text_file'; data: GenerateTextFileConfig }
  | { type: 'download_file'; data: DownloadFileConfig }
  | { type: 'download_generated_file'; data: DownloadGeneratedFileConfig }
  | { type: 'download_multiple_files'; data: DownloadMultipleFilesConfig }
  | { type: 'wait_for_download'; data: WaitForDownloadConfig }
  | { type: 'cancel_download'; data: CancelDownloadConfig }
  | { type: 'get_download_info'; data: GetDownloadInfoConfig }
  | { type: 'list_recent_downloads'; data: ListRecentDownloadsConfig }
  | { type: 'delete_download_history'; data: DeleteDownloadHistoryConfig }
  | { type: 'on_download_started'; data: DownloadEventTriggerConfig }
  | { type: 'on_download_completed'; data: DownloadEventTriggerConfig }
  | { type: 'on_download_failed'; data: DownloadEventTriggerConfig }
  | { type: 'select_file'; data: SelectFileConfig }
  | { type: 'read_text_file'; data: ReadTextFileConfig }
  | { type: 'read_csv_file'; data: ReadCsvFileConfig }
  | { type: 'read_json_file'; data: ReadJsonFileConfig }
  | { type: 'parse_csv_content'; data: ParseCsvContentConfig }
  | { type: 'parse_json_content'; data: ParseJsonContentConfig }
  | { type: 'get_file_metadata'; data: GetFileMetadataConfig }
  | { type: 'validate_file'; data: ValidateFileConfig }
  | { type: 'read_downloaded_file'; data: ReadDownloadedFileConfig }
  | { type: 'rename_download'; data: RenameDownloadConfig }
  | { type: 'generate_filename'; data: GenerateFilenameConfig }
  | { type: 'resolve_filename_conflict'; data: ResolveFilenameConflictConfig }
  | { type: 'organize_download_records'; data: OrganizeDownloadRecordsConfig }
  | { type: 'search_downloads'; data: SearchDownloadsConfig }
  | { type: 'delete_download_history_entry'; data: DeleteDownloadHistoryEntryConfig }
  | { type: 'remove_downloaded_file'; data: RemoveDownloadedFileConfig }
  | { type: 'clean_download_history'; data: CleanDownloadHistoryConfig }
  | { type: 'get_download_statistics'; data: GetDownloadStatisticsConfig }
  | { type: 'batch_manage_downloads'; data: BatchManageDownloadsConfig }
  | { type: 'set_variable'; data: SetVariableConfig }
  | { type: 'condition'; data: ConditionConfig }
  | { type: 'loop'; data: LoopConfig }
  | { type: 'break'; data: BreakConfig }
  | { type: 'continue'; data: ContinueConfig }
  | { type: 'end'; data: EndConfig };

export interface WorkflowNodeData extends Record<string, unknown> {
  label: string;
  description: string;
  nodeType: NodeType;
  category: NodeCategory;
  config: Record<string, unknown>;
  isValid?: boolean;
  validationErrors?: string[];
  notes?: string;
}

export interface WorkflowNode {
  id: string;
  type: string; // React Flow custom node key, typically 'quickflowNode'
  position: WorkflowPosition;
  data: WorkflowNodeData;
  selected?: boolean;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  label?: string;
  animated?: boolean;
  type?: string;
  selected?: boolean;
  data?: {
    edgeType?:
      | 'normal'
      | 'condition_true'
      | 'condition_false'
      | 'loop_body'
      | 'loop_complete'
      | 'loop_exit';
  };
}

export const SCHEMA_VERSION = '1.1.0';
export const SUPPORTED_SCHEMA_VERSIONS = ['1.0.0', '1.1.0', '1.2.0'] as const;

export interface WorkflowFolder {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
  updatedAt: number;
}

export interface WorkflowTag {
  id: string;
  name: string;
  color?: string;
  createdAt: number;
}

export interface WorkflowMetadata {
  schemaVersion: string;
  targetBrowser: BrowserTarget;
  author?: string;
  tags?: string[];
  isTemplate?: boolean;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  schemaVersion: string;
  folderId?: string | null;
  tags?: string[];
  isFavorite?: boolean;
  executionCount?: number;
  lastExecutedAt?: number;
  lastExecutionStatus?: 'completed' | 'failed' | 'cancelled';
  variables?: VariableDefinition[];
  createdAt: number;
  updatedAt: number;
  metadata: WorkflowMetadata;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  viewport?: { x: number; y: number; zoom: number };
}

export type ValidationSeverity = 'error' | 'warning' | 'info';

export interface WorkflowValidationError {
  code:
    | 'MISSING_WORKFLOW_NAME'
    | 'MISSING_NODE_ID'
    | 'DUPLICATE_NODE_ID'
    | 'INVALID_EDGE_SOURCE'
    | 'INVALID_EDGE_TARGET'
    | 'SELF_CONNECTION'
    | 'DUPLICATE_EDGE'
    | 'UNSUPPORTED_NODE_TYPE'
    | 'NO_TRIGGER_NODE'
    | 'MULTIPLE_TRIGGER_NODES'
    | 'DISCONNECTED_NODE'
    | 'INVALID_NODE_CONFIG'
    | 'MISSING_REQUIRED_FIELD'
    | 'OUT_OF_RANGE_VALUE'
    | 'INVALID_URL_FORMAT'
    | 'UNCONNECTED_CONDITION_BRANCH'
    | 'UNCONNECTED_LOOP_BRANCH'
    | 'INVALID_VARIABLE_NAME'
    | 'INVALID_VARIABLE_REFERENCE'
    | 'INVALID_CONDITION_CONFIG'
    | 'BREAK_OUTSIDE_LOOP'
    | 'CONTINUE_OUTSIDE_LOOP'
    | 'UNSUPPORTED_NESTED_LOOP'
    | 'INVALID_REGEX'
    | 'INVALID_FILENAME'
    | 'DUPLICATE_OUTPUT_FIELD'
    | 'INVALID_FIELD_MAPPING';
  message: string;
  nodeId?: string;
  edgeId?: string;
  field?: string;
  severity: ValidationSeverity;
}

export interface WorkflowValidationResult {
  isValid: boolean;
  errors: WorkflowValidationError[];
  warnings: WorkflowValidationError[];
  info: WorkflowValidationError[];
}
