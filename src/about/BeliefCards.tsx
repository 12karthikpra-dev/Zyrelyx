import React from 'react';
import { PixelIcon, type PixelIconName } from './PixelIcons';

const BELIEFS: Array<{
  icon: PixelIconName;
  statement: string;
  author: string;
  role: string;
}> = [
  {
    icon: 'ruler',
    statement:
      'Ergonomics should be drawn directly on the floor plan—walkways, door arcs, and daylight beams—rather than hidden behind opaque scores.',
    author: 'SUMEDH K',
    role: 'FRONTEND & INTERACTIVE UI',
  },
  {
    icon: 'sparkles',
    statement:
      'History gives every room texture. Switching from Bauhaus to Art Deco transforms material warmth, proportion, and finish together.',
    author: 'TARUNIKA',
    role: 'DESIGN MOVEMENTS & DATASET',
  },
  {
    icon: 'heart',
    statement:
      'Curated room datasets and historical movement palettes help turn real floor plans into balanced, livable layouts.',
    author: 'AMRITHA',
    role: 'DESIGN MOVEMENTS & DATASET',
  },
];

export const BeliefCards: React.FC = () => {
  return (
    <section aria-labelledby="beliefs-heading" className="py-12 sm:py-20 space-y-8">
      <h2
        id="beliefs-heading"
        className="font-grotesk font-light uppercase text-[clamp(30px,3.6vw,58px)] leading-[1.05] tracking-[-0.01em] text-rf-ink"
      >
        WHAT WE BELIEVE
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {BELIEFS.map((b) => (
          <article
            key={b.author}
            className="rounded-[8px] p-6 flex flex-col justify-between gap-4 border border-rf-ink/15"
            style={{ backgroundColor: 'var(--rf-about-card)' }}
          >
            <div className="space-y-4">
              <PixelIcon name={b.icon} size={22} />
              <p className="font-sans text-[14px] leading-relaxed text-rf-ink">
                {b.statement}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
};
