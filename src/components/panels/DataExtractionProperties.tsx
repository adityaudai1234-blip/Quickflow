import React, { useEffect, useState } from 'react';
import { CheckCircle2, Crosshair, Loader2, ShieldAlert, XCircle } from 'lucide-react';
import { sendRuntimeMessage } from '../../core/browser/messaging/messageClient';
import { TestExtractionSelectorResult } from '../../core/browser/messaging/messageTypes';
import { Workflow, WorkflowNode } from '../../core/workflow/schema';
import { VariablePickerInput } from './VariablePickerInput';

interface DataExtractionPropertiesProps {
  selectedNode: WorkflowNode;
  workflow: Workflow;
  updateNodeConfig: (nodeId: string, configPatch: Record<string, unknown>) => void;
}

const EXTRACTION_TYPES = new Set([
  'extract_text',
  'extract_multiple',
  'extract_link',
  'extract_image_url',
  'extract_attribute',
  'extract_element_info',
]);

export function isDataExtractionNodeType(nodeType: string): boolean {
  return EXTRACTION_TYPES.has(nodeType);
}

export const DataExtractionProperties: React.FC<DataExtractionPropertiesProps> = ({
  selectedNode,
  workflow,
  updateNodeConfig,
}) => {
  const nodeType = selectedNode.data.nodeType;
  const config = (selectedNode.data.config || {}) as Record<string, unknown>;

  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestExtractionSelectorResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  useEffect(() => {
    setTestResult(null);
    setTestError(null);
    setTesting(false);
  }, [selectedNode.id]);

  if (!isDataExtractionNodeType(nodeType)) {
    return null;
  }

  const selector = typeof config.selector === 'string' ? config.selector : '';
  const selectorType = config.selectorType === 'xpath' ? 'xpath' : 'css';
  const variableName = typeof config.variableName === 'string' ? config.variableName : '';

  const handleTestSelector = async () => {
    const trimmed = selector.trim();
    if (!trimmed) {
      setTestError('Enter a CSS or XPath selector first.');
      setTestResult(null);
      return;
    }
    if (trimmed.includes('{{') && trimmed.includes('}}')) {
      setTestError(
        'Dynamic {{variable}} selectors can be tested after variables are populated at runtime.'
      );
      setTestResult(null);
      return;
    }

    setTesting(true);
    setTestError(null);
    setTestResult(null);

    try {
      const res = await sendRuntimeMessage('TEST_EXTRACTION_SELECTOR', {
        selector: trimmed,
        selectorType,
      });
      if (res.ok) {
        setTestResult(res.data);
      } else {
        setTestError(res.error.message || 'Unable to test selector on the active tab.');
      }
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Selector test failed.');
    } finally {
      setTesting(false);
    }
  };

  const renderTimeoutAndWait = (defaultWait: boolean) => (
    <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={config.waitForElement !== undefined ? Boolean(config.waitForElement) : defaultWait}
            onChange={(e) => updateNodeConfig(selectedNode.id, { waitForElement: e.target.checked })}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Wait for element</span>
        </label>

        <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
          <input
            type="checkbox"
            checked={
              config.required !== undefined
                ? Boolean(config.required)
                : nodeType !== 'extract_multiple'
            }
            onChange={(e) => updateNodeConfig(selectedNode.id, { required: e.target.checked })}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          <span>Required match</span>
        </label>
      </div>

      <div>
        <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
          Timeout (ms)
        </label>
        <input
          type="number"
          min={100}
          max={60000}
          step={500}
          value={typeof config.timeoutMs === 'number' ? config.timeoutMs : 5000}
          onChange={(e) =>
            updateNodeConfig(selectedNode.id, { timeoutMs: Number(e.target.value) || 5000 })
          }
          className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
        />
      </div>
    </div>
  );

  return (
    <div className="space-y-3 text-xs">
      {/* Shared Selector + Selector Type + Test Selector */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
            Target Selector <span className="text-rose-500">*</span>
          </label>
          <select
            aria-label="Selector Type"
            value={selectorType}
            onChange={(e) =>
              updateNodeConfig(selectedNode.id, {
                selectorType: e.target.value === 'xpath' ? 'xpath' : 'css',
              })
            }
            className="text-[10px] px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-slate-600 dark:text-slate-300"
          >
            <option value="css">CSS</option>
            <option value="xpath">XPath</option>
          </select>
        </div>

        <VariablePickerInput
          value={selector}
          onChange={(val) => updateNodeConfig(selectedNode.id, { selector: val })}
          workflow={workflow}
          placeholder={
            nodeType === 'extract_link'
              ? 'a.product-link'
              : nodeType === 'extract_image_url'
              ? 'img.product-image'
              : '.product-title, h1'
          }
          className="font-mono"
        />

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleTestSelector}
            disabled={testing}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/40 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-[11px] font-medium transition disabled:opacity-60"
          >
            {testing ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Crosshair className="w-3 h-3" />
            )}
            <span>{testing ? 'Testing...' : 'Test Selector'}</span>
          </button>
          <span className="text-[10px] text-slate-400">Checks active webpage tab</span>
        </div>

        {testResult && (
          <div
            className={`mt-2 p-2 rounded-lg border text-[11px] space-y-1 ${
              testResult.found
                ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-50/70 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-200'
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              {testResult.found ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span>
                {testResult.found
                  ? `Matched ${testResult.matchCount} element(s) <${testResult.tagName || 'el'}>`
                  : '0 elements matched selector on active tab'}
              </span>
            </div>
            {testResult.samplePreview && (
              <p className="text-[10px] font-mono truncate opacity-85">
                Preview: &ldquo;{testResult.samplePreview}&rdquo;
              </p>
            )}
          </div>
        )}

        {testError && (
          <div className="mt-2 p-2 rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 text-[10px] flex items-start gap-1.5">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{testError}</span>
          </div>
        )}
      </div>

      {/* Shared Output Variable */}
      <div>
        <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
          Save Result Variable <span className="text-rose-500">*</span>
        </label>
        <input
          type="text"
          value={variableName}
          onChange={(e) => updateNodeConfig(selectedNode.id, { variableName: e.target.value })}
          placeholder="extractedData"
          className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
        />
      </div>

      {/* Extract Text & Extract Multiple Elements */}
      {(nodeType === 'extract_text' || nodeType === 'extract_multiple') && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Extraction Mode
            </label>
            <select
              value={config.mode === 'textContent' ? 'textContent' : 'innerText'}
              onChange={(e) =>
                updateNodeConfig(selectedNode.id, {
                  mode: e.target.value === 'textContent' ? 'textContent' : 'innerText',
                })
              }
              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
            >
              <option value="innerText">Visible Text (innerText)</option>
              <option value="textContent">All DOM Text (textContent)</option>
            </select>
          </div>

          {nodeType === 'extract_multiple' && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Elements (1–500)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={typeof config.maxElements === 'number' ? config.maxElements : 50}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxElements: Number(e.target.value) || 50,
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.trimWhitespace !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { trimWhitespace: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Trim leading/trailing whitespace</span>
            </label>

            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.normalizeWhitespace !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { normalizeWhitespace: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span>Collapse repeated whitespace</span>
            </label>
          </div>

          {renderTimeoutAndWait(nodeType === 'extract_text')}
        </>
      )}

      {/* Extract Link */}
      {nodeType === 'extract_link' && (
        <>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block">
              Link Fields to Capture
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeText !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeText: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Include link text</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeUrl !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeUrl: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Include resolved absolute URL</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeHref !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeHref: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Include raw href attribute</span>
            </label>
          </div>

          {renderTimeoutAndWait(true)}
        </>
      )}

      {/* Extract Image URL */}
      {nodeType === 'extract_image_url' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              Lazy-Load Fallback Attribute (optional)
            </label>
            <VariablePickerInput
              value={(config.lazyAttribute as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { lazyAttribute: val })}
              workflow={workflow}
              placeholder="data-src"
              className="font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block">
              Image Fields
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeSrc !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeSrc: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Resolved src URL</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeRawSrc !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeRawSrc: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Raw src / lazy attribute</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.includeAlt !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeAlt: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Alt text</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.includeTitle)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { includeTitle: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Title attribute</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.multiple)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { multiple: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Extract all matching images (array)</span>
            </label>
          </div>

          {Boolean(config.multiple) && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Images (1–500)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={typeof config.maxElements === 'number' ? config.maxElements : 50}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxElements: Number(e.target.value) || 50,
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {renderTimeoutAndWait(true)}
        </>
      )}

      {/* Extract Attribute */}
      {nodeType === 'extract_attribute' && (
        <>
          <div>
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
              HTML Attribute Name <span className="text-rose-500">*</span>
            </label>
            <VariablePickerInput
              value={(config.attributeName as string) || ''}
              onChange={(val) => updateNodeConfig(selectedNode.id, { attributeName: val })}
              workflow={workflow}
              placeholder="data-price, aria-label, href"
              className="font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={config.trimWhitespace !== false}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { trimWhitespace: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Trim extracted value whitespace</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-[11px] text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={Boolean(config.multiple)}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, { multiple: e.target.checked })
                }
                className="rounded border-slate-300 text-indigo-600"
              />
              <span>Extract from all matching elements (array)</span>
            </label>
          </div>

          {Boolean(config.multiple) && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Max Elements (1–500)
              </label>
              <input
                type="number"
                min={1}
                max={500}
                value={typeof config.maxElements === 'number' ? config.maxElements : 50}
                onChange={(e) =>
                  updateNodeConfig(selectedNode.id, {
                    maxElements: Number(e.target.value) || 50,
                  })
                }
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {renderTimeoutAndWait(true)}
        </>
      )}

      {/* Extract Element Information */}
      {nodeType === 'extract_element_info' && (
        <>
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block">
              Structured Fields to Include
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={config.includeTagName !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { includeTagName: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Tag Name</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={config.includeText !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { includeText: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Text Content</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={config.includeId !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { includeId: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Element ID</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={config.includeClasses !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { includeClasses: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>CSS Classes</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={config.includeAttributes !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { includeAttributes: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Attributes</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer text-[11px]">
                <input
                  type="checkbox"
                  checked={config.includeUrl !== false}
                  onChange={(e) =>
                    updateNodeConfig(selectedNode.id, { includeUrl: e.target.checked })
                  }
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Resolved URL</span>
              </label>
            </div>
          </div>

          {config.includeAttributes !== false && (
            <div>
              <label className="text-[11px] font-medium text-slate-700 dark:text-slate-300 block mb-1">
                Attributes to Capture (comma-separated, optional)
              </label>
              <input
                type="text"
                value={
                  Array.isArray(config.attributeNames)
                    ? config.attributeNames.join(', ')
                    : typeof config.attributeNames === 'string'
                    ? config.attributeNames
                    : ''
                }
                onChange={(e) => {
                  const list = e.target.value
                    .split(',')
                    .map((s) => s.trim())
                    .filter(Boolean);
                  updateNodeConfig(selectedNode.id, { attributeNames: list });
                }}
                placeholder="href, src, data-price, aria-label"
                className="w-full px-2.5 py-1.5 font-mono text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {renderTimeoutAndWait(true)}
        </>
      )}
    </div>
  );
};
