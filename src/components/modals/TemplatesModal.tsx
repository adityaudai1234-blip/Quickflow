import React from 'react';
import { X } from 'lucide-react';
import { useUIStore } from '../../state/uiStore';
import { TemplatesLibraryView } from '../templates/TemplatesLibraryView';

export const TemplatesModal: React.FC = () => {
  const { isTemplatesModalOpen, setTemplatesModalOpen } = useUIStore();

  if (!isTemplatesModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Workflow Templates"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-xs select-none"
    >
      <div className="relative w-full max-w-5xl h-[82vh] bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        <button
          type="button"
          aria-label="Close templates modal"
          onClick={() => setTemplatesModalOpen(false)}
          className="absolute top-3 right-3 z-20 p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
        >
          <X className="w-4 h-4" />
        </button>
        <TemplatesLibraryView compactModal />
      </div>
    </div>
  );
};
