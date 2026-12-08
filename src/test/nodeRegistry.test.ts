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
    'set_variable',
    'condition',
    'loop',
    'break',
    'continue',
    'end',
  ];

  it('contains all 22 node types registered through Phase 11', () => {
    const registeredTypes = Object.keys(NODE_REGISTRY);
    expect(registeredTypes).toHaveLength(22);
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
  });

  it('has functional summary formatters for all 22 node types', () => {
    getAllNodeDefinitions().forEach((def) => {
      expect(typeof def.summaryFormatter).toBe('function');
      const summary = def.summaryFormatter(def.defaultConfig);
      expect(typeof summary).toBe('string');
      expect(summary.length).toBeGreaterThan(0);
    });
  });

  it('organizes nodes into workflow categories including data_extraction', () => {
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

    expect(getNodeDefinition('condition').category).toBe('logic');
    expect(getNodeDefinition('loop').category).toBe('logic');
    expect(getNodeDefinition('break').category).toBe('logic');
    expect(getNodeDefinition('continue').category).toBe('logic');
  });
});
