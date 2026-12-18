import React, { useMemo, useState } from 'react';
import { DESIGN_MOVEMENTS, STYLE_FAMILIES } from '../data/movements';
import { useProject } from '../context/ProjectContext';
import type { StyleFamily, ThemeIntensity } from '../types/roomfit';
import { interpretStyleRequirement } from '../utils/styleIntelligence';

interface MovementSelectorProps {
  mode?: 'bar' | 'compact' | 'modal-only';
  openExternal?: boolean;
  onCloseExternal?: () => void;
}

export const MovementSelector: React.FC<MovementSelectorProps> = ({
  mode = 'compact',
  openExternal,
  onCloseExternal,
}) => {
  const { state, selectedMovement, selectMovement, applyDesignRequirement, setThemeIntensity } = useProject();
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [familyFilter, setFamilyFilter] = useState<'All' | StyleFamily>('All');

  const isOpen = openExternal ?? internalOpen;
  const setOpen = (v: boolean) => {
    if (onCloseExternal && !v) onCloseExternal();
    setInternalOpen(v);
  };

  const aiMatch = useMemo(() => {
    if (query.trim().length < 3) return null;
    return interpretStyleRequirement(query);
  }, [query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DESIGN_MOVEMENTS.filter((m) => {
      if (familyFilter !== 'All' && m.family !== familyFilter) return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.family.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q) ||
        m.keywords.some((kw) => kw.includes(q))
      );
    });
  }, [familyFilter, query]);

  const quickMovements = DESIGN_MOVEMENTS.filter((m) =>
    ['minimalism', 'scandinavian-modern', 'mid-century-modern', 'art-deco', 'bauhaus', 'contemporary'].includes(m.id)
  );

  return (
    <>
      {mode === 'modal-only' ? null : mode === 'compact' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-rf-sm border border-rf-line/20 bg-rf-surface hover:border-rf-accent text-xs font-medium text-rf-ink transition-colors min-h-[36px]"
          title="Change design movement"
        >
          <span
            className="w-2.5 h-2.5 rounded-full border border-rf-line/30 shrink-0"
            style={{ backgroundColor: selectedMovement.palette.accent }}
          />
          <span className="truncate max-w-[130px]">{selectedMovement.name}</span>
          <span className="material-symbols-outlined text-[15px] text-rf-muted" aria-hidden="true">
            expand_more
          </span>
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {quickMovements.map((m) => {
            const active = m.id === selectedMovement.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => selectMovement(m.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-rf-sm text-xs font-medium border transition-colors min-h-[36px] ${
                  active
                    ? 'bg-rf-accent text-rf-accent-ink border-rf-accent'
                    : 'bg-rf-surface text-rf-ink border-rf-line/20 hover:border-rf-line/45'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: active ? 'currentColor' : m.palette.accent }}
                />
                <span>{m.name}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-rf-sm text-xs font-mono border border-dashed border-rf-line/35 text-rf-ink hover:border-rf-accent min-h-[36px]"
          >
            <span>All 20 styles</span>
            <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
              tune
            </span>
          </button>
        </div>
      )}

      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/35"
          role="dialog"
          aria-modal="true"
          aria-label="Select design movement"
          onClick={() => setOpen(false)}
        >
          <div
            className="glass-floating w-full max-w-3xl max-h-[85vh] flex flex-col rounded-rf-lg overflow-hidden text-rf-ink"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-rf-line/15 flex flex-wrap items-center justify-between gap-3 bg-rf-surface/90">
              <div>
                <h2 className="font-display text-base font-bold tracking-tight">
                  20 Floor Plan Design Styles
                </h2>
                <p className="text-xs text-rf-muted">
                  Reshapes architectural finishes, spatial layout grammar, and AI recommendations.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase text-rf-muted">Chrome:</span>
                {(['off', 'subtle', 'full'] as ThemeIntensity[]).map((lvl) => {
                  const active = state.themeIntensity === lvl;
                  return (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => setThemeIntensity(active ? undefined : lvl)}
                      className={`px-2 py-1 rounded text-[11px] font-mono capitalize border ${
                        active
                          ? 'bg-rf-accent text-rf-accent-ink border-rf-accent'
                          : 'border-rf-line/20 text-rf-ink hover:bg-rf-bg-alt'
                      }`}
                    >
                      {lvl}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close movement selector"
                  className="ml-2 p-1.5 rounded-rf-sm hover:bg-rf-bg-alt"
                >
                  <span className="material-symbols-outlined text-[18px]">close</span>
                </button>
              </div>
            </div>

            <div className="px-5 py-3 border-b border-rf-line/10 bg-rf-surface/80 flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && query.trim().length >= 3) {
                      e.preventDefault();
                      applyDesignRequirement(query);
                      setOpen(false);
                    }
                  }}
                  placeholder="Search styles OR type requirements (e.g. exposed brick concrete loft, dark academia books)..."
                  className="flex-1 px-3 py-2 text-sm rounded-rf-sm border border-rf-line/25 bg-rf-surface text-rf-ink focus:border-rf-accent focus:ring-0"
                  autoFocus
                />
                {aiMatch && (
                  <button
                    type="button"
                    onClick={() => {
                      applyDesignRequirement(query);
                      setOpen(false);
                    }}
                    className="px-3 py-2 rounded-rf-sm text-xs font-mono font-bold bg-rf-accent text-rf-accent-ink border border-rf-ink shrink-0 cursor-pointer"
                  >
                    AI Pick: {aiMatch.movement.name} →
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', ...STYLE_FAMILIES] as const).map((fam) => {
                  const active = familyFilter === fam;
                  return (
                    <button
                      key={fam}
                      type="button"
                      onClick={() => setFamilyFilter(fam)}
                      className={`px-2 py-0.5 rounded text-[11px] font-mono border cursor-pointer ${
                        active
                          ? 'bg-rf-ink text-white border-rf-ink'
                          : 'border-rf-line/20 text-rf-ink hover:bg-rf-bg-alt'
                      }`}
                    >
                      {fam}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-3 bg-rf-bg/90">
              {filtered.map((m) => {
                const active = m.id === selectedMovement.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      selectMovement(m.id);
                      setOpen(false);
                    }}
                    className={`text-left p-3.5 rounded-rf-md border transition-all ${
                      active
                        ? 'border-rf-accent bg-rf-surface ring-1 ring-rf-accent'
                        : 'border-rf-line/15 bg-rf-surface hover:border-rf-line/40'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      {m.backdropUrl && (
                        <img
                          src={m.backdropUrl}
                          alt={m.name}
                          loading="lazy"
                          className="w-16 h-12 rounded-[4px] border border-rf-ink/30 object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm text-rf-ink truncate">{m.name}</span>
                          <span className="font-mono text-[10px] text-rf-muted shrink-0">{m.period}</span>
                        </div>
                        <p className="mt-0.5 text-xs text-rf-muted line-clamp-2">{m.summary}</p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      {[m.palette.bg, m.palette.wall, m.palette.floor, m.palette.primary, m.palette.accent].map(
                        (hex, i) => (
                          <span
                            key={i}
                            className="w-4 h-4 rounded-sm border border-black/15"
                            style={{ backgroundColor: hex }}
                          />
                        )
                      )}
                      <span className="ml-auto font-mono text-[10px] text-rf-muted">
                        {m.floorFinish}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
