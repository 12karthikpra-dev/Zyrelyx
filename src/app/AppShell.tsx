import React, { useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Slab } from '../components/Slab';
import { CommandPalette } from './CommandPalette';
import { Rail } from './Rail';
import { StudioSessionProvider, useStudioSession } from './StudioSessionContext';
import { TopBar } from './TopBar';
import { ToastProvider } from './components/Toast';
import { DashboardIcon } from './components/DashboardIcon';
import { DeskBackground } from './desk/DeskBackground';
import { TransitionProvider, useTransition } from './motion/TransitionProvider';
import { Cursor } from './stage/Cursor';
import { MotionModeProvider, useMotionMode } from './stage/MotionMode';

const MobileOverlayMenu: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const { go } = useTransition();
  const { projectId } = useStudioSession();

  if (!open) return null;

  const links = [
    { label: 'Projects', to: '/app' },
    { label: 'New Plan', to: '/app/new' },
    { label: 'Review', to: `/app/${projectId}/review` },
    { label: 'Layouts', to: `/app/${projectId}/layouts` },
    { label: 'Editor', to: `/app/${projectId}/editor` },
    { label: 'Export', to: `/app/${projectId}/export` },
    { label: 'World (3D)', to: '/' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mobile navigation overlay"
      className="fixed inset-0 z-[75] flex flex-col justify-between p-6 overflow-y-auto"
      style={{ backgroundColor: 'var(--rf-cream)', color: 'var(--rf-ink)' }}
    >
      <div className="flex items-center justify-between">
        <span className="font-slab text-[13px] font-bold uppercase tracking-[0.08em]">
          RoomFit Studio
        </span>
        <Slab variant="secondary" size="sm" onClick={onClose}>
          Close ×
        </Slab>
      </div>

      <nav className="flex flex-col gap-2 my-6">
        {links.map((item, idx) => (
          <Link
            key={item.to}
            to={item.to}
            onClick={(e) => {
              e.preventDefault();
              onClose();
              go(item.to, 'quick');
            }}
            className="rf-v2-title hover:text-rf-forest transition-colors py-1"
            style={{
              fontSize: 'clamp(28px, 7vw, 48px)',
              transitionDelay: `${idx * 60}ms`,
            }}
          >
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="font-mono text-[11px] text-app-muted">
        Tap any destination to jump. Press Esc or Close to return.
      </div>
    </div>
  );
};

const StageFrame: React.FC<{
  stageContentRef: React.RefObject<HTMLDivElement | null>;
}> = ({ stageContentRef }) => {
  const location = useLocation();
  const { healthStatus, refreshHealth, isDetecting } = useStudioSession();
  const { isInteracting } = useMotionMode();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Lock desktop html/body overflow ONLY while inside the Dashboard Stage
  useEffect(() => {
    document.documentElement.classList.add('rf-v2-stage-lock');
    return () => {
      document.documentElement.classList.remove('rf-v2-stage-lock');
    };
  }, []);

  return (
    <div
      className={`relative w-full min-h-screen md:h-dvh md:overflow-hidden flex font-body p-2.5 sm:p-[14px] gap-[14px] ${
        isInteracting ? 'is-interacting' : ''
      }`}
      style={{ backgroundColor: 'var(--rf-app-frame)', color: 'var(--rf-app-line)' }}
    >
      {/* Living Desk Background (Blobs + WorldStill Camera + Specks/Props Canvas + Grain) */}
      <DeskBackground pathname={location.pathname} tone="studio" isDetecting={isDetecting} />

      {/* Left Fixed/Collapsible Slab Rail */}
      <div className="relative z-10 flex shrink-0">
        <Rail />
      </div>

      {/* Right Stage Column: Transparent TopBar over Teal Desk + Floating Sheet Canvas */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col h-full gap-2">
        <TopBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        {healthStatus === 'offline' && (
          <div
            role="status"
            className="shrink-0 flex items-center justify-between gap-3 px-3.5 py-1.5 rounded-[10px] border-[1.5px]"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--rf-cream) 54%, transparent)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              borderColor: 'color-mix(in srgb, var(--rf-ink) 45%, transparent)',
            }}
          >
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-medium text-app-line">
              <DashboardIcon name="offline" size={14} className="opacity-75" />
              <span>Offline mode: sample rooms only · backend API not reachable.</span>
            </span>
            <button
              type="button"
              onClick={refreshHealth}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border font-mono text-[11px] font-semibold text-app-line cursor-pointer transition-colors hover:bg-rf-white"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--rf-white) 55%, transparent)',
                borderColor: 'color-mix(in srgb, var(--rf-ink) 50%, transparent)',
              }}
            >
              <DashboardIcon name="refresh" size={12} />
              <span>Retry</span>
            </button>
          </div>
        )}

        <main
          ref={stageContentRef as React.RefObject<HTMLElement>}
          className="flex-1 min-h-0 flex flex-col overflow-visible md:overflow-hidden"
          style={{ willChange: 'transform, opacity' }}
        >
          <Outlet />
        </main>
      </div>

      <CommandPalette />
      <MobileOverlayMenu open={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
      <Cursor />
    </div>
  );
};

const ShellWithTransitions: React.FC = () => {
  const stageContentRef = useRef<HTMLDivElement | null>(null);
  return (
    <TransitionProvider stageContentRef={stageContentRef}>
      <SessionBridge stageContentRef={stageContentRef} />
    </TransitionProvider>
  );
};

const SessionBridge: React.FC<{
  stageContentRef: React.RefObject<HTMLDivElement | null>;
}> = ({ stageContentRef }) => {
  const { go } = useTransition();
  return (
    <StudioSessionProvider triggerForwardWipe={(toPath) => go(toPath, 'forward')}>
      <StageFrame stageContentRef={stageContentRef} />
    </StudioSessionProvider>
  );
};

export const AppShell: React.FC = () => (
  <ToastProvider>
    <MotionModeProvider>
      <ShellWithTransitions />
    </MotionModeProvider>
  </ToastProvider>
);
