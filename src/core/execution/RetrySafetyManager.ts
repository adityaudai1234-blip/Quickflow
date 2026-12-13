import { NodeType, WorkflowNode } from '../workflow/schema';
import { ExecutionErrorCode, RetrySafetyAssessment } from './types';

const HIGH_RISK_ACTION_PATTERN =
  /(submit|checkout|purchase|pay\b|payment|order|delete|remove|destroy|confirm|transfer|send\b|publish|billing)/i;

const READ_ONLY_SAFE_TYPES = new Set<NodeType>([
  'wait',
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
  'detect_pagination',
  'wait_for_page_change',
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
  'wait_for_download',
  'get_download_info',
  'list_recent_downloads',
  'on_download_started',
  'on_download_completed',
  'on_download_failed',
  'read_text_file',
  'read_csv_file',
  'read_json_file',
  'parse_csv_content',
  'parse_json_content',
  'get_file_metadata',
  'validate_file',
  'generate_filename',
  'resolve_filename_conflict',
  'search_downloads',
  'get_download_statistics',
  'set_variable',
  'condition',
  'trigger',
  'end',
  'loop',
  'break',
  'continue',
]);

const NON_RETRYABLE_ERROR_CODES = new Set<ExecutionErrorCode>([
  'INVALID_WORKFLOW',
  'MISSING_TRIGGER',
  'MISSING_END',
  'INVALID_CONNECTION',
  'CYCLE_DETECTED',
  'UNSUPPORTED_NODE',
  'EXECUTION_LIMIT_EXCEEDED',
  'BREAK_OUTSIDE_LOOP',
  'CONTINUE_OUTSIDE_LOOP',
  'EXECUTION_CANCELLED',
]);

export function assessNodeRetrySafety(
  node: WorkflowNode,
  errorCode?: ExecutionErrorCode
): RetrySafetyAssessment {
  if (errorCode && NON_RETRYABLE_ERROR_CODES.has(errorCode)) {
    return {
      tier: 'unsafe',
      canRetry: false,
      requiresConfirmation: false,
      reason: `Error "${errorCode}" indicates a structural or safety limit violation that cannot be resolved by retrying.`,
    };
  }

  const nodeType = node.data.nodeType;
  const label = node.data.label || '';
  const cfg = (node.data.config || {}) as Record<string, unknown>;
  const selector = typeof cfg.selector === 'string' ? cfg.selector : '';
  const combinedHint = `${label} ${selector}`.trim();

  if (READ_ONLY_SAFE_TYPES.has(nodeType)) {
    return {
      tier: 'safe',
      canRetry: true,
      requiresConfirmation: false,
      reason: `"${nodeType}" is a read-only or deterministic control block with no destructive side effects.`,
    };
  }

  if (nodeType === 'click_element' && HIGH_RISK_ACTION_PATTERN.test(combinedHint)) {
    return {
      tier: 'unsafe',
      canRetry: false,
      requiresConfirmation: false,
      reason:
        'This click block targets a potentially irreversible action (submit, payment, checkout, confirm, or delete). Retry is disabled to prevent duplicate side effects.',
      warning: 'Verify the page state manually before starting a new workflow run.',
    };
  }

  if (nodeType === 'type_text') {
    const isSensitiveInput = /(password|passwd|pwd|cvv|card|pin|secret|token)/i.test(selector);
    if (isSensitiveInput) {
      return {
        tier: 'unsafe',
        canRetry: false,
        requiresConfirmation: false,
        reason:
          'This input block targets a sensitive credential or payment field. Retry is disabled for safety.',
      };
    }

    return {
      tier: 'conditional',
      canRetry: true,
      requiresConfirmation: true,
      reason:
        'Typing text modifies DOM form state. Confirm that the target page is still ready and retrying will not duplicate input.',
      warning: 'If clearExisting is disabled, existing text may remain in the field.',
    };
  }

  if (
    nodeType === 'navigate' ||
    nodeType === 'new_tab' ||
    nodeType === 'click_element' ||
    nodeType === 'click_next_page' ||
    nodeType === 'navigate_next_page' ||
    nodeType === 'pagination_loop' ||
    nodeType === 'extract_across_pages'
  ) {
    return {
      tier: 'conditional',
      canRetry: true,
      requiresConfirmation: true,
      reason:
        nodeType === 'click_element' || nodeType === 'click_next_page'
          ? 'Clicking an element or pagination control may trigger UI transitions or advance to the next page.'
          : 'Re-running navigation or multi-page pagination may reload or re-advance pages.',
      warning: 'Review the active tab page state before confirming retry.',
    };
  }

  if (
    nodeType === 'download_file' ||
    nodeType === 'download_generated_file' ||
    nodeType === 'download_multiple_files' ||
    nodeType === 'cancel_download' ||
    nodeType === 'delete_download_history'
  ) {
    return {
      tier: 'conditional',
      canRetry: true,
      requiresConfirmation: true,
      reason:
        nodeType === 'cancel_download' || nodeType === 'delete_download_history'
          ? 'Retrying this download management operation may modify active transfers or QuickFlow download history.'
          : 'Retrying a file download may create an additional downloaded file in your Downloads folder depending on conflictAction.',
      warning: 'Confirm before re-downloading or modifying transfer state.',
    };
  }

  if (nodeType === 'select_file' || nodeType === 'read_downloaded_file') {
    return {
      tier: 'conditional',
      canRetry: true,
      requiresConfirmation: true,
      reason:
        'Selecting or re-importing a local file requires explicit user interaction in the browser file picker and cannot be retried automatically.',
      warning: 'Confirm and select the local file again to retry this step.',
    };
  }

  if (nodeType === 'remove_downloaded_file') {
    return {
      tier: 'unsafe',
      canRetry: false,
      requiresConfirmation: false,
      reason:
        'Removing a downloaded file from disk is an irreversible filesystem operation. Automatic retry is disabled for safety.',
      warning: 'Inspect the downloads folder and re-run only if intended.',
    };
  }

  if (
    nodeType === 'rename_download' ||
    nodeType === 'organize_download_records' ||
    nodeType === 'delete_download_history_entry' ||
    nodeType === 'clean_download_history' ||
    nodeType === 'batch_manage_downloads'
  ) {
    return {
      tier: 'conditional',
      canRetry: true,
      requiresConfirmation: true,
      reason:
        'Retrying this file management block may modify download metadata, erase history entries, or trigger batch operations.',
      warning: 'Confirm target download records before retrying.',
    };
  }

  return {
    tier: 'unsafe',
    canRetry: false,
    requiresConfirmation: false,
    reason: 'This block has unknown side effects and cannot be safely retried automatically.',
  };
}

export function isAmbiguousActionNode(node: WorkflowNode): boolean {
  const assessment = assessNodeRetrySafety(node);
  return assessment.tier !== 'safe';
}

export function getErrorTroubleshootingSteps(code: ExecutionErrorCode): string[] {
  switch (code) {
    case 'ELEMENT_NOT_FOUND':
      return [
        'Verify the CSS or XPath selector matches an element currently rendered on the page.',
        'Add a Wait block or increase element wait timeout before interacting.',
        'Confirm the element is not inside a cross-origin iframe.',
      ];
    case 'ELEMENT_NOT_INTERACTABLE':
      return [
        'Ensure the target element is visible, enabled, and not covered by a modal or overlay.',
        'Add a short fixed Wait block before clicking or typing.',
      ];
    case 'INVALID_SELECTOR':
      return [
        'Check CSS/XPath syntax in the block Properties Panel.',
        'Ensure dynamic {{variable}} placeholders resolve to a non-empty valid selector.',
      ];
    case 'INVALID_ATTRIBUTE':
      return [
        'Provide a valid HTML attribute name (for example: href, src, alt, title, data-price, or aria-label).',
        'Avoid spaces or invalid punctuation inside the attribute name.',
      ];
    case 'INVALID_URL':
      return [
        'Ensure the URL begins with https:// or http:// (javascript:, data:, and file: URLs are blocked).',
        'Verify any {{variable}} interpolation inside the URL produces a valid URL.',
      ];
    case 'NAVIGATION_TIMEOUT':
      return [
        'Increase the navigation timeout in the Navigate block settings.',
        'Check network connectivity and whether the target page requires authentication.',
      ];
    case 'TAB_CLOSED':
      return [
        'The target browser tab was closed before execution completed.',
        'Ensure an active tab exists or start with a New Tab block.',
      ];
    case 'RESTRICTED_PAGE':
      return [
        'Browser internal pages (chrome://, about:, extension stores) block content script automation.',
        'Navigate to a regular http:// or https:// webpage first.',
      ];
    case 'PERMISSION_DENIED':
      return [
        'Open Settings → Permissions in QuickFlow and grant optional tabs, scripting, or host permissions.',
      ];
    case 'CONTENT_SCRIPT_UNAVAILABLE':
      return [
        'Reload the target webpage so the QuickFlow content script attaches cleanly.',
        'Verify host permissions allow access to this domain.',
      ];
    case 'MISSING_VARIABLE':
      return [
        'Define the variable in the workflow Variables panel or create it with a Set Variable / extraction block before referencing it.',
      ];
    case 'INVALID_VARIABLE':
    case 'INVALID_EXPRESSION':
      return [
        'Inspect variable types and expression syntax in the Node Inspector.',
        'Verify extracted DOM text can be converted cleanly when casting to a number or JSON.',
      ];
    case 'EXECUTION_LIMIT_EXCEEDED':
      return [
        'Review loop termination rules or maxIterations to ensure the workflow cannot loop infinitely.',
      ];
    case 'RECOVERY_UNSAFE':
      return [
        'The interrupted step may have side effects or the workflow/tab changed since interruption.',
        'Restart the workflow cleanly or inspect the failed report.',
      ];
    case 'TABLE_NOT_FOUND':
      return [
        'Verify the table selector targets an existing <table> element on the page.',
        'If selecting columns by header name, double-check spelling against the table preview headers.',
      ];
    case 'INVALID_JSON_LD':
      return [
        'The target webpage contains malformed JSON inside a <script type="application/ld+json"> tag.',
        'Inspect the JSON-LD Preview panel to see which block failed parsing.',
      ];
    case 'JSON_PATH_NOT_FOUND':
      return [
        'Verify the JSON-LD dot/bracket path (for example offers.price or offers[0].price) matches the page schema.',
      ];
    case 'OUTPUT_LIMIT_EXCEEDED':
      return [
        'Reduce maxRows/maxRecords or filter JSON-LD with @type, jsonPath, or selectedFields to keep payloads bounded.',
      ];
    case 'INVALID_STRUCTURE':
      return [
        'Verify structured object field keys, JSON template syntax, and combine/deduplicate input variable types.',
      ];
    case 'NEXT_BUTTON_NOT_FOUND':
      return [
        'Verify the next-page CSS/XPath selector matches the pagination button on the active page.',
        'Use the "Detect Pagination" preview in the Properties Panel to discover a reliable selector.',
      ];
    case 'NEXT_BUTTON_DISABLED':
      return [
        'The next-page button is disabled or marked aria-disabled="true", indicating the final page has been reached.',
        'Enable "failIfDisabled = false" or use Pagination Loop / Extract Across Pages to stop gracefully.',
      ];
    case 'NEXT_URL_MISSING':
      return [
        'No valid rel="next", selector href, or next URL pattern could be resolved on the current page.',
      ];
    case 'REPEATED_URL_DETECTED':
      return [
        'Pagination resolved a URL that was already visited, preventing an infinite navigation loop.',
      ];
    case 'PAGE_CHANGE_TIMEOUT':
      return [
        'Timed out waiting for the page URL, title, or DOM content to change after advancing pagination.',
        'Increase timeoutMs or adjust the wait condition (e.g., element_appeared vs dom_content_changed).',
      ];
    case 'NO_NEW_CONTENT':
      return [
        'Pagination or infinite scroll stopped because consecutive pages/scrolls produced no new records or DOM height increase.',
      ];
    case 'MAX_PAGES_REACHED':
    case 'MAX_RECORDS_REACHED':
      return [
        'Configured safety cap (maxPages or maxRecords) was reached. Increase the limit if you intend to extract more items.',
      ];
    case 'AMBIGUOUS_RECOVERY_STATE':
      return [
        'Background execution stopped while navigating to the next page; restart or inspect partial records to avoid duplicate navigation.',
      ];
    case 'INVALID_INPUT_TYPE':
      return [
        'Verify the selected sourceVariable holds an array, object, or string matching the transformation block requirement.',
      ];
    case 'INVALID_REGEX':
      return [
        'Check regular expression syntax and remove nested or ambiguous quantifiers that trigger ReDoS safety rejection.',
      ];
    case 'INVALID_DATE':
      return [
        'Verify date strings match the configured explicit inputFormat (e.g., DD/MM/YYYY vs MM/DD/YYYY vs YYYY-MM-DD) and represent valid calendar dates.',
      ];
    case 'INVALID_NUMBER':
      return [
        'Ensure numeric fields contain parseable numbers without unexpected letters, or switch invalid policy to keep_original / ignore.',
      ];
    case 'UNSUPPORTED_CONVERSION':
      return [
        'Check conversion rules and ensure string values can be strictly converted to the target type (e.g., valid JSON for array/object targets).',
      ];
    case 'DUPLICATE_OUTPUT_FIELD':
      return [
        'Ensure every column mapping or renamed field produces a unique output field name.',
      ];
    case 'INVALID_FIELD_MAPPING':
      return [
        'Verify field paths use safe dot/bracket notation and avoid reserved keys like __proto__, constructor, or prototype.',
      ];
    case 'CSV_GENERATION_ERROR':
      return [
        'Check CSV column configuration, delimiter, and ensure total exported content fits within the 10 MB safety limit.',
      ];
    case 'JSON_SERIALIZATION_ERROR':
      return [
        'Verify include/exclude field settings, rootKey name, and payload size fit within safe JSON serialization bounds.',
      ];
    case 'CIRCULAR_REFERENCE':
      return [
        'The input object contains circular self-references that cannot be cloned or serialized. Extract clean flat records before exporting.',
      ];
    case 'INVALID_FILENAME':
      return [
        'Provide a plain filename without /, .., or control characters (e.g., products.csv, report.json, summary.txt).',
      ];
    case 'DATA_CONFLICT':
      return [
        'Conflicting field values were encountered while conflict strategy is set to "error". Choose keep_first, keep_last, or prefer_non_empty.',
      ];
    case 'DOWNLOAD_FAILED':
    case 'DOWNLOAD_INTERRUPTED':
      return [
        'Verify the download URL is reachable (HTTP 200) and requires no missing browser session cookies.',
        'Check network connectivity and target host permissions.',
      ];
    case 'DOWNLOAD_CANCELLED':
      return [
        'The download was cancelled by the user or a Cancel Download block.',
      ];
    case 'DOWNLOAD_TIMEOUT':
      return [
        'Increase timeoutMs in Download File / Wait for Download or disable waitForCompletion for very large files.',
      ];
    case 'FILE_SIZE_LIMIT_EXCEEDED':
      return [
        'Generated file exceeds QuickFlow’s 10 MB safety limit. Filter or split records before exporting.',
      ];
    case 'UNSUPPORTED_URL_SCHEME':
      return [
        'Only http:// and https:// URLs are permitted for Download File. Use Download Generated File for generated CSV/JSON/TXT exports.',
      ];
    case 'MISSING_FILE':
    case 'FILE_SELECTION_REQUIRED':
      return [
        'Add a Select File or Read Downloaded File block earlier in the workflow and pick a valid local file.',
        'For testing directly inside the editor, choose a local file in the Properties Panel before running.',
      ];
    case 'FILE_REFERENCE_EXPIRED':
      return [
        'Browser extensions do not persist raw File handles across restarts or interrupted snapshots.',
        'Re-select the local file to restore an active file reference and re-run the workflow.',
      ];
    case 'FILE_SELECTION_CANCELLED':
      return [
        'The browser file picker dialog was closed without choosing a file while the step was marked Required.',
      ];
    case 'INVALID_ENCODING':
      return [
        'Verify the file is valid text (not a binary file) and choose Auto, UTF-8, UTF-16LE, or UTF-16BE encoding.',
      ];
    case 'CSV_PARSE_ERROR':
      return [
        'Check CSV delimiter (comma, semicolon, tab, or custom), quote character, and ensure quoted fields are properly closed.',
      ];
    case 'JSON_PARSE_ERROR':
      return [
        'Validate JSON syntax (matching braces, double-quoted keys, no trailing commas) before parsing.',
      ];
    case 'JSON_DEPTH_EXCEEDED':
      return [
        'The JSON structure exceeds the configured maxDepth safety cap. Increase maxDepth or select a shallower jsonPath.',
      ];
    case 'VALIDATION_FAILED':
      return [
        'Review the validation errors in Execution Logs or File Preview (allowed extension, size limit, or required CSV columns / JSON keys).',
      ];
    case 'CONCURRENCY_LIMIT_EXCEEDED':
      return [
        'Wait for any active file selection prompt or concurrent file read to complete before starting another.',
      ];
    case 'UNSUPPORTED_OPERATION':
      return [
        'Browser extensions (Chrome MV3 and Firefox WebExtensions) do not provide an API to rename completed downloads in place.',
        'Use Generate Dynamic Filename or Resolve Filename Conflict before starting the download.',
      ];
    case 'FILE_CONFLICT':
      return [
        'A file with the same name exists in QuickFlow download history while conflict strategy is set to "error".',
        'Switch the conflict strategy to numeric_suffix, timestamp, unique_id, or skip.',
      ];
    case 'INVALID_TEMPLATE':
      return [
        'Check {{token}} syntax in the filename template (ensure matching braces and avoid arbitrary JavaScript).',
        'Supported tokens include {{filename}}, {{extension}}, {{date}}, {{time}}, {{timestamp}}, {{workflowName}}, {{counter}}, and variable names.',
      ];
    case 'CONFIRMATION_REQUIRED':
    case 'CONFIRMATION_CANCELLED':
      return [
        'Destructive file removal or cleanup requires explicit confirmation in QuickFlow UI before executing.',
      ];
    case 'NOT_FOUND':
      return [
        'Verify the referenced download ID exists in QuickFlow download history and has not already been deleted.',
      ];
    case 'BATCH_PARTIAL_FAILURE':
      return [
        'Inspect batchManageResult.failures in the Node Inspector to review which download IDs failed and switch failurePolicy to "continue" if partial success is acceptable.',
      ];
    default:
      return [
        'Inspect the Node Inspector inputs/outputs and Execution Logs for details.',
        'Verify the browser tab state and workflow connections before re-running.',
      ];
  }
}

export class RetrySafetyManager {
  assess(node: WorkflowNode, errorCode?: ExecutionErrorCode): RetrySafetyAssessment {
    return assessNodeRetrySafety(node, errorCode);
  }

  getTroubleshooting(code: ExecutionErrorCode): string[] {
    return getErrorTroubleshootingSteps(code);
  }
}

export const retrySafetyManager = new RetrySafetyManager();
