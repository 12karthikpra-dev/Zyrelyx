import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useProject } from '../context/ProjectContext';
import { useStudioSession } from './StudioSessionContext';
import { DashboardIcon, type DashboardIconName } from './components/DashboardIcon';
import { useTransition } from './motion/TransitionProvider';

const RAIL_STORAGE_KEY = 'roomfit_rail_expanded_v2';

interface StepDef {
  id: string;
  label: string;
  icon: DashboardIconName;
  stepIndex: number;
  buildPath: (id: string) => string;
}

const PROJECT_STEPS: StepDef[] = [
  { id: 'new', label: 'Upload', icon: 'upload', stepIndex: 0, buildPath: () => '/app/new' },
  { id: 'review', label: 'Review', icon: 'review', stepIndex: 1, buildPath: (id) => `/app/${id}/review` },
  { id: 'layouts', label: 'Layouts', icon: 'layouts', stepIndex: 2, buildPath: (id) => `/app/${id}/layouts` },
  { id: 'editor', label: 'Editor', icon: 'editor', stepIndex: 3, buildPath: (id) => `/app/${id}/editor` },
  { id: 'export', label: 'Export', icon: 'export', stepIndex: 4, buildPath: (id) => `/app/${id}/export` },
];

export const Rail: React.FC = () => {
  const location = useLocation();
  const params = useParams<{ id?: string }>();
  const { state } = useProject();
  const { projectId, healthStatus } = useStudioSession();
  const { go } = useTransition();

  const labEnabled = import.meta.env.VITE_ENABLE_LAB === 'true';

  const [expanded, setExpanded] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(RAIL_STORAGE_KEY);
      return saved === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(RAIL_STORAGE_KEY, String(expanded));
    } catch {
      // ignore
    }
  }, [expanded]);

  const activeId = params.id || projectId;
  const inProjectFlow =
    location.pathname === '/app/new' ||
    /^\/app\/[^/]+\/(review|layouts|editor|export)/.test(location.pathname);

  const currentStepIdx = (() => {
    if (location.pathname === '/app/new') return 0;
    if (location.pathname.endsWith('/review')) return 1;
    if (location.pathname.endsWith('/layouts')) return 2;
    if (location.pathname.endsWith('/editor')) return 3;
    if (location.pathname.endsWith('/export')) return 4;
    return -1;
  })();

  const handleStepClick = (e: React.MouseEvent, step: StepDef) => {
    e.preventDefault();
    const dest = step.buildPath(activeId);
    if (currentStepIdx >= 0 && step.stepIndex > currentStepIdx) {
      go(dest, 'forward');
    } else {
      go(dest, 'overlay');
    }
  };

  const healthDotColor =
    healthStatus === 'online'
      ? 'var(--rf-forest)'
      : healthStatus === 'offline'
      ? 'var(--rf-orange)'
      : 'var(--rf-sun)';

  return (
    <aside
      aria-label="Workspace navigation"
      className="rf-app-rail-glass hidden md:flex h-full flex-col justify-between select-none shrink-0 transition-[width] duration-200 ease-out"
      style={{
        width: expanded ? '204px' : '68px',
        color: 'var(--rf-ink)',
      }}
    >
      <div className="flex flex-col gap-3 p-2.5">
        {/* Top Wordmark + Collapse Button */}
        <div className="flex items-center justify-between gap-1.5 min-h-[36px]">
          <Link
            to="/"
            data-cursor="WORLD"
            className="flex items-center gap-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rf-ink rounded-[8px]"
            title="Back to 3D landing world"
          >
            <span
              aria-hidden="true"
              className="w-8 h-8 rounded-[8px] border-[1.5px] flex items-center justify-center font-slab text-[11px] font-bold shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--rf-sun) 86%, transparent)',
                borderColor: 'color-mix(in srgb, var(--rf-ink) 75%, transparent)',
                color: 'var(--rf-ink)',
              }}
            >
              RF
            </span>
            {expanded && (
              <span className="font-display text-[15px] font-bold tracking-tight whitespace-nowrap text-app-line">
                RoomFit
              </span>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            aria-label={expanded ? 'Collapse navigation rail' : 'Expand navigation rail'}
            className="w-6 h-6 rounded-[6px] border flex items-center justify-center cursor-pointer shrink-0 transition-colors hover:bg-rf-white"
            style={{
              borderColor: 'color-mix(in srgb, var(--rf-ink) 30%, transparent)',
              backgroundColor: 'color-mix(in srgb, var(--rf-white) 40%, transparent)',
              color: 'var(--rf-ink)',
            }}
          >
            <DashboardIcon name={expanded ? 'chevronLeft' : 'chevronRight'} size={13} />
          </button>
        </div>

        {/* Projects & New Plan */}
        <nav className="flex flex-col gap-1.5" aria-label="Studio destinations">
          <button
            type="button"
            data-cursor="OPEN"
            onClick={() => go('/app', 'overlay')}
            className={`flex items-center ${
              expanded ? 'gap-2.5 px-2.5' : 'justify-center px-1'
            } py-2 rounded-[8px] border-[1.5px] transition-colors cursor-pointer`}
            style={
              location.pathname === '/app'
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--rf-sun) 82%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--rf-ink) 75%, transparent)',
                    color: 'var(--rf-ink)',
                  }
                : {
                    backgroundColor: 'color-mix(in srgb, var(--rf-white) 26%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--rf-ink) 20%, transparent)',
                    color: 'var(--rf-ink)',
                  }
            }
            title="Projects"
          >
            <DashboardIcon name="projects" size={17} />
            {expanded && (
              <span className="font-mono text-[12px] font-semibold tracking-[0.02em] truncate">
                Projects
              </span>
            )}
          </button>

          <button
            type="button"
            data-cursor="NEW"
            onClick={() => go('/app/new', 'overlay')}
            className={`flex items-center ${
              expanded ? 'gap-2.5 px-2.5' : 'justify-center px-1'
            } py-2 rounded-[8px] border-[1.5px] transition-colors cursor-pointer`}
            style={
              location.pathname === '/app/new'
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--rf-sun) 82%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--rf-ink) 75%, transparent)',
                    color: 'var(--rf-ink)',
                  }
                : {
                    backgroundColor: 'color-mix(in srgb, var(--rf-white) 26%, transparent)',
                    borderColor: 'color-mix(in srgb, var(--rf-ink) 20%, transparent)',
                    color: 'var(--rf-ink)',
                  }
            }
            title="New floor plan"
          >
            <DashboardIcon name="new" size={17} />
            {expanded && (
              <span className="font-mono text-[12px] font-semibold tracking-[0.02em] truncate">
                New plan
              </span>
            )}
          </button>
        </nav>

        {/* Vertical Blueprint Stepper */}
        {inProjectFlow && (
          <div
            className="mt-1 pt-2.5 border-t"
            style={{ borderColor: 'color-mix(in srgb, var(--rf-ink) 20%, transparent)' }}
          >
            {expanded && (
              <p className="px-1.5 pb-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-app-muted">
                Workflow
              </p>
            )}
            <ol className="flex flex-col gap-1.5">
              {PROJECT_STEPS.map((step) => {
                const isCurrent = step.stepIndex === currentStepIdx;
                const isCompleted =
                  step.stepIndex < currentStepIdx || step.stepIndex <= state.maxStepIndex;
                const isLocked =
                  !isCurrent && step.stepIndex > Math.max(state.maxStepIndex, currentStepIdx);

                if (isLocked) {
                  return (
                    <li
                      key={step.id}
                      title={`${step.label} (locked)`}
                      className={`flex items-center ${
                        expanded ? 'gap-2.5 px-2.5' : 'justify-center px-1'
                      } py-2 rounded-[8px] border border-dashed opacity-45 cursor-not-allowed`}
                      style={{ borderColor: 'color-mix(in srgb, var(--rf-ink) 40%, transparent)' }}
                    >
                      <DashboardIcon name={step.icon} size={16} />
                      {expanded && (
                        <span className="font-mono text-[11px] truncate">{step.label}</span>
                      )}
                    </li>
                  );
                }

                return (
                  <li key={step.id}>
                    <button
                      type="button"
                      onClick={(e) => handleStepClick(e, step)}
                      aria-current={isCurrent ? 'step' : undefined}
                      title={step.label}
                      className={`relative w-full flex items-center ${
                        expanded ? 'gap-2.5 px-2.5' : 'justify-center px-1'
                      } py-2 rounded-[8px] border-[1.5px] transition-colors cursor-pointer`}
                      style={{
                        backgroundColor: isCurrent
                          ? 'color-mix(in srgb, var(--rf-sun) 84%, transparent)'
                          : isCompleted
                          ? 'color-mix(in srgb, var(--rf-white) 48%, transparent)'
                          : 'transparent',
                        borderColor: isCurrent
                          ? 'color-mix(in srgb, var(--rf-ink) 80%, transparent)'
                          : 'color-mix(in srgb, var(--rf-ink) 25%, transparent)',
                        color: 'var(--rf-ink)',
                      }}
                    >
                      <DashboardIcon name={step.icon} size={16} />
                      {expanded && (
                        <span className="font-mono text-[11px] font-semibold truncate">
                          {step.label}
                        </span>
                      )}
                      {isCompleted && !isCurrent && (
                        <span
                          aria-hidden="true"
                          className={`${
                            expanded ? 'ml-auto' : 'absolute -top-1 -right-1'
                          } w-3.5 h-3.5 rounded-full flex items-center justify-center border border-rf-ink`}
                          style={{
                            backgroundColor: 'var(--rf-sea-light)',
                            color: 'var(--rf-ink)',
                          }}
                        >
                          <DashboardIcon name="check" size={9} />
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>

      {/* Footer: Optional Lab + About + API Status Dot */}
      <div
        className="flex flex-col gap-1.5 p-2.5 border-t"
        style={{ borderColor: 'color-mix(in srgb, var(--rf-ink) 20%, transparent)' }}
      >
        {labEnabled && (
          <button
            type="button"
            data-cursor="LAB"
            onClick={() => go('/lab', 'lab')}
            title="Model Lab (Internal)"
            className={`flex items-center ${
              expanded ? 'gap-2 px-2.5' : 'justify-center px-1'
            } py-1.5 rounded-[8px] border cursor-pointer transition-colors hover:bg-rf-white`}
            style={{
              backgroundColor: 'color-mix(in srgb, var(--rf-white) 32%, transparent)',
              borderColor: 'color-mix(in srgb, var(--rf-ink) 24%, transparent)',
              color: 'var(--rf-ink)',
            }}
          >
            <DashboardIcon name="lab" size={16} />
            {expanded && (
              <span className="font-mono text-[11px] font-semibold truncate">Model Lab</span>
            )}
          </button>
        )}

        <Link
          to="/about"
          className={`flex items-center ${
            expanded ? 'gap-2 px-2.5' : 'justify-center px-1'
          } py-1.5 rounded-[8px] transition-colors hover:bg-rf-white/50 text-app-line`}
          title="About RoomFit"
        >
          <DashboardIcon name="about" size={16} />
          {expanded && <span className="font-mono text-[11px] truncate">About</span>}
        </Link>

        <div
          className={`flex items-center ${expanded ? 'gap-2 px-2.5' : 'justify-center'} py-1`}
          title={`Backend status: ${healthStatus}`}
        >
          <span
            aria-hidden="true"
            className="w-2.5 h-2.5 rounded-full border border-rf-ink shrink-0"
            style={{ backgroundColor: healthDotColor }}
          />
          {expanded && (
            <span className="font-mono text-[10px] text-app-line opacity-80 truncate">
              {healthStatus === 'online'
                ? 'API online'
                : healthStatus === 'offline'
                ? 'API offline'
                : 'Checking…'}
            </span>
          )}
        </div>
      </div>
    </aside>
  );
};
