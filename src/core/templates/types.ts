import {
  BrowserTarget,
  NodeType,
  VariableDefinition,
  WorkflowEdge,
  WorkflowMetadata,
  WorkflowNode,
} from '../workflow/schema';

export type TemplateCategory =
  | 'Web Navigation'
  | 'Data Extraction'
  | 'Form Automation'
  | 'Productivity'
  | 'Conditional Automation';

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  'Web Navigation',
  'Data Extraction',
  'Form Automation',
  'Productivity',
  'Conditional Automation',
];

export interface TemplateCustomizableField {
  key: string;
  label: string;
  description?: string;
  defaultValue: string;
  placeholder?: string;
  target:
    | { kind: 'variable'; variableName: string }
    | { kind: 'nodeConfig'; nodeIndex: number; configKey: string };
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: TemplateCategory;
  icon: string;
  tags: string[];
  builtIn: boolean;
  featured?: boolean;
  popularityScore: number;
  schemaVersion: string;
  targetBrowser: BrowserTarget;
  requiredPermissions: string[];
  requiredNodeTypes: NodeType[];
  expectedBehavior?: string;
  customizableFields?: TemplateCustomizableField[];
  workflowData: {
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
    variables?: VariableDefinition[];
    metadata?: Partial<WorkflowMetadata>;
  };
  createdAt: number;
  updatedAt: number;
}

export interface TemplateUserPrefs {
  favoriteTemplateIds: string[];
  recentTemplateIds: string[];
}
