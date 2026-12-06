import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePrefersReducedMotion } from '../components/HandDrawn';
import { useProject } from '../context/ProjectContext';
import { DESIGN_MOVEMENTS } from '../data/movements';
import { PixelIcon } from './PixelIcons';

export const MovementList: React.FC = () => {
  const { selectMovement, showToast } = useProject();
  const navigate = useNavigate();
  const reduced = usePrefersReducedMotion();

  const [showAll, setShowAll] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [thumbY, setThumbY] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const visibleMovements = showAll ? DESIGN_MOVEMENTS : DESIGN_MOVEMENTS.slice(0, 10);

  useEffect(() => {
    if (reduced) return;
    let ctxRevert: (() => void) | null = null;

    (async () => {
      const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([
        import('gsap'),
        import('gsap/ScrollTrigger'),
      ]);
      gsap.registerPlugin(ScrollTrigger);

      const el = listRef.current;
      if (!el) return;

      const ctx = gsap.context(() => {
        const lines = el.querySelectorAll('.rf-list-hairline');
        gsap.fromTo(
          lines,
          { scaleX: 0 },
          {
            scaleX: 1,
            transformOrigin: 'left center',
            duration: 0.6,
            ease: 'power2.out',
            stagger: 0.04,
            scrollTrigger: { trigger: el, start: 'top 80%', once: true },
          }
        );
      });
      ctxRevert = () => ctx.revert();
    })();

    return () => ctxRevert?.();
  }, [reduced, showAll]);

  const handleRowPointer = (e: React.MouseEvent<HTMLButtonElement>, id: string) => {
    setHoveredId(id);
    if (reduced || !listRef.current) return;
    const listRect = listRef.current.getBoundingClientRect();
    setThumbY(e.clientY - listRect.top - 46);
  };

  return (
    <section id="movements" aria-labelledby="movements-list-heading" className="py-12 sm:py-16">
      <div className="flex items-center justify-between mb-6">
        <h2 id="movements-list-heading" className="font-sans text-[11px] uppercase tracking-[0.06em] text-rf-ink opacity-75">
          SEVENTEEN DESIGN MOVEMENTS
        </h2>
        <button
          type="button"
          onClick={() => setShowAll((s) => !s)}
          className="px-3.5 py-1.5 rounded-full border border-rf-ink text-[11px] font-mono uppercase text-rf-ink hover:bg-rf-sun transition-colors min-h-[36px]"
        >
          {showAll ? 'Show 10' : `Show all ${DESIGN_MOVEMENTS.length}`}
        </button>
      </div>

      <div
        ref={listRef}
        className="relative"
        onMouseLeave={() => setHoveredId(null)}
      >
        {/* Pointer-following floating thumbnail on left edge */}
        {hoveredId && (
          <div
            aria-hidden="true"
            className="hidden md:block pointer-events-none absolute left-2 z-20 w-[280px] h-[92px] overflow-hidden border border-rf-ink bg-rf-cream shadow-md"
            style={{
              top: 0,
              transform: `translate3d(0, ${Math.max(0, thumbY)}px, 0)`,
              transition: reduced ? 'none' : 'transform 150ms ease-out',
            }}
          >
            <img
              src={`/backdrops/${hoveredId}.webp`}
              alt=""
              loading="lazy"
              className="w-full h-full object-cover"
            />
            {/* Forest-green pixel sparkle overlay + 3rd party reference note */}
            <div className="absolute top-2 right-2 p-1 bg-rf-cream/85 rounded-[2px]">
              <PixelIcon name="sparkles" size={16} color="var(--rf-forest)" />
            </div>
            <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-[2px] bg-rf-ink/80 font-mono text-[8.5px] text-white">
              3rd-party style ref
            </span>
          </div>
        )}

        {visibleMovements.map((m) => {
          const isHovered = hoveredId === m.id;
          const dimmed = hoveredId !== null && !isHovered;
          return (
            <div key={m.id} className="relative">
              <div className="rf-list-hairline h-[1px] w-full bg-rf-ink/40" />
              <button
                type="button"
                onMouseEnter={(e) => handleRowPointer(e, m.id)}
                onMouseMove={(e) => handleRowPointer(e, m.id)}
                onFocus={() => setHoveredId(m.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => {
                  selectMovement(m.id);
                  showToast?.(`Selected ${m.name}`);
                  navigate('/');
                }}
                className={`w-full min-h-[75px] py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left transition-opacity duration-200 ${
                  dimmed ? 'opacity-55' : 'opacity-100'
                }`}
              >
                <span className="font-sans text-[17px] sm:text-[1.4vw] text-rf-ink font-normal">
                  {m.name} living room
                </span>

                <div className="sm:w-1/2 flex items-center justify-between gap-4">
                  <span className="font-mono text-xs text-rf-ink opacity-75">
                    {m.period}, {m.floorFinish}, {m.wallTreatment}
                  </span>
                  <PixelIcon name="arrow" size={16} />
                </div>
              </button>
            </div>
          );
        })}
        <div className="rf-list-hairline h-[1px] w-full bg-rf-ink/40" />
      </div>
    </section>
  );
};
