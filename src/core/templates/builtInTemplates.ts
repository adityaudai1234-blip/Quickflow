import { SCHEMA_VERSION } from '../workflow/schema';
import { TEMPLATE_WORKFLOWS } from '../workflow/sampleWorkflow';
import { inferRequiredPermissionsFromNodes } from '../storage/exportImport';
import { WorkflowTemplate } from './types';

const BASE_TIME = 1730000000000;

function extractNodeTypes(nodes: Array<{ data?: { nodeType?: any } }>) {
  return Array.from(
    new Set(nodes.map((n) => n.data?.nodeType).filter(Boolean))
  );
}

/**
 * Core built-in templates across all 5 Phase 8 categories,
 * all using safe public test domains and real executable QuickFlow node types.
 */
const PHASE8_BUILTIN_TEMPLATES: WorkflowTemplate[] = [
  // 1. Web Navigation
  {
    id: 'builtin_open_multiple_websites',
    name: 'Open Multiple Websites',
    description:
      'Opens two websites sequentially in clean tabs with configurable URLs and load stabilization delays.',
    category: 'Web Navigation',
    icon: 'Globe',
    tags: ['navigation', 'tabs', 'multi-site'],
    builtIn: true,
    featured: true,
    popularityScore: 95,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: 'universal',
    requiredPermissions: ['storage', 'tabs', 'https://*/*'],
    requiredNodeTypes: ['trigger', 'new_tab', 'wait', 'end'],
    expectedBehavior:
      'Creates a tab for Primary URL, pauses briefly, opens Secondary URL in a second foreground tab, and completes.',
    customizableFields: [
      {
        key: 'primaryUrl',
        label: 'Primary Website URL',
        defaultValue: 'https://example.com',
        placeholder: 'https://example.com',
        target: { kind: 'variable', variableName: 'primaryUrl' },
      },
      {
        key: 'secondaryUrl',
        label: 'Secondary Website URL',
        defaultValue: 'https://news.ycombinator.com',
        placeholder: 'https://news.ycombinator.com',
        target: { kind: 'variable', variableName: 'secondaryUrl' },
      },
    ],
    workflowData: {
      variables: [
        {
          name: 'primaryUrl',
          type: 'string',
          value: 'https://example.com',
          description: 'First website URL to open',
        },
        {
          name: 'secondaryUrl',
          type: 'string',
          value: 'https://news.ycombinator.com',
          description: 'Second website URL to open',
        },
      ],
      nodes: [
        {
          id: 'omw-trigger',
          type: 'quickflowNode',
          position: { x: 80, y: 180 },
          data: {
            label: 'Manual Trigger',
            description: 'Start opening configured websites',
            nodeType: 'trigger',
            category: 'flow',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'omw-tab-1',
          type: 'quickflowNode',
          position: { x: 350, y: 180 },
          data: {
            label: 'Open Primary Tab',
            description: 'Launch {{primaryUrl}} in active tab',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '{{primaryUrl}}', active: true, inBackground: false },
          },
        },
        {
          id: 'omw-wait',
          type: 'quickflowNode',
          position: { x: 620, y: 180 },
          data: {
            label: 'Brief Pause',
            description: 'Wait 800ms between tab opens',
            nodeType: 'wait',
            category: 'flow',
            config: { duration: 800, unit: 'ms', durationMs: 800, waitType: 'fixed' },
          },
        },
        {
          id: 'omw-tab-2',
          type: 'quickflowNode',
          position: { x: 890, y: 180 },
          data: {
            label: 'Open Secondary Tab',
            description: 'Launch {{secondaryUrl}} in foreground tab',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '{{secondaryUrl}}', active: true, inBackground: false },
          },
        },
        {
          id: 'omw-end',
          type: 'quickflowNode',
          position: { x: 1160, y: 180 },
          data: {
            label: 'Complete Navigation',
            description: 'All configured sites opened',
            nodeType: 'end',
            category: 'flow',
            config: {
              status: 'success',
              completionMessage: 'Opened {{primaryUrl}} and {{secondaryUrl}}.',
              closeTab: false,
            },
          },
        },
      ],
      edges: [
        { id: 'omwe-1', source: 'omw-trigger', target: 'omw-tab-1', animated: true },
        { id: 'omwe-2', source: 'omw-tab-1', target: 'omw-wait', animated: true },
        { id: 'omwe-3', source: 'omw-wait', target: 'omw-tab-2', animated: true },
        { id: 'omwe-4', source: 'omw-tab-2', target: 'omw-end', animated: true },
      ],
    },
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
  },

  // 2. Data Extraction
  {
    id: 'builtin_extract_page_title',
    name: 'Extract Page Title',
    description:
      'Navigates to a target URL, extracts the primary heading or document title element into a variable, and logs the result.',
    category: 'Data Extraction',
    icon: 'FileText',
    tags: ['scraping', 'title', 'extraction'],
    builtIn: true,
    featured: true,
    popularityScore: 92,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: 'universal',
    requiredPermissions: ['storage', 'tabs', 'activeTab', 'scripting', 'https://*/*'],
    requiredNodeTypes: ['trigger', 'new_tab', 'navigate', 'get_text', 'end'],
    expectedBehavior:
      'Loads the target webpage, extracts text from the CSS selector (default h1), stores it in $pageTitle, and completes.',
    customizableFields: [
      {
        key: 'targetUrl',
        label: 'Target Page URL',
        defaultValue: 'https://example.com',
        placeholder: 'https://example.com',
        target: { kind: 'variable', variableName: 'targetUrl' },
      },
      {
        key: 'titleSelector',
        label: 'Title CSS Selector',
        defaultValue: 'h1',
        placeholder: 'h1, title',
        target: { kind: 'nodeConfig', nodeIndex: 3, configKey: 'selector' },
      },
    ],
    workflowData: {
      variables: [
        {
          name: 'targetUrl',
          type: 'string',
          value: 'https://example.com',
          description: 'Webpage to extract title from',
        },
      ],
      nodes: [
        {
          id: 'ept-trigger',
          type: 'quickflowNode',
          position: { x: 80, y: 180 },
          data: {
            label: 'Manual Trigger',
            description: 'Begin title extraction',
            nodeType: 'trigger',
            category: 'flow',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'ept-tab',
          type: 'quickflowNode',
          position: { x: 350, y: 180 },
          data: {
            label: 'Open Clean Tab',
            description: 'Open active tab for inspection',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '', active: true, inBackground: false },
          },
        },
        {
          id: 'ept-nav',
          type: 'quickflowNode',
          position: { x: 620, y: 180 },
          data: {
            label: 'Navigate to URL',
            description: 'Load {{targetUrl}}',
            nodeType: 'navigate',
            category: 'browser',
            config: { url: '{{targetUrl}}', waitForLoad: true, timeoutMs: 15000 },
          },
        },
        {
          id: 'ept-get',
          type: 'quickflowNode',
          position: { x: 890, y: 180 },
          data: {
            label: 'Extract Title Text',
            description: 'Read primary heading text',
            nodeType: 'get_text',
            category: 'data',
            config: {
              selector: 'h1',
              selectorType: 'css',
              variableName: 'pageTitle',
              extractAttribute: 'innerText',
              trimWhitespace: true,
              timeoutMs: 5000,
            },
          },
        },
        {
          id: 'ept-end',
          type: 'quickflowNode',
          position: { x: 1160, y: 180 },
          data: {
            label: 'Report Title',
            description: 'Log extracted title',
            nodeType: 'end',
            category: 'flow',
            config: {
              status: 'success',
              completionMessage: 'Extracted title: "{{pageTitle}}"',
              closeTab: false,
            },
          },
        },
      ],
      edges: [
        { id: 'epte-1', source: 'ept-trigger', target: 'ept-tab', animated: true },
        { id: 'epte-2', source: 'ept-tab', target: 'ept-nav', animated: true },
        { id: 'epte-3', source: 'ept-nav', target: 'ept-get', animated: true },
        { id: 'epte-4', source: 'ept-get', target: 'ept-end', animated: true },
      ],
    },
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
  },

  {
    id: 'builtin_extract_multiple_elements',
    name: 'Extract Multiple Elements',
    description:
      'Counts matching DOM elements on a page and iterates over them to collect structured item text.',
    category: 'Data Extraction',
    icon: 'Layers',
    tags: ['scraping', 'loop', 'elements', 'list'],
    builtIn: true,
    featured: false,
    popularityScore: 86,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: 'universal',
    requiredPermissions: ['storage', 'tabs', 'activeTab', 'scripting', 'https://*/*'],
    requiredNodeTypes: ['trigger', 'new_tab', 'navigate', 'get_element_count', 'loop', 'set_variable', 'end'],
    expectedBehavior:
      'Navigates to the target URL, counts matching elements, loops over each element (bounded by maxIterations), and logs total count.',
    customizableFields: [
      {
        key: 'targetUrl',
        label: 'Target Page URL',
        defaultValue: 'https://news.ycombinator.com',
        placeholder: 'https://news.ycombinator.com',
        target: { kind: 'variable', variableName: 'targetUrl' },
      },
      {
        key: 'itemSelector',
        label: 'Repeated Element Selector',
        defaultValue: '.titleline > a',
        placeholder: '.item-title',
        target: { kind: 'nodeConfig', nodeIndex: 3, configKey: 'selector' },
      },
    ],
    workflowData: {
      variables: [
        {
          name: 'targetUrl',
          type: 'string',
          value: 'https://news.ycombinator.com',
          description: 'List page to inspect',
        },
      ],
      nodes: [
        {
          id: 'eme-trigger',
          type: 'quickflowNode',
          position: { x: 80, y: 200 },
          data: {
            label: 'Manual Trigger',
            description: 'Start multi-element extraction',
            nodeType: 'trigger',
            category: 'flow',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'eme-tab',
          type: 'quickflowNode',
          position: { x: 340, y: 200 },
          data: {
            label: 'Open List Tab',
            description: 'Open active browser tab',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '', active: true, inBackground: false },
          },
        },
        {
          id: 'eme-nav',
          type: 'quickflowNode',
          position: { x: 600, y: 200 },
          data: {
            label: 'Load Target Page',
            description: 'Navigate to {{targetUrl}}',
            nodeType: 'navigate',
            category: 'browser',
            config: { url: '{{targetUrl}}', waitForLoad: true, timeoutMs: 15000 },
          },
        },
        {
          id: 'eme-count',
          type: 'quickflowNode',
          position: { x: 860, y: 200 },
          data: {
            label: 'Count Items',
            description: 'Count matching DOM elements',
            nodeType: 'get_element_count',
            category: 'data',
            config: {
              selector: '.titleline > a',
              selectorType: 'css',
              variableName: 'matchedCount',
              timeoutMs: 3000,
            },
          },
        },
        {
          id: 'eme-loop',
          type: 'quickflowNode',
          position: { x: 1120, y: 200 },
          data: {
            label: 'Iterate Elements',
            description: 'Loop over extracted items',
            nodeType: 'loop',
            category: 'logic',
            config: {
              loopType: 'elements',
              elementsSelector: '.titleline > a',
              maxIterations: 15,
              itemVariableName: 'currentItem',
              indexVariableName: 'itemIndex',
            },
          },
        },
        {
          id: 'eme-set',
          type: 'quickflowNode',
          position: { x: 1400, y: 110 },
          data: {
            label: 'Store Item Summary',
            description: 'Capture active element text',
            nodeType: 'set_variable',
            category: 'data',
            config: {
              variableName: 'lastCollectedItem',
              variableType: 'string',
              valueSource: 'literal',
              value: '#{{itemIndex}}: {{currentItem.text}}',
              sensitive: false,
            },
          },
        },
        {
          id: 'eme-end',
          type: 'quickflowNode',
          position: { x: 1400, y: 290 },
          data: {
            label: 'Finish Extraction',
            description: 'Complete multi-element scan',
            nodeType: 'end',
            category: 'flow',
            config: {
              status: 'success',
              completionMessage: 'Scanned {{matchedCount}} elements; last item: {{lastCollectedItem}}.',
              closeTab: false,
            },
          },
        },
      ],
      edges: [
        { id: 'emee-1', source: 'eme-trigger', target: 'eme-tab', animated: true },
        { id: 'emee-2', source: 'eme-tab', target: 'eme-nav', animated: true },
        { id: 'emee-3', source: 'eme-nav', target: 'eme-count', animated: true },
        { id: 'emee-4', source: 'eme-count', target: 'eme-loop', animated: true },
        {
          id: 'emee-5b',
          source: 'eme-loop',
          target: 'eme-set',
          sourceHandle: 'body',
          data: { edgeType: 'loop_body' },
          animated: true,
        },
        {
          id: 'emee-5c',
          source: 'eme-loop',
          target: 'eme-end',
          sourceHandle: 'complete',
          data: { edgeType: 'loop_complete' },
          animated: true,
        },
      ],
    },
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
  },

  // 3. Productivity
  {
    id: 'builtin_open_daily_websites',
    name: 'Open Daily Websites',
    description:
      'Launches your morning productivity sites across background/foreground tabs cleanly in one click.',
    category: 'Productivity',
    icon: 'Compass',
    tags: ['productivity', 'daily', 'tabs', 'workspace'],
    builtIn: true,
    featured: true,
    popularityScore: 90,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: 'universal',
    requiredPermissions: ['storage', 'tabs', 'https://*/*'],
    requiredNodeTypes: ['trigger', 'new_tab', 'wait', 'end'],
    expectedBehavior:
      'Opens a configured set of daily reference tabs (primary tab active, secondary tabs ready in background) for fast workspace setup.',
    customizableFields: [
      {
        key: 'siteOne',
        label: 'Primary Daily Site',
        defaultValue: 'https://news.ycombinator.com',
        target: { kind: 'variable', variableName: 'siteOne' },
      },
      {
        key: 'siteTwo',
        label: 'Secondary Reference Site',
        defaultValue: 'https://developer.mozilla.org',
        target: { kind: 'variable', variableName: 'siteTwo' },
      },
    ],
    workflowData: {
      variables: [
        {
          name: 'siteOne',
          type: 'string',
          value: 'https://news.ycombinator.com',
          description: 'First daily workspace URL',
        },
        {
          name: 'siteTwo',
          type: 'string',
          value: 'https://developer.mozilla.org',
          description: 'Second daily workspace URL',
        },
      ],
      nodes: [
        {
          id: 'odw-trigger',
          type: 'quickflowNode',
          position: { x: 80, y: 180 },
          data: {
            label: 'Morning Trigger',
            description: 'Launch daily workspace tabs',
            nodeType: 'trigger',
            category: 'flow',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'odw-tab-1',
          type: 'quickflowNode',
          position: { x: 350, y: 180 },
          data: {
            label: 'Open Site #1',
            description: 'Open {{siteOne}} in foreground',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '{{siteOne}}', active: true, inBackground: false },
          },
        },
        {
          id: 'odw-wait',
          type: 'quickflowNode',
          position: { x: 620, y: 180 },
          data: {
            label: 'Stagger Tab Creation',
            description: 'Brief 500ms delay',
            nodeType: 'wait',
            category: 'flow',
            config: { duration: 500, unit: 'ms', durationMs: 500, waitType: 'fixed' },
          },
        },
        {
          id: 'odw-tab-2',
          type: 'quickflowNode',
          position: { x: 890, y: 180 },
          data: {
            label: 'Open Site #2 (Background)',
            description: 'Open {{siteTwo}} in background tab',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '{{siteTwo}}', active: false, inBackground: true },
          },
        },
        {
          id: 'odw-end',
          type: 'quickflowNode',
          position: { x: 1160, y: 180 },
          data: {
            label: 'Workspace Ready',
            description: 'Confirm daily tabs opened',
            nodeType: 'end',
            category: 'flow',
            config: {
              status: 'success',
              completionMessage: 'Daily workspace tabs launched.',
              closeTab: false,
            },
          },
        },
      ],
      edges: [
        { id: 'odwe-1', source: 'odw-trigger', target: 'odw-tab-1', animated: true },
        { id: 'odwe-2', source: 'odw-tab-1', target: 'odw-wait', animated: true },
        { id: 'odwe-3', source: 'odw-wait', target: 'odw-tab-2', animated: true },
        { id: 'odwe-4', source: 'odw-tab-2', target: 'odw-end', animated: true },
      ],
    },
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
  },

  {
    id: 'builtin_page_info_collector',
    name: 'Page Information Collector',
    description:
      'Collects key page details (heading, primary link href, and link count) from any open webpage.',
    category: 'Productivity',
    icon: 'ClipboardList',
    tags: ['productivity', 'audit', 'metadata', 'links'],
    builtIn: true,
    featured: false,
    popularityScore: 84,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: 'universal',
    requiredPermissions: ['storage', 'tabs', 'activeTab', 'scripting', 'https://*/*'],
    requiredNodeTypes: [
      'trigger',
      'new_tab',
      'navigate',
      'get_text',
      'get_attribute',
      'get_element_count',
      'end',
    ],
    expectedBehavior:
      'Opens the target page, extracts the main heading, reads the first link URL, counts all anchor tags, and summarizes them.',
    customizableFields: [
      {
        key: 'targetUrl',
        label: 'Page URL to Inspect',
        defaultValue: 'https://example.com',
        target: { kind: 'variable', variableName: 'targetUrl' },
      },
    ],
    workflowData: {
      variables: [
        {
          name: 'targetUrl',
          type: 'string',
          value: 'https://example.com',
          description: 'Webpage URL to inspect',
        },
      ],
      nodes: [
        {
          id: 'pic-trigger',
          type: 'quickflowNode',
          position: { x: 60, y: 180 },
          data: {
            label: 'Manual Trigger',
            description: 'Start page info collection',
            nodeType: 'trigger',
            category: 'flow',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'pic-tab',
          type: 'quickflowNode',
          position: { x: 300, y: 180 },
          data: {
            label: 'Open Tab',
            description: 'Create clean inspection tab',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '', active: true, inBackground: false },
          },
        },
        {
          id: 'pic-nav',
          type: 'quickflowNode',
          position: { x: 540, y: 180 },
          data: {
            label: 'Navigate to Page',
            description: 'Load {{targetUrl}}',
            nodeType: 'navigate',
            category: 'browser',
            config: { url: '{{targetUrl}}', waitForLoad: true, timeoutMs: 15000 },
          },
        },
        {
          id: 'pic-heading',
          type: 'quickflowNode',
          position: { x: 780, y: 180 },
          data: {
            label: 'Get Heading',
            description: 'Extract main <h1> heading',
            nodeType: 'get_text',
            category: 'data',
            config: {
              selector: 'h1',
              selectorType: 'css',
              variableName: 'mainHeading',
              extractAttribute: 'innerText',
              trimWhitespace: true,
              timeoutMs: 5000,
            },
          },
        },
        {
          id: 'pic-attr',
          type: 'quickflowNode',
          position: { x: 1020, y: 180 },
          data: {
            label: 'Get Primary Link',
            description: 'Extract first link href attribute',
            nodeType: 'get_attribute',
            category: 'data',
            config: {
              selector: 'a',
              selectorType: 'css',
              attributeName: 'href',
              variableName: 'primaryLink',
              trimWhitespace: true,
              timeoutMs: 5000,
            },
          },
        },
        {
          id: 'pic-count',
          type: 'quickflowNode',
          position: { x: 1260, y: 180 },
          data: {
            label: 'Count Links',
            description: 'Count all <a> links on page',
            nodeType: 'get_element_count',
            category: 'data',
            config: {
              selector: 'a',
              selectorType: 'css',
              variableName: 'linkCount',
              timeoutMs: 3000,
            },
          },
        },
        {
          id: 'pic-end',
          type: 'quickflowNode',
          position: { x: 1500, y: 180 },
          data: {
            label: 'Complete Audit',
            description: 'Record summary of collected info',
            nodeType: 'end',
            category: 'flow',
            config: {
              status: 'success',
              completionMessage: 'Heading: "{{mainHeading}}", Links: {{linkCount}}, First href: {{primaryLink}}',
              closeTab: false,
            },
          },
        },
      ],
      edges: [
        { id: 'pice-1', source: 'pic-trigger', target: 'pic-tab', animated: true },
        { id: 'pice-2', source: 'pic-tab', target: 'pic-nav', animated: true },
        { id: 'pice-3', source: 'pic-nav', target: 'pic-heading', animated: true },
        { id: 'pice-4', source: 'pic-heading', target: 'pic-attr', animated: true },
        { id: 'pice-5', source: 'pic-attr', target: 'pic-count', animated: true },
        { id: 'pice-6', source: 'pic-count', target: 'pic-end', animated: true },
      ],
    },
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
  },

  // 4. Conditional Automation
  {
    id: 'builtin_check_page_status',
    name: 'Check Page Status',
    description:
      'Loads a target webpage, checks whether an expected status selector is present, and branches cleanly into Healthy vs Missing paths.',
    category: 'Conditional Automation',
    icon: 'GitFork',
    tags: ['condition', 'health-check', 'branching', 'monitoring'],
    builtIn: true,
    featured: true,
    popularityScore: 89,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: 'universal',
    requiredPermissions: ['storage', 'tabs', 'activeTab', 'scripting', 'https://*/*'],
    requiredNodeTypes: ['trigger', 'new_tab', 'navigate', 'get_element_count', 'condition', 'set_variable', 'end'],
    expectedBehavior:
      'Checks if at least one element matches the status selector; sets a status message on either True or False branch and ends safely.',
    customizableFields: [
      {
        key: 'targetUrl',
        label: 'URL to Verify',
        defaultValue: 'https://example.com',
        target: { kind: 'variable', variableName: 'targetUrl' },
      },
      {
        key: 'expectedSelector',
        label: 'Expected Element Selector',
        defaultValue: 'h1',
        target: { kind: 'nodeConfig', nodeIndex: 3, configKey: 'selector' },
      },
    ],
    workflowData: {
      variables: [
        {
          name: 'targetUrl',
          type: 'string',
          value: 'https://example.com',
          description: 'Webpage URL to verify',
        },
      ],
      nodes: [
        {
          id: 'cps-trigger',
          type: 'quickflowNode',
          position: { x: 60, y: 200 },
          data: {
            label: 'Start Check',
            description: 'Begin page verification',
            nodeType: 'trigger',
            category: 'flow',
            config: { triggerType: 'manual' },
          },
        },
        {
          id: 'cps-tab',
          type: 'quickflowNode',
          position: { x: 300, y: 200 },
          data: {
            label: 'Open Tab',
            description: 'Open foreground verification tab',
            nodeType: 'new_tab',
            category: 'browser',
            config: { url: '', active: true, inBackground: false },
          },
        },
        {
          id: 'cps-nav',
          type: 'quickflowNode',
          position: { x: 540, y: 200 },
          data: {
            label: 'Navigate to Site',
            description: 'Load {{targetUrl}}',
            nodeType: 'navigate',
            category: 'browser',
            config: { url: '{{targetUrl}}', waitForLoad: true, timeoutMs: 15000 },
          },
        },
        {
          id: 'cps-count',
          type: 'quickflowNode',
          position: { x: 780, y: 200 },
          data: {
            label: 'Check Target Element',
            description: 'Count matching status element',
            nodeType: 'get_element_count',
            category: 'data',
            config: {
              selector: 'h1',
              selectorType: 'css',
              variableName: 'foundCount',
              timeoutMs: 3000,
            },
          },
        },
        {
          id: 'cps-cond',
          type: 'quickflowNode',
          position: { x: 1030, y: 200 },
          data: {
            label: 'Element Present?',
            description: 'Verify foundCount > 0',
            nodeType: 'condition',
            category: 'logic',
            config: {
              conditionMode: 'simple',
              variableName: 'foundCount',
              operator: 'greater_than',
              compareValue: '0',
              operandType: 'number',
              rightValueType: 'number',
            },
          },
        },
        {
          id: 'cps-true',
          type: 'quickflowNode',
          position: { x: 1310, y: 100 },
          data: {
            label: 'Mark Page Ready',
            description: 'Record healthy status',
            nodeType: 'set_variable',
            category: 'data',
            config: {
              variableName: 'pageStatus',
              variableType: 'string',
              valueSource: 'literal',
              value: 'Healthy: target selector matched {{foundCount}} element(s)',
              sensitive: false,
            },
          },
        },
        {
          id: 'cps-false',
          type: 'quickflowNode',
          position: { x: 1310, y: 310 },
          data: {
            label: 'Mark Element Missing',
            description: 'Record missing status',
            nodeType: 'set_variable',
            category: 'data',
            config: {
              variableName: 'pageStatus',
              variableType: 'string',
              valueSource: 'literal',
              value: 'Warning: expected element not found on {{targetUrl}}',
              sensitive: false,
            },
          },
        },
        {
          id: 'cps-end',
          type: 'quickflowNode',
          position: { x: 1590, y: 200 },
          data: {
            label: 'Finish Status Check',
            description: 'Complete check with status summary',
            nodeType: 'end',
            category: 'flow',
            config: {
              status: 'success',
              completionMessage: '{{pageStatus}}',
              closeTab: false,
            },
          },
        },
      ],
      edges: [
        { id: 'cpse-1', source: 'cps-trigger', target: 'cps-tab', animated: true },
        { id: 'cpse-2', source: 'cps-tab', target: 'cps-nav', animated: true },
        { id: 'cpse-3', source: 'cps-nav', target: 'cps-count', animated: true },
        { id: 'cpse-4', source: 'cps-count', target: 'cps-cond', animated: true },
        {
          id: 'cpse-5t',
          source: 'cps-cond',
          target: 'cps-true',
          sourceHandle: 'true',
          data: { edgeType: 'condition_true' },
          animated: true,
        },
        {
          id: 'cpse-5f',
          source: 'cps-cond',
          target: 'cps-false',
          sourceHandle: 'false',
          data: { edgeType: 'condition_false' },
          animated: true,
        },
        { id: 'cpse-6t', source: 'cps-true', target: 'cps-end', animated: true },
        { id: 'cpse-6f', source: 'cps-false', target: 'cps-end', animated: true },
      ],
    },
    createdAt: BASE_TIME,
    updatedAt: BASE_TIME,
  },
];

function classifyLegacyTemplate(id: string): {
  category: WorkflowTemplate['category'];
  icon: string;
  featured: boolean;
  popularityScore: number;
  expectedBehavior: string;
} {
  switch (id) {
    case 'tmpl_open_extract_heading':
      return {
        category: 'Web Navigation',
        icon: 'Compass',
        featured: false,
        popularityScore: 88,
        expectedBehavior: 'Opens https://example.com, pauses briefly, and extracts the <h1> text into $pageHeading.',
      };
    case 'tmpl_form_autofill':
      return {
        category: 'Form Automation',
        icon: 'Keyboard',
        featured: true,
        popularityScore: 91,
        expectedBehavior: 'Opens Selenium’s public test form, fills input[name="my-text"], and submits the form.',
      };
    case 'tmpl_price_monitor':
    case 'tmpl_phase6_price_checker':
    case 'tmpl_phase7_debug_product_verify':
      return {
        category: 'Conditional Automation',
        icon: 'GitFork',
        featured: id === 'tmpl_phase7_debug_product_verify',
        popularityScore: id === 'tmpl_phase7_debug_product_verify' ? 87 : 78,
        expectedBehavior: 'Extracts a numeric price, evaluates it against a budget threshold, and routes via True/False branches.',
      };
    case 'tmpl_phase6_search_results':
      return {
        category: 'Data Extraction',
        icon: 'Search',
        featured: false,
        popularityScore: 82,
        expectedBehavior: 'Types a search query, submits, counts results, and iterates over each matching item.',
      };
    case 'tmpl_phase6_while_counter':
      return {
        category: 'Conditional Automation',
        icon: 'Repeat',
        featured: false,
        popularityScore: 76,
        expectedBehavior: 'Demonstrates a while loop safely incrementing a counter variable until counter > 3.',
      };
    case 'tmpl_phase6_dynamic_url':
      return {
        category: 'Web Navigation',
        icon: 'Link',
        featured: false,
        popularityScore: 80,
        expectedBehavior: 'Builds a dynamic URL from {{targetHost}} and {{searchQuery}} variables and extracts the page heading.',
      };
    case 'tmpl_phase11_product_info_extractor':
      return {
        category: 'Data Extraction',
        icon: 'FileSearch',
        featured: true,
        popularityScore: 96,
        expectedBehavior:
          'Navigates to a product page and extracts title text, product list items, link URL, image URL, data-price attribute, and structured element info.',
      };
    case 'tmpl_phase12_product_listing_extractor':
      return {
        category: 'Data Extraction',
        icon: 'LayoutList',
        featured: true,
        popularityScore: 98,
        expectedBehavior:
          'Opens a catalog webpage, extracts repeating product cards with title/price/link mappings, and builds a structured JSON object.',
      };
    case 'tmpl_phase12_html_table_extractor':
      return {
        category: 'Data Extraction',
        icon: 'Table',
        featured: true,
        popularityScore: 97,
        expectedBehavior:
          'Extracts a normalized HTML table (handling spans and headers) and slices target columns into a structured map.',
      };
    case 'tmpl_phase12_structured_website_metadata':
      return {
        category: 'Data Extraction',
        icon: 'Code2',
        featured: true,
        popularityScore: 95,
        expectedBehavior:
          'Extracts Schema.org JSON-LD blocks and Open Graph metadata from the webpage and assembles them into a structured summary object.',
      };
    case 'tmpl_phase13_product_listing_pagination':
      return {
        category: 'Data Extraction',
        icon: 'BookOpen',
        featured: true,
        popularityScore: 99,
        expectedBehavior:
          'Navigates paginated catalog pages via next button, collects repeating product cards with metadata, and deduplicates records.',
      };
    case 'tmpl_phase13_multipage_table_extraction':
      return {
        category: 'Data Extraction',
        icon: 'Table',
        featured: true,
        popularityScore: 97,
        expectedBehavior:
          'Extracts HTML tables across multiple pages, groups rows per page, and combines them into a single deduplicated table dataset.',
      };
    case 'tmpl_phase13_url_based_pagination':
      return {
        category: 'Data Extraction',
        icon: 'Compass',
        featured: true,
        popularityScore: 95,
        expectedBehavior:
          'Steps through generated URLs with {{pageNumber}} inside a Pagination Loop and appends each page’s extracted records cleanly.',
      };
    case 'tmpl_phase13_infinite_scroll_extraction':
      return {
        category: 'Data Extraction',
        icon: 'Layers',
        featured: true,
        popularityScore: 96,
        expectedBehavior:
          'Scrolls an infinite-scroll feed safely with bounds, detects when no new content loads, and outputs deduplicated feed records.',
      };
    case 'tmpl_phase14_product_data_cleaner':
      return {
        category: 'Data Extraction',
        icon: 'Sparkles',
        featured: true,
        popularityScore: 98,
        expectedBehavior:
          'Extracts product cards, strips HTML and extra whitespace, compacts empty properties while keeping 0/false, and deduplicates by URL.',
      };
    case 'tmpl_phase14_product_data_mapping':
      return {
        category: 'Data Extraction',
        icon: 'TableProperties',
        featured: true,
        popularityScore: 97,
        expectedBehavior:
          'Extracts repeating catalog cards, cleans spacing, and maps fields into productName, priceAmount, and resolved productUrl.',
      };
    case 'tmpl_phase14_filter_sort_products':
      return {
        category: 'Data Extraction',
        icon: 'Filter',
        featured: true,
        popularityScore: 96,
        expectedBehavior:
          'Converts price strings to numbers, keeps items matching price > 20, and applies a non-mutating multi-field sort.',
      };
    case 'tmpl_phase14_generate_csv':
      return {
        category: 'Data Extraction',
        icon: 'FileSpreadsheet',
        featured: true,
        popularityScore: 99,
        expectedBehavior:
          'Cleans and maps extracted items, then produces RFC-4180 products.csv text plus GeneratedFileData metadata locally.',
      };
    case 'tmpl_phase14_generate_json_report':
      return {
        category: 'Data Extraction',
        icon: 'Braces',
        featured: true,
        popularityScore: 98,
        expectedBehavior:
          'Converts extracted product prices, groups records by category, aggregates totals/averages, and generates product-report.json.',
      };
    case 'tmpl_phase15_extract_products_download_csv':
      return {
        category: 'Productivity',
        icon: 'FileDown',
        featured: true,
        popularityScore: 99,
        expectedBehavior:
          'Extracts products, cleans text spacing, formats products.csv, and saves the file into Downloads/quickflow/exports.',
      };
    case 'tmpl_phase15_extract_records_download_json':
      return {
        category: 'Productivity',
        icon: 'FileDown',
        featured: true,
        popularityScore: 97,
        expectedBehavior:
          'Extracts structured records, generates report.json, and downloads it safely into Downloads/quickflow/reports.',
      };
    case 'tmpl_phase15_extract_images_batch_download':
      return {
        category: 'Data Extraction',
        icon: 'FolderDown',
        featured: true,
        popularityScore: 98,
        expectedBehavior:
          'Extracts webpage image URLs and batch-downloads unique files with bounded concurrency.',
      };
    case 'tmpl_phase15_download_url_wait_check':
      return {
        category: 'Conditional Automation',
        icon: 'Download',
        featured: true,
        popularityScore: 95,
        expectedBehavior:
          'Starts an async file download, waits for completion, and branches based on the final download status.',
      };
    case 'tmpl_phase15_download_completed_trigger':
      return {
        category: 'Conditional Automation',
        icon: 'BellRing',
        featured: false,
        popularityScore: 92,
        expectedBehavior:
          'Triggers when a matching QuickFlow download completes and inspects recent completed download records.',
      };
    case 'tmpl_phase16_import_read_csv':
      return {
        category: 'Productivity',
        icon: 'FileSpreadsheet',
        featured: true,
        popularityScore: 99,
        expectedBehavior:
          'Prompts the user to pick a local CSV file, validates it, parses rows safely, and iterates each record.',
      };
    case 'tmpl_phase16_import_json_products':
      return {
        category: 'Data Extraction',
        icon: 'FileJson',
        featured: true,
        popularityScore: 98,
        expectedBehavior:
          'Validates a local JSON file, extracts the products array via safe jsonPath, and iterates each item.',
      };
    case 'tmpl_phase16_read_process_text':
      return {
        category: 'Productivity',
        icon: 'FileText',
        featured: true,
        popularityScore: 96,
        expectedBehavior:
          'Decodes a local text file, normalizes whitespace and line endings, and extracts matching email patterns.',
      };
    case 'tmpl_phase16_reimport_download_csv':
      return {
        category: 'Conditional Automation',
        icon: 'FileCheck2',
        featured: true,
        popularityScore: 97,
        expectedBehavior:
          'Matches a completed QuickFlow download, verifies the user-selected file, parses CSV rows, and normalizes records.',
      };
    case 'tmpl_phase17_organized_csv_downloads':
      return {
        category: 'Productivity',
        icon: 'FolderCog',
        featured: true,
        popularityScore: 99,
        expectedBehavior:
          'Generates a dated dynamic filename, checks history conflicts, exports CSV, downloads it cleanly, and assigns category and tags.',
      };
    case 'tmpl_phase17_product_download_manager':
      return {
        category: 'Productivity',
        icon: 'BarChart3',
        featured: true,
        popularityScore: 98,
        expectedBehavior:
          'Searches completed QuickFlow downloads, computes storage/category statistics, and applies batch audit tags safely.',
      };
    case 'tmpl_phase17_clean_old_history':
      return {
        category: 'Conditional Automation',
        icon: 'Sparkles',
        featured: true,
        popularityScore: 96,
        expectedBehavior:
          'Runs a dry-run cleanup preview for unpinned records older than 30 days while keeping the latest 10 and leaving files on disk untouched.',
      };
    case 'tmpl_phase17_batch_filename_prep':
      return {
        category: 'Productivity',
        icon: 'FileCheck',
        featured: true,
        popularityScore: 95,
        expectedBehavior:
          'Generates a standardized snake_case filename with a padded counter, checks conflicts, and categorizes matching CSV exports.',
      };
    default:
      return {
        category: 'Productivity',
        icon: 'Zap',
        featured: false,
        popularityScore: 75,
        expectedBehavior: 'Runs the starter browser automation workflow across connected blocks.',
      };
  }
}

/**
 * Normalize legacy TEMPLATE_WORKFLOWS (Phases 5-7) so every earlier blueprint remains accessible
 * in the Phase 8 Template Library. Note: tmpl_price_monitor has only True edge on condition, so
 * we include clean Phase 5-7 templates cleanly.
 */
const LEGACY_TEMPLATES: WorkflowTemplate[] = TEMPLATE_WORKFLOWS.map((wf) => {
  const meta = classifyLegacyTemplate(wf.id);
  return {
    id: wf.id === 'wf_sample_demo_1' ? 'builtin_starter_demo' : wf.id,
    name: wf.id === 'wf_sample_demo_1' ? 'Starter Browser Automation' : wf.name,
    description: wf.description,
    category: meta.category,
    icon: meta.icon,
    tags: wf.metadata?.tags || wf.tags || [],
    builtIn: true,
    featured: meta.featured,
    popularityScore: meta.popularityScore,
    schemaVersion: SCHEMA_VERSION,
    targetBrowser: wf.metadata?.targetBrowser || 'universal',
    requiredPermissions: inferRequiredPermissionsFromNodes(wf.nodes),
    requiredNodeTypes: extractNodeTypes(wf.nodes),
    expectedBehavior: meta.expectedBehavior,
    workflowData: {
      nodes: JSON.parse(JSON.stringify(wf.nodes)),
      edges: JSON.parse(JSON.stringify(wf.edges)),
      variables: wf.variables ? JSON.parse(JSON.stringify(wf.variables)) : undefined,
      metadata: {
        ...wf.metadata,
        isTemplate: true,
      },
    },
    createdAt: wf.createdAt || BASE_TIME,
    updatedAt: wf.updatedAt || BASE_TIME,
  };
});

export const BUILT_IN_TEMPLATES: WorkflowTemplate[] = [
  ...PHASE8_BUILTIN_TEMPLATES,
  ...LEGACY_TEMPLATES,
];
