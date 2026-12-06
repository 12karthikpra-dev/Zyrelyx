import React, { useEffect, useMemo, useState } from 'react';
import { Modal } from '../app/components/Modal';
import { Pill } from '../app/components/Pill';
import { Slab } from './Slab';
import {
  FURNITURE_REFERENCES,
  FURNITURE_REFERENCE_GROUPS,
} from '../data/furnitureReferences';
import type { FurnitureReferenceGroup, FurnitureReferenceOption } from '../types/roomfit';

interface FurnitureOptionPickerProps {
  open: boolean;
  onClose: () => void;
  mode: 'swap' | 'add';
  initialGroup?: FurnitureReferenceGroup | 'All';
  currentReferenceId?: string;
  activeStyleId?: string;
  activeStyleName?: string;
  targetLabel?: string;
  onSelect: (option: FurnitureReferenceOption) => void;
}

export const FurnitureOptionPicker: React.FC<FurnitureOptionPickerProps> = ({
  open,
  onClose,
  mode,
  initialGroup = 'All',
  currentReferenceId,
  activeStyleId,
  activeStyleName,
  targetLabel,
  onSelect,
}) => {
  const [groupFilter, setGroupFilter] = useState<FurnitureReferenceGroup | 'All'>(initialGroup);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (open) {
      setGroupFilter(initialGroup);
      setSearch('');
    }
  }, [initialGroup, open]);

  const groupCounts = useMemo(() => {
    const map: Record<string, number> = { All: FURNITURE_REFERENCES.length };
    for (const r of FURNITURE_REFERENCES) {
      map[r.group] = (map[r.group] ?? 0) + 1;
    }
    return map;
  }, []);

  const options = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = FURNITURE_REFERENCES.filter((r) => {
      if (groupFilter !== 'All' && r.group !== groupFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.group.toLowerCase().includes(q) ||
        r.materialNote.toLowerCase().includes(q) ||
        r.styleIds.some((s) => s.toLowerCase().includes(q))
      );
    });

    if (!activeStyleId) return filtered;
    return [...filtered].sort((a, b) => {
      const aSel = a.id === currentReferenceId ? 2 : a.styleIds.includes(activeStyleId) ? 1 : 0;
      const bSel = b.id === currentReferenceId ? 2 : b.styleIds.includes(activeStyleId) ? 1 : 0;
      return bSel - aSel;
    });
  }, [activeStyleId, currentReferenceId, groupFilter, search]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        mode === 'swap'
          ? `Select Design${targetLabel ? ` · ${targetLabel}` : ''}`
          : 'Curated Furniture Library (75 Photos)'
      }
      subtitle={
        activeStyleName
          ? `Prioritizing pieces suited for ${activeStyleName}. Click any reference photo to apply it to your room.`
          : 'Click any photo option to apply its proportions, finish palette, and architectural 3D form.'
      }
      maxWidthClass="max-w-[980px]"
      footer={
        <div className="flex items-center justify-between w-full gap-3">
          <span className="font-mono text-[11px] text-app-muted">
            Showing {options.length} curated designs · All photos synced to 2D &amp; 3D Iso
          </span>
          <Slab variant="secondary" size="sm" onClick={onClose}>
            Close
          </Slab>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="px-3 py-1.5 rounded-[5px] border border-rf-sage bg-rf-cream/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-app-line">
          <span>
            <strong>Image Attribution:</strong> Reference photos below are taken from third-party interior websites for design inspiration &amp; proportion matching.
          </span>
          <span className="px-1.5 py-0.5 rounded bg-rf-white border border-rf-ink/40 text-[9.5px] font-semibold">
            External Reference Source
          </span>
        </div>

        {/* Filter tabs across all 8 furniture groups + search */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-rf-sage">
          <div className="flex flex-wrap items-center gap-1">
            {(['All', ...FURNITURE_REFERENCE_GROUPS] as const).map((grp) => {
              const active = groupFilter === grp;
              return (
                <button
                  key={grp}
                  type="button"
                  onClick={() => setGroupFilter(grp)}
                  className="px-2 py-1 rounded-[4px] border font-mono text-[10px] font-semibold cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--rf-sun)' : 'var(--rf-white)',
                    borderColor: 'var(--rf-ink)',
                    color: 'var(--rf-ink)',
                  }}
                >
                  {grp} ({groupCounts[grp] ?? 0})
                </button>
              );
            })}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter material, finish, wood…"
            aria-label="Search furniture designs"
            className="w-full sm:w-[220px] px-2.5 py-1 rounded-[4px] border-[1.5px] border-rf-ink bg-rf-white font-mono text-[11px] text-app-line outline-none"
          />
        </div>

        {/* Visual Photo Cards Grid */}
        {options.length === 0 ? (
          <div className="p-8 text-center font-mono text-[12px] text-app-muted">
            No furniture reference photos match &ldquo;{search}&rdquo;.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {options.map((opt) => {
              const isCurrent = opt.id === currentReferenceId;
              const styleMatch = Boolean(activeStyleId && opt.styleIds.includes(activeStyleId));
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    onSelect(opt);
                    onClose();
                  }}
                  className="group rounded-[7px] border-[1.5px] bg-rf-white hover:bg-rf-cream text-left flex flex-col overflow-hidden cursor-pointer transition-transform hover:-translate-y-0.5"
                  style={{
                    borderColor: isCurrent ? 'var(--rf-forest)' : 'var(--rf-ink)',
                    boxShadow: isCurrent ? '0 0 0 2px var(--rf-sun)' : '2px 2px 0 rgba(31,36,32,0.12)',
                  }}
                >
                  <div className="relative aspect-[4/3] w-full bg-rf-cream overflow-hidden border-b border-rf-ink/30">
                    <img
                      src={opt.imageUrl}
                      alt={opt.name}
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-[3px] border border-rf-ink bg-rf-white/95 font-mono text-[9px] font-bold text-app-line">
                      {opt.group}
                    </span>
                    <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-[3px] border border-rf-ink/60 bg-rf-ink/80 font-mono text-[8.5px] font-medium text-white">
                      3rd-Party Website Ref
                    </span>
                    {isCurrent ? (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-[3px] border border-rf-ink bg-rf-sun font-mono text-[9px] font-bold text-rf-ink">
                        ACTIVE ✓
                      </span>
                    ) : styleMatch ? (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-[3px] border border-rf-ink bg-rf-forest font-mono text-[9px] font-bold text-rf-white">
                        STYLE MATCH
                      </span>
                    ) : null}
                  </div>

                  <div className="p-2 flex-1 flex flex-col justify-between gap-1.5">
                    <div>
                      <p className="font-body text-[12px] font-bold text-app-line leading-tight">
                        {opt.name}
                      </p>
                      <p className="font-mono text-[9.5px] text-app-muted mt-0.5 line-clamp-2 leading-snug">
                        {opt.materialNote}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-rf-sage/70">
                      <div className="flex items-center gap-1" title="Finish palette">
                        {[
                          opt.finishColors.primary,
                          opt.finishColors.secondary,
                          opt.finishColors.wood,
                          opt.finishColors.accent,
                        ].map((hex, idx) => (
                          <span
                            key={idx}
                            className="w-2.5 h-2.5 rounded-full border border-rf-ink/60"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                        <span className="font-mono text-[9.5px] text-app-muted ml-1 tabular-nums">
                          {opt.widthM.toFixed(1)}×{opt.depthM.toFixed(1)}m
                        </span>
                      </div>
                      <Pill variant={isCurrent ? 'good' : 'neutral'}>
                        {mode === 'swap' ? (isCurrent ? 'Chosen' : 'Select') : '+ Add'}
                      </Pill>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
};
