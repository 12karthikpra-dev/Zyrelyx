import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DiagonalWipe } from '../../components/DiagonalWipe';
import { HouseLoader } from '../../components/HouseLoader';
import { useMotionMode } from '../stage/MotionMode';

export type TransitionKind = 'forward' | 'quick' | 'open-project' | 'overlay' | 'lab';

interface TransitionContextValue {
  go: (to: string, kind?: TransitionKind) => void;
  transitioning: boolean;
  skipTransition: () => void;
}

const TransitionContext = createContext<TransitionContextValue | null>(null);

export const TransitionProvider: React.FC<{
  stageContentRef: React.RefObject<HTMLDivElement | null>;
  children: React.ReactNode;
}> = ({ stageContentRef, children }) => {
  const navigate = useNavigate();
  const { effectiveMode, isSmallScreen, reducedMotion, setSpecksBoost } = useMotionMode();

  const [wipeActive, setWipeActive] = useState(false);
  const [wipeDir, setWipeDir] = useState<'in' | 'out'>('in');
  const [wipeColor, setWipeColor] = useState('var(--rf-cream)');
  const [wipeDur, setWipeDur] = useState(500);
  const [showLoader, setShowLoader] = useState(false);
  const [transitioning, setTransitioning] = useState(false);

  const lockRef = useRef(false);
  const timersRef = useRef<number[]>([]);
  const tlRef = useRef<{ kill: () => void } | null>(null);
  const destRef = useRef<string | null>(null);

  const clearAll = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    tlRef.current?.kill();
    tlRef.current = null;
    if (stageContentRef.current) {
      stageContentRef.current.style.transform = '';
      stageContentRef.current.style.opacity = '';
    }
    setSpecksBoost(1);
    setWipeActive(false);
    setShowLoader(false);
    setTransitioning(false);
    lockRef.current = false;
  }, [setSpecksBoost, stageContentRef]);

  const skipTransition = useCallback(() => {
    if (!lockRef.current) return;
    const dest = destRef.current;
    clearAll();
    if (dest) navigate(dest);
  }, [clearAll, navigate]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && lockRef.current) {
        skipTransition();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearAll();
    };
  }, [clearAll, skipTransition]);

  const go = useCallback(
    (to: string, kind: TransitionKind = 'forward') => {
      if (lockRef.current) return;
      destRef.current = to;

      // Immediate / Off / Reduced Motion: crisp 150ms cross-fade, zero rotation/scale
      if (reducedMotion || effectiveMode === 'off') {
        lockRef.current = true;
        setTransitioning(true);
        const content = stageContentRef.current;
        if (content) content.style.opacity = '0.35';
        const t1 = window.setTimeout(() => {
          navigate(to);
          if (content) content.style.opacity = '1';
          clearAll();
        }, 140);
        timersRef.current.push(t1);
        return;
      }

      // Rail / subtle switch without diagonal wipe
      if (kind === 'overlay') {
        navigate(to);
        return;
      }

      // Dark wipe for Lab OR Quick mode / Small screen
      const isQuick = kind === 'quick' || effectiveMode === 'calm' || isSmallScreen;
      const isLab = kind === 'lab';
      setWipeColor(isLab ? 'var(--rf-lab-panel)' : 'var(--rf-cream)');

      if (isQuick) {
        lockRef.current = true;
        setTransitioning(true);
        setWipeDur(300);
        setWipeDir('in');
        setWipeActive(true);
        const tSwap = window.setTimeout(() => {
          navigate(to);
          setWipeDir('out');
        }, 300);
        const tDone = window.setTimeout(() => {
          clearAll();
        }, 620);
        timersRef.current.push(tSwap, tDone);
        return;
      }

      // Full "The Swing" Timeline (~1.25s, Section 6.1):
      // 0..120ms: specks whoosh x3 + press
      // 100..700ms: stage sheets scale 1->0.94, rotate -2.5deg, drift -4vw, fade
      // 450..950ms: diagonal cream wipe rises bottom-right
      // ~900ms: route swap under cover (optional loader briefly)
      // 950..1350ms: wipe continues off top-left & sheets reveal
      lockRef.current = true;
      setTransitioning(true);
      setSpecksBoost(3);
      setWipeDur(480);

      import('gsap').then(({ default: gsap }) => {
        if (!lockRef.current) return;
        const content = stageContentRef.current;
        if (content) {
          const tl = gsap.timeline();
          tlRef.current = tl;
          tl.to(
            content,
            {
              scale: kind === 'open-project' ? 1.03 : 0.94,
              rotation: kind === 'open-project' ? 0 : -2.5,
              x: kind === 'open-project' ? 0 : '-4vw',
              opacity: 0,
              duration: 0.58,
              ease: 'power2.in',
            },
            0.08,
          );
        }

        const tWipeIn = window.setTimeout(() => {
          setWipeDir('in');
          setWipeActive(true);
        }, 420);

        const tLoader = window.setTimeout(() => {
          setShowLoader(true);
        }, 720);

        const tSwap = window.setTimeout(() => {
          navigate(to);
          setShowLoader(false);
          setSpecksBoost(1);
          if (stageContentRef.current) {
            stageContentRef.current.style.transform = '';
            stageContentRef.current.style.opacity = '1';
          }
          setWipeDir('out');
        }, 900);

        const tFinish = window.setTimeout(() => {
          clearAll();
        }, 1420);

        timersRef.current.push(tWipeIn, tLoader, tSwap, tFinish);
      });
    },
    [
      clearAll,
      effectiveMode,
      isSmallScreen,
      navigate,
      reducedMotion,
      setSpecksBoost,
      stageContentRef,
    ],
  );

  return (
    <TransitionContext.Provider value={{ go, transitioning, skipTransition }}>
      {children}

      {/* Diagonal cream/lab wipe */}
      <DiagonalWipe
        active={wipeActive}
        direction={wipeDir}
        color={wipeColor}
        durationMs={wipeDur}
      />

      {/* Brief HouseLoader during hold + click-to-skip */}
      {transitioning && (
        <div
          onClick={skipTransition}
          title="Click or press Esc to skip transition"
          className="fixed inset-0 z-[65] flex items-center justify-center cursor-pointer"
          style={{ pointerEvents: showLoader ? 'auto' : 'none' }}
        >
          {showLoader && <HouseLoader label="LOADING" />}
        </div>
      )}
    </TransitionContext.Provider>
  );
};

export function useTransition(): TransitionContextValue {
  const ctx = useContext(TransitionContext);
  if (!ctx) {
    throw new Error('useTransition must be used inside TransitionProvider');
  }
  return ctx;
}
