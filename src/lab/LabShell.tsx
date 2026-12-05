import React, { useEffect } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { BlobField } from '../app/desk/BlobField';
import { MotionModeProvider } from '../app/stage/MotionMode';
import { ToastProvider } from '../app/components/Toast';
import { Slab } from '../components/Slab';

const LAB_NAV = [
  { path: '/lab', label: 'Overview', exact: true },
  { path: '/lab/drive', label: 'Drive & Datasets' },
  { path: '/lab/prepare', label: 'Prepare' },
  { path: '/lab/train', label: 'Train' },
  { path: '/lab/runs', label: 'Runs' },
  { path: '/lab/weights', label: 'Weights' },
];

const LabInnerShell: React.FC = () => {
  const location = useLocation();

  useEffect(() => {
    document.documentElement.classList.add('rf-v2-stage-lock');
    return () => {
      document.documentElement.classList.remove('rf-v2-stage-lock');
    };
  }, []);

  return (
    <div
      className="relative w-full min-h-screen md:h-dvh md:overflow-hidden flex flex-col font-body p-2.5 sm:p-[14px] gap-3"
      style={{ backgroundColor: 'var(--rf-lab-bg)', color: 'var(--rf-lab-text)' }}
    >
      {/* Night Aurora Desk Background */}
      <BlobField tone="lab" />

      {/* Internal-only banner strip */}
      <div
        className="relative z-10 px-4 py-1.5 rounded-[8px] border flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] shrink-0"
        style={{
          backgroundColor: 'var(--rf-ink)',
          borderColor: 'var(--rf-lab-line)',
          color: 'var(--rf-sun)',
        }}
      >
        <span>INTERNAL MODEL LAB · NOT FOR END USERS · VITE_ENABLE_LAB=true</span>
        <Link to="/app" className="underline text-rf-sea-light hover:text-rf-white">
          Return to Studio →
        </Link>
      </div>

      {/* Top Night Nav Sheet */}
      <header
        className="relative z-10 rf-lab-card px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0"
      >
        <div className="flex items-center gap-3">
          <span
            className="w-7 h-7 rounded-[5px] border border-rf-ink flex items-center justify-center font-slab text-[12px] font-bold"
            style={{ backgroundColor: 'var(--rf-sun)', color: 'var(--rf-ink)' }}
          >
            LB
          </span>
          <span className="font-display text-[17px] font-bold text-lab-text">
            RoomFit Model Lab
          </span>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5" aria-label="Model Lab sections">
          {LAB_NAV.map((item) => {
            const active = item.exact
              ? location.pathname === item.path
              : location.pathname.startsWith(item.path);
            return (
              <Link
                key={item.path}
                to={item.path}
                className="px-3 py-1.5 rounded-[5px] border font-slab text-[10px] font-bold uppercase tracking-[0.06em] transition-colors"
                style={{
                  backgroundColor: active ? 'var(--rf-sun)' : 'var(--rf-lab-bg)',
                  borderColor: active ? 'var(--rf-sun-edge)' : 'var(--rf-lab-line)',
                  color: active ? 'var(--rf-ink)' : 'var(--rf-lab-text)',
                }}
              >
                {item.label}
              </Link>
            );
          })}
          <Link to="/app" className="ml-2">
            <Slab variant="secondary" size="sm">← Studio</Slab>
          </Link>
        </nav>
      </header>

      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto rf-panel-scroll max-w-[1200px] w-full mx-auto">
        <Outlet />
      </main>
    </div>
  );
};

export const LabShell: React.FC = () => (
  <ToastProvider>
    <MotionModeProvider>
      <LabInnerShell />
    </MotionModeProvider>
  </ToastProvider>
);
