import React from 'react';
import { PixelIcon } from './PixelIcons';

const LOG_ENTRIES = [
  {
    id: 'scoring',
    badge: 'Scoring',
    title: 'Live ergonomic scoring',
    meta: 'Spatial math · v1.0',
    thumb: '/backdrops/bauhaus.webp',
  },
  {
    id: 'movements',
    badge: '3D',
    title: '17 design movements',
    meta: 'World & finishes · v1.0',
    thumb: '/backdrops/art-deco.webp',
  },
  {
    id: 'overlays',
    badge: 'Overlays',
    title: 'Walkway and daylight overlays',
    meta: 'Clearance geometry · v1.0',
    thumb: '/backdrops/scandinavian-modern.webp',
  },
  {
    id: 'export',
    badge: 'Export',
    title: 'PNG and PDF export sheet',
    meta: 'Title block · In progress',
    thumb: '/backdrops/mid-century-modern.webp',
  },
];

export const BuildLog: React.FC = () => {
  return (
    <section id="build-log" aria-labelledby="buildlog-heading" className="py-12 sm:py-20 space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2
          id="buildlog-heading"
          className="font-grotesk font-light uppercase text-[clamp(30px,3.6vw,58px)] leading-[1.05] tracking-[-0.01em] text-rf-ink"
        >
          BUILD LOG
        </h2>
        <a
          href="#build-log"
          className="px-4 py-1.5 rounded-full border border-rf-ink text-[11px] font-mono uppercase text-rf-ink hover:bg-rf-sun transition-colors min-h-[36px] inline-flex items-center"
        >
          VIEW ALL
        </a>
      </div>

      <div className="divide-y divide-rf-ink/35 border-y border-rf-ink/35">
        {LOG_ENTRIES.map((entry) => (
          <a
            key={entry.id}
            href={`#build-${entry.id}`}
            className="group py-5 flex flex-col sm:flex-row sm:items-center gap-5 text-rf-ink"
          >
            {/* Thumbnail 190x110 with blur + eye + READ hover */}
            <div className="relative w-full sm:w-[190px] h-[110px] shrink-0 overflow-hidden rounded-[4px] border border-rf-ink bg-rf-cream">
              <img
                src={entry.thumb}
                alt={`${entry.title} preview`}
                loading="lazy"
                className="w-full h-full object-cover transition-all duration-200 group-hover:blur-[6px] group-hover:scale-105"
              />
              <span className="absolute top-2 right-2 px-2 py-0.5 rounded-[2px] bg-rf-cream text-rf-ink font-mono text-[10px] uppercase border border-rf-ink">
                {entry.badge}
              </span>

              <div
                className="absolute inset-0 flex items-center justify-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity duration-200"
                style={{ backgroundColor: 'color-mix(in srgb, var(--rf-ink) 55%, transparent)' }}
              >
                <PixelIcon name="eye" size={18} color="var(--rf-cream)" />
                <span className="font-mono text-xs uppercase tracking-wider text-rf-cream font-semibold">
                  READ
                </span>
              </div>
            </div>

            <div className="flex-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-sans text-[18px] font-normal text-rf-ink group-hover:underline">
                  {entry.title}
                </h3>
                <div className="font-mono text-xs text-rf-ink opacity-70 mt-1">
                  {entry.meta}
                </div>
              </div>
              <PixelIcon name="arrow" size={16} />
            </div>
          </a>
        ))}
      </div>
    </section>
  );
};
