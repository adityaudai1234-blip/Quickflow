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
  ConditionConfig,
  LoopConfig,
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

export const CATEGORY_METADATA: Record<
  NodeCategory,
  { label: string; description: string; color: string }
> = {
  trigger: {
    label: 'Triggers',
    description: 'Starting points that initiate workflow execution',
    color: 'emerald',
  },
  browser: {
    label: 'Browser & Tabs',
    description: 'Manage browser tabs and URL navigation',
    color: 'sky',
  },
  actions: {
    label: 'Page Actions',
    description: 'Interact with DOM elements, forms, and buttons',
    color: 'indigo',
  },
  data: {
    label: 'Data Extraction',
    description: 'Extract and store information from web pages',
    color: 'amber',
  },
  control: {
    label: 'Logic & Flow',
    description: 'Conditions, branching, and repeat loops',
    color: 'purple',
  },
  terminal: {
    label: 'Terminal',
    description: 'Conclude workflow execution and report status',
    color: 'rose',
  },
};

export const NODE_REGISTRY: Record<NodeType, NodeDefinition<any>> = {
  trigger: {
    type: 'trigger',
    label: 'Trigger',
    shortLabel: 'Start',
    description: 'Initiates the automated workflow via manual click, schedule, or shortcut.',
    category: 'trigger',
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
    } as TriggerConfig,
    handles: {
      inputs: [],
      outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
    },
    summaryFormatter: (cfg: TriggerConfig) => {
      if (cfg.triggerType === 'manual') return 'Manual trigger';
      if (cfg.triggerType === 'page_load') return `On load: ${cfg.urlMatchPattern || 'Any URL'}`;
      if (cfg.triggerType === 'interval') return `Every ${cfg.intervalMinutes || 10}m`;
      return `Key: ${cfg.shortcutKey || 'Ctrl+Shift+U'}`;
    },
  },

  new_tab: {
    type: 'new_tab',
    label: 'New Tab',
    shortLabel: 'Tab',
    description: 'Opens a new browser tab with optional URL destination.',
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
      active: true,
      inBackground: false,
    } as NewTabConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: NewTabConfig) => {
      return cfg.url ? `Open ${cfg.url}` : 'Open blank tab';
    },
  },

  navigate: {
    type: 'navigate',
    label: 'Navigate to URL',
    shortLabel: 'Navigate',
    description: 'Redirects the current active browser tab to a specified web address.',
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
      waitForLoad: true,
      timeoutMs: 15000,
    } as NavigateConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: NavigateConfig) => {
      return cfg.url || 'No URL specified';
    },
  },

  wait: {
    type: 'wait',
    label: 'Wait / Delay',
    shortLabel: 'Wait',
    description: 'Pauses workflow execution for a duration or until element presence.',
    category: 'actions',
    icon: 'Clock',
    color: {
      bg: 'bg-amber-500/10 dark:bg-amber-500/20',
      border: 'border-amber-500/30 dark:border-amber-500/40',
      accent: 'text-amber-600 dark:text-amber-400',
      text: 'text-amber-950 dark:text-amber-100',
      badge: 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-300',
    },
    defaultConfig: {
      durationMs: 1000,
      jitterMs: 0,
      waitType: 'fixed',
    } as WaitConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: WaitConfig) => {
      if (cfg.waitType === 'element_visible') return `Wait for ${cfg.selector || 'element'}`;
      return `Delay ${(cfg.durationMs || 1000) / 1000}s`;
    },
  },

  click_element: {
    type: 'click_element',
    label: 'Click Element',
    shortLabel: 'Click',
    description: 'Simulates a user mouse click on an HTML element identified by selector.',
    category: 'actions',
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
      waitForElement: true,
    } as ClickElementConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: ClickElementConfig) => {
      return `Click ${cfg.selector || 'element'}`;
    },
  },

  type_text: {
    type: 'type_text',
    label: 'Type Text',
    shortLabel: 'Type',
    description: 'Types keystrokes into an input field or contenteditable element.',
    category: 'actions',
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
      typingDelayMs: 50,
    } as TypeTextConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: TypeTextConfig) => {
      return `Type "${cfg.text || ''}" into ${cfg.selector || 'field'}`;
    },
  },

  get_text: {
    type: 'get_text',
    label: 'Get Text',
    shortLabel: 'Extract',
    description: 'Extracts innerText or attributes from a target DOM element into a variable.',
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
    } as GetTextConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [{ id: 'output', type: 'source', position: 'right' }],
    },
    summaryFormatter: (cfg: GetTextConfig) => {
      return `Save ${cfg.selector || 'text'} → $${cfg.variableName || 'var'}`;
    },
  },

  condition: {
    type: 'condition',
    label: 'Condition',
    shortLabel: 'If / Else',
    description: 'Evaluates variables or expressions to branch workflow path into True or False.',
    category: 'control',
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
    } as ConditionConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [
        { id: 'true', type: 'source', position: 'right', label: 'True' },
        { id: 'false', type: 'source', position: 'bottom', label: 'False' },
      ],
    },
    summaryFormatter: (cfg: ConditionConfig) => {
      return `If ${cfg.variableName || 'var'} ${cfg.operator || 'exists'} ${cfg.compareValue || ''}`.trim();
    },
  },

  loop: {
    type: 'loop',
    label: 'Loop',
    shortLabel: 'Repeat',
    description: 'Repeats a sequence of connected workflow blocks across elements or count.',
    category: 'control',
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
      maxIterations: 10,
      itemVariableName: 'loopIndex',
    } as LoopConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [
        { id: 'body', type: 'source', position: 'right', label: 'Loop' },
        { id: 'complete', type: 'source', position: 'bottom', label: 'Done' },
      ],
    },
    summaryFormatter: (cfg: LoopConfig) => {
      if (cfg.loopType === 'elements') return `Loop elements: ${cfg.elementsSelector || 'items'}`;
      return `Repeat ${cfg.count || 3} times`;
    },
  },

  end: {
    type: 'end',
    label: 'End',
    shortLabel: 'Finish',
    description: 'Marks workflow completion, sets status result, and records completion time.',
    category: 'terminal',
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
      closeTab: false,
    } as EndConfig,
    handles: {
      inputs: [{ id: 'input', type: 'target', position: 'left' }],
      outputs: [],
    },
    summaryFormatter: (cfg: EndConfig) => {
      return `Status: ${cfg.status || 'success'}`;
    },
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
