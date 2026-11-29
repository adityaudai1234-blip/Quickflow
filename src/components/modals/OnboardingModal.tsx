import React from 'react';
import { Zap, Compass, LayoutTemplate, X, ShieldCheck } from 'lucide-react';
import { usePreferencesStore } from '../../state/preferencesStore';
import { useUIStore } from '../../state/uiStore';

export const OnboardingModal: React.FC = () => {
  const {
    isOnboardingWelcomeOpen,
    setOnboardingWelcomeOpen,
    setGuidedTutorialActive,
    setActiveNav,
  } = useUIStore();
  const { dismissOnboarding, setOnboardingStep } = usePreferencesStore();

  if (!isOnboardingWelcomeOpen) return null;

  const handleStartTour = async () => {
    await setOnboardingStep(0);
    setOnboardingWelcomeOpen(false);
    setGuidedTutorialActive(true);
  };

  const handleBrowseTemplates = async () => {
    await dismissOnboarding();
    setOnboardingWelcomeOpen(false);
    setActiveNav('templates');
  };

  const handleSkip = async () => {
    await dismissOnboarding();
    setOnboardingWelcomeOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-welcome-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs select-none"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
              <Zap className="w-5 h-5 fill-white" />
            </div>
            <div>
              <h2
                id="onboarding-welcome-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                Welcome to QuickFlow
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Visual browser workflow automation for Chrome and Firefox
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Skip welcome"
            onClick={() => void handleSkip()}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-slate-600 dark:text-slate-300">
          <p className="leading-relaxed">
            Build browser automations visually by connecting action blocks—open tabs, navigate, click elements, extract page data, set variables, and branch with conditions and loops.
          </p>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              <strong>Local-first privacy:</strong> All workflows, templates, and execution logs stay strictly inside your browser storage.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => void handleStartTour()}
              className="p-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold flex items-center justify-center gap-2 transition"
            >
              <Compass className="w-4 h-4" />
              <span>Start Guided Tour</span>
            </button>
            <button
              type="button"
              onClick={() => void handleBrowseTemplates()}
              className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 font-semibold flex items-center justify-center gap-2 transition"
            >
              <LayoutTemplate className="w-4 h-4 text-violet-500" />
              <span>Browse Templates</span>
            </button>
          </div>
        </div>

        <div className="px-5 py-3 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
          <span>You can restart this tour anytime from Help or Settings.</span>
          <button
            type="button"
            onClick={() => void handleSkip()}
            className="font-semibold text-slate-600 dark:text-slate-300 hover:underline"
          >
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
};
