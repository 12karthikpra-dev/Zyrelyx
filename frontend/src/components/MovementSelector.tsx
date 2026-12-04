import React, { useMemo, useState } from 'react';
import { useProject } from '../context/ProjectContext';
import { DESIGN_MOVEMENTS } from '../data/movements';

interface MovementSelectorProps {
  variant?: 'bar' | 'compact';
}

const FEATURED_IDS = [
  'scandinavian-modern',
  'mid-century-modern',
  'minimalism',
  'art-deco',
  'bauhaus',
  'memphis-design',
  'contemporary-design',
];

export const MovementSelector: React.FC<MovementSelectorProps> = ({ variant = 'compact' }) => {
  const { selectedMovement, setSelectedMovement } = useProject();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DESIGN_MOVEMENTS;
    return DESIGN_MOVEMENTS.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.period.toLowerCase().includes(q) ||
        String(m.number) === q
    );
  }, [query]);

  const quickMovements = useMemo(() => {
    const list = DESIGN_MOVEMENTS.filter((m) => FEATURED_IDS.includes(m.id));
    if (!list.some((m) => m.id === selectedMovement.id)) {
      return [selectedMovement, ...list.slice(0, 6)];
    }
    return list;
  }, [selectedMovement]);

  return (
    <>
      {variant === 'bar' ? (
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-sm">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div className="flex items-center gap-gutter-sm flex-wrap">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Design movement:
              </span>
              <span className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-md">
                <span className="font-mono text-mono-sm">#{selectedMovement.number}</span>
                <span>{selectedMovement.name}</span>
                <span className="text-light-on-secondary-container/75 font-mono text-mono-sm">
                  {selectedMovement.period}
                </span>
              </span>
              <span className="font-body text-body-sm text-light-on-surface-variant hidden lg:inline">
                {selectedMovement.summary}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-light-on-surface hover:border-light-primary font-label text-label-md transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[16px] text-white" aria-hidden="true">
                palette
              </span>
              <span>All {DESIGN_MOVEMENTS.length} styles</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {quickMovements.map((m) => {
              const active = m.id === selectedMovement.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMovement(m.id)}
                  className={`shrink-0 inline-flex items-center gap-2 px-2.5 py-1.5 rounded-sm border font-label text-label-md transition-colors duration-state-change ${
                    active
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                  }`}
                >
                  <span className="inline-flex items-center -space-x-1">
                    <span
                      className="w-3 h-3 rounded-full border border-white/80"
                      style={{ backgroundColor: m.palette.sofaFill }}
                    />
                    <span
                      className="w-3 h-3 rounded-full border border-white/80"
                      style={{ backgroundColor: m.palette.accentFill }}
                    />
                  </span>
                  <span>{m.name}</span>
                  <span
                    className={`font-mono text-mono-sm ${
                      active ? 'text-light-on-primary/80' : 'text-light-outline'
                    }`}
                  >
                    {m.period}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Change design movement"
          className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant hover:border-light-primary text-light-on-surface transition-colors duration-state-change"
        >
          <span className="inline-flex items-center -space-x-1">
            <span
              className="w-3 h-3 rounded-full border border-light-outline-variant"
              style={{ backgroundColor: selectedMovement.palette.wallLeft }}
            />
            <span
              className="w-3 h-3 rounded-full border border-light-outline-variant"
              style={{ backgroundColor: selectedMovement.palette.sofaFill }}
            />
            <span
              className="w-3 h-3 rounded-full border border-light-outline-variant"
              style={{ backgroundColor: selectedMovement.palette.accentFill }}
            />
          </span>
          <span className="font-label text-label-md">{selectedMovement.name}</span>
          <span className="font-mono text-mono-sm text-light-outline hidden sm:inline">
            {selectedMovement.period}
          </span>
          <span className="material-symbols-outlined text-[16px] text-light-outline" aria-hidden="true">
            expand_more
          </span>
        </button>
      )}

      {/* Full 20-Movement Catalog Modal */}
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Select design movement"
          className="fixed inset-0 z-50 bg-light-on-surface/40 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-4xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant flex flex-col max-h-[88vh] overflow-hidden">
            <header className="px-gutter-lg py-gutter-md border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Design movements &amp; periods
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Choose from {DESIGN_MOVEMENTS.length} historical and modern styles to apply finishes, furniture tones, and lighting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close movements modal"
                className="p-1.5 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <div className="px-gutter-lg py-3 border-b border-light-outline-variant bg-light-surface-container-low">
              <label className="relative flex items-center max-w-md">
                <span
                  className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search movement or period (e.g. Bauhaus, 1980s)..."
                  className="w-full rounded-sm bg-light-surface-container-lowest border border-light-outline-variant pl-9 pr-3 py-1.5 font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>
            </div>

            <div className="p-gutter-lg overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-gutter-sm">
              {filtered.map((m) => {
                const active = m.id === selectedMovement.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedMovement(m.id);
                      setOpen(false);
                    }}
                    className={`text-left rounded-sm border p-3 flex flex-col gap-2 transition-colors duration-state-change ${
                      active
                        ? 'bg-light-secondary-container/35 border-light-primary'
                        : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="font-mono text-mono-sm text-light-outline tabular-nums">
                        {String(m.number).padStart(2, '0')} · {m.period}
                      </span>
                      <div className="inline-flex items-center gap-1">
                        {[m.palette.wallLeft, m.palette.rug, m.palette.woodFill, m.palette.accentFill].map(
                          (hex, idx) => (
                            <span
                              key={idx}
                              className="w-3.5 h-3.5 rounded-full border border-light-outline-variant"
                              style={{ backgroundColor: hex }}
                            />
                          )
                        )}
                      </div>
                    </div>
                    <div className="font-title text-title-md text-light-on-surface">{m.name}</div>
                    <p className="font-body text-body-sm text-light-on-surface-variant">{m.summary}</p>
                  </button>
                );
              })}
              {filtered.length === 0 && (
                <div className="col-span-full py-8 text-center font-body text-body-md text-light-outline">
                  No design movement matches "{query}".
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
