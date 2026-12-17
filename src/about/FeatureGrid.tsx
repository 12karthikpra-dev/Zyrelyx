import React from 'react';
import { PixelIcon, type PixelIconName } from './PixelIcons';

const FEATURES: Array<{
  icon: PixelIconName;
  title: string;
  body: string;
}> = [
  {
    icon: 'sparkles',
    title: 'GET INTO THE ROOM',
    body: 'Drop a floor plan image or pick a calibrated room preset. Everything is sized locally in metres with no upload wait.',
  },
  {
    icon: 'bubble',
    title: 'FIND THE STYLE',
    body: 'Switch across twenty historical and modern design movements. Floors, walls, rugs, curtains, and furniture palettes shift together.',
  },
  {
    icon: 'heart',
    title: 'DESIGN WITH CARE',
    body: 'See ninety-centimetre walkways, door swing arcs, wall margins, and window daylight beams drawn directly onto the plan.',
  },
  {
    icon: 'bulb',
    title: 'MAKE IT FIT',
    body: 'Drag and rotate furniture in isometric 3D or 2D, watch the ergonomic score update live, and export a scaled sheet.',
  },
];

export const FeatureGrid: React.FC = () => {
  return (
    <section aria-labelledby="features-heading" className="py-12 sm:py-20">
      <h2 id="features-heading" className="sr-only">
        How LAYR Works
      </h2>
      <div className="lg:pl-[33%]">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-12 lg:gap-x-20 gap-y-12 sm:gap-y-16 max-w-4xl">
          {FEATURES.map((item) => (
            <div key={item.title} className="space-y-3">
              <PixelIcon name={item.icon} size={22} />
              <h3 className="font-grotesk font-light uppercase text-xl sm:text-[2vw] leading-[1.1] tracking-[-0.01em] text-rf-ink">
                {item.title}
              </h3>
              <p className="font-sans text-[15px] leading-relaxed text-rf-ink opacity-85 max-w-xs">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};
