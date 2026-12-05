import React, { useEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../components/HandDrawn';
import { PixelAvatar } from './PixelAvatar';
import { GROUP_PHOTO, TEAM } from './team';

export const TeamBand: React.FC = () => {
  const reduced = usePrefersReducedMotion();
  const bandRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [groupImgOk, setGroupImgOk] = useState(true);

  useEffect(() => {
    if (reduced) return;
    let ctxRevert: (() => void) | null = null;

    (async () => {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
      ]);
      gsap.registerPlugin(ScrollTrigger);

      const band = bandRef.current;
      const inner = innerRef.current;
      if (!band || !inner) return;

      const ctx = gsap.context(() => {
        gsap.fromTo(
          band,
          { clipPath: 'inset(38% 0% 0% 0%)' },
          {
            clipPath: 'inset(0% 0% 0% 0%)',
            ease: 'power2.out',
            scrollTrigger: {
              trigger: band,
              start: 'top 90%',
              end: 'top 35%',
              scrub: 0.5,
            },
          }
        );

        gsap.fromTo(
          inner,
          { scale: 1.18, y: 40 },
          {
            scale: 1,
            y: 0,
            ease: 'power2.out',
            scrollTrigger: {
              trigger: band,
              start: 'top 90%',
              end: 'top 35%',
              scrub: 0.5,
            },
          }
        );
      });
      ctxRevert = () => ctx.revert();
    })();

    return () => ctxRevert?.();
  }, [reduced]);

  return (
    <section aria-label="Team band" className="py-6 sm:py-10">
      <div
        ref={bandRef}
        className="relative w-full h-[38vh] sm:h-[55vh] overflow-hidden border border-rf-ink"
        style={{
          background:
            'radial-gradient(circle at 56% 32%, var(--rf-cream) 0%, transparent 45%), linear-gradient(120deg, var(--rf-sun) 0%, var(--rf-orange) 100%)',
        }}
      >
        <div
          ref={innerRef}
          className="w-full h-full flex items-end justify-center pt-8 px-4"
        >
          {groupImgOk ? (
            <img
              src={GROUP_PHOTO}
              alt="RoomFit AI team group"
              loading="lazy"
              onError={() => setGroupImgOk(false)}
              className="max-h-full object-contain"
            />
          ) : (
            <div className="flex items-end justify-center gap-2 sm:gap-6 pb-4">
              {TEAM.map((member, i) => (
                <div
                  key={member.id}
                  className="-mx-1 sm:mx-0 flex flex-col items-center"
                  style={{ transform: `translateY(${i % 2 === 0 ? 0 : 8}px)` }}
                >
                  <div className="p-2 rounded-[4px] bg-rf-cream border-2 border-rf-ink shadow-[0_4px_0_var(--rf-ink)]">
                    <PixelAvatar
                      skin={member.pixel.skin}
                      hair={member.pixel.hair}
                      top={member.pixel.top}
                      className="w-16 h-22 sm:w-28 sm:h-36"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
