import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../../components/HandDrawn';
import { useToast } from '../components/Toast';

export type MotionLevel = 'full' | 'calm' | 'off';

export interface MotionModeContextValue {
  motionMode: MotionLevel;
  setMotionMode: (mode: MotionLevel) => void;
  cycleMotionMode: () => void;
  effectiveMode: MotionLevel;
  isInteracting: boolean;
  beginInteracting: () => void;
  endInteracting: () => void;
  isSmallScreen: boolean;
  reducedMotion: boolean;
  specksBoost: number;
  setSpecksBoost: (mult: number) => void;
  degradeStage: number; // 0 = normal, 1 = no props, 2 = half specks, 3 = 3 blobs + calm
  reportDegrade: () => void;
}

const STORAGE_KEY = 'roomfit_motion_mode_v2';

const MotionModeContext = createContext<MotionModeContextValue | null>(null);

export const MotionModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const reducedMotion = usePrefersReducedMotion();
  const { pushToast } = useToast();

  const [motionMode, setMotionModeState] = useState<MotionLevel>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as MotionLevel | null;
      return saved === 'full' || saved === 'calm' || saved === 'off' ? saved : 'full';
    } catch {
      return 'full';
    }
  });

  const [isInteracting, setIsInteracting] = useState(false);
  const [specksBoost, setSpecksBoost] = useState(1);
  const [degradeStage, setDegradeStage] = useState(0);
  const degradedToastShown = useRef(false);
  const endTimerRef = useRef<number | null>(null);

  const [isSmallScreen, setIsSmallScreen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 900 || window.innerHeight < 640 : false,
  );

  useEffect(() => {
    const check = () => {
      setIsSmallScreen(window.innerWidth < 900 || window.innerHeight < 640);
    };
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const setMotionMode = useCallback((mode: MotionLevel) => {
    setMotionModeState(mode);
    setDegradeStage(0);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore storage failure
    }
  }, []);

  const cycleMotionMode = useCallback(() => {
    setMotionMode(
      motionMode === 'full' ? 'calm' : motionMode === 'calm' ? 'off' : 'full',
    );
  }, [motionMode, setMotionMode]);

  const beginInteracting = useCallback(() => {
    if (endTimerRef.current) {
      window.clearTimeout(endTimerRef.current);
      endTimerRef.current = null;
    }
    setIsInteracting(true);
  }, []);

  const endInteracting = useCallback(() => {
    if (endTimerRef.current) window.clearTimeout(endTimerRef.current);
    endTimerRef.current = window.setTimeout(() => {
      setIsInteracting(false);
      endTimerRef.current = null;
    }, 300);
  }, []);

  useEffect(() => {
    return () => {
      if (endTimerRef.current) window.clearTimeout(endTimerRef.current);
    };
  }, []);

  const reportDegrade = useCallback(() => {
    setDegradeStage((prev) => {
      if (prev >= 3) return prev;
      const next = prev + 1;
      if (next === 3 && !degradedToastShown.current) {
        degradedToastShown.current = true;
        pushToast({
          title: 'Background simplified for smoother editing',
          tone: 'info',
        });
      }
      return next;
    });
  }, [pushToast]);

  const effectiveMode: MotionLevel = reducedMotion
    ? 'off'
    : degradeStage >= 3 && motionMode === 'full'
    ? 'calm'
    : motionMode;

  return (
    <MotionModeContext.Provider
      value={{
        motionMode,
        setMotionMode,
        cycleMotionMode,
        effectiveMode,
        isInteracting,
        beginInteracting,
        endInteracting,
        isSmallScreen,
        reducedMotion,
        specksBoost,
        setSpecksBoost,
        degradeStage,
        reportDegrade,
      }}
    >
      {children}
    </MotionModeContext.Provider>
  );
};

export function useMotionMode(): MotionModeContextValue {
  const ctx = useContext(MotionModeContext);
  if (!ctx) {
    throw new Error('useMotionMode must be used inside MotionModeProvider');
  }
  return ctx;
}
