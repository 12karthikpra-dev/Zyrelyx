import React from 'react';
import { Slab } from '../components/Slab';

interface BeginButtonProps {
  onBegin: () => void;
  onTrySample: () => void;
  transitioning?: boolean;
}

export const BeginButton: React.FC<BeginButtonProps> = ({
  onBegin,
  onTrySample,
  transitioning = false,
}) => {
  return (
    <div className="flex flex-col items-center gap-2 text-center">
      <Slab
        variant="primary"
        size="lg"
        tiltDeg={-1}
        onClick={onBegin}
        disabled={transitioning}
      >
        {transitioning ? 'ENTERING' : 'BEGIN'}
      </Slab>

      <button
        type="button"
        onClick={onTrySample}
        className="font-mono text-[11px] sm:text-xs text-rf-ink underline underline-offset-4 hover:opacity-75 transition-opacity py-1 px-2 min-h-[32px]"
      >
        Try a sample room
      </button>

      <p className="font-display text-sm sm:text-base font-bold tracking-wide text-rf-ink">
        Imagine It. Arrange It. Live It
      </p>

      <p className="font-mono text-[11px] text-rf-ink/85 max-w-xs">
        Upload a floor plan. Try 17 design styles. Stays in your browser.
      </p>
    </div>
  );
};
