import React, { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight, X, CheckCircle2, Compass } from 'lucide-react';
import { SCHEMA_VERSION, Workflow } from '../../core/workflow/schema';
import { usePreferencesStore } from '../../state/preferencesStore';
import { useUIStore } from '../../state/uiStore';
import { useWorkflowStore } from '../../state/workflowStore';

interface TutorialStep {
  title: string;
  description: string;
  nav?: 'canvas' | 'workflows' | 'templates';
  openPalette?: boolean;
}

const TUTORIAL_STEPS: TutorialStep[] = [
  {
    title: '1. Visual Automation Sandbox',
    description:
      'Welcome! This tour uses a safe sandbox workflow ("Tutorial Sample Workflow") so your saved workflows are untouched.',
    nav: 'canvas',
  },
  {
    title: '2. Navigation Sidebar & Dashboard',
    description:
      'Use the left sidebar to switch between the Editor Canvas, Workflows Dashboard, Templates Library, Execution History, and Settings.',
    nav: 'canvas',
  },
  {
    title: '3. Action Block Palette',
    description:
      'Press Cmd/Ctrl+K or click Add Block to search, favorite, or drag triggers, navigation, DOM interactions, variables, and loops.',
    nav: 'canvas',
    openPalette: true,
  },
  {
    title: '4. Connecting Action Blocks',
    description:
      'Drag from a node output handle to another node input handle to define execution order—or use "+Next" in the palette to auto-connect.',
    nav: 'canvas',
    openPalette: false,
  },
  {
    title: '5. Node Properties Inspector',
    description:
      'Click any block on the canvas to configure URLs, CSS/XPath selectors, timeouts, and dynamic {{variable}} references in the right panel.',
    nav: 'canvas',
  },
  {
    title: '6. Variables & Conditions',
    description:
      'Store extracted page text into variables, branch flows using True/False Condition handles, and iterate lists using Loop blocks.',
    nav: 'canvas',
  },
  {
    title: '7. Run, Step & Debug Safely',
    description:
      'In Chrome or Firefox extension builds, click Run or Debug to execute on live tabs, set breakpoints, inspect logs, and stop anytime.',
    nav: 'canvas',
  },
  {
    title: '8. Templates & Shortcuts',
    description:
      'Browse ready-made templates or save your own workflows as reusable templates. Customize all editor shortcuts inside Settings → Shortcuts.',
    nav: 'canvas',
  },
  {
    title: '9. Ready to Automate',
    description:
      'You are ready to build your first workflow! Finish the tour to return to your workspace or open the Templates Library.',
    nav: 'canvas',
  },
];

function createSandboxedTutorialWorkflow(): Workflow {
  const now = Date.now();
  return {
    id: `wf_tutorial_sandbox_${now}`,
    name: 'Tutorial Sample Workflow',
    description: 'Temporary sandbox workflow for the QuickFlow guided walkthrough',
    schemaVersion: SCHEMA_VERSION,
    createdAt: now,
    updatedAt: now,
    metadata: {
      schemaVersion: SCHEMA_VERSION,
      targetBrowser: 'universal',
      author: 'QuickFlow Tour',
      tags: ['tutorial'],
    },
    nodes: [
      {
        id: 'tut_trigger',
        type: 'quickflowNode',
        position: { x: 100, y: 180 },
        data: {
          label: 'Manual Trigger',
          description: 'Starts the tutorial workflow',
          nodeType: 'trigger',
          category: 'trigger',
          config: { triggerType: 'manual' },
        },
      },
      {
        id: 'tut_nav',
        type: 'quickflowNode',
        position: { x: 400, y: 180 },
        data: {
          label: 'Navigate to Example',
          description: 'Opens https://example.com',
          nodeType: 'navigate',
          category: 'browser',
          config: { url: 'https://example.com', waitForLoad: true, timeoutMs: 15000 },
        },
      },
      {
        id: 'tut_end',
        type: 'quickflowNode',
        position: { x: 700, y: 180 },
        data: {
          label: 'Finish Workflow',
          description: 'Marks completion',
          nodeType: 'end',
          category: 'flow',
          config: { outputMessage: 'Tutorial workflow complete' },
        },
      },
    ],
    edges: [
      { id: 'tut_e1', source: 'tut_trigger', target: 'tut_nav', type: 'smoothstep' },
      { id: 'tut_e2', source: 'tut_nav', target: 'tut_end', type: 'smoothstep' },
    ],
  };
}

export const GuidedTutorialOverlay: React.FC = () => {
  const {
    isGuidedTutorialActive,
    setGuidedTutorialActive,
    setActiveNav,
    setActiveTab,
    setNodePaletteOpen,
  } = useUIStore();
  const { preferences, setOnboardingStep, completeOnboarding, dismissOnboarding } =
    usePreferencesStore();
  const { workflow, loadWorkflow } = useWorkflowStore();

  const previousWorkflowRef = useRef<Workflow | null>(null);
  const stepIndex = Math.max(
    0,
    Math.min(TUTORIAL_STEPS.length - 1, preferences.onboarding.currentStep || 0)
  );
  const step = TUTORIAL_STEPS[stepIndex];

  useEffect(() => {
    if (!isGuidedTutorialActive) return;

    if (!previousWorkflowRef.current && !workflow.id.startsWith('wf_tutorial_sandbox_')) {
      previousWorkflowRef.current = JSON.parse(JSON.stringify(workflow));
      loadWorkflow(createSandboxedTutorialWorkflow());
    }
  }, [isGuidedTutorialActive]);

  useEffect(() => {
    if (!isGuidedTutorialActive) return;
    if (step.nav) {
      setActiveNav(step.nav);
      if (step.nav === 'canvas') setActiveTab('editor');
    }
    if (typeof step.openPalette === 'boolean') {
      setNodePaletteOpen(step.openPalette);
    }
  }, [isGuidedTutorialActive, stepIndex]);

  if (!isGuidedTutorialActive) return null;

  const restoreUserWorkflow = () => {
    setNodePaletteOpen(false);
    if (previousWorkflowRef.current) {
      loadWorkflow(previousWorkflowRef.current);
      previousWorkflowRef.current = null;
    }
  };

  const handleClose = async () => {
    restoreUserWorkflow();
    await dismissOnboarding();
    setGuidedTutorialActive(false);
  };

  const handleFinish = async () => {
    restoreUserWorkflow();
    await completeOnboarding();
    setGuidedTutorialActive(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Guided Tutorial"
      className="fixed bottom-12 right-5 z-50 w-96 max-w-[calc(100vw-2rem)] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-indigo-300 dark:border-indigo-700 overflow-hidden select-none"
    >
      <div className="px-4 py-3 bg-indigo-600 text-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4" />
          <span className="text-xs font-bold">
            QuickFlow Tour · Step {stepIndex + 1} of {TUTORIAL_STEPS.length}
          </span>
        </div>
        <button
          type="button"
          aria-label="Skip tutorial"
          onClick={() => void handleClose()}
          className="p-1 rounded hover:bg-indigo-500 transition"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-4 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">{step.title}</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            {step.description}
          </p>
        </div>

        {/* Progress Bar */}
        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full bg-indigo-600 transition-all duration-200"
            style={{ width: `${((stepIndex + 1) / TUTORIAL_STEPS.length) * 100}%` }}
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={() => void setOnboardingStep(Math.max(0, stepIndex - 1))}
            disabled={stepIndex === 0}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleClose()}
              className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            >
              Skip
            </button>
            {stepIndex < TUTORIAL_STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => void setOnboardingStep(stepIndex + 1)}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleFinish()}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Finish</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
