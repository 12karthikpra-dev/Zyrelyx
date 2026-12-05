import React from 'react';
import { DESIGN_MOVEMENTS } from '../data/movements';

const FEATURED_IDS = [
  'renaissance',
  'baroque',
  'art-deco',
  'bauhaus',
  'de-stijl',
  'modernism',
  'scandinavian-modern',
  'mid-century-modern',
  'minimalism',
  'memphis-design',
];

const FLAVOURS: Record<string, string> = {
  renaissance: 'font-serif tracking-widest uppercase',
  baroque: 'font-serif italic tracking-wide',
  'art-deco': 'font-grotesk tracking-[0.22em] uppercase',
  bauhaus: 'font-display font-bold tracking-tight uppercase',
  'de-stijl': 'font-mono font-bold tracking-widest uppercase',
  modernism: 'font-grotesk font-light tracking-normal uppercase',
  'scandinavian-modern': 'font-sans font-light tracking-wide',
  'mid-century-modern': 'font-display font-semibold tracking-tight',
  minimalism: 'font-sans font-light tracking-[0.26em] uppercase',
  'memphis-design': 'font-slab tracking-wider uppercase',
};

export const MovementWordmarks: React.FC = () => {
  const items = FEATURED_IDS.map(
    (id) => DESIGN_MOVEMENTS.find((m) => m.id === id) ?? DESIGN_MOVEMENTS[0]
  );

  return (
    <section aria-labelledby="s1-caption" className="py-12 sm:py-16">
      <div
        id="s1-caption"
        className="text-center font-sans text-[11px] uppercase tracking-[0.08em] text-rf-ink opacity-75 mb-12"
      >
        TWENTY WAYS TO FURNISH A ROOM
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-y-12 sm:gap-y-24 gap-x-6 items-center justify-items-center">
        {items.map((m) => (
          <div
            key={m.id}
            className="group relative flex flex-col items-center justify-center text-center min-h-[44px] px-2 cursor-default"
          >
            <span
              className={`text-lg sm:text-xl lg:text-2xl text-rf-ink opacity-80 group-hover:opacity-100 transition-opacity duration-200 ${
                FLAVOURS[m.id] ?? 'font-grotesk uppercase'
              }`}
            >
              {m.name}
            </span>
            <span className="mt-1 font-mono text-[10px] text-rf-ink opacity-0 group-hover:opacity-75 transition-opacity duration-200">
              {m.period}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};
