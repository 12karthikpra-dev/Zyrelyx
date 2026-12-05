import React, { Suspense, lazy, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DiagonalWipe } from '../components/DiagonalWipe';
import { Grain } from '../components/Grain';
import { usePrefersReducedMotion } from '../components/HandDrawn';
import { HouseLoader } from '../components/HouseLoader';
import { MovementSelector } from '../components/MovementSelector';
import { Specks } from '../components/Specks';
import { useProject } from '../context/ProjectContext';
import { DESIGN_MOVEMENTS } from '../data/movements';
import { BeginButton } from '../landing/BeginButton';
import { DioramaFallback } from '../landing/DioramaFallback';

const LazyDioramaScene = lazy(() => import('../landing/DioramaScene'));
const LazyAboutPage = lazy(() => import('./AboutPage'));

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectedMovement, selectMovement, loadSamplePreset } = useProject();
  const reduced = usePrefersReducedMotion();

  const [cyclingPaused, setCyclingPaused] = useState(false);
  const [selectorOpen, setSelectorOpen] = useState(false);
  const [pressing, setPressing] = useState(false);
  const [dollying, setDollying] = useState(false);
  const [wipeIn, setWipeIn] = useState(false);
  const [showExitLoader, setShowExitLoader] = useState(false);
  const [mintTint, setMintTint] = useState(false);

  // First-visit entry reveal
  const [entryState, setEntryState] = useState<'loading' | 'wiping' | 'done'>(() => {
    if (typeof window === 'undefined') return 'done';
    return sessionStorage.getItem('rf_entered_v2') ? 'done' : 'loading';
  });

  const [useFallback, setUseFallback] = useState(
    () => reduced || typeof window === 'undefined' || window.innerWidth < 640 || !hasWebGL()
  );

  useEffect(() => {
    if (entryState !== 'loading') return;
    const finish = () => {
      sessionStorage.setItem('rf_entered_v2', '1');
      if (reduced) {
        setEntryState('done');
        return;
      }
      setEntryState('wiping');
      window.setTimeout(() => setEntryState('done'), 700);
    };
    const t = window.setTimeout(finish, reduced ? 150 : 650);
    const skip = () => finish();
    window.addEventListener('keydown', skip, { once: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', skip);
    };
  }, [entryState, reduced]);

  // Cycle room interior movement every 5s (world colours never change)
  useEffect(() => {
    if (reduced || cyclingPaused || selectorOpen || dollying) return;
    const id = window.setInterval(() => {
      const idx = DESIGN_MOVEMENTS.findIndex((m) => m.id === selectedMovement.id);
      const next = DESIGN_MOVEMENTS[(idx + 1) % DESIGN_MOVEMENTS.length];
      selectMovement(next.id);
    }, 5000);
    return () => window.clearInterval(id);
  }, [cyclingPaused, dollying, reduced, selectMovement, selectedMovement.id, selectorOpen]);

  const runBeginSequence = (afterNav: () => void) => {
    if (reduced) {
      setWipeIn(true);
      window.setTimeout(() => {
        afterNav();
      }, 200);
      return;
    }

    // Section 5.6 exact timing table
    setPressing(true); // t = 0-150ms: button presses, specks speed up
    window.setTimeout(() => {
      setDollying(true); // t = 100-900ms: camera dolly + 12deg roll, planet left, letters right
    }, 100);
    window.setTimeout(() => {
      setMintTint(true);
      setWipeIn(true); // t = 500-1200ms: white diagonal wipe rises
    }, 500);
    window.setTimeout(() => {
      setShowExitLoader(true); // t = 1300-1700ms: HouseLoader fades in on white
    }, 1300);
    window.setTimeout(() => {
      afterNav(); // >= 1900ms (min 600ms loader visible)
    }, 1950);
  };

  const handleBegin = () => {
    runBeginSequence(() => navigate('/app'));
  };

  const handleTrySample = () => {
    loadSamplePreset('nordic-living');
    runBeginSequence(() => navigate('/review'));
  };

  const scrollToAbout = () => {
    const target = document.getElementById('our-story');
    if (target) {
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
    } else {
      window.scrollTo({ top: window.innerHeight, behavior: reduced ? 'auto' : 'smooth' });
    }
  };

  return (
    <div className="relative w-full overflow-x-hidden">
      {/* Full-viewport 3D Diorama Hero */}
      <section
        aria-label="RoomFit 3D World"
        className="relative z-10 w-full h-[100dvh] overflow-hidden select-none transition-colors duration-700"
        style={{ backgroundColor: mintTint ? 'var(--rf-sea-light)' : 'var(--rf-sea)' }}
      >
        {/* Drifting specks & 24fps film grain scoped strictly inside hero */}
        <Specks count={75} speedMultiplier={pressing ? 2.6 : 1} />
        <Grain opacity={0.06} className="!absolute" />

        {/* Full-viewport centred 3D world (no header, no text column) */}
        <div className="absolute inset-0 flex items-center justify-center">
          {useFallback ? (
            <DioramaFallback movement={selectedMovement} dollying={dollying} />
          ) : (
            <Suspense fallback={<DioramaFallback movement={selectedMovement} dollying={dollying} />}>
              <LazyDioramaScene
                movement={selectedMovement}
                dollying={dollying}
                onFpsFallback={() => setUseFallback(true)}
              />
            </Suspense>
          )}
        </div>

        {/* Top-left: Small Movement Chip */}
        <div
          className="absolute top-5 left-5 z-30"
          onMouseEnter={() => setCyclingPaused(true)}
          onMouseLeave={() => setCyclingPaused(false)}
        >
          <button
            type="button"
            onClick={() => setSelectorOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-[3px] bg-rf-cream border-2 border-rf-ink text-xs font-mono text-rf-ink hover:-translate-y-0.5 transition-transform min-h-[36px]"
            title="Change room movement"
          >
            <span
              className="w-2.5 h-2.5 rounded-full border border-rf-ink"
              style={{ backgroundColor: selectedMovement.palette.accent }}
            />
            <span className="font-semibold">{selectedMovement.name}</span>
            <span className="hidden sm:inline text-[10px] opacity-70">
              {selectedMovement.period}
            </span>
          </button>
        </div>

        {/* Bottom-centre (~10vh up): BEGIN Slab */}
        <div className="absolute bottom-[10.5vh] left-1/2 -translate-x-1/2 z-30">
          <BeginButton
            onBegin={handleBegin}
            onTrySample={handleTrySample}
            transitioning={pressing}
          />
        </div>

        {/* Footer Scroll-Down Arrow + Story Quote */}
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex justify-center w-full px-4">
          <button
            type="button"
            onClick={scrollToAbout}
            className="group inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-[1.5px] border-rf-ink hover:bg-rf-sun text-rf-ink cursor-pointer transition-colors"
            style={{ backgroundColor: 'color-mix(in srgb, var(--rf-cream) 90%, transparent)' }}
          >
            <span className="font-mono text-[10px] sm:text-[11px] tracking-[0.04em]">
              Scroll down to discover how we plan rooms
            </span>
            <svg
              aria-hidden="true"
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              className={`shrink-0 ${reduced ? '' : 'animate-bounce'}`}
            >
              <path
                d="M8 2.5V13M8 13L3.5 8.5M8 13L12.5 8.5"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </div>
      </section>

      {/* Scrollable About / Story Section directly below Hero */}
      <Suspense fallback={null}>
        <LazyAboutPage embedded />
      </Suspense>

      {/* Entry reveal overlay (first visit per session) */}
      {entryState !== 'done' && (
        <div
          onClick={() => {
            sessionStorage.setItem('rf_entered_v2', '1');
            setEntryState('done');
          }}
          className="fixed inset-0 z-50 cursor-pointer"
        >
          <DiagonalWipe
            active={entryState === 'loading'}
            direction="out"
            color="var(--rf-white)"
            durationMs={700}
          />
          {entryState === 'loading' && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-rf-white">
              <HouseLoader />
            </div>
          )}
        </div>
      )}

      {/* Exit transition wipe + HouseLoader */}
      <DiagonalWipe active={wipeIn} direction="in" color="var(--rf-white)" durationMs={700} />
      {showExitLoader && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-rf-white transition-opacity duration-300 opacity-100">
          <HouseLoader />
        </div>
      )}

      {/* Movement Selector Modal */}
      <MovementSelector
        mode="modal-only"
        openExternal={selectorOpen}
        onCloseExternal={() => setSelectorOpen(false)}
      />

      <noscript>
        <div className="fixed inset-0 z-50 bg-rf-sea flex items-center justify-center p-6 text-center font-mono text-sm text-rf-ink">
          RoomFit AI requires JavaScript to run the interactive 3D room planner in your browser.
        </div>
      </noscript>
    </div>
  );
};
