import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useProject } from '../context/ProjectContext';

const STEPS = [
  { path: '/upload', label: 'Upload', index: 0 },
  { path: '/review', label: 'Review', index: 1 },
  { path: '/layouts', label: 'Layouts', index: 2 },
  { path: '/editor', label: 'Edit', index: 3 },
  { path: '/export', label: 'Export', index: 4 },
];

export const TopNav: React.FC = () => {
  const location = useLocation();
  const { maxStepIndex, savedAt, saveProject, toastMessage, clearToast } = useProject();

  const isTrainRoute = location.pathname.startsWith('/train');
  const currentStep = STEPS.find((s) => location.pathname.startsWith(s.path)) ?? STEPS[0];

  return (
    <>
      <header className="sticky top-0 z-30 bg-light-surface-container-lowest border-b border-light-outline-variant no-print">
        <div className="max-w-[1440px] mx-auto px-gutter-lg lg:px-page-margin h-16 flex items-center justify-between gap-gutter-md">
          {/* Brand Logo */}
          <Link to="/upload" className="flex items-center gap-gutter-sm shrink-0">
            <span className="w-8 h-8 rounded-sm bg-light-primary text-light-on-primary inline-flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                circle
              </span>
            </span>
            <span className="font-headline text-title-md text-light-on-surface">RoomFit AI</span>
          </Link>

          {/* Desktop Step Indicator */}
          <nav aria-label="Project steps" className="hidden md:flex items-center gap-gutter-xs">
            {STEPS.map((step, i) => {
              const isCurrent = step.path === currentStep.path;
              const isVisited = step.index <= Math.max(maxStepIndex, currentStep.index);
              return (
                <React.Fragment key={step.path}>
                  {i > 0 && (
                    <span className="material-symbols-outlined text-[16px] text-light-outline" aria-hidden="true">
                      chevron_right
                    </span>
                  )}
                  <Link
                    to={step.path}
                    aria-current={isCurrent ? 'step' : undefined}
                    className={
                      isCurrent
                        ? 'px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-md transition-colors duration-state-change'
                        : isVisited
                        ? 'px-2 py-1 rounded-sm text-light-on-surface hover:text-light-primary font-label text-label-md transition-colors duration-state-change'
                        : 'px-2 py-1 rounded-sm text-light-outline hover:text-light-on-surface font-label text-label-md transition-colors duration-state-change'
                    }
                  >
                    {step.label}
                  </Link>
                </React.Fragment>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-gutter-sm shrink-0">
            <Link
              to="/train"
              className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-sm border transition-colors duration-state-change ${
                isTrainRoute
                  ? 'bg-light-secondary-container border-light-primary text-light-on-secondary-container'
                  : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
              }`}
            >
              <span className="material-symbols-outlined text-[16px] text-light-primary" aria-hidden="true">
                model_training
              </span>
              <span className="font-label text-label-md">Train model</span>
            </Link>

            <button
              type="button"
              onClick={saveProject}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary shrink-0"
            >
              <span
                className={`material-symbols-outlined text-[16px] ${
                  savedAt ? 'text-light-primary' : 'text-light-on-surface-variant'
                }`}
                aria-hidden="true"
              >
                {savedAt ? 'bookmark_added' : 'bookmark'}
              </span>
              <span className="font-label text-label-lg">{savedAt ? 'Saved' : 'Save project'}</span>
            </button>
          </div>
        </div>

        {/* Mobile Step Strip */}
        <nav
          aria-label="Mobile project steps"
          className="md:hidden border-t border-light-outline-variant bg-light-surface-container-low px-gutter-md py-2 flex items-center justify-between overflow-x-auto gap-gutter-xs"
        >
          {STEPS.map((step, i) => {
            const isCurrent = step.path === currentStep.path;
            return (
              <React.Fragment key={step.path}>
                {i > 0 && (
                  <span className="material-symbols-outlined text-[14px] text-light-outline shrink-0" aria-hidden="true">
                    chevron_right
                  </span>
                )}
                <Link
                  to={step.path}
                  aria-current={isCurrent ? 'step' : undefined}
                  className={
                    isCurrent
                      ? 'px-2.5 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm shrink-0'
                      : 'px-1.5 py-0.5 rounded-sm text-light-on-surface-variant font-label text-label-sm shrink-0'
                  }
                >
                  {step.label}
                </Link>
              </React.Fragment>
            );
          })}
        </nav>
      </header>

      {/* Subtle Toast Banner */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-sm bg-light-inverse-surface text-light-inverse-on-surface border border-light-outline-variant flex items-center gap-gutter-sm no-print"
        >
          <span className="material-symbols-outlined text-[16px] text-light-inverse-primary" aria-hidden="true">
            check_circle
          </span>
          <span className="font-label text-label-md">{toastMessage}</span>
          <button
            type="button"
            onClick={clearToast}
            aria-label="Dismiss notification"
            className="ml-1 text-light-inverse-on-surface/70 hover:text-light-inverse-on-surface"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              close
            </span>
          </button>
        </div>
      )}
    </>
  );
};
