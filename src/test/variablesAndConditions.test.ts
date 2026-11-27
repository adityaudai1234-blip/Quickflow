import { describe, it, expect } from 'vitest';
import {
  VariableManager,
  isValidVariableName,
  coerceVariableValue,
  formatVariableForLog,
  evaluateSafeExpression,
  validateExpressionSyntax,
  resolveDynamicValue,
  resolveDynamicString,
  validateTemplateSyntax,
  evaluateConditionConfig,
  isUnaryConditionOperator,
} from '../core/execution/variables';
import { ConditionOperator } from '../core/workflow/schema';

describe('Phase 6 VariableManager & Type System', () => {
  it('validates variable identifiers and blocks reserved prototype keys', () => {
    expect(isValidVariableName('userName')).toBe(true);
    expect(isValidVariableName('_private_1')).toBe(true);
    expect(isValidVariableName('item_2_price')).toBe(true);

    expect(isValidVariableName('')).toBe(false);
    expect(isValidVariableName('1invalid')).toBe(false);
    expect(isValidVariableName('bad-name')).toBe(false);
    expect(isValidVariableName('__proto__')).toBe(false);
    expect(isValidVariableName('constructor')).toBe(false);
    expect(isValidVariableName('prototype')).toBe(false);
  });

  it('supports CRUD operations and strict type coercion', () => {
    const vm = new VariableManager([
      { name: 'initCount', type: 'number', value: '42' },
      { name: 'apiSecret', type: 'string', value: 'sk_live_secret_123', sensitive: true },
    ]);

    expect(vm.getVariable('initCount')).toBe(42);
    expect(vm.hasVariable('apiSecret')).toBe(true);

    vm.createVariable('tags', '["chrome","firefox"]', { type: 'array' });
    expect(vm.getVariable('tags')).toEqual(['chrome', 'firefox']);

    vm.setVariable('profile', '{"name":"Ada","active":true}', { type: 'object' });
    expect(vm.getVariable('profile')).toEqual({ name: 'Ada', active: true });

    vm.updateVariable('initCount', '100', { type: 'number' });
    expect(vm.getVariable('initCount')).toBe(100);

    expect(coerceVariableValue('yes', 'boolean')).toBe(true);
    expect(coerceVariableValue('false', 'boolean')).toBe(false);
    expect(coerceVariableValue('anything', 'null')).toBeNull();

    expect(() => coerceVariableValue('not-a-number', 'number')).toThrowError(/Cannot convert/);
    expect(() => coerceVariableValue('{bad json', 'object')).toThrowError(/Invalid JSON object/);
    expect(() => vm.createVariable('initCount', 1)).toThrowError(/already exists/);
    expect(() => vm.updateVariable('unknownVar', 1)).toThrowError(/does not exist/);

    // Sensitive masking
    const maskedRecord = vm.toRecord(false);
    expect(maskedRecord.apiSecret).toBe('••••••••');
    expect(formatVariableForLog('sk_live_secret_123', true)).toBe('••••••••');
  });

  it('resolves nested dot/bracket paths and dynamic index lookups safely', () => {
    const vm = new VariableManager();
    vm.setVariable('user', { email: 'ada@example.com', roles: ['admin', 'editor'] }, { type: 'object' });
    vm.setVariable(
      'products',
      [
        { name: 'Keyboard', price: 79 },
        { name: 'Mouse', price: 29 },
      ],
      { type: 'array' }
    );
    vm.setVariable('idx', 1, { type: 'number' });

    expect(vm.resolvePath('user.email')).toMatchObject({ found: true, value: 'ada@example.com' });
    expect(vm.resolvePath('user.roles[0]')).toMatchObject({ found: true, value: 'admin' });
    expect(vm.resolvePath('products[1].name')).toMatchObject({ found: true, value: 'Mouse' });
    expect(vm.resolvePath('products[idx].price')).toMatchObject({ found: true, value: 29 });
    expect(vm.resolvePath('products.length')).toMatchObject({ found: true, value: 2 });
    expect(vm.resolvePath('products[99].name')).toMatchObject({ found: false });

    expect(() => vm.resolvePath('user.__proto__')).toThrowError(/Disallowed/);
    expect(() => vm.resolvePath('user["constructor"]')).toThrowError(/Disallowed/);
  });
});

describe('Phase 6 SafeExpressionEvaluator (Sandboxed)', () => {
  it('evaluates arithmetic, comparisons, logical operators, and parentheses cleanly', () => {
    const vm = new VariableManager();
    vm.setVariable('counter', 3, { type: 'number' });
    vm.setVariable('price', 19.5, { type: 'number' });
    vm.setVariable('qty', 2, { type: 'number' });
    vm.setVariable('inStock', true, { type: 'boolean' });
    vm.setVariable('label', 'Item', { type: 'string' });

    expect(evaluateSafeExpression('counter + 1', vm)).toBe(4);
    expect(evaluateSafeExpression('{{counter}} * 2 + 5', vm)).toBe(11);
    expect(evaluateSafeExpression('(price * qty) <= 40 && inStock', vm)).toBe(true);
    expect(evaluateSafeExpression('!inStock || counter === 3', vm)).toBe(true);
    expect(evaluateSafeExpression('label + " #" + counter', vm)).toBe('Item #3');
    expect(evaluateSafeExpression('-counter + 10', vm)).toBe(7);
    expect(evaluateSafeExpression('10 % 3', vm)).toBe(1);
  });

  it('rejects division by zero, missing variables, and arbitrary JS injection attempts', () => {
    const vm = new VariableManager();
    vm.setVariable('a', 10, { type: 'number' });

    expect(() => evaluateSafeExpression('a / 0', vm)).toThrowError(/Division or modulo by zero/);
    expect(() => evaluateSafeExpression('missingVar + 1', vm)).toThrowError(/not defined/);
    expect(() => evaluateSafeExpression('alert("xss")', vm)).toThrowError();
    expect(() => evaluateSafeExpression('process.exit();', vm)).toThrowError(/Unexpected character/);
    expect(validateExpressionSyntax('(a + 1').valid).toBe(false);
    expect(validateExpressionSyntax('a + 1').valid).toBe(true);
  });
});

describe('Phase 6 DynamicValueResolver', () => {
  it('substitutes single and combined variable references and preserves native types optionally', () => {
    const vm = new VariableManager();
    vm.setVariable('searchQuery', 'quickflow', { type: 'string' });
    vm.setVariable('page', 2, { type: 'number' });
    vm.setVariable('items', ['alpha', 'beta'], { type: 'array' });
    vm.setVariable('user', { name: 'Grace' }, { type: 'object' });

    expect(resolveDynamicString('https://example.com/search?q={{searchQuery}}&page={{page}}', vm)).toBe(
      'https://example.com/search?q=quickflow&page=2'
    );
    expect(resolveDynamicString('Hello {{user.name}}, first is {{items[0]}}!', vm)).toBe(
      'Hello Grace, first is alpha!'
    );

    expect(resolveDynamicValue('{{page}}', vm, { preserveSingleReferenceType: true })).toBe(2);
    expect(resolveDynamicValue('{{items}}', vm, { preserveSingleReferenceType: true })).toEqual([
      'alpha',
      'beta',
    ]);
  });

  it('errors cleanly on missing variables and invalid brace syntax', () => {
    const vm = new VariableManager();
    expect(() => resolveDynamicString('Hello {{notSet}}', vm)).toThrowError(/not defined/);

    expect(validateTemplateSyntax('https://example.com/{{q').valid).toBe(false);
    expect(validateTemplateSyntax('https://example.com/{{}}').valid).toBe(false);
    expect(validateTemplateSyntax('bad }} brace').valid).toBe(false);
    expect(validateTemplateSyntax('{{a}} and {{b.c}}').references).toEqual(['a', 'b.c']);
  });
});

describe('Phase 6 ConditionEvaluator', () => {
  it('evaluates all 22 supported operators across types', () => {
    const vm = new VariableManager();
    vm.setVariable('str', 'QuickFlow Extension', { type: 'string' });
    vm.setVariable('num', 42, { type: 'number' });
    vm.setVariable('flagTrue', true, { type: 'boolean' });
    vm.setVariable('flagFalse', false, { type: 'boolean' });
    vm.setVariable('emptyArr', [], { type: 'array' });
    vm.setVariable('items', ['chrome', 'firefox', 'edge'], { type: 'array' });

    const cases: Array<{
      variableName: string;
      operator: ConditionOperator;
      compareValue: string;
      expected: boolean;
    }> = [
      { variableName: 'num', operator: 'equals', compareValue: '42', expected: true },
      { variableName: 'num', operator: 'not_equals', compareValue: '99', expected: true },
      { variableName: 'num', operator: 'greater_than', compareValue: '10', expected: true },
      { variableName: 'num', operator: 'less_than', compareValue: '100', expected: true },
      { variableName: 'num', operator: 'greater_than_or_equal', compareValue: '42', expected: true },
      { variableName: 'num', operator: 'less_than_or_equal', compareValue: '42', expected: true },
      { variableName: 'str', operator: 'contains', compareValue: 'Flow', expected: true },
      { variableName: 'str', operator: 'not_contains', compareValue: 'Missing', expected: true },
      { variableName: 'str', operator: 'starts_with', compareValue: 'Quick', expected: true },
      { variableName: 'str', operator: 'ends_with', compareValue: 'Extension', expected: true },
      { variableName: 'str', operator: 'matches_regex', compareValue: '^Quick.*sion$', expected: true },
      { variableName: 'flagTrue', operator: 'is_true', compareValue: '', expected: true },
      { variableName: 'flagFalse', operator: 'is_false', compareValue: '', expected: true },
      { variableName: 'str', operator: 'exists', compareValue: '', expected: true },
      { variableName: 'neverSet', operator: 'not_exists', compareValue: '', expected: true },
      { variableName: 'emptyArr', operator: 'is_empty', compareValue: '', expected: true },
      { variableName: 'items', operator: 'is_not_empty', compareValue: '', expected: true },
      { variableName: 'items', operator: 'contains_item', compareValue: 'firefox', expected: true },
      { variableName: 'items', operator: 'not_contains_item', compareValue: 'safari', expected: true },
      { variableName: 'items', operator: 'length_equals', compareValue: '3', expected: true },
      { variableName: 'items', operator: 'length_greater_than', compareValue: '2', expected: true },
      { variableName: 'items', operator: 'length_less_than', compareValue: '5', expected: true },
    ];

    for (const c of cases) {
      const res = evaluateConditionConfig(
        {
          conditionMode: 'simple',
          variableName: c.variableName,
          operator: c.operator,
          compareValue: c.compareValue,
        },
        vm
      );
      expect(res.result).toBe(c.expected);
    }

    expect(isUnaryConditionOperator('exists')).toBe(true);
    expect(isUnaryConditionOperator('equals')).toBe(false);
  });

  it('evaluates multi-rule AND/OR groups and expression mode', () => {
    const vm = new VariableManager();
    vm.setVariable('price', 35, { type: 'number' });
    vm.setVariable('inStock', true, { type: 'boolean' });
    vm.setVariable('coupon', 'SAVE20', { type: 'string' });

    const andPass = evaluateConditionConfig(
      {
        conditionMode: 'group',
        logicOperator: 'AND',
        conditions: [
          { id: 'r1', leftOperand: 'price', operator: 'less_than', rightOperand: '50' },
          { id: 'r2', leftOperand: 'inStock', operator: 'is_true' },
        ],
      },
      vm
    );
    expect(andPass.result).toBe(true);

    const orPass = evaluateConditionConfig(
      {
        conditionMode: 'group',
        logicOperator: 'OR',
        conditions: [
          { id: 'r1', leftOperand: 'price', operator: 'greater_than', rightOperand: '100' },
          { id: 'r2', leftOperand: 'coupon', operator: 'starts_with', rightOperand: 'SAVE' },
        ],
      },
      vm
    );
    expect(orPass.result).toBe(true);

    const groupedPass = evaluateConditionConfig(
      {
        conditionMode: 'group',
        groupLogicOperator: 'OR',
        groups: [
          {
            id: 'g1',
            logicOperator: 'AND',
            rules: [
              { id: 'g1r1', leftOperand: 'price', operator: 'greater_than', rightOperand: '99' },
            ],
          },
          {
            id: 'g2',
            logicOperator: 'AND',
            rules: [
              { id: 'g2r1', leftOperand: 'price', operator: 'less_than', rightOperand: '40' },
              { id: 'g2r2', leftOperand: 'inStock', operator: 'is_true' },
            ],
          },
        ],
      },
      vm
    );
    expect(groupedPass.result).toBe(true);

    const exprPass = evaluateConditionConfig(
      {
        conditionMode: 'expression',
        expression: 'price < 50 && inStock == true',
      },
      vm
    );
    expect(exprPass.result).toBe(true);
  });
});
