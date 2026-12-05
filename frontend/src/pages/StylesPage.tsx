import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PageFormatsSection } from '../components/PageFormatsSection';
import { RoomCanvas } from '../components/RoomCanvas';
import { useProject } from '../context/ProjectContext';
import { DESIGN_MOVEMENTS } from '../data/movements';
import { buildPlacedFromDetected, SAMPLE_PRESETS } from '../data/presets';
import { formatDimensions } from '../utils/units';

type EraFilter = 'All' | 'Historical' | '20th Century' | 'Contemporary & Global';

function getMovementEra(number: number): Exclude<EraFilter, 'All'> {
  if (number <= 7) return 'Historical';
  if (number <= 19) return '20th Century';
  return 'Contemporary & Global';
}

export const StylesPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    sampleId,
    roomType,
    measurementUnit,
    dimensions,
    openings,
    analysis,
    requirements,
    detectedItems,
    selectedMovement,
    setSelectedMovement,
    generateLayouts,
    markStepReached,
  } = useProject();

  const [era, setEra] = useState<EraFilter>('All');
  const [query, setQuery] = useState('');

  useEffect(() => {
    markStepReached(2);
  }, []);

  const previewItems = useMemo(() => {
    const preset = SAMPLE_PRESETS.find((s) => s.id === sampleId) ?? SAMPLE_PRESETS[0];
    return buildPlacedFromDetected(detectedItems, dimensions, preset.layouts[0].items);
  }, [detectedItems, dimensions, sampleId]);

  const filteredMovements = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DESIGN_MOVEMENTS.filter((m) => {
      const mEra = m.era ?? getMovementEra(m.number);
      const matchesEra = era === 'All' || mEra === era;
      const matchesQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.period.toLowerCase().includes(q) ||
        m.summary.toLowerCase().includes(q);
      return matchesEra && matchesQuery;
    });
  }, [era, query]);

  const handleProceedToLayouts = () => {
    generateLayouts();
    navigate('/layouts');
  };

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header & Room Brief Summary */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-gutter-md">
        <div>
          <span className="inline-block px-2.5 py-0.5 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-white mb-2">
            Step 2 · Interior Design Style Selection
          </span>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            Choose an interior design style for your {roomType.toLowerCase()}
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Room scale: {formatDimensions(dimensions.width, dimensions.length, measurementUnit)} · Flooring: {analysis.flooring} · Lighting: {analysis.naturalLighting}
          </p>
          {requirements && (
            <p className="font-body text-body-sm text-light-outline mt-1">
              Requirements: {requirements}
            </p>
          )}
        </div>

        <div className="flex items-center gap-gutter-sm flex-wrap">
          <label className="relative flex items-center">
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
              placeholder="Search styles (Japandi, Bauhaus...)"
              className="w-64 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant pl-9 pr-3 py-1.5 font-body text-body-sm text-white placeholder:text-light-outline focus:border-white focus:outline-none"
            />
          </label>
        </div>
      </div>

      {/* Era Filter Bar */}
      <div className="flex flex-wrap items-center gap-2">
        {(['All', 'Historical', '20th Century', 'Contemporary & Global'] as EraFilter[]).map((tab) => {
          const active = era === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setEra(tab)}
              className={
                active
                  ? 'px-3 py-1.5 rounded-full bg-white text-[#19549B] font-label text-label-md transition-colors duration-state-change'
                  : 'px-3 py-1.5 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-white font-label text-label-md transition-colors duration-state-change'
              }
            >
              {tab === 'All' ? `All styles (${DESIGN_MOVEMENTS.length})` : tab}
            </button>
          );
        })}
      </div>

      {/* Two-Column Style Grid + Live 3D Style Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-gutter-lg items-start">
        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-gutter-sm">
          {filteredMovements.map((m) => {
            const active = m.id === selectedMovement.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMovement(m.id)}
                className={`text-left rounded-md border p-gutter-md flex flex-col gap-2 transition-colors duration-state-change ${
                  active
                    ? 'bg-light-secondary-container/45 border-white'
                    : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-white'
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
                          className="w-3.5 h-3.5 rounded-full border border-white/60"
                          style={{ backgroundColor: hex }}
                        />
                      )
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-title text-title-md text-white">{m.name}</h2>
                  {active && (
                    <span className="px-2 py-0.5 rounded-full bg-white text-[#19549B] font-label text-label-sm">
                      Selected
                    </span>
                  )}
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant">{m.summary}</p>
                <div className="mt-auto pt-1 flex flex-wrap gap-1">
                  <span className="px-1.5 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-outline capitalize">
                    {m.palette.wallTreatment.replace('-', ' ')}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-outline capitalize">
                    {m.palette.floorFinish.replace('-', ' ')}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-mono text-label-sm text-light-outline capitalize">
                    {m.palette.rugPattern.replace('-', ' ')} rug
                  </span>
                </div>
              </button>
            );
          })}
        </section>

        {/* Right Sticky Live Style Preview */}
        <aside className="lg:sticky lg:top-20 rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <span className="font-mono text-mono-sm text-light-outline">
              #{selectedMovement.number} · {selectedMovement.period}
            </span>
            <h2 className="font-headline text-headline-md text-white">{selectedMovement.name}</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
              {selectedMovement.summary}
            </p>
          </div>

          <div className="aspect-[4/3] w-full rounded-sm overflow-hidden bg-[#E8F3FE] border border-light-outline-variant flex items-center justify-center">
            <RoomCanvas
              viewMode="3d"
              dimensions={dimensions}
              openings={openings}
              items={previewItems}
              selectedId={null}
              palette={selectedMovement.palette}
              interactive={false}
            />
          </div>

          <div className="grid grid-cols-2 gap-2 text-body-sm">
            <div className="p-2.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant">
              <div className="font-label text-label-sm text-light-outline">Wall treatment</div>
              <div className="font-title text-title-md text-white capitalize">
                {selectedMovement.palette.wallTreatment.replace('-', ' ')}
              </div>
            </div>
            <div className="p-2.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant">
              <div className="font-label text-label-sm text-light-outline">Floor finish</div>
              <div className="font-title text-title-md text-white capitalize">
                {selectedMovement.palette.floorFinish.replace('-', ' ')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-gutter-sm pt-1">
            <Link
              to="/review"
              className="px-4 py-2.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-white hover:border-white font-label text-label-lg"
            >
              Back
            </Link>
            <button
              type="button"
              onClick={handleProceedToLayouts}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-sm bg-light-primary text-white hover:bg-light-primary-container font-label text-label-lg transition-colors duration-state-change"
            >
              <span>Generate AI layouts</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </div>
        </aside>
      </div>

      {/* Formats of the Pages Reference Section */}
      <PageFormatsSection />
    </main>
  );
};
