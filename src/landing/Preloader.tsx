import React, { useEffect, useState } from 'react';
import { usePrefersReducedMotion } from '../components/HandDrawn';

export const Preloader: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(() => {
    if (typeof window === 'undefined') return false;
    return !sessionStorage.getItem('rf_preloaded');
  });

  useEffect(() => {
    if (!visible) {
      onDone();
      return;
    }
    const finish = () => {
      sessionStorage.setItem('rf_preloaded', '1');
      setVisible(false);
      onDone();
    };
    const t = window.setTimeout(finish, reduced ? 200 : 1100);
    const onKeyOrClick = () => finish();
    window.addEventListener('keydown', onKeyOrClick, { once: true });
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKeyOrClick);
    };
  }, [visible, reduced, onDone]);

  if (!visible) return null;

  return (
    <div
      onClick={() => {
        sessionStorage.setItem('rf_preloaded', '1');
        setVisible(false);
        onDone();
      }}
      className="fixed inset-0 z-50 bg-rf-bg flex flex-col items-center justify-center cursor-pointer"
      aria-label="Loading RoomFit AI"
    >
      <svg
        width="76"
        height="76"
        viewBox="0 0 64 64"
        fill="none"
        style={{ filter: 'url(#rf-hand-drawn)' }}
      >
        <rect
          x="10"
          y="12"
          width="44"
          height="40"
          rx="4"
          stroke="var(--rf-ink)"
          strokeWidth="2.5"
          strokeDasharray="170"
          strokeDashoffset="0"
        >
          {!reduced && (
            <animate
              attributeName="stroke-dashoffset"
              from="170"
              to="0"
              dur="0.8s"
              fill="freeze"
            />
          )}
        </rect>
        <path
          d="M10 30H34V52"
          stroke="var(--rf-accent)"
          strokeWidth="2.5"
          strokeDasharray="60"
          strokeDashoffset="0"
        >
          {!reduced && (
            <animate
              attributeName="stroke-dashoffset"
              from="60"
              to="0"
              dur="0.6s"
              begin="0.2s"
              fill="freeze"
            />
          )}
        </path>
      </svg>
      <span className="mt-3 font-mono text-xs tracking-widest uppercase text-rf-muted">
        ROOMFIT AI
      </span>
    </div>
  );
};
