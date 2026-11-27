import React from 'react';
import { Plus, Trash2, GitBranch } from 'lucide-react';
import {
  ConditionConfig,
  ConditionOperator,
  ConditionRule,
  Workflow,
} from '../../core/workflow/schema';
import { isUnaryConditionOperator } from '../../core/execution/variables/ConditionEvaluator';
import { VariablePickerInput } from './VariablePickerInput';

const OPERATOR_GROUPS: Array<{
  label: string;
  items: Array<{ value: ConditionOperator; label: string }>;
}> = [
  {
    label: 'Existence & Empty',
    items: [
      { value: 'exists', label: 'Exists' },
      { value: 'not_exists', label: 'Does not exist' },
      { value: 'is_empty', label: 'Is empty' },
      { value: 'is_not_empty', label: 'Is not empty' },
    ],
  },
  {
    label: 'Equality & Numeric',
    items: [
      { value: 'equals', label: 'Equals (==)' },
      { value: 'not_equals', label: 'Not equals (!=)' },
      { value: 'greater_than', label: 'Greater than (>)' },
      { value: 'less_than', label: 'Less than (<)' },
      { value: 'greater_than_or_equal', label: 'Greater or equal (>=)' },
      { value: 'less_than_or_equal', label: 'Less or equal (<=)' },
    ],
  },
  {
    label: 'Text & Pattern',
    items: [
      { value: 'contains', label: 'Contains substring' },
      { value: 'not_contains', label: 'Does not contain' },
      { value: 'starts_with', label: 'Starts with' },
      { value: 'ends_with', label: 'Ends with' },
      { value: 'matches_regex', label: 'Matches regex' },
    ],
  },
  {
    label: 'Boolean',
    items: [
      { value: 'is_true', label: 'Is true' },
      { value: 'is_false', label: 'Is false' },
    ],
  },
  {
    label: 'Array & Length',
    items: [
      { value: 'contains_item', label: 'Array contains item' },
      { value: 'not_contains_item', label: 'Array excludes item' },
      { value: 'length_equals', label: 'Length equals' },
      { value: 'length_greater_than', label: 'Length greater than' },
      { value: 'length_less_than', label: 'Length less than' },
    ],
  },
];

interface ConditionBuilderProps {
  config: Partial<ConditionConfig>;
  workflow: Workflow;
  onChange: (patch: Record<string, unknown>) => void;
}

export const ConditionBuilder: React.FC<ConditionBuilderProps> = ({
  config,
  workflow,
  onChange,
}) => {
  const mode =
    config.conditionMode ||
    (config.conditions && config.conditions.length > 0 ? 'group' : 'simple');

  const rules: ConditionRule[] =
    config.conditions && config.conditions.length > 0
      ? config.conditions
      : [
          {
            id: 'rule_1',
            leftOperand: config.variableName || '',
            operator: config.operator || 'equals',
            rightOperand: config.compareValue || '',
          },
        ];

  const handleModeChange = (nextMode: 'simple' | 'group' | 'expression') => {
    if (nextMode === 'group' && (!config.conditions || config.conditions.length === 0)) {
      onChange({
        conditionMode: nextMode,
        logicOperator: config.logicOperator || 'AND',
        conditions: rules,
      });
    } else {
      onChange({ conditionMode: nextMode });
    }
  };

  const updateRule = (idx: number, patch: Partial<ConditionRule>) => {
    const nextRules = rules.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onChange({ conditions: nextRules });
  };

  const addRule = () => {
    const nextRule: ConditionRule = {
      id: `rule_${Date.now().toString(36)}`,
      leftOperand: '',
      operator: 'equals',
      rightOperand: '',
    };
    onChange({ conditions: [...rules, nextRule] });
  };

  const removeRule = (idx: number) => {
    if (rules.length <= 1) return;
    onChange({ conditions: rules.filter((_, i) => i !== idx) });
  };

  const simpleOp = (config.operator as ConditionOperator) || 'equals';

  return (
    <div className="space-y-3 text-xs">
      {/* Mode Switcher */}
      <div>
        <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
          Evaluation Mode
        </label>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          {([
            { id: 'simple', label: 'Simple' },
            { id: 'group', label: 'Multi-Rule' },
            { id: 'expression', label: 'Expression' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleModeChange(tab.id)}
              className={`py-1 rounded-md text-[11px] font-medium transition ${
                mode === tab.id
                  ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Simple Single-Rule Mode */}
      {mode === 'simple' && (
        <div className="space-y-3">
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Left Operand / Variable <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={config.variableName || ''}
              onChange={(val) => onChange({ variableName: val })}
              workflow={workflow}
              wrapWithBraces={false}
              placeholder="price or {{user.age}}"
              className="font-mono"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Operator
            </label>
            <select
              value={simpleOp}
              onChange={(e) => onChange({ operator: e.target.value })}
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
            >
              {OPERATOR_GROUPS.map((grp) => (
                <optgroup key={grp.label} label={grp.label}>
                  {grp.items.map((op) => (
                    <option key={op.value} value={op.value}>
                      {op.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {!isUnaryConditionOperator(simpleOp) && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Right Operand (Compare Target)
              </label>
              <VariablePickerInput
                value={config.compareValue || ''}
                onChange={(val) => onChange({ compareValue: val })}
                workflow={workflow}
                wrapWithBraces={true}
                placeholder="100 or {{targetPrice}}"
              />
            </div>
          )}
        </div>
      )}

      {/* Multi-Rule AND/OR Builder */}
      {mode === 'group' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
              Combine rules with
            </span>
            <div className="flex items-center rounded-md border border-slate-200 dark:border-slate-700 overflow-hidden">
              {(['AND', 'OR'] as const).map((logic) => (
                <button
                  key={logic}
                  type="button"
                  onClick={() => onChange({ logicOperator: logic })}
                  className={`px-2.5 py-0.5 text-[10px] font-bold transition ${
                    (config.logicOperator || 'AND') === logic
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-slate-950 text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {logic}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            {rules.map((rule, idx) => (
              <div
                key={rule.id || idx}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Rule {idx + 1}
                  </span>
                  {rules.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRule(idx)}
                      className="p-0.5 text-slate-400 hover:text-rose-600 transition"
                      title="Remove rule"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <VariablePickerInput
                  value={rule.leftOperand || ''}
                  onChange={(val) => updateRule(idx, { leftOperand: val })}
                  workflow={workflow}
                  wrapWithBraces={false}
                  placeholder="variable or path"
                  className="font-mono"
                />

                <select
                  value={rule.operator}
                  onChange={(e) =>
                    updateRule(idx, { operator: e.target.value as ConditionOperator })
                  }
                  className="w-full px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100"
                >
                  {OPERATOR_GROUPS.map((grp) => (
                    <optgroup key={grp.label} label={grp.label}>
                      {grp.items.map((op) => (
                        <option key={op.value} value={op.value}>
                          {op.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>

                {!isUnaryConditionOperator(rule.operator) && (
                  <VariablePickerInput
                    value={rule.rightOperand || ''}
                    onChange={(val) => updateRule(idx, { rightOperand: val })}
                    workflow={workflow}
                    wrapWithBraces={true}
                    placeholder="target value or {{var}}"
                  />
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addRule}
            className="w-full py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 flex items-center justify-center gap-1 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Condition Rule
          </button>
        </div>
      )}

      {/* Safe Expression Mode */}
      {mode === 'expression' && (
        <div className="space-y-2">
          <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block">
            Safe Boolean Expression <span className="text-rose-500">*</span>
          </label>
          <VariablePickerInput
            value={config.expression || ''}
            onChange={(val) => onChange({ expression: val })}
            workflow={workflow}
            wrapWithBraces={false}
            multiline
            rows={2}
            placeholder="price < 50 && stockCount > 0"
            className="font-mono"
          />
          <p className="text-[10px] text-slate-400 leading-relaxed">
            Supports arithmetic (+, -, *, /), comparisons (&gt;, &lt;, ==, !=), and logical (&amp;&amp;, ||, !) without JS eval.
          </p>
        </div>
      )}

      <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 flex items-center gap-2 text-[10px] text-slate-500">
        <GitBranch className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
        <span>Connect green True handle and red False handle on the node card.</span>
      </div>
    </div>
  );
};
