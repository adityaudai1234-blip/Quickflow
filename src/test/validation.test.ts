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

  it('detects and rejects self-connections', () => {
    const selfEdgeWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      edges: [
        ...SAMPLE_WORKFLOW.edges,
        {
          id: 'edge_self',
          source: 'node-trigger-1',
          target: 'node-trigger-1',
        },
      ],
    };
    const result = validateWorkflow(selfEdgeWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.code === 'SELF_CONNECTION')).toBe(true);
  });

  it('detects duplicate edges between identical node handles', () => {
    const duplicateEdgeWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      edges: [
        SAMPLE_WORKFLOW.edges[0],
        { ...SAMPLE_WORKFLOW.edges[0], id: 'edge-duplicate-id' },
      ],
    };
    const result = validateWorkflow(duplicateEdgeWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.some((e) => e.code === 'DUPLICATE_EDGE')).toBe(true);
  });

  it('fails when required fields are missing on action nodes', () => {
    const missingFieldsWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      nodes: [
        {
          id: 'node-click-empty',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: {
            label: 'Click',
            description: '',
            nodeType: 'click_element',
            category: 'browser',
            config: { selector: '' },
          },
        },
        {
          id: 'node-nav-empty',
          type: 'quickflowNode',
          position: { x: 200, y: 0 },
          data: {
            label: 'Navigate',
            description: '',
            nodeType: 'navigate',
            category: 'browser',
            config: { url: '' },
          },
        },
      ],
      edges: [],
    };
    const result = validateWorkflow(missingFieldsWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.filter((e) => e.code === 'MISSING_REQUIRED_FIELD')).toHaveLength(2);
  });

  it('detects out-of-range numeric values (negative delay or repeat count 0)', () => {
    const outOfRangeWf: Workflow = {
      ...SAMPLE_WORKFLOW,
      nodes: [
        {
          id: 'node-wait-negative',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: {
            label: 'Wait',
            description: '',
            nodeType: 'wait',
            category: 'flow',
            config: { duration: -500, durationMs: -500, unit: 'ms' },
          },
        },
        {
          id: 'node-loop-zero',
          type: 'quickflowNode',
          position: { x: 200, y: 0 },
          data: {
            label: 'Loop',
            description: '',
            nodeType: 'loop',
            category: 'logic',
            config: { loopType: 'count', count: 0, maxIterations: 10 },
          },
        },
      ],
      edges: [],
    };
    const result = validateWorkflow(outOfRangeWf);
    expect(result.isValid).toBe(false);
    expect(result.errors.filter((e) => e.code === 'OUT_OF_RANGE_VALUE')).toHaveLength(2);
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

  it('warns when a condition node has no outgoing true or false branches', () => {
    const conditionWf: Workflow = {
      id: 'wf-cond',
      name: 'Condition Workflow',
      description: '',
      schemaVersion: '1.0.0',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      metadata: { schemaVersion: '1.0.0', targetBrowser: 'universal' },
      nodes: [
        {
          id: 'cond-1',
          type: 'quickflowNode',
          position: { x: 0, y: 0 },
          data: {
            label: 'Condition',
            description: '',
            nodeType: 'condition',
            category: 'logic',
            config: { variableName: 'flag', operator: 'exists' },
          },
        },
      ],
      edges: [],
    };
    const result = validateWorkflow(conditionWf);
    expect(result.warnings.some((w) => w.code === 'UNCONNECTED_CONDITION_BRANCH')).toBe(true);
  });
});
