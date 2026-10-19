import { describe, it, expect } from 'vitest';
import { validateWorkflow } from '../core/workflow/validation';
import { SAMPLE_WORKFLOW } from '../core/workflow/sampleWorkflow';
import { Workflow } from '../core/workflow/schema';

describe('Workflow Validation', () => {
  it('validates the sample starter workflow as valid', () => {
    const result = validateWorkflow(SAMPLE_WORKFLOW);
    expect(result.isValid).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('fails if workflow name is missing or blank', () => {
    const invalidWf: Partial<Workflow> = {
      ...SAMPLE_WORKFLOW,
      name: '   ',
    };
    const result = validateWorkflow(invalidWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.code === 'MISSING_WORKFLOW_NAME')).toBe(true);
  });

  it('fails if duplicate node IDs exist', () => {
    const duplicateWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      nodes: [
        SAMPLE_WORKFLOW.nodes[0],
        { ...SAMPLE_WORKFLOW.nodes[1], id: SAMPLE_WORKFLOW.nodes[0].id },
      ],
      edges: [],
    };
    const result = validateWorkflow(duplicateWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.code === 'DUPLICATE_NODE_ID')).toBe(true);
  });

  it('fails if edge references a non-existent node', () => {
    const brokenEdgeWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      edges: [
        {
          id: 'edge_broken',
          source: 'node-trigger-1',
          target: 'non-existent-target-id',
        },
      ],
    };
    const result = validateWorkflow(brokenEdgeWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.code === 'INVALID_EDGE_TARGET')).toBe(true);
  });

  it('fails if node has an unsupported type', () => {
    const invalidTypeWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      nodes: [
        {
          id: 'node-unknown',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: {
            label: 'Mystery',
            description: '',
            nodeType: 'unsupported_type_xyz' as any,
            category: 'actions',
            config: {},
          },
        },
      ],
      edges: [],
    };
    const result = validateWorkflow(invalidTypeWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.code === 'UNSUPPORTED_NODE_TYPE')).toBe(true);
  });

  it('warns if there is no trigger node', () => {
    const noTriggerWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      nodes: SAMPLE_WORKFLOW.nodes.filter((n) => n.data.nodeType !== 'trigger'),
      edges: [],
    };
    const result = validateWorkflow(noTriggerWf);
    expect(result.warnings.some((w) => w.code === 'NO_TRIGGER_NODE')).toBe(true);
  });
});
