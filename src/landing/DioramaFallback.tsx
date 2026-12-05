import React, { useState } from 'react';
import { RoomCanvas } from '../components/RoomCanvas';
import { SAMPLE_PRESETS, buildPresetLayouts } from '../data/presets';
import type { DesignMovement } from '../types/roomfit';

const DEFAULT_PRESET = SAMPLE_PRESETS[0];
const DEFAULT_LAYOUT = buildPresetLayouts(
  DEFAULT_PRESET.detectedItems
    .filter((d) => d.included)
    .map((d) => ({
      id: d.id,
      catalogId: d.catalogId,
      name: d.name,
      category: d.category,
      widthM: d.widthM,
      depthM: d.depthM,
      heightM: d.heightM,
      shape: 'sofa',
      colorRole: 'primary',
      x: d.x,
      y: d.y,
      rotation: d.rotation,
    })),
  DEFAULT_PRESET.dimensions,
  DEFAULT_PRESET.openings
)[0];

export const DioramaFallback: React.FC<{
  movement: DesignMovement;
  dollying?: boolean;
}> = ({ movement, dollying = false }) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`w-full h-full flex items-center justify-center transition-transform duration-700 ease-rf-in-out ${
        dollying ? 'scale-110 -rotate-6' : 'scale-100 rotate-0'
      }`}
    >
      {!imgFailed ? (
        <img
          src="/backdrops/world.webp"
          alt="RoomFit AI floating miniature room planet"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain pointer-events-none select-none"
        />
      ) : (
        <div className="relative w-[min(86vw,540px)] aspect-square flex items-center justify-center">
          {/* Procedural Abeto-palette island SVG fallback */}
          <svg
            viewBox="0 0 400 400"
            className="w-full h-full"
            aria-label="RoomFit AI miniature room planet"
          >
            <circle cx="200" cy="210" r="152" fill="var(--rf-sage)" stroke="var(--rf-ink)" strokeWidth="4" />
            <ellipse cx="200" cy="185" rx="146" ry="126" fill="var(--rf-leaf)" stroke="var(--rf-ink)" strokeWidth="4" />
            <ellipse cx="195" cy="182" rx="56" ry="40" fill="var(--rf-sea-deep)" stroke="var(--rf-ink)" strokeWidth="3" />
            {/* Brick tower left */}
            <rect x="78" y="136" width="34" height="52" fill="var(--rf-brick)" stroke="var(--rf-ink)" strokeWidth="3" />
            <polygon points="74,136 95,108 116,136" fill="var(--rf-orange)" stroke="var(--rf-ink)" strokeWidth="3" />
            {/* Trees */}
            <polygon points="118,132 132,96 146,132" fill="var(--rf-forest)" stroke="var(--rf-ink)" strokeWidth="2.5" />
            <polygon points="274,148 290,108 306,148" fill="var(--rf-forest)" stroke="var(--rf-ink)" strokeWidth="2.5" />
          </svg>
          <div className="absolute inset-x-10 top-12 bottom-20 pointer-events-none">
            <RoomCanvas
              dimensions={DEFAULT_PRESET.dimensions}
              openings={DEFAULT_PRESET.openings}
              items={DEFAULT_LAYOUT.items}
              movement={movement}
              viewMode="3d"
            />
          </div>
          <div className="absolute bottom-8 font-slab text-2xl sm:text-3xl tracking-widest text-rf-cream drop-shadow-[0_2px_0_var(--rf-ink)] select-none">
            ROOM / FIT
          </div>
        </div>
      )}
    </div>
  );
};
