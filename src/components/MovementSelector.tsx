import React, { useMemo, useState } from 'react';
import { DESIGN_MOVEMENTS } from '../data/movements';
import { useProject } from '../context/ProjectContext';
import type { ThemeIntensity } from '../types/roomfit';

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
  const { state, selectedMovement, selectMovement, setThemeIntensity } = useProject();
  const [internalOpen, setInternalOpen] = useState(false);
  const [query, setQuery] = useState('');

  const isOpen = openExternal ?? internalOpen;
  const setOpen = (v: boolean) => {
    if (onCloseExternal && !v) onCloseExternal();
    setInternalOpen(v);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DESIGN_MOVEMENTS;
    return DESIGN_MOVEMENTS.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.period.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q)
    );
  }, [query]);

  const quickMovements = DESIGN_MOVEMENTS.filter((m) =>
    ['contemporary', 'scandinavian-modern', 'mid-century-modern', 'bauhaus', 'art-deco', 'minimalism'].includes(m.id)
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
            <span>All 20 movements</span>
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
                  20 Design Movements
                </h2>
                <p className="text-xs text-rf-muted">
                  Restyles architectural finishes, palettes, and interface chrome.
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

            <div className="px-5 py-3 border-b border-rf-line/10 bg-rf-surface/80">
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search movements (e.g. Bauhaus, Art Deco, 1920s)..."
                className="w-full px-3 py-2 text-sm rounded-rf-sm border border-rf-line/25 bg-rf-surface text-rf-ink focus:border-rf-accent focus:ring-0"
                autoFocus
              />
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
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-rf-ink">{m.name}</span>
                      <span className="font-mono text-[10px] text-rf-muted">{m.period}</span>
                    </div>
                    <p className="mt-1 text-xs text-rf-muted line-clamp-2">{m.summary}</p>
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
