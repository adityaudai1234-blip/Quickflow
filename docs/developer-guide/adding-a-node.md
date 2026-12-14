---
title: Adding a New Node
description: Complete 10-step engineering guide to adding a new workflow automation node safely into QuickFlow's schema, registry, UI, executor, retry safety matrix, and Vitest suite.
---

# Adding a New Automation Node

QuickFlow verifies 100% parity across all registered nodes in automated tests (`src/test/nodeRegistry.test.ts` and `src/test/phase18IntegrationAndOptimization.test.ts`). Follow all 10 steps below whenever adding a new block.

---

## 1. Define the Node Type (`src/core/workflow/schema.ts`)

Add your literal key to the `NodeType` union (and ensure `NodeCategory` covers its category):

```ts
export type NodeType =
  | 'trigger'
  // ...
  | 'my_new_node';
```

## 2. Define the Configuration Interface (`src/core/workflow/schema.ts`)

Create a strongly typed config interface extending or matching QuickFlow's naming conventions (`variableName` for output, explicit timeouts/bounds):

```ts
export interface MyNewNodeConfig {
  inputVariable: string;
  trimWhitespace: boolean;
  variableName: string;
}
```

## 3. Register the Node (`src/core/workflow/nodeRegistry.ts`)

Add an entry to `NODE_REGISTRY` with `label`, `shortLabel`, `description`, `category`, `icon`, `color`, `defaultConfig`, `handles`, and `summaryFormatter`:

```ts
my_new_node: {
  type: 'my_new_node',
  label: 'My New Node',
  shortLabel: 'My Node',
  description: 'Transforms inputVariable deterministically into variableName.',
  category: 'data_transformation',
  icon: 'Sparkles',
  color: { /* Tailwind theme tokens */ },
  defaultConfig: {
    inputVariable: 'items',
    trimWhitespace: true,
    variableName: 'processedItems',
  } as MyNewNodeConfig,
  handles: {
    inputs: [{ id: 'input', type: 'target', position: 'left' }],
    outputs: [{ id: 'output', type: 'source', position: 'right', label: 'Next' }],
  },
  summaryFormatter: (cfg: MyNewNodeConfig) => `Process → $${cfg.variableName || 'processedItems'}`,
}
```

## 4. Create the Configuration UI (`src/components/`)

Wire custom fields inside `PropertiesPanel.tsx` (or a dedicated sub-panel under `src/components/`, matching `FileOperationsProperties.tsx` or `FileReadingProperties.tsx`). Keep all inputs accessible (`aria-label` / `<label>`) and avoid inline styles.

## 5. Implement Execution Logic (`src/core/execution/executors/` & `NodeExecutorRegistry.ts`)

Add the executor handler in the domain executor module and register it inside `NodeExecutorRegistry.ts`:
- Never use `eval()`, `new Function()`, or direct `chrome.*`/`browser.*` globals.
- Route any browser interactions strictly through `IBrowserCompatibilityAdapter` (`BrowserActionService`).
- Classify retry safety explicitly in `src/core/execution/RetrySafetyManager.ts` (`'safe' | 'conditional' | 'unsafe'`).

## 6. Define Outputs & Variable Integration

Read inputs cleanly through `VariableManager` / `DynamicValueResolver` (`resolveDynamicValue`) and store outputs via `context.variables.set(outputName, result, { nodeId, nodeName })`. Avoid logging sensitive values or multi-megabyte payloads directly in execution logs.

## 7. Add Graph & Config Validation (`src/core/workflow/validation.ts` & `WorkflowInterpreter.ts`)

Add required-field validation, URL scheme verification, regex safety checks, or numeric bound clamping so misconfigured workflows fail cleanly *before* opening tabs or writing files.

## 8. Write Vitest Coverage (`src/test/`)

Add unit tests for edge cases and integrate into workflow execution tests using mock `IBrowserCompatibilityAdapter` harnesses (no live browser required in Vitest).

## 9. Verify Full Parity & Build

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Both `nodeRegistry.test.ts` and `phase18IntegrationAndOptimization.test.ts` assert that every `NodeType` has a valid `NODE_REGISTRY` entry, registered executor, and `RetrySafetyManager` assessment.

## 10. Document the Node

Add the node's 10-part specification (description, purpose, inputs, configuration options, outputs, example, workflow, common errors, limitations) under `docs/nodes/` and rebuild docs (`npm run docs:build`).
