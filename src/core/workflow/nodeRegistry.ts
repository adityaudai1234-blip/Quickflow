import {
  NodeCategory,
  NodeType,
  TriggerConfig,
  NewTabConfig,
  NavigateConfig,
  WaitConfig,
  ClickElementConfig,
  TypeTextConfig,
  GetTextConfig,
  GetAttributeConfig,
  GetInputValueConfig,
  GetElementCountConfig,
  ExtractTextConfig,
  ExtractMultipleConfig,
  ExtractLinkConfig,
  ExtractImageUrlConfig,
  ExtractAttributeConfig,
  ExtractElementInfoConfig,
  ExtractHtmlTableConfig,
  ExtractTableRowsConfig,
  ExtractTableColumnsConfig,
  ExtractJsonLdConfig,
  ExtractMicrodataConfig,
  ExtractOpenGraphConfig,
  ExtractMetaTagsConfig,
  ExtractRepeatingRecordsConfig,
  BuildStructuredObjectConfig,
  PaginationLoopConfig,
  ClickNextPageConfig,
  NavigateNextPageConfig,
  WaitForPageChangeConfig,
  DetectPaginationConfig,
  ExtractAcrossPagesConfig,
  CombineExtractedResultsConfig,
  RemoveDuplicateRecordsConfig,
  CleanTextConfig,
  RemoveEmptyValuesConfig,
  RemoveEmptyRecordsConfig,
  NormalizeDataConfig,
  FilterRecordsConfig,
  SortRecordsConfig,
  SelectFieldsConfig,
  RenameFieldsConfig,
  MergeObjectsConfig,
  SplitDataConfig,
  GroupRecordsConfig,
  AggregateDataConfig,
  FormatNumbersConfig,
  FormatDatesConfig,
  ReplaceTextConfig,
  ExtractTextPatternsConfig,
  ConvertDataTypesConfig,
  MapColumnsConfig,
  GenerateCsvConfig,
  GenerateJsonConfig,
  GenerateTextFileConfig,
  DownloadFileConfig,
  DownloadGeneratedFileConfig,
  DownloadMultipleFilesConfig,
  WaitForDownloadConfig,
  CancelDownloadConfig,
  GetDownloadInfoConfig,
  ListRecentDownloadsConfig,
  DeleteDownloadHistoryConfig,
  DownloadEventTriggerConfig,
  SelectFileConfig,
  ReadTextFileConfig,
  ReadCsvFileConfig,
  ReadJsonFileConfig,
  ParseCsvContentConfig,
  ParseJsonContentConfig,
  GetFileMetadataConfig,
  ValidateFileConfig,
  ReadDownloadedFileConfig,
  RenameDownloadConfig,
  GenerateFilenameConfig,
  ResolveFilenameConflictConfig,
  OrganizeDownloadRecordsConfig,
  SearchDownloadsConfig,
  DeleteDownloadHistoryEntryConfig,
  RemoveDownloadedFileConfig,
  CleanDownloadHistoryConfig,
  GetDownloadStatisticsConfig,
  BatchManageDownloadsConfig,
  SetVariableConfig,
  ConditionConfig,
  LoopConfig,
  BreakConfig,
  ContinueConfig,
  EndConfig,
} from './schema';

export interface NodeHandleDefinition {
  id: string;
  type: 'source' | 'target';
  label?: string;
  position: 'top' | 'right' | 'bottom' | 'left';
}

export interface NodeDefinition<TConfig = Record<string, unknown>> {
  type: NodeType;
  label: string;
  shortLabel: string;
  description: string;
  category: NodeCategory;
  icon: string; // Lucide icon identifier
  color: {
    bg: string;
    border: string;
    accent: string;
    text: string;
    badge: string;
  };
  defaultConfig: TConfig;
  handles: {
    inputs: NodeHandleDefinition[];
    outputs: NodeHandleDefinition[];
  };
  summaryFormatter: (config: TConfig) => string;
}

/**
 * Normalizes legacy or aliased categories to the primary QuickFlow categories:
 * Flow, Browser, Data, Data Extraction, Logic
 */
export function normalizeCategory(
  category: string
):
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
  | 'logic' {
  switch (category) {
    case 'flow':
    case 'trigger':
    case 'terminal':
      return 'flow';
    case 'browser':
    case 'actions':
      return 'browser';
    case 'data':
      return 'data';
    case 'data_extraction':
      return 'data_extraction';
    case 'structured_data':
      return 'structured_data';
    case 'pagination':
      return 'pagination';
    case 'data_transformation':
      return 'data_transformation';
    case 'file_operations':
      return 'file_operations';
    case 'file_reading':
      return 'file_reading';
    case 'advanced_file_management':
      return 'advanced_file_management';
    case 'logic':
    case 'control':
      return 'logic';
    default:
      return 'flow';
  }
}

export const CATEGORY_METADATA: Record<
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
  | 'logic',
  { label: string; description: string; color: string; badge: string }
> = {
  flow: {
    label: 'Flow',
    description: 'Execution control, triggers, delays, and endpoints',
    color: 'emerald',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  browser: {
    label: 'Browser',
    description: 'Tabs, navigation, and DOM element interactions',
    color: 'sky',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  },
  data: {
    label: 'Data',
    description: 'Variable storage and legacy element readers',
    color: 'amber',
    badge: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  },
  data_extraction: {
    label: 'Data Extraction',
    description: 'Structured webpage text, links, images, attributes, and DOM metadata extraction',
    color: 'teal',
    badge: 'bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300',
  },
  structured_data: {
    label: 'Structured Data',
    description: 'HTML tables, JSON-LD, Microdata, Open Graph, meta tags, repeating records, and object assembly',
    color: 'indigo',
    badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  },
  pagination: {
    label: 'Pagination & Multi-Page Extraction',
    description: 'Multi-page loops, next-page navigation, infinite scroll, page-change detection, result combining, and deduplication',
    color: 'orange',
    badge: 'bg-orange-100 text-orange-800 dark:bg-orange-950/70 dark:text-orange-300',
  },
  data_transformation: {
    label: 'Data Transformation',
    description: 'Clean, filter, sort, reshape, format, map columns, and generate CSV/JSON/TXT exports locally',
    color: 'cyan',
    badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300',
  },
  file_operations: {
    label: 'File Operations',
    description: 'Download files and generated exports, manage queue concurrency, monitor completion, and react to download events',
    color: 'blue',
    badge: 'bg-blue-100 text-blue-800 dark:bg-blue-950/70 dark:text-blue-300',
  },
  file_reading: {
    label: 'File Reading & Processing',
    description: 'Select local files safely, read text/CSV/JSON payloads, inspect metadata, validate contents, and re-import downloads',
    color: 'violet',
    badge: 'bg-violet-100 text-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
  },
  advanced_file_management: {
    label: 'Advanced File Management',
    description: 'Dynamic naming templates, conflict resolution, categories & tags, history search, cleanup, and safe file removal',
    color: 'rose',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  },
  logic: {
    label: 'Logic',
    description: 'Conditions, branching, loops, and flow signals',
    color: 'purple',
    badge: 'bg-purple-100 text-purple-800 dark:bg-purple-950/70 dark:text-purple-300',
  },
};

export const NODE_REGISTRY: Record<NodeType, NodeDefinition<any>> = {
  // Flow Category
  trigger: {
    type: 'trigger',
    label: 'Trigger',
    shortLabel: 'Start',
    description: 'Initiates workflow execution via manual click, page load, shortcut, or interval.',
    category: 'flow',
    icon: 'PlayCircle',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      triggerType: 'manual',
      urlMatchPattern: '',
      shortcutKey: 'Ctrl+Shift+U',
      intervalMinutes: 10,
    } as TriggerConfig,
    handles: {
      inputs: [],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: TriggerConfig) => {
      if (cfg.triggerType === 'page_load') {
        const pattern = cfg.urlMatchPattern || 'Any URL';
        return `On load: ${pattern.length > 25 ? pattern.slice(0, 22) + '...' : pattern}`;
      }
      if (cfg.triggerType === 'interval') return `Interval: Every ${cfg.intervalMinutes || 10}m`;
      if (cfg.triggerType === 'shortcut') return `Shortcut: ${cfg.shortcutKey || 'Ctrl+Shift+U'}`;
      return 'Manual trigger';
    },
  },

  wait: {
    type: 'wait',
    label: 'Wait / Delay',
    shortLabel: 'Wait',
    description: 'Pauses workflow execution for a fixed duration or until an element is visible.',
    category: 'flow',
    icon: 'Clock',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      border: 'border-amber-500/30 dark:border-amber-500/40',
      accent: 'text-amber-600 dark:text-amber-400',
      text: 'text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    },
    defaultConfig: {
      duration: 1000,
      unit: 'ms',
      durationMs: 1000,
      jitterMs: 0,
      waitType: 'fixed',
    } as WaitConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: WaitConfig) => {
      if (cfg.waitType === 'element_visible') {
        const sel = cfg.selector || 'element';
        return `Wait for ${sel.length > 20 ? sel.slice(0, 18) + '...' : sel}`;
      }
      const ms = cfg.durationMs ?? (cfg.unit === 's' ? (cfg.duration || 1) * 1000 : cfg.duration || 1000);
      return ms >= 1000 && ms % 1000 === 0 ? `Delay ${ms / 1000} s` : `Delay ${ms} ms`;
    },
  },

  end: {
    type: 'end',
    label: 'End',
    shortLabel: 'Finish',
    description: 'Marks workflow completion, sets status result, and records completion time.',
    category: 'flow',
    icon: 'CheckCircle2',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      status: 'success',
      completionMessage: 'Workflow completed successfully.',
      completionLabel: 'Finish',
      closeTab: false,
    } as EndConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [],
    },
    summaryFormatter: (cfg: EndConfig) => {
      const statusLabel = cfg.status ? cfg.status.charAt(0).toUpperCase() + cfg.status.slice(1) : 'Success';
      return `Status: ${statusLabel}${cfg.closeTab ? ' (Closes tab)' : ''}`;
    },
  },

  // Browser Category
  new_tab: {
    type: 'new_tab',
    label: 'New Tab',
    shortLabel: 'Tab',
    description: 'Opens a new browser tab with optional URL destination and focus mode.',
    category: 'browser',
    icon: 'FolderPlus',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      url: 'https://example.com',
      destinationMode: 'foreground',
      active: true,
      inBackground: false,
    } as NewTabConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: NewTabConfig) => {
      if (!cfg.url) return 'Open blank tab';
      const clean = cfg.url.replace(/^https?:\/\//, '');
      return `Tab: ${clean.length > 22 ? clean.slice(0, 20) + '...' : clean}`;
    },
  },

  navigate: {
    type: 'navigate',
    label: 'Navigate to URL',
    shortLabel: 'Navigate',
    description: 'Directs browser tab to a specified web address with dynamic variable interpolation.',
    category: 'browser',
    icon: 'Compass',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      url: 'https://example.com/dashboard',
      targetTab: 'current',
      waitForLoad: true,
      timeoutMs: 15000,
    } as NavigateConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: NavigateConfig) => {
      if (!cfg.url) return 'No URL specified';
      const clean = cfg.url.replace(/^https?:\/\//, '');
      return `Goto: ${clean.length > 22 ? clean.slice(0, 20) + '...' : clean}`;
    },
  },

  click_element: {
    type: 'click_element',
    label: 'Click Element',
    shortLabel: 'Click',
    description: 'Simulates a user mouse click on an HTML element identified by selector.',
    category: 'browser',
    icon: 'MousePointerClick',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      selector: 'button.submit-btn',
      selectorType: 'css',
      clickType: 'single',
      delayBeforeMs: 200,
      timeoutMs: 5000,
      waitForElement: true,
    } as ClickElementConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ClickElementConfig) => {
      const type = cfg.selectorType === 'xpath' ? '[xpath]' : '[css]';
      const sel = cfg.selector || 'element';
      const truncated = sel.length > 18 ? sel.slice(0, 16) + '...' : sel;
      return `Click ${type} ${truncated}`;
    },
  },

  type_text: {
    type: 'type_text',
    label: 'Type Text',
    shortLabel: 'Type',
    description: 'Types static or dynamic variable text into an input field or contenteditable.',
    category: 'browser',
    icon: 'Keyboard',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      selector: 'input[name="search"]',
      selectorType: 'css',
      text: 'Automation query',
      clearExisting: true,
      typingDelayMs: 40,
    } as TypeTextConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: TypeTextConfig) => {
      const textPreview = cfg.text ? `"${cfg.text.length > 12 ? cfg.text.slice(0, 10) + '...' : cfg.text}"` : '""';
      const sel = cfg.selector ? (cfg.selector.length > 12 ? cfg.selector.slice(0, 10) + '..' : cfg.selector) : 'field';
      return `Type ${textPreview} → ${sel}`;
    },
  },

  // Data Category
  set_variable: {
    type: 'set_variable',
    label: 'Set Variable',
    shortLabel: 'Variable',
    description: 'Creates or updates a typed workflow variable from a literal, variable, or expression.',
    category: 'data',
    icon: 'Variable',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      border: 'border-amber-500/30 dark:border-amber-500/40',
      accent: 'text-amber-600 dark:text-amber-400',
      text: 'text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    },
    defaultConfig: {
      variableName: 'counter',
      variableType: 'number',
      valueSource: 'literal',
      value: '0',
      sensitive: false,
    } as SetVariableConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: SetVariableConfig) => {
      const name = cfg.variableName || 'var';
      const val = cfg.sensitive ? '••••' : cfg.value ?? '';
      const preview = String(val).length > 14 ? `${String(val).slice(0, 12)}...` : String(val);
      return `${name} = ${preview || '""'}`;
    },
  },

  get_text: {
    type: 'get_text',
    label: 'Get Text',
    shortLabel: 'Extract',
    description: 'Extracts innerText or attributes from target DOM element into a variable.',
    category: 'data',
    icon: 'FileText',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      selector: '.product-price',
      selectorType: 'css',
      variableName: 'extractedPrice',
      extractAttribute: 'innerText',
      trimWhitespace: true,
      timeoutMs: 5000,
    } as GetTextConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: GetTextConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 14 ? cfg.selector.slice(0, 12) + '...' : cfg.selector) : 'text';
      return `Save ${sel} → $${cfg.variableName || 'var'}`;
    },
  },

  get_attribute: {
    type: 'get_attribute',
    label: 'Get Attribute',
    shortLabel: 'Attr',
    description: 'Reads an HTML attribute (href, src, data-*, alt) from an element into a variable.',
    category: 'data',
    icon: 'Tag',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      border: 'border-teal-500/30 dark:border-teal-500/40',
      accent: 'text-teal-600 dark:text-teal-400',
      text: 'text-teal-950 dark:text-teal-100',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
    },
    defaultConfig: {
      selector: 'a.primary-link',
      selectorType: 'css',
      attributeName: 'href',
      variableName: 'linkHref',
      trimWhitespace: true,
      timeoutMs: 5000,
    } as GetAttributeConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: GetAttributeConfig) => {
      return `@${cfg.attributeName || 'attr'} → $${cfg.variableName || 'var'}`;
    },
  },

  get_input_value: {
    type: 'get_input_value',
    label: 'Get Input Value',
    shortLabel: 'Input Val',
    description: 'Extracts the current value or checked state from a form input, select, or textarea.',
    category: 'data',
    icon: 'FormInput',
    color: {
      bg: 'bg-lime-500/10 dark:bg-lime-500/20',
      border: 'border-lime-500/30 dark:border-lime-500/40',
      accent: 'text-lime-600 dark:text-lime-400',
      text: 'text-lime-950 dark:text-lime-100',
      badge: 'bg-lime-100 text-lime-800 dark:bg-lime-900/60 dark:text-lime-300',
    },
    defaultConfig: {
      selector: 'input[name="search"]',
      selectorType: 'css',
      variableName: 'inputValue',
      trimWhitespace: false,
      timeoutMs: 5000,
    } as GetInputValueConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: GetInputValueConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 14 ? cfg.selector.slice(0, 12) + '...' : cfg.selector) : 'input';
      return `Input ${sel} → $${cfg.variableName || 'var'}`;
    },
  },

  get_element_count: {
    type: 'get_element_count',
    label: 'Get Element Count',
    shortLabel: 'Count',
    description: 'Counts DOM elements matching a CSS/XPath selector and saves the number to a variable.',
    category: 'data',
    icon: 'Hash',
    color: {
      bg: 'bg-orange-500/10 dark:bg-orange-500/20',
      border: 'border-orange-500/30 dark:border-orange-500/40',
      accent: 'text-orange-600 dark:text-orange-400',
      text: 'text-orange-950 dark:text-orange-100',
      badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-300',
    },
    defaultConfig: {
      selector: '.product-card',
      selectorType: 'css',
      variableName: 'elementCount',
      timeoutMs: 2000,
    } as GetElementCountConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: GetElementCountConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 14 ? cfg.selector.slice(0, 12) + '...' : cfg.selector) : 'items';
      return `Count(${sel}) → $${cfg.variableName || 'count'}`;
    },
  },

  // Data Extraction Category (Phase 11)
  extract_text: {
    type: 'extract_text',
    label: 'Extract Text',
    shortLabel: 'Text',
    description: 'Extracts innerText or textContent from a single DOM element with whitespace normalization.',
    category: 'data_extraction',
    icon: 'FileSearch',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      border: 'border-teal-500/30 dark:border-teal-500/40',
      accent: 'text-teal-600 dark:text-teal-400',
      text: 'text-teal-950 dark:text-teal-100',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
    },
    defaultConfig: {
      selector: 'h1',
      selectorType: 'css',
      mode: 'innerText',
      variableName: 'extractedText',
      trimWhitespace: true,
      normalizeWhitespace: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractTextConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractTextConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 16 ? cfg.selector.slice(0, 14) + '...' : cfg.selector) : 'selector';
      return `${sel} → $${cfg.variableName || 'extractedText'}`;
    },
  },

  extract_multiple: {
    type: 'extract_multiple',
    label: 'Extract Multiple Elements',
    shortLabel: 'List',
    description: 'Extracts an ordered string array from all DOM elements matching a selector.',
    category: 'data_extraction',
    icon: 'ListFilter',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      selector: '.product-title',
      selectorType: 'css',
      mode: 'innerText',
      maxElements: 50,
      variableName: 'extractedItems',
      trimWhitespace: true,
      normalizeWhitespace: true,
      waitForElement: false,
      timeoutMs: 5000,
      required: false,
    } as ExtractMultipleConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractMultipleConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 14 ? cfg.selector.slice(0, 12) + '...' : cfg.selector) : 'items';
      return `${sel}[] (max ${cfg.maxElements ?? 50}) → $${cfg.variableName || 'items'}`;
    },
  },

  extract_link: {
    type: 'extract_link',
    label: 'Extract Link',
    shortLabel: 'Link',
    description: 'Extracts structured link text, raw href attribute, and resolved absolute URL without navigating.',
    category: 'data_extraction',
    icon: 'Link2',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      selector: 'a.product-link',
      selectorType: 'css',
      variableName: 'extractedLink',
      includeText: true,
      includeUrl: true,
      includeHref: true,
      trimWhitespace: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractLinkConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractLinkConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 15 ? cfg.selector.slice(0, 13) + '...' : cfg.selector) : 'a';
      return `Link(${sel}) → $${cfg.variableName || 'extractedLink'}`;
    },
  },

  extract_image_url: {
    type: 'extract_image_url',
    label: 'Extract Image URL',
    shortLabel: 'Image',
    description: 'Extracts resolved image URLs, lazy-load attributes, alt text, and title metadata without downloading.',
    category: 'data_extraction',
    icon: 'Image',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      selector: 'img.product-image',
      selectorType: 'css',
      variableName: 'extractedImage',
      includeSrc: true,
      includeRawSrc: true,
      includeAlt: true,
      includeTitle: false,
      lazyAttribute: 'data-src',
      multiple: false,
      maxElements: 50,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractImageUrlConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractImageUrlConfig) => {
      const mode = cfg.multiple ? '[]' : '';
      const sel = cfg.selector ? (cfg.selector.length > 13 ? cfg.selector.slice(0, 11) + '..' : cfg.selector) : 'img';
      return `Img${mode}(${sel}) → $${cfg.variableName || 'extractedImage'}`;
    },
  },

  extract_attribute: {
    type: 'extract_attribute',
    label: 'Extract Attribute',
    shortLabel: 'Attribute',
    description: 'Reads standard, data-*, or aria-* attribute values from one or multiple matching elements.',
    category: 'data_extraction',
    icon: 'Tag',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      border: 'border-teal-500/30 dark:border-teal-500/40',
      accent: 'text-teal-600 dark:text-teal-400',
      text: 'text-teal-950 dark:text-teal-100',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
    },
    defaultConfig: {
      selector: '[data-price]',
      selectorType: 'css',
      attributeName: 'data-price',
      variableName: 'extractedAttr',
      multiple: false,
      maxElements: 50,
      trimWhitespace: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractAttributeConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractAttributeConfig) => {
      const mode = cfg.multiple ? '[]' : '';
      return `@${cfg.attributeName || 'attr'}${mode} → $${cfg.variableName || 'extractedAttr'}`;
    },
  },

  extract_element_info: {
    type: 'extract_element_info',
    label: 'Extract Element Information',
    shortLabel: 'Info',
    description: 'Captures a structured metadata object (tag, text, id, classes, attributes, URL) for an element.',
    category: 'data_extraction',
    icon: 'Braces',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      selector: '.product-card',
      selectorType: 'css',
      variableName: 'elementInfo',
      includeTagName: true,
      includeText: true,
      includeId: true,
      includeClasses: true,
      includeAttributes: true,
      attributeNames: ['href', 'src', 'data-price', 'aria-label'],
      includeUrl: true,
      trimWhitespace: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractElementInfoConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractElementInfoConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 14 ? cfg.selector.slice(0, 12) + '...' : cfg.selector) : 'element';
      return `Info(${sel}) → $${cfg.variableName || 'elementInfo'}`;
    },
  },

  // Structured Data Category (Phase 12)
  extract_html_table: {
    type: 'extract_html_table',
    label: 'Extract HTML Table',
    shortLabel: 'HTML Table',
    description: 'Parses an HTML table into normalized headers and rows with colspan/rowspan and nested-table safety.',
    category: 'structured_data',
    icon: 'Table',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      selector: 'table',
      selectorType: 'css',
      variableName: 'tableData',
      hasHeaders: true,
      headerRowIndex: 0,
      includeFooter: false,
      outputFormat: 'structured',
      maxRows: 200,
      trimWhitespace: true,
      normalizeWhitespace: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractHtmlTableConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractHtmlTableConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 14 ? cfg.selector.slice(0, 12) + '..' : cfg.selector) : 'table';
      return `Table(${sel}) → $${cfg.variableName || 'tableData'}`;
    },
  },

  extract_table_rows: {
    type: 'extract_table_rows',
    label: 'Extract Table Rows',
    shortLabel: 'Table Rows',
    description: 'Extracts HTML table body rows as structured row objects or arrays with range and max row limits.',
    category: 'structured_data',
    icon: 'Rows3',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      selector: 'table',
      selectorType: 'css',
      variableName: 'tableRows',
      hasHeaders: true,
      headerRowIndex: 0,
      startRow: 0,
      maxRows: 100,
      rowFormat: 'objects',
      trimWhitespace: true,
      normalizeWhitespace: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractTableRowsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractTableRowsConfig) => {
      const sel = cfg.selector ? (cfg.selector.length > 14 ? cfg.selector.slice(0, 12) + '..' : cfg.selector) : 'table';
      return `Rows(${sel}, max ${cfg.maxRows ?? 100}) → $${cfg.variableName || 'tableRows'}`;
    },
  },

  extract_table_columns: {
    type: 'extract_table_columns',
    label: 'Extract Table Columns',
    shortLabel: 'Columns',
    description: 'Extracts selected columns from an HTML table by header name or 0-based index.',
    category: 'structured_data',
    icon: 'Columns3',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      border: 'border-teal-500/30 dark:border-teal-500/40',
      accent: 'text-teal-600 dark:text-teal-400',
      text: 'text-teal-950 dark:text-teal-100',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
    },
    defaultConfig: {
      selector: 'table',
      selectorType: 'css',
      variableName: 'tableColumns',
      columnNames: [],
      hasHeaders: true,
      headerRowIndex: 0,
      maxRows: 200,
      outputMode: 'map',
      trimWhitespace: true,
      normalizeWhitespace: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: true,
    } as ExtractTableColumnsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractTableColumnsConfig) => {
      const cols = Array.isArray(cfg.columnNames)
        ? cfg.columnNames.join(', ')
        : cfg.columnNames || 'all';
      const label = cols ? (cols.length > 14 ? cols.slice(0, 12) + '..' : cols) : 'all';
      return `Cols(${label}) → $${cfg.variableName || 'tableColumns'}`;
    },
  },

  extract_json_ld: {
    type: 'extract_json_ld',
    label: 'Extract JSON-LD',
    shortLabel: 'JSON-LD',
    description: 'Safely parses application/ld+json blocks with @graph traversal, @type filtering, and path selection.',
    category: 'structured_data',
    icon: 'Code2',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      variableName: 'jsonLdData',
      schemaType: '',
      index: 0,
      extractAll: false,
      jsonPath: '',
      selectedFields: [],
      flattenGraph: true,
      maxOutputBytes: 262144,
      required: false,
    } as ExtractJsonLdConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractJsonLdConfig) => {
      const typeLabel = cfg.schemaType || (cfg.extractAll ? 'all' : 'first');
      return `JSON-LD(${typeLabel}) → $${cfg.variableName || 'jsonLdData'}`;
    },
  },

  extract_microdata: {
    type: 'extract_microdata',
    label: 'Extract Microdata',
    shortLabel: 'Microdata',
    description: 'Extracts HTML Microdata itemscope/itemtype/itemprop hierarchies without merging nested items.',
    category: 'structured_data',
    icon: 'Boxes',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      variableName: 'microdataItems',
      itemTypeFilter: '',
      rootSelector: '',
      multiple: true,
      maxItems: 50,
      includeAttributes: true,
      trimWhitespace: true,
      required: false,
    } as ExtractMicrodataConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractMicrodataConfig) => {
      const filter = cfg.itemTypeFilter ? cfg.itemTypeFilter.split('/').pop() : 'all';
      return `Microdata(${filter}) → $${cfg.variableName || 'microdataItems'}`;
    },
  },

  extract_open_graph: {
    type: 'extract_open_graph',
    label: 'Extract Open Graph Metadata',
    shortLabel: 'Open Graph',
    description: 'Extracts normalized og:* metadata tags with relative URL resolution and repeated tag support.',
    category: 'structured_data',
    icon: 'Share2',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      variableName: 'openGraphData',
      properties: [],
      resolveUrls: true,
      stripPrefix: false,
      required: false,
    } as ExtractOpenGraphConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractOpenGraphConfig) => {
      return `og:* → $${cfg.variableName || 'openGraphData'}`;
    },
  },

  extract_meta_tags: {
    type: 'extract_meta_tags',
    label: 'Extract Meta Tags',
    shortLabel: 'Meta Tags',
    description: 'Extracts page <meta> tags by name, property, or http-equiv while preserving repeated values.',
    category: 'structured_data',
    icon: 'Tags',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      border: 'border-teal-500/30 dark:border-teal-500/40',
      accent: 'text-teal-600 dark:text-teal-400',
      text: 'text-teal-950 dark:text-teal-100',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
    },
    defaultConfig: {
      variableName: 'metaTags',
      filterNames: [],
      includeStandard: true,
      includeProperty: true,
      includeHttpEquiv: false,
      preserveMultiple: true,
      required: false,
    } as ExtractMetaTagsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractMetaTagsConfig) => {
      return `<meta> → $${cfg.variableName || 'metaTags'}`;
    },
  },

  extract_repeating_records: {
    type: 'extract_repeating_records',
    label: 'Extract Repeating Records',
    shortLabel: 'Records',
    description: 'Extracts structured item objects from repeating cards, search results, or list rows using relative field selectors.',
    category: 'structured_data',
    icon: 'LayoutList',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      containerSelector: '.product-card',
      containerSelectorType: 'css',
      variableName: 'extractedRecords',
      fields: [
        {
          id: 'f_title',
          fieldName: 'title',
          selector: '.title, h2, h3',
          extractionType: 'innerText',
          required: true,
          trimWhitespace: true,
          normalizeWhitespace: true,
        },
        {
          id: 'f_price',
          fieldName: 'price',
          selector: '.price',
          extractionType: 'innerText',
          required: false,
          trimWhitespace: true,
          normalizeWhitespace: true,
          defaultValue: '',
        },
        {
          id: 'f_url',
          fieldName: 'url',
          selector: 'a',
          extractionType: 'link_url',
          required: false,
          trimWhitespace: true,
        },
      ],
      maxRecords: 50,
      skipEmptyRecords: true,
      waitForElement: true,
      timeoutMs: 5000,
      required: false,
    } as ExtractRepeatingRecordsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ExtractRepeatingRecordsConfig) => {
      const sel = cfg.containerSelector
        ? cfg.containerSelector.length > 13
          ? cfg.containerSelector.slice(0, 11) + '..'
          : cfg.containerSelector
        : 'items';
      const count = Array.isArray(cfg.fields) ? cfg.fields.length : 0;
      return `${sel}[${count}f] → $${cfg.variableName || 'extractedRecords'}`;
    },
  },

  build_structured_object: {
    type: 'build_structured_object',
    label: 'Build Structured Object',
    shortLabel: 'Build Object',
    description: 'Assembles extracted variables into a clean nested JSON object or record payload.',
    category: 'structured_data',
    icon: 'PackagePlus',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      border: 'border-amber-500/30 dark:border-amber-500/40',
      accent: 'text-amber-600 dark:text-amber-400',
      text: 'text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    },
    defaultConfig: {
      variableName: 'structuredOutput',
      sourceMode: 'fields',
      fields: [
        {
          id: 'obj_title',
          key: 'pageTitle',
          valueTemplate: '{{openGraphData.og:title}}',
          valueType: 'auto',
        },
        {
          id: 'obj_items',
          key: 'items',
          valueTemplate: '{{extractedRecords}}',
          valueType: 'json',
        },
      ],
      jsonTemplate: '{\n  "title": "{{openGraphData.og:title}}",\n  "items": "{{extractedRecords}}"\n}',
      ignoreEmptyFields: false,
      maxDepth: 16,
    } as BuildStructuredObjectConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: BuildStructuredObjectConfig) => {
      const count =
        cfg.sourceMode === 'json_template'
          ? 'template'
          : `${Array.isArray(cfg.fields) ? cfg.fields.length : 0} fields`;
      return `Object(${count}) → $${cfg.variableName || 'structuredOutput'}`;
    },
  },

  // Logic Category
  condition: {
    type: 'condition',
    label: 'Condition',
    shortLabel: 'If / Else',
    description: 'Evaluates single or grouped conditions to branch workflow path into True or False.',
    category: 'logic',
    icon: 'GitFork',
    color: {
      bg: 'bg-purple-500/10 dark:bg-purple-500/20',
      border: 'border-purple-500/30 dark:border-purple-500/40',
      accent: 'text-purple-600 dark:text-purple-400',
      text: 'text-purple-950 dark:text-purple-100',
      badge: 'bg-purple-100 text-purple-800 dark:bg-purple-900/60 dark:text-purple-300',
    },
    defaultConfig: {
      variableName: 'extractedPrice',
      operator: 'exists',
      compareValue: '',
      conditionMode: 'simple',
      logicOperator: 'AND',
      conditions: [],
    } as ConditionConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [
        { id: 'true', type: 'source', position: 'right', label: 'True' },
        { id: 'false', type: 'source', position: 'bottom', label: 'False' },
      ],
    },
    summaryFormatter: (cfg: ConditionConfig) => {
      if (cfg.conditionMode === 'expression' && cfg.expression) {
        return `If (${cfg.expression.slice(0, 22)})`;
      }
      if (cfg.conditionMode === 'group' && Array.isArray(cfg.conditions) && cfg.conditions.length > 0) {
        return `If ${cfg.conditions.length} rules (${cfg.logicOperator || 'AND'})`;
      }
      const varName = cfg.variableName ? `$${cfg.variableName}` : '$var';
      if (['exists', 'not_exists', 'is_empty', 'is_not_empty', 'is_true', 'is_false'].includes(cfg.operator)) {
        return `If ${varName} ${cfg.operator.replace(/_/g, ' ')}`;
      }
      return `If ${varName} ${cfg.operator || '='} "${cfg.compareValue ?? ''}"`;
    },
  },

  loop: {
    type: 'loop',
    label: 'Loop',
    shortLabel: 'Repeat',
    description: 'Repeats connected body blocks for a count, while condition, for-each array, or DOM elements.',
    category: 'logic',
    icon: 'Repeat',
    color: {
      bg: 'bg-fuchsia-500/10 dark:bg-fuchsia-500/20',
      border: 'border-fuchsia-500/30 dark:border-fuchsia-500/40',
      accent: 'text-fuchsia-600 dark:text-fuchsia-400',
      text: 'text-fuchsia-950 dark:text-fuchsia-100',
      badge: 'bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-900/60 dark:text-fuchsia-300',
    },
    defaultConfig: {
      loopType: 'count',
      count: 3,
      elementsSelector: '',
      arrayVariableName: '',
      whileCondition: '',
      maxIterations: 25,
      itemVariableName: 'currentItem',
      indexVariableName: 'index',
    } as LoopConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [
        { id: 'body', type: 'source', position: 'right', label: 'Body' },
        { id: 'complete', type: 'source', position: 'bottom', label: 'Exit' },
      ],
    },
    summaryFormatter: (cfg: LoopConfig) => {
      if (cfg.loopType === 'elements') {
        const sel = cfg.elementsSelector || 'items';
        return `Loop DOM: ${sel.length > 15 ? sel.slice(0, 13) + '..' : sel}`;
      }
      if (cfg.loopType === 'for_each') {
        return `ForEach $${cfg.arrayVariableName || 'items'} → $${cfg.itemVariableName || 'item'}`;
      }
      if (cfg.loopType === 'while') {
        const expr = cfg.whileCondition || `${cfg.whileRules?.length || 0} rule(s)`;
        return `While ${expr.length > 18 ? expr.slice(0, 16) + '..' : expr}`;
      }
      return `Repeat ${cfg.count ?? 3} times`;
    },
  },

  break: {
    type: 'break',
    label: 'Break Loop',
    shortLabel: 'Break',
    description: 'Exits the nearest enclosing loop immediately and jumps to Loop Exit.',
    category: 'logic',
    icon: 'LogOut',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      reason: 'Exit loop early',
    } as BreakConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [],
    },
    summaryFormatter: (cfg: BreakConfig) => cfg.reason || 'Break enclosing loop',
  },

  continue: {
    type: 'continue',
    label: 'Continue Loop',
    shortLabel: 'Continue',
    description: 'Skips remaining blocks in the current loop iteration and advances to next iteration.',
    category: 'logic',
    icon: 'SkipForward',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      reason: 'Skip to next iteration',
    } as ContinueConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [],
    },
    summaryFormatter: (cfg: ContinueConfig) => cfg.reason || 'Next loop iteration',
  },

  // Pagination & Multi-Page Extraction Category (Phase 13)
  pagination_loop: {
    type: 'pagination_loop',
    label: 'Pagination Loop',
    shortLabel: 'Page Loop',
    description: 'Repeats body blocks sequentially across pages using next button, next URL, URL pattern, or infinite scroll.',
    category: 'pagination',
    icon: 'BookOpen',
    color: {
      bg: 'bg-orange-500/10 dark:bg-orange-500/20',
      border: 'border-orange-500/30 dark:border-orange-500/40',
      accent: 'text-orange-600 dark:text-orange-400',
      text: 'text-orange-950 dark:text-orange-100',
      badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-300',
    },
    defaultConfig: {
      paginationMethod: 'next_button',
      nextButtonSelector: 'a[rel="next"], .pagination .next a',
      selectorType: 'css',
      nextUrlSelector: 'a[rel="next"]',
      urlPattern: '',
      startPage: 1,
      maxPages: 5,
      delayBetweenPagesMs: 600,
      waitForChangeCondition: 'dom_content_changed',
      waitForChangeSelector: '',
      waitForChangeTimeoutMs: 10000,
      maxDurationMs: 120000,
      maxRetries: 1,
      stopOnNoNewContent: true,
      stopOnRepeatedUrl: true,
      stopOnSelector: '',
      scrollMode: 'bottom',
      scrollDistancePx: 1200,
      scrollContainerSelector: '',
      itemsSelector: '',
      pageVariableName: 'currentPage',
      indexVariableName: 'index',
      outputVariableName: 'paginationState',
    } as PaginationLoopConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [
        { id: 'body', type: 'source', position: 'right', label: 'Body' },
        { id: 'complete', type: 'source', position: 'bottom', label: 'Exit' },
      ],
    },
    summaryFormatter: (cfg: PaginationLoopConfig) => {
      const methodLabel =
        cfg.paginationMethod === 'infinite_scroll'
          ? 'Scroll'
          : cfg.paginationMethod === 'url_pattern'
          ? 'URL Pattern'
          : cfg.paginationMethod === 'next_url'
          ? 'Next URL'
          : 'Next Click';
      return `${methodLabel} • Max ${cfg.maxPages || 5}p`;
    },
  },

  click_next_page: {
    type: 'click_next_page',
    label: 'Click Next Page',
    shortLabel: 'Next Page',
    description: 'Clicks the pagination next button safely, checking visibility/disabled state and waiting for content or URL updates.',
    category: 'pagination',
    icon: 'ArrowRightCircle',
    color: {
      bg: 'bg-orange-500/10 dark:bg-orange-500/20',
      border: 'border-orange-500/30 dark:border-orange-500/40',
      accent: 'text-orange-600 dark:text-orange-400',
      text: 'text-orange-950 dark:text-orange-100',
      badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-300',
    },
    defaultConfig: {
      selector: 'a[rel="next"], button.next',
      selectorType: 'css',
      textMatch: '',
      waitBeforeClickMs: 150,
      waitForChange: true,
      waitCondition: 'dom_content_changed',
      waitSelector: '',
      timeoutMs: 10000,
      failIfMissing: true,
      failIfDisabled: true,
      preventDuplicateClick: true,
      variableName: 'nextPageClickResult',
    } as ClickNextPageConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ClickNextPageConfig) => {
      const sel = cfg.selector || 'next button';
      return `Click ${sel.length > 22 ? sel.slice(0, 19) + '...' : sel}`;
    },
  },

  navigate_next_page: {
    type: 'navigate_next_page',
    label: 'Navigate to Next Page',
    shortLabel: 'Nav Next',
    description: 'Resolves the next page URL from rel="next", link href, or a {{pageNumber}} URL pattern and navigates safely.',
    category: 'pagination',
    icon: 'Compass',
    color: {
      bg: 'bg-orange-500/10 dark:bg-orange-500/20',
      border: 'border-orange-500/30 dark:border-orange-500/40',
      accent: 'text-orange-600 dark:text-orange-400',
      text: 'text-orange-950 dark:text-orange-100',
      badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-300',
    },
    defaultConfig: {
      sourceMode: 'auto_detect',
      selector: 'a[rel="next"]',
      selectorType: 'css',
      urlPattern: '',
      pageNumber: '{{currentPage}}',
      waitForLoad: true,
      timeoutMs: 15000,
      stopOnRepeatedUrl: true,
      failIfMissing: true,
      variableName: 'nextPageNavigation',
    } as NavigateNextPageConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: NavigateNextPageConfig) => {
      if (cfg.sourceMode === 'url_pattern') {
        const pattern = cfg.urlPattern || 'URL pattern';
        return pattern.length > 24 ? pattern.slice(0, 21) + '...' : pattern;
      }
      if (cfg.sourceMode === 'selector_href') {
        return `Href: ${cfg.selector || 'a[rel="next"]'}`;
      }
      return 'Auto-detect next URL';
    },
  },

  wait_for_page_change: {
    type: 'wait_for_page_change',
    label: 'Wait for Page Change',
    shortLabel: 'Page Wait',
    description: 'Waits for URL changes, title changes, DOM mutations, or target selector appearance/disappearance using MutationObserver.',
    category: 'pagination',
    icon: 'Hourglass',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      border: 'border-amber-500/30 dark:border-amber-500/40',
      accent: 'text-amber-600 dark:text-amber-400',
      text: 'text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    },
    defaultConfig: {
      condition: 'dom_content_changed',
      selector: '',
      selectorType: 'css',
      previousValue: '',
      timeoutMs: 10000,
      pollIntervalMs: 200,
      variableName: 'pageChangeResult',
    } as WaitForPageChangeConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: WaitForPageChangeConfig) =>
      `Wait: ${(cfg.condition || 'dom_content_changed').replace(/_/g, ' ')}`,
  },

  detect_pagination: {
    type: 'detect_pagination',
    label: 'Detect Pagination',
    shortLabel: 'Detect Pages',
    description: 'Inspects the active page non-destructively for rel="next", next buttons, numbered links, and disabled pagination controls.',
    category: 'pagination',
    icon: 'SearchCheck',
    color: {
      bg: 'bg-orange-500/10 dark:bg-orange-500/20',
      border: 'border-orange-500/30 dark:border-orange-500/40',
      accent: 'text-orange-600 dark:text-orange-400',
      text: 'text-orange-950 dark:text-orange-100',
      badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-300',
    },
    defaultConfig: {
      nextSelectorHint: '',
      containerSelectorHint: '',
      variableName: 'paginationInfo',
      required: false,
    } as DetectPaginationConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DetectPaginationConfig) =>
      `Detect → $${cfg.variableName || 'paginationInfo'}`,
  },

  extract_across_pages: {
    type: 'extract_across_pages',
    label: 'Extract Across Pages',
    shortLabel: 'Multi-Extract',
    description: 'Extracts tables, repeating records, JSON-LD, Microdata, or elements across multiple pages or infinite scroll with built-in limits.',
    category: 'pagination',
    icon: 'Layers',
    color: {
      bg: 'bg-orange-500/10 dark:bg-orange-500/20',
      border: 'border-orange-500/30 dark:border-orange-500/40',
      accent: 'text-orange-600 dark:text-orange-400',
      text: 'text-orange-950 dark:text-orange-100',
      badge: 'bg-orange-100 text-orange-800 dark:bg-orange-900/60 dark:text-orange-300',
    },
    defaultConfig: {
      extractionTarget: 'repeating_records',
      paginationMethod: 'next_button',
      containerSelector: '.item-card, .product-card',
      selectorType: 'css',
      fields: [
        {
          id: 'field_title',
          fieldName: 'title',
          selector: 'h2, h3, .title',
          selectorType: 'css',
          extractionType: 'text',
          trimWhitespace: true,
          normalizeWhitespace: true,
        },
      ],
      hasHeaders: true,
      schemaType: '',
      extractMode: 'innerText',
      nextButtonSelector: 'a[rel="next"], .pagination .next a',
      nextUrlSelector: 'a[rel="next"]',
      urlPattern: '',
      startPage: 1,
      scrollMode: 'bottom',
      scrollDistancePx: 1200,
      scrollContainerSelector: '',
      itemsSelector: '',
      maxPages: 5,
      maxRecords: 500,
      maxDurationMs: 120000,
      delayBetweenPagesMs: 600,
      timeoutMs: 10000,
      waitCondition: 'dom_content_changed',
      waitSelector: '',
      stopOnNoNewContent: true,
      stopOnRepeatedUrl: true,
      stopOnSelector: '',
      includePageMetadata: true,
      outputMode: 'combined',
      deduplicate: false,
      dedupeStrategy: 'exact',
      dedupeFields: [],
      conflictResolution: 'keep_first',
      variableName: 'allRecords',
      pageResultsVariableName: 'pageResults',
    } as ExtractAcrossPagesConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ExtractAcrossPagesConfig) =>
      `${cfg.extractionTarget || 'records'} (${cfg.maxPages || 5}p) → $${cfg.variableName || 'allRecords'}`,
  },

  combine_extracted_results: {
    type: 'combine_extracted_results',
    label: 'Combine Extracted Results',
    shortLabel: 'Combine Data',
    description: 'Merges or flattens multiple page arrays or extracted variable sets into a unified collection with optional deduplication.',
    category: 'pagination',
    icon: 'Combine',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      border: 'border-teal-500/30 dark:border-teal-500/40',
      accent: 'text-teal-600 dark:text-teal-400',
      text: 'text-teal-950 dark:text-teal-100',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
    },
    defaultConfig: {
      sourceVariables: ['pageResults'],
      combineMode: 'flatten_grouped_pages',
      mergeKey: 'id',
      preservePageMetadata: true,
      deduplicate: false,
      dedupeStrategy: 'exact',
      dedupeFields: [],
      conflictResolution: 'keep_first',
      variableName: 'combinedResults',
    } as CombineExtractedResultsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: CombineExtractedResultsConfig) =>
      `${cfg.combineMode || 'combine'} → $${cfg.variableName || 'combinedResults'}`,
  },

  remove_duplicate_records: {
    type: 'remove_duplicate_records',
    label: 'Remove Duplicate Records',
    shortLabel: 'Deduplicate',
    description: 'Filters duplicate objects or primitives using exact match, field keys, unique ID, normalized URL, or composite key.',
    category: 'pagination',
    icon: 'Filter',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      border: 'border-amber-500/30 dark:border-amber-500/40',
      accent: 'text-amber-600 dark:text-amber-400',
      text: 'text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    },
    defaultConfig: {
      sourceVariable: 'allRecords',
      strategy: 'exact',
      keyFields: [],
      idField: 'id',
      urlField: 'url',
      caseSensitive: false,
      trimWhitespace: true,
      normalizeUrls: true,
      ignoreEmptyKeys: false,
      conflictResolution: 'keep_first',
      variableName: 'uniqueRecords',
    } as RemoveDuplicateRecordsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: RemoveDuplicateRecordsConfig) =>
      `Dedupe $${cfg.sourceVariable || 'allRecords'} (${cfg.strategy || 'exact'}) → $${cfg.variableName || 'uniqueRecords'}`,
  },

  // Data Transformation & Export Category (Phase 14)
  clean_text: {
    type: 'clean_text',
    label: 'Clean Text',
    shortLabel: 'Clean Text',
    description: 'Trims whitespace, collapses spaces, removes line breaks, strips HTML tags/entities, normalizes Unicode, and adjusts case.',
    category: 'data_transformation',
    icon: 'Sparkles',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'cleanedData',
      targetFields: [],
      trimWhitespace: true,
      collapseSpaces: true,
      removeLineBreaks: false,
      stripHtmlTags: false,
      decodeHtmlEntities: true,
      unicodeNormalize: 'NFC',
      caseTransform: 'none',
      stripMode: 'none',
      stripPattern: '',
      stripCharacters: '',
    } as CleanTextConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: CleanTextConfig) =>
      `Clean $${cfg.sourceVariable || 'data'} → $${cfg.variableName || 'cleanedData'}`,
  },

  remove_empty_values: {
    type: 'remove_empty_values',
    label: 'Remove Empty Values',
    shortLabel: 'Drop Empty Vals',
    description: 'Removes null, undefined, empty strings, whitespace strings, or empty arrays/objects while preserving 0 and false.',
    category: 'data_transformation',
    icon: 'Eraser',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      sourceVariable: 'cleanedData',
      variableName: 'compactedData',
      targetFields: [],
      removeNull: true,
      removeUndefined: true,
      removeEmptyStrings: true,
      removeWhitespaceStrings: true,
      removeEmptyArrays: false,
      removeEmptyObjects: false,
      preserveZero: true,
      preserveFalse: true,
      recursive: true,
    } as RemoveEmptyValuesConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: RemoveEmptyValuesConfig) =>
      `Clean empties $${cfg.sourceVariable || 'data'} → $${cfg.variableName || 'compactedData'}`,
  },

  remove_empty_records: {
    type: 'remove_empty_records',
    label: 'Remove Empty Records',
    shortLabel: 'Drop Empty Rows',
    description: 'Filters out records where all fields or required fields are empty, preserving 0 and false when configured.',
    category: 'data_transformation',
    icon: 'ListX',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'validRecords',
      checkMode: 'all_fields_empty',
      requiredFields: [],
      preserveZero: true,
      preserveFalse: true,
    } as RemoveEmptyRecordsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: RemoveEmptyRecordsConfig) =>
      `Drop empty rows ($${cfg.sourceVariable || 'records'}) → $${cfg.variableName || 'validRecords'}`,
  },

  normalize_data: {
    type: 'normalize_data',
    label: 'Normalize Data',
    shortLabel: 'Normalize',
    description: 'Standardizes string spacing, Unicode form, numbers, dates, booleans, URLs, and trimmed object keys across records.',
    category: 'data_transformation',
    icon: 'SlidersHorizontal',
    color: {
      bg: 'bg-cyan-500/10 dark:bg-cyan-500/20',
      border: 'border-cyan-500/30 dark:border-cyan-500/40',
      accent: 'text-cyan-600 dark:text-cyan-400',
      text: 'text-cyan-950 dark:text-cyan-100',
      badge: 'bg-cyan-100 text-cyan-800 dark:bg-cyan-900/60 dark:text-cyan-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'normalizedRecords',
      targetFields: [],
      normalizeStrings: true,
      unicodeForm: 'NFC',
      normalizeNumbers: false,
      normalizeDates: false,
      dateInputFormat: 'iso',
      dateOutputFormat: 'iso',
      dateTimezone: 'UTC',
      normalizeBooleans: false,
      normalizeUrls: false,
      baseUrl: '',
      trimFieldNames: true,
    } as NormalizeDataConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: NormalizeDataConfig) =>
      `Normalize $${cfg.sourceVariable || 'records'} → $${cfg.variableName || 'normalizedRecords'}`,
  },

  filter_records: {
    type: 'filter_records',
    label: 'Filter Records',
    shortLabel: 'Filter Rows',
    description: 'Filters record arrays using AND/OR rule groups with text, numeric, empty, boolean, and safe regex operators.',
    category: 'data_transformation',
    icon: 'Filter',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'filteredRecords',
      logicOperator: 'AND',
      rules: [
        {
          id: 'fr_1',
          field: 'price',
          operator: 'is_not_empty',
          value: '',
          caseSensitive: false,
        },
      ],
      caseSensitive: false,
    } as FilterRecordsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: FilterRecordsConfig) => {
      const count = Array.isArray(cfg.rules) ? cfg.rules.length : 0;
      return `Filter $${cfg.sourceVariable || 'records'} (${count} rule${count === 1 ? '' : 's'}) → $${cfg.variableName || 'filteredRecords'}`;
    },
  },

  sort_records: {
    type: 'sort_records',
    label: 'Sort Records',
    shortLabel: 'Sort Rows',
    description: 'Non-mutating stable multi-field sort by text, number, date, or unambiguous auto type with missing-value placement.',
    category: 'data_transformation',
    icon: 'ArrowUpDown',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariable: 'filteredRecords',
      variableName: 'sortedRecords',
      sortRules: [
        {
          id: 'sr_1',
          field: 'price',
          direction: 'asc',
          dataType: 'number',
          caseInsensitive: true,
          missingPosition: 'last',
        },
      ],
    } as SortRecordsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: SortRecordsConfig) => {
      const first = cfg.sortRules?.[0];
      return `Sort $${cfg.sourceVariable || 'records'} by ${first?.field || 'field'} (${first?.direction || 'asc'}) → $${cfg.variableName || 'sortedRecords'}`;
    },
  },

  select_fields: {
    type: 'select_fields',
    label: 'Select Fields',
    shortLabel: 'Select Fields',
    description: 'Keeps selected fields (including nested paths) and optional aliases, omitting unwanted properties.',
    category: 'data_transformation',
    icon: 'CheckSquare',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'selectedRecords',
      fields: [
        { id: 'sf_1', sourceField: 'title', alias: '' },
        { id: 'sf_2', sourceField: 'price', alias: '' },
      ],
      missingFieldBehavior: 'omit',
      preserveNestedStructure: false,
    } as SelectFieldsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: SelectFieldsConfig) =>
      `Select ${Array.isArray(cfg.fields) ? cfg.fields.length : 0} field(s) → $${cfg.variableName || 'selectedRecords'}`,
  },

  rename_fields: {
    type: 'rename_fields',
    label: 'Rename Fields',
    shortLabel: 'Rename Fields',
    description: 'Renames object or record properties (including nested keys) with explicit conflict safety policies.',
    category: 'data_transformation',
    icon: 'Edit3',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'renamedRecords',
      mappings: [{ id: 'rf_1', from: 'title', to: 'productTitle' }],
      conflictPolicy: 'error',
    } as RenameFieldsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: RenameFieldsConfig) =>
      `Rename ${Array.isArray(cfg.mappings) ? cfg.mappings.length : 0} field(s) → $${cfg.variableName || 'renamedRecords'}`,
  },

  merge_objects: {
    type: 'merge_objects',
    label: 'Merge Objects',
    shortLabel: 'Merge Data',
    description: 'Combines two or more object variables or record arrays by key with nested merge and explicit conflict rules.',
    category: 'data_transformation',
    icon: 'GitMerge',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariables: ['objectA', 'objectB'],
      variableName: 'mergedData',
      mergeMode: 'deep_object',
      matchKey: 'id',
      selectedFields: [],
      arrayMergePolicy: 'concat',
      conflictStrategy: 'keep_last',
    } as MergeObjectsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: MergeObjectsConfig) =>
      `Merge (${cfg.mergeMode || 'deep_object'}) → $${cfg.variableName || 'mergedData'}`,
  },

  split_data: {
    type: 'split_data',
    label: 'Split Data',
    shortLabel: 'Split Data',
    description: 'Splits arrays into fixed-size chunks, fixed number of batches, or partitions keyed by a selected field.',
    category: 'data_transformation',
    icon: 'Split',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'splitGroups',
      splitMode: 'fixed_size',
      chunkSize: 10,
      groupCount: 2,
      splitField: 'category',
      emptyFieldGroupName: 'Uncategorized',
    } as SplitDataConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: SplitDataConfig) =>
      `Split $${cfg.sourceVariable || 'data'} (${cfg.splitMode || 'fixed_size'}) → $${cfg.variableName || 'splitGroups'}`,
  },

  group_records: {
    type: 'group_records',
    label: 'Group Records',
    shortLabel: 'Group Rows',
    description: 'Groups records by one or multiple fields into flat keyed buckets or nested hierarchies.',
    category: 'data_transformation',
    icon: 'FolderTree',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'groupedRecords',
      groupByFields: ['category'],
      nestedGrouping: false,
      missingValueLabel: 'Missing',
      includeCounts: false,
    } as GroupRecordsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GroupRecordsConfig) => {
      const fields = Array.isArray(cfg.groupByFields)
        ? cfg.groupByFields.join(', ')
        : cfg.groupByFields || 'category';
      return `Group by ${fields} → $${cfg.variableName || 'groupedRecords'}`;
    },
  },

  aggregate_data: {
    type: 'aggregate_data',
    label: 'Aggregate Data',
    shortLabel: 'Aggregate',
    description: 'Computes count, sum, average, min, max, median, and unique count over datasets or grouped buckets.',
    category: 'data_transformation',
    icon: 'Sigma',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'aggregatedData',
      metrics: [
        { id: 'agg_1', operation: 'count', field: 'title', outputField: 'totalCount' },
        { id: 'agg_2', operation: 'average', field: 'price', outputField: 'averagePrice' },
      ],
      groupByField: '',
      invalidNumericPolicy: 'ignore',
    } as AggregateDataConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: AggregateDataConfig) =>
      `Aggregate ${Array.isArray(cfg.metrics) ? cfg.metrics.length : 0} metric(s) → $${cfg.variableName || 'aggregatedData'}`,
  },

  format_numbers: {
    type: 'format_numbers',
    label: 'Format Numbers',
    shortLabel: 'Fmt Numbers',
    description: 'Formats numeric fields with explicit decimals, locale grouping, currency symbols, percentage, prefix/suffix.',
    category: 'data_transformation',
    icon: 'Hash',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'formattedRecords',
      targetFields: ['price'],
      locale: 'en-US',
      style: 'currency',
      currencyCode: 'USD',
      decimals: 2,
      useGrouping: true,
      prefix: '',
      suffix: '',
      keepOriginalField: false,
      originalSuffix: '_raw',
      invalidValueBehavior: 'keep',
    } as FormatNumbersConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: FormatNumbersConfig) =>
      `FmtNum(${cfg.style || 'decimal'}, ${cfg.decimals ?? 2}d) → $${cfg.variableName || 'formattedRecords'}`,
  },

  format_dates: {
    type: 'format_dates',
    label: 'Format Dates',
    shortLabel: 'Fmt Dates',
    description: 'Parses dates with an explicit input format and converts them to ISO 8601, date-only, or custom timezone strings.',
    category: 'data_transformation',
    icon: 'Calendar',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'dateFormattedRecords',
      targetFields: ['createdAt'],
      inputFormat: 'iso',
      outputFormat: 'date_only',
      timezone: 'UTC',
      locale: 'en-US',
      invalidDateBehavior: 'fail',
    } as FormatDatesConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: FormatDatesConfig) =>
      `FmtDate(${cfg.inputFormat || 'iso'} → ${cfg.outputFormat || 'date_only'}) → $${cfg.variableName || 'dateFormattedRecords'}`,
  },

  replace_text: {
    type: 'replace_text',
    label: 'Replace Text',
    shortLabel: 'Replace Text',
    description: 'Replaces exact text or validated regex patterns across strings, string arrays, or selected object/record fields.',
    category: 'data_transformation',
    icon: 'Replace',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      sourceVariable: 'cleanedData',
      variableName: 'replacedData',
      targetFields: [],
      searchPattern: '',
      replaceWith: '',
      matchMode: 'exact',
      replaceAll: true,
      caseSensitive: false,
      regexFlags: '',
    } as ReplaceTextConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ReplaceTextConfig) =>
      `Replace "${cfg.searchPattern || '...'}" → "${cfg.replaceWith || ''}" ($${cfg.variableName || 'replacedData'})`,
  },

  extract_text_patterns: {
    type: 'extract_text_patterns',
    label: 'Extract Text Patterns',
    shortLabel: 'Regex Extract',
    description: 'Extracts emails, URLs, numbers, or custom regex/capture-group matches from strings or record fields.',
    category: 'data_transformation',
    icon: 'ScanSearch',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'extractedPatterns',
      sourceField: '',
      preset: 'emails',
      pattern: '',
      flags: 'gi',
      extractAll: true,
      captureGroup: 0,
      includeNamedGroups: false,
      outputMode: 'matches',
      outputFieldName: 'matches',
    } as ExtractTextPatternsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ExtractTextPatternsConfig) =>
      `Extract(${cfg.preset === 'custom' ? cfg.pattern || 'regex' : cfg.preset}) → $${cfg.variableName || 'extractedPatterns'}`,
  },

  convert_data_types: {
    type: 'convert_data_types',
    label: 'Convert Data Types',
    shortLabel: 'Convert Types',
    description: 'Converts field values explicitly into strings, numbers, integers, booleans, null, arrays, or JSON objects.',
    category: 'data_transformation',
    icon: 'RefreshCcwDot',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'typedRecords',
      rules: [
        {
          id: 'ct_1',
          field: 'price',
          targetType: 'number',
          preserveOriginal: false,
          originalFieldName: 'price_raw',
        },
      ],
      emptyValuePolicy: 'keep_null',
      strictValidation: true,
    } as ConvertDataTypesConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ConvertDataTypesConfig) =>
      `Convert ${Array.isArray(cfg.rules) ? cfg.rules.length : 0} type rule(s) → $${cfg.variableName || 'typedRecords'}`,
  },

  map_columns: {
    type: 'map_columns',
    label: 'Map Columns',
    shortLabel: 'Map Columns',
    description: 'Maps, reorders, renames, defaults, and transforms source record fields (including nested paths) into a clean schema.',
    category: 'data_transformation',
    icon: 'TableProperties',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedRecords',
      variableName: 'mappedRecords',
      mappings: [
        {
          id: 'mc_1',
          sourceField: 'title',
          outputField: 'product_name',
          defaultValue: '',
          transform: 'trim',
          required: false,
        },
        {
          id: 'mc_2',
          sourceField: 'price',
          outputField: 'product_price',
          defaultValue: '0',
          transform: 'to_number',
          required: false,
        },
      ],
      includeUnmappedFields: false,
      overwriteExisting: false,
    } as MapColumnsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: MapColumnsConfig) =>
      `Map ${Array.isArray(cfg.mappings) ? cfg.mappings.length : 0} col(s) → $${cfg.variableName || 'mappedRecords'}`,
  },

  generate_csv: {
    type: 'generate_csv',
    label: 'Generate CSV',
    shortLabel: 'Gen CSV',
    description: 'Builds RFC-4180 compliant CSV string & GeneratedFileData metadata with column mapping, delimiters, and optional UTF-8 BOM.',
    category: 'data_transformation',
    icon: 'FileSpreadsheet',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      sourceVariable: 'mappedRecords',
      variableName: 'csvContent',
      fileVariableName: 'generatedFile',
      filename: 'export.csv',
      includeHeaders: true,
      columns: [],
      delimiter: ',',
      quoteChar: '"',
      lineEnding: '\r\n',
      includeBom: false,
      emptyValueBehavior: 'empty_string',
      flattenNestedObjects: true,
      arrayPolicy: 'json',
    } as GenerateCsvConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GenerateCsvConfig) =>
      `CSV(${cfg.filename || 'export.csv'}) → $${cfg.variableName || 'csvContent'}`,
  },

  generate_json: {
    type: 'generate_json',
    label: 'Generate JSON',
    shortLabel: 'Gen JSON',
    description: 'Serializes variables or record arrays to compact or pretty-printed JSON content & GeneratedFileData metadata.',
    category: 'data_transformation',
    icon: 'Braces',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      sourceVariable: 'mappedRecords',
      variableName: 'jsonContent',
      fileVariableName: 'generatedFile',
      filename: 'export.json',
      prettyPrint: true,
      indentSpaces: 2,
      includeFields: [],
      excludeFields: [],
      flattenNestedObjects: false,
      rootMode: 'array',
      rootKey: 'records',
    } as GenerateJsonConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GenerateJsonConfig) =>
      `JSON(${cfg.filename || 'export.json'}) → $${cfg.variableName || 'jsonContent'}`,
  },

  generate_text_file: {
    type: 'generate_text_file',
    label: 'Generate Text File',
    shortLabel: 'Gen TXT',
    description: 'Formats static text, variables, templates, or record lists into UTF-8 text content & GeneratedFileData metadata.',
    category: 'data_transformation',
    icon: 'FileText',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      sourceVariable: 'mappedRecords',
      variableName: 'textContent',
      fileVariableName: 'generatedFile',
      filename: 'export.txt',
      contentMode: 'records',
      staticContent: '',
      templateContent: '{{textContent}}',
      recordTemplate: '{{title}} - {{price}}',
      recordSeparator: '\n',
      headerText: '',
      footerText: '',
      lineEnding: '\n',
    } as GenerateTextFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GenerateTextFileConfig) =>
      `TXT(${cfg.filename || 'export.txt'}) → $${cfg.variableName || 'textContent'}`,
  },

  // File Operations Category (Phase 15)
  download_file: {
    type: 'download_file',
    label: 'Download File',
    shortLabel: 'Download',
    description: 'Downloads a file from a validated HTTP/HTTPS URL into browser Downloads with optional subfolder and completion waiting.',
    category: 'file_operations',
    icon: 'Download',
    color: {
      bg: 'bg-blue-500/10 dark:bg-blue-500/20',
      border: 'border-blue-500/30 dark:border-blue-500/40',
      accent: 'text-blue-600 dark:text-blue-400',
      text: 'text-blue-950 dark:text-blue-100',
      badge: 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300',
    },
    defaultConfig: {
      url: 'https://example.com/report.pdf',
      filename: '',
      subfolder: '',
      conflictAction: 'uniquify',
      saveAs: false,
      waitForCompletion: true,
      timeoutMs: 60000,
      variableName: 'downloadResult',
      idVariableName: 'downloadId',
    } as DownloadFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DownloadFileConfig) => {
      const target = cfg.filename || (cfg.url ? cfg.url.replace(/^https?:\/\//, '') : 'URL');
      const short = target.length > 22 ? `${target.slice(0, 19)}...` : target;
      return `DL(${short}) → $${cfg.variableName || 'downloadResult'}`;
    },
  },

  download_generated_file: {
    type: 'download_generated_file',
    label: 'Download Generated File',
    shortLabel: 'Save Export',
    description: 'Downloads Phase 14 GeneratedFileData (CSV, JSON, TXT) or text variables safely with automatic resource cleanup.',
    category: 'file_operations',
    icon: 'FileDown',
    color: {
      bg: 'bg-blue-500/10 dark:bg-blue-500/20',
      border: 'border-blue-500/30 dark:border-blue-500/40',
      accent: 'text-blue-600 dark:text-blue-400',
      text: 'text-blue-950 dark:text-blue-100',
      badge: 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300',
    },
    defaultConfig: {
      sourceMode: 'generated_file',
      fileVariableName: 'generatedFile',
      contentVariableName: '',
      format: 'csv',
      filename: '',
      subfolder: '',
      includeBom: false,
      conflictAction: 'uniquify',
      saveAs: false,
      waitForCompletion: true,
      timeoutMs: 60000,
      variableName: 'downloadResult',
      idVariableName: 'downloadId',
    } as DownloadGeneratedFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DownloadGeneratedFileConfig) => {
      const src = cfg.sourceMode === 'variable_content' ? cfg.contentVariableName || 'content' : cfg.fileVariableName || 'generatedFile';
      return `Save $${src}${cfg.filename ? ` (${cfg.filename})` : ''} → $${cfg.variableName || 'downloadResult'}`;
    },
  },

  download_multiple_files: {
    type: 'download_multiple_files',
    label: 'Download Multiple Files',
    shortLabel: 'Batch DL',
    description: 'Queues and downloads an array of extracted URLs or record objects with bounded concurrency and per-item failure policy.',
    category: 'file_operations',
    icon: 'Files',
    color: {
      bg: 'bg-indigo-500/10 dark:bg-indigo-500/20',
      border: 'border-indigo-500/30 dark:border-indigo-500/40',
      accent: 'text-indigo-600 dark:text-indigo-400',
      text: 'text-indigo-950 dark:text-indigo-100',
      badge: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-900/60 dark:text-indigo-300',
    },
    defaultConfig: {
      sourceVariable: 'extractedImages',
      urlField: 'src',
      filenameField: '',
      subfolder: 'quickflow-batch',
      conflictAction: 'uniquify',
      maxConcurrency: 2,
      waitForAll: true,
      timeoutMs: 60000,
      failurePolicy: 'continue',
      deduplicateUrls: true,
      variableName: 'multipleDownloadResults',
      completedVariableName: 'completedDownloads',
      failedVariableName: 'failedDownloads',
    } as DownloadMultipleFilesConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DownloadMultipleFilesConfig) =>
      `Batch($${cfg.sourceVariable || 'items'}, x${cfg.maxConcurrency || 2}) → $${cfg.variableName || 'multipleDownloadResults'}`,
  },

  wait_for_download: {
    type: 'wait_for_download',
    label: 'Wait for Download',
    shortLabel: 'Wait DL',
    description: 'Waits for an asynchronous or queued download to complete, fail, or cancel within a timeout.',
    category: 'file_operations',
    icon: 'Clock',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      border: 'border-amber-500/30 dark:border-amber-500/40',
      accent: 'text-amber-600 dark:text-amber-400',
      text: 'text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    },
    defaultConfig: {
      downloadId: '{{downloadId}}',
      timeoutMs: 60000,
      failOnError: true,
      variableName: 'downloadResult',
      statusVariableName: 'downloadStatus',
    } as WaitForDownloadConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: WaitForDownloadConfig) =>
      `Wait(${cfg.downloadId || '{{downloadId}}'}) → $${cfg.variableName || 'downloadResult'}`,
  },

  cancel_download: {
    type: 'cancel_download',
    label: 'Cancel Download',
    shortLabel: 'Cancel DL',
    description: 'Cancels a queued or active download without deleting completed files already saved on disk.',
    category: 'file_operations',
    icon: 'XCircle',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      downloadId: '{{downloadId}}',
      variableName: 'cancelResult',
      ignoreIfCompleted: true,
    } as CancelDownloadConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: CancelDownloadConfig) => `Cancel(${cfg.downloadId || '{{downloadId}}'})`,
  },

  get_download_info: {
    type: 'get_download_info',
    label: 'Get Download Info',
    shortLabel: 'DL Info',
    description: 'Reads live byte progress, transfer speed, ETA, filename, and status for a tracked download ID.',
    category: 'file_operations',
    icon: 'Info',
    color: {
      bg: 'bg-sky-500/10 dark:bg-sky-500/20',
      border: 'border-sky-500/30 dark:border-sky-500/40',
      accent: 'text-sky-600 dark:text-sky-400',
      text: 'text-sky-950 dark:text-sky-100',
      badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-300',
    },
    defaultConfig: {
      downloadId: '{{downloadId}}',
      variableName: 'downloadInfo',
      progressVariableName: 'downloadProgress',
      statusVariableName: 'downloadStatus',
    } as GetDownloadInfoConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GetDownloadInfoConfig) =>
      `Info(${cfg.downloadId || '{{downloadId}}'}) → $${cfg.variableName || 'downloadInfo'}`,
  },

  list_recent_downloads: {
    type: 'list_recent_downloads',
    label: 'List Recent Downloads',
    shortLabel: 'List DL',
    description: 'Queries recent QuickFlow download records (or opt-in browser download history) into a variable array.',
    category: 'file_operations',
    icon: 'History',
    color: {
      bg: 'bg-teal-500/10 dark:bg-teal-500/20',
      border: 'border-teal-500/30 dark:border-teal-500/40',
      accent: 'text-teal-600 dark:text-teal-400',
      text: 'text-teal-950 dark:text-teal-100',
      badge: 'bg-teal-100 text-teal-800 dark:bg-teal-900/60 dark:text-teal-300',
    },
    defaultConfig: {
      limit: 20,
      stateFilter: 'all',
      workflowOnly: false,
      includeBrowserHistory: false,
      variableName: 'downloadHistory',
    } as ListRecentDownloadsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ListRecentDownloadsConfig) =>
      `Recent(${cfg.stateFilter || 'all'}, max ${cfg.limit ?? 20}) → $${cfg.variableName || 'downloadHistory'}`,
  },

  delete_download_history: {
    type: 'delete_download_history',
    label: 'Delete Download History',
    shortLabel: 'Clear History',
    description: 'Removes QuickFlow download history entries (or browser history metadata when opted in). Never deletes files on disk.',
    category: 'file_operations',
    icon: 'Trash2',
    color: {
      bg: 'bg-slate-500/10 dark:bg-slate-500/20',
      border: 'border-slate-500/30 dark:border-slate-500/40',
      accent: 'text-slate-600 dark:text-slate-400',
      text: 'text-slate-950 dark:text-slate-100',
      badge: 'bg-slate-100 text-slate-800 dark:bg-slate-900/60 dark:text-slate-300',
    },
    defaultConfig: {
      scope: 'completed',
      downloadId: '',
      olderThanHours: 24,
      eraseBrowserHistory: false,
      variableName: 'historyCleanupResult',
    } as DeleteDownloadHistoryConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DeleteDownloadHistoryConfig) =>
      `Clear history (${cfg.scope || 'completed'})`,
  },

  on_download_started: {
    type: 'on_download_started',
    label: 'On Download Started',
    shortLabel: 'On DL Start',
    description: 'Triggers when a download starts (or waits mid-workflow) matching optional filename/URL filters.',
    category: 'file_operations',
    icon: 'Play',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      enabled: true,
      filenameFilter: '',
      urlFilter: '',
      onlyQuickFlowDownloads: true,
      timeoutMs: 30000,
      outputVariable: 'downloadEvent',
    } as DownloadEventTriggerConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DownloadEventTriggerConfig) =>
      `On Started${cfg.filenameFilter ? ` (${cfg.filenameFilter})` : ''} → $${cfg.outputVariable || 'downloadEvent'}`,
  },

  on_download_completed: {
    type: 'on_download_completed',
    label: 'On Download Completed',
    shortLabel: 'On DL Done',
    description: 'Triggers when a download finishes cleanly (or waits mid-workflow) matching optional filename/URL filters.',
    category: 'file_operations',
    icon: 'CheckCircle2',
    color: {
      bg: 'bg-emerald-500/10 dark:bg-emerald-500/20',
      border: 'border-emerald-500/30 dark:border-emerald-500/40',
      accent: 'text-emerald-600 dark:text-emerald-400',
      text: 'text-emerald-950 dark:text-emerald-100',
      badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-300',
    },
    defaultConfig: {
      enabled: true,
      filenameFilter: '',
      urlFilter: '',
      onlyQuickFlowDownloads: true,
      timeoutMs: 30000,
      outputVariable: 'downloadEvent',
    } as DownloadEventTriggerConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DownloadEventTriggerConfig) =>
      `On Completed${cfg.filenameFilter ? ` (${cfg.filenameFilter})` : ''} → $${cfg.outputVariable || 'downloadEvent'}`,
  },

  on_download_failed: {
    type: 'on_download_failed',
    label: 'On Download Failed',
    shortLabel: 'On DL Fail',
    description: 'Triggers when a download is interrupted or cancelled matching optional filename/URL filters.',
    category: 'file_operations',
    icon: 'AlertTriangle',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      enabled: true,
      filenameFilter: '',
      urlFilter: '',
      onlyQuickFlowDownloads: true,
      timeoutMs: 30000,
      outputVariable: 'downloadEvent',
    } as DownloadEventTriggerConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DownloadEventTriggerConfig) =>
      `On Failed${cfg.filenameFilter ? ` (${cfg.filenameFilter})` : ''} → $${cfg.outputVariable || 'downloadEvent'}`,
  },

  // File Reading & Processing (Phase 16)
  select_file: {
    type: 'select_file',
    label: 'Select File',
    shortLabel: 'Pick File',
    description: 'Prompts user to select one or more local files via secure browser file picker and stores serializable references.',
    category: 'file_reading',
    icon: 'FolderOpen',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      acceptedTypes: ['.csv', '.json', '.txt'],
      multiple: false,
      variableName: 'selectedFile',
      filesVariableName: 'selectedFiles',
      metadataVariableName: 'fileMetadata',
      required: true,
      promptMessage: '',
    } as SelectFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: SelectFileConfig) => {
      const types = Array.isArray(cfg.acceptedTypes)
        ? cfg.acceptedTypes.join(', ')
        : String(cfg.acceptedTypes || '*');
      return `Pick(${types || '*'}) → $${cfg.variableName || 'selectedFile'}`;
    },
  },

  read_text_file: {
    type: 'read_text_file',
    label: 'Read Text File',
    shortLabel: 'Read TXT',
    description: 'Reads decoded text from a selected local file with BOM stripping, encoding validation, and line-ending normalization.',
    category: 'file_reading',
    icon: 'FileText',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'selectedFile',
      encoding: 'utf-8',
      maxFileSizeMb: 20,
      maxChars: undefined,
      lineEndings: 'preserve',
      trimWhitespace: false,
      stripBom: true,
      variableName: 'fileText',
      metadataVariableName: 'fileMetadata',
    } as ReadTextFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ReadTextFileConfig) =>
      `ReadText($${cfg.sourceVariable || 'selectedFile'}, ${cfg.encoding || 'utf-8'}) → $${cfg.variableName || 'fileText'}`,
  },

  read_csv_file: {
    type: 'read_csv_file',
    label: 'Read CSV File',
    shortLabel: 'Read CSV',
    description: 'Reads and parses a selected local CSV/TSV file into structured workflow objects or 2D arrays.',
    category: 'file_reading',
    icon: 'FileSpreadsheet',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'selectedFile',
      delimiter: ',',
      customDelimiter: '',
      firstRowHeaders: true,
      customHeaders: [],
      quoteChar: '"',
      escapeChar: '"',
      skipEmptyRows: true,
      trimCellValues: true,
      maxRows: 50000,
      maxFileSizeMb: 20,
      outputFormat: 'objects',
      encoding: 'utf-8',
      variableName: 'csvRows',
      headersVariableName: 'csvHeaders',
      metadataVariableName: 'fileMetadata',
    } as ReadCsvFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ReadCsvFileConfig) =>
      `ReadCSV($${cfg.sourceVariable || 'selectedFile'}) → $${cfg.variableName || 'csvRows'}`,
  },

  read_json_file: {
    type: 'read_json_file',
    label: 'Read JSON File',
    shortLabel: 'Read JSON',
    description: 'Reads and safely parses a local JSON file with depth limits and optional JSON path selection.',
    category: 'file_reading',
    icon: 'FileJson',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'selectedFile',
      jsonPath: '',
      expectedRootType: 'any',
      maxDepth: 100,
      maxFileSizeMb: 20,
      encoding: 'utf-8',
      variableName: 'jsonData',
      metadataVariableName: 'fileMetadata',
    } as ReadJsonFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ReadJsonFileConfig) =>
      `ReadJSON($${cfg.sourceVariable || 'selectedFile'}${cfg.jsonPath ? ` -> ${cfg.jsonPath}` : ''}) → $${cfg.variableName || 'jsonData'}`,
  },

  parse_csv_content: {
    type: 'parse_csv_content',
    label: 'Parse CSV Content',
    shortLabel: 'Parse CSV',
    description: 'Parses raw CSV text or Phase 14 Generated CSV payload from an existing workflow variable.',
    category: 'file_reading',
    icon: 'Table',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'generatedFile',
      delimiter: ',',
      customDelimiter: '',
      firstRowHeaders: true,
      customHeaders: [],
      quoteChar: '"',
      escapeChar: '"',
      skipEmptyRows: true,
      trimCellValues: true,
      maxRows: 50000,
      outputFormat: 'objects',
      variableName: 'parsedData',
      headersVariableName: 'csvHeaders',
    } as ParseCsvContentConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ParseCsvContentConfig) =>
      `ParseCSV($${cfg.sourceVariable || 'generatedFile'}) → $${cfg.variableName || 'parsedData'}`,
  },

  parse_json_content: {
    type: 'parse_json_content',
    label: 'Parse JSON Content',
    shortLabel: 'Parse JSON',
    description: 'Safely parses raw JSON text or Phase 14 Generated JSON payload stored in a workflow variable.',
    category: 'file_reading',
    icon: 'Braces',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'generatedFile',
      jsonPath: '',
      expectedRootType: 'any',
      maxDepth: 100,
      variableName: 'parsedData',
    } as ParseJsonContentConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ParseJsonContentConfig) =>
      `ParseJSON($${cfg.sourceVariable || 'generatedFile'}${cfg.jsonPath ? ` -> ${cfg.jsonPath}` : ''}) → $${cfg.variableName || 'parsedData'}`,
  },

  get_file_metadata: {
    type: 'get_file_metadata',
    label: 'Get File Metadata',
    shortLabel: 'File Meta',
    description: 'Inspects filename, extension, MIME type, byte size, lastModified timestamp, empty state, and format classification.',
    category: 'file_reading',
    icon: 'FileSearch',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'selectedFile',
      acceptedTypes: ['.csv', '.json', '.txt'],
      variableName: 'fileMetadata',
    } as GetFileMetadataConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GetFileMetadataConfig) =>
      `Meta($${cfg.sourceVariable || 'selectedFile'}) → $${cfg.variableName || 'fileMetadata'}`,
  },

  validate_file: {
    type: 'validate_file',
    label: 'Validate File',
    shortLabel: 'Validate',
    description: 'Verifies extension, MIME type, size bounds, encoding, CSV headers, and JSON required keys before reading.',
    category: 'file_reading',
    icon: 'FileCheck2',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      sourceVariable: 'selectedFile',
      acceptedExtensions: ['.csv', '.json', '.txt'],
      acceptedMimeTypes: [],
      expectedFormat: 'auto',
      minSizeBytes: 0,
      maxFileSizeMb: 20,
      allowEmpty: false,
      requiredCsvColumns: [],
      requiredJsonKeys: [],
      delimiter: ',',
      customDelimiter: '',
      encoding: 'utf-8',
      failOnInvalid: false,
      variableName: 'validationResult',
    } as ValidateFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ValidateFileConfig) =>
      `Validate($${cfg.sourceVariable || 'selectedFile'}, ${cfg.expectedFormat || 'auto'}) → $${cfg.variableName || 'validationResult'}`,
  },

  read_downloaded_file: {
    type: 'read_downloaded_file',
    label: 'Read Downloaded File',
    shortLabel: 'Re-import DL',
    description: 'Matches a QuickFlow download record and reads contents safely after explicit user local file selection.',
    category: 'file_reading',
    icon: 'FileDown',
    color: {
      bg: 'bg-violet-500/10 dark:bg-violet-500/20',
      border: 'border-violet-500/30 dark:border-violet-500/40',
      accent: 'text-violet-600 dark:text-violet-400',
      text: 'text-violet-950 dark:text-violet-100',
      badge: 'bg-violet-100 text-violet-800 dark:bg-violet-900/60 dark:text-violet-300',
    },
    defaultConfig: {
      downloadId: '',
      expectedFilename: '',
      parseMode: 'auto',
      delimiter: ',',
      customDelimiter: '',
      firstRowHeaders: true,
      jsonPath: '',
      encoding: 'utf-8',
      failOnMismatch: false,
      required: true,
      variableName: 'selectedFile',
      dataVariableName: 'downloadedFileData',
      metadataVariableName: 'fileMetadata',
      matchVariableName: 'downloadMatchReport',
    } as ReadDownloadedFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ReadDownloadedFileConfig) =>
      `Re-import(${cfg.expectedFilename || cfg.downloadId || 'latest'}) → $${cfg.dataVariableName || 'downloadedFileData'}`,
  },

  rename_download: {
    type: 'rename_download',
    label: 'Rename Download',
    shortLabel: 'Rename DL',
    description: 'Reports browser MV3 rename limits honestly or re-downloads a source URL with a new filename.',
    category: 'advanced_file_management',
    icon: 'FilePenLine',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      downloadId: '{{downloadResult.id}}',
      newFilename: 'renamed_file.csv',
      subfolder: '',
      strategy: 'attempt_browser_rename',
      variableName: 'renameResult',
    } as RenameDownloadConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: RenameDownloadConfig) =>
      `Rename(${cfg.downloadId || 'id'} → ${cfg.newFilename || 'filename'})`,
  },

  generate_filename: {
    type: 'generate_filename',
    label: 'Generate Dynamic Filename',
    shortLabel: 'Gen Filename',
    description: 'Builds sanitized filenames from templates ({{filename}}, {{date}}, {{counter}}, and variables).',
    category: 'advanced_file_management',
    icon: 'Sparkles',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      template: '{{filename}}_{{date}}_{{counter:3}}.{{extension}}',
      baseFilename: 'report',
      extension: 'csv',
      subfolder: 'quickflow',
      workflowName: '',
      counter: '',
      counterPadWidth: 3,
      counterIncrementKey: 'default',
      maxLength: 200,
      caseStyle: 'preserve',
      sanitizeInvalidChars: true,
      variableName: 'generatedFilename',
      relativePathVariableName: 'generatedRelativePath',
    } as GenerateFilenameConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GenerateFilenameConfig) =>
      `Template("${cfg.template || '{{filename}}'}") → $${cfg.variableName || 'generatedFilename'}`,
  },

  resolve_filename_conflict: {
    type: 'resolve_filename_conflict',
    label: 'Resolve Filename Conflict',
    shortLabel: 'Conflict Check',
    description: 'Checks known QuickFlow history for name collisions and applies numeric suffix, timestamp, unique ID, skip, replace, or error.',
    category: 'advanced_file_management',
    icon: 'GitCompareArrows',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      filename: '{{generatedFilename}}',
      subfolder: '',
      strategy: 'numeric_suffix',
      variableName: 'resolvedFilename',
      resultVariableName: 'conflictResolution',
    } as ResolveFilenameConflictConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: ResolveFilenameConflictConfig) =>
      `Conflict(${cfg.strategy || 'numeric_suffix'}) → $${cfg.variableName || 'resolvedFilename'}`,
  },

  organize_download_records: {
    type: 'organize_download_records',
    label: 'Organize Download Records',
    shortLabel: 'Organize DL',
    description: 'Assigns logical categories, tags, pin state, and notes to QuickFlow download records.',
    category: 'advanced_file_management',
    icon: 'FolderKanban',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      downloadId: '{{downloadResult.id}}',
      downloadIdsVariable: '',
      category: 'Exports',
      addTags: ['automated'],
      removeTags: [],
      notes: '',
      pinned: false,
      displayLabel: '',
      variableName: 'organizedDownloads',
    } as OrganizeDownloadRecordsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: OrganizeDownloadRecordsConfig) =>
      `Organize(${cfg.category || 'Tags'}) → $${cfg.variableName || 'organizedDownloads'}`,
  },

  search_downloads: {
    type: 'search_downloads',
    label: 'Search Downloads',
    shortLabel: 'Search DL',
    description: 'Filters, regex/glob matches, and sorts tracked download history into a workflow variable.',
    category: 'advanced_file_management',
    icon: 'SearchCheck',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      query: '',
      filenamePattern: '',
      useRegex: false,
      status: 'completed',
      sourceType: 'all',
      workflowId: '',
      category: '',
      tags: [],
      pinnedOnly: false,
      extension: '',
      dateAfterDays: undefined,
      minBytes: undefined,
      maxBytes: undefined,
      sortBy: 'newest',
      limit: 50,
      includeBrowserHistory: false,
      variableName: 'matchedDownloads',
      countVariableName: 'matchedDownloadsCount',
    } as SearchDownloadsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: SearchDownloadsConfig) =>
      `Search(${cfg.query || cfg.filenamePattern || cfg.status || 'all'}) → $${cfg.variableName || 'matchedDownloads'}`,
  },

  delete_download_history_entry: {
    type: 'delete_download_history_entry',
    label: 'Delete Download History Entry',
    shortLabel: 'Delete Entry',
    description: 'Removes a download entry from QuickFlow history without deleting the file on disk.',
    category: 'advanced_file_management',
    icon: 'History',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      downloadId: '{{downloadResult.id}}',
      eraseBrowserHistory: false,
      requireConfirmation: false,
      confirmed: false,
      variableName: 'deleteHistoryResult',
    } as DeleteDownloadHistoryEntryConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: DeleteDownloadHistoryEntryConfig) =>
      `DeleteHistory(${cfg.downloadId || 'target'})`,
  },

  remove_downloaded_file: {
    type: 'remove_downloaded_file',
    label: 'Remove Downloaded File',
    shortLabel: 'Remove File',
    description: 'Deletes a completed downloaded file from disk when supported by the browser and explicitly confirmed by the user.',
    category: 'advanced_file_management',
    icon: 'FileX2',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      downloadId: '{{downloadResult.id}}',
      requireConfirmation: true,
      confirmed: false,
      alsoDeleteHistoryEntry: false,
      failIfUnsupported: true,
      variableName: 'removedFileResult',
    } as RemoveDownloadedFileConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: RemoveDownloadedFileConfig) =>
      `RemoveFile(${cfg.downloadId || 'target'}, confirm)`,
  },

  clean_download_history: {
    type: 'clean_download_history',
    label: 'Clean Download History',
    shortLabel: 'Clean History',
    description: 'Dry-run previews or cleans old QuickFlow download records using age, status, pin, and retention rules.',
    category: 'advanced_file_management',
    icon: 'Trash2',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      olderThanDays: 30,
      statusFilter: ['completed', 'failed', 'cancelled'],
      category: '',
      tags: [],
      keepMostRecent: 10,
      includeMissingFilesOnly: false,
      includePinned: false,
      dryRun: true,
      eraseBrowserHistory: false,
      removeFilesFromDisk: false,
      requireConfirmation: true,
      confirmed: false,
      variableName: 'cleanupResult',
    } as CleanDownloadHistoryConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: CleanDownloadHistoryConfig) =>
      `${cfg.dryRun ? 'DryRun ' : ''}Clean(> ${cfg.olderThanDays ?? 0}d, keep ${cfg.keepMostRecent ?? 0})`,
  },

  get_download_statistics: {
    type: 'get_download_statistics',
    label: 'Get Download Statistics',
    shortLabel: 'DL Stats',
    description: 'Computes accurate counts, category/tag/extension breakdowns, and known vs unknown byte totals.',
    category: 'advanced_file_management',
    icon: 'BarChart3',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      status: 'all',
      category: '',
      workflowId: '',
      includeBrowserHistory: false,
      variableName: 'downloadStatistics',
    } as GetDownloadStatisticsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: GetDownloadStatisticsConfig) =>
      `DLStats(${cfg.status || 'all'}) → $${cfg.variableName || 'downloadStatistics'}`,
  },

  batch_manage_downloads: {
    type: 'batch_manage_downloads',
    label: 'Batch Manage Downloads',
    shortLabel: 'Batch Manage',
    description: 'Applies organization, conflict resolution, or deletion across multiple downloads with bounded concurrency.',
    category: 'advanced_file_management',
    icon: 'Layers3',
    color: {
      bg: 'bg-rose-500/10 dark:bg-rose-500/20',
      border: 'border-rose-500/30 dark:border-rose-500/40',
      accent: 'text-rose-600 dark:text-rose-400',
      text: 'text-rose-950 dark:text-rose-100',
      badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-300',
    },
    defaultConfig: {
      sourceVariable: 'matchedDownloads',
      downloadIds: '',
      operation: 'assign_category',
      category: 'Exports',
      tags: [],
      pinned: true,
      conflictStrategy: 'numeric_suffix',
      eraseBrowserHistory: false,
      maxConcurrency: 5,
      failurePolicy: 'continue',
      confirmed: false,
      variableName: 'batchManageResult',
    } as BatchManageDownloadsConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: BatchManageDownloadsConfig) =>
      `Batch(${cfg.operation || 'assign_category'}, $${cfg.sourceVariable || 'matchedDownloads'})`,
  },
};

export function getNodeDefinition(type: NodeType): NodeDefinition<any> {
  const def = NODE_REGISTRY[type];
  if (!def) {
    throw new Error(`Unsupported node type: ${type}`);
  }
  return def;
}

export function getAllNodeDefinitions(): NodeDefinition<any>[] {
  return Object.values(NODE_REGISTRY);
}

export function isValidNodeType(type: string): type is NodeType {
  return type in NODE_REGISTRY;
}
