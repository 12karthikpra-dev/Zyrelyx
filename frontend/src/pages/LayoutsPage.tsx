import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { MovementSelector } from '../components/MovementSelector';
import { RoomCanvas } from '../components/RoomCanvas';
import { useProject } from '../context/ProjectContext';
import { PriorityMode } from '../types/roomfit';

export const LayoutsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    projectName,
    dimensions,
    openings,
    layouts,
    selectedLayoutId,
    selectedMovement,
    selectLayoutForEditor,
    markStepReached,
  } = useProject();

  const [priority, setPriority] = useState<PriorityMode>('movement');
  const [previewKind, setPreviewKind] = useState<'ai-image' | '3d-blueprint'>('ai-image');
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);

  useEffect(() => {
    markStepReached(3);
  }, []);

  const sortedLayouts = useMemo(() => {
    return [...layouts].sort((a, b) => b.metrics[priority] - a.metrics[priority]);
  }, [layouts, priority]);

  const topLayoutId = sortedLayouts[0]?.id ?? selectedLayoutId;

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const comparedLayouts = useMemo(
    () => layouts.filter((l) => compareIds.includes(l.id)),
    [layouts, compareIds]
  );

  const handleOpenEditor = (layoutId: string) => {
    selectLayoutForEditor(layoutId);
    navigate('/editor');
  };

  return (
    <main className="flex-1 w-full max-w-[1280px] mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header & Priority Filter Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            AI-suggested layout alternatives
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {layouts.length} improved floor plan arrangements for your {dimensions.width.toFixed(2)} ×{' '}
            {dimensions.length.toFixed(2)} m {projectName.toLowerCase()}.
          </p>
        </div>

        <div className="flex items-center gap-gutter-md flex-wrap">
          {/* Preview Toggle: AI Suggested Images vs 3D Movement Blueprint */}
          <div
            role="tablist"
            aria-label="Preview type"
            className="inline-flex items-center p-1 rounded-sm bg-light-surface-container border border-light-outline-variant gap-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={previewKind === 'ai-image'}
              onClick={() => setPreviewKind('ai-image')}
              className={
                previewKind === 'ai-image'
                  ? 'px-3 py-1.5 rounded-sm bg-white text-[#19549B] border border-white font-label text-label-md transition-colors duration-state-change'
                  : 'px-3 py-1.5 rounded-sm text-light-on-surface-variant hover:text-white font-label text-label-md transition-colors duration-state-change'
              }
            >
              AI Suggested Images
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={previewKind === '3d-blueprint'}
              onClick={() => setPreviewKind('3d-blueprint')}
              className={
                previewKind === '3d-blueprint'
                  ? 'px-3 py-1.5 rounded-sm bg-white text-[#19549B] border border-white font-label text-label-md transition-colors duration-state-change'
                  : 'px-3 py-1.5 rounded-sm text-light-on-surface-variant hover:text-white font-label text-label-md transition-colors duration-state-change'
              }
            >
              3D Style Blueprint
            </button>
          </div>

          <div className="flex items-center gap-gutter-sm flex-wrap">
            <span className="font-label text-label-md text-light-on-surface-variant">Prioritize:</span>
            <div
              role="tablist"
              aria-label="Prioritize"
              className="inline-flex items-center p-1 rounded-sm bg-light-surface-container border border-light-outline-variant gap-1"
            >
              {(['movement', 'light', 'space'] as PriorityMode[]).map((mode) => {
                const active = priority === mode;
                const label = mode.charAt(0).toUpperCase() + mode.slice(1);
                return (
                  <button
                    key={mode}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setPriority(mode)}
                    className={
                      active
                        ? 'px-3 py-1.5 rounded-sm bg-white text-[#19549B] border border-white font-label text-label-md transition-colors duration-state-change'
                        : 'px-3 py-1.5 rounded-sm text-light-on-surface-variant hover:text-white font-label text-label-md transition-colors duration-state-change'
                    }
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* 20 Design Movements Selector */}
      <MovementSelector variant="bar" />

      {/* Compare Tray when >= 1 selected */}
      {compareIds.length > 0 && (
        <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant px-gutter-md py-3 flex flex-wrap items-center justify-between gap-gutter-sm">
          <div className="flex items-center gap-gutter-sm flex-wrap">
            <span className="font-label text-label-md text-light-on-surface">
              Compare ({compareIds.length}/2):
            </span>
            {comparedLayouts.map((l) => (
              <span
                key={l.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant font-label text-label-sm text-light-on-surface"
              >
                {l.name}
                <button
                  type="button"
                  onClick={() => toggleCompare(l.id)}
                  aria-label={`Remove ${l.name} from compare`}
                  className="text-light-outline hover:text-light-on-surface"
                >
                  <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                    close
                  </span>
                </button>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="px-2.5 py-1 rounded-sm text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={compareIds.length < 2}
              onClick={() => setShowCompareModal(true)}
              className="px-3 py-1.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md disabled:opacity-50 transition-colors duration-state-change"
            >
              View side-by-side
            </button>
          </div>
        </div>
      )}

      {/* 4 Layout Cards Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-stretch">
        {sortedLayouts.map((layout) => {
          const isBestMatch = layout.id === topLayoutId;
          const isCompared = compareIds.includes(layout.id);

          return (
            <article
              key={layout.id}
              className={`h-full rounded-md bg-light-surface-container-lowest border overflow-hidden flex flex-col transition-colors duration-state-change ${
                isBestMatch ? 'border-white' : 'border-light-outline-variant'
              }`}
            >
              <div className="aspect-[16/10] w-full bg-[#EFF6FF] border-b border-light-outline-variant overflow-hidden relative flex items-center justify-center">
                {previewKind === 'ai-image' ? (
                  <img
                    src={layout.previewImageUrl}
                    alt={`${layout.name} AI suggested improved floor plan`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <RoomCanvas
                    viewMode="3d"
                    dimensions={dimensions}
                    openings={openings}
                    items={layout.items}
                    selectedId={null}
                    palette={selectedMovement.palette}
                    interactive={false}
                  />
                )}
                {isBestMatch && (
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-light-primary text-white font-label text-label-sm">
                    AI Best for {priority}
                  </span>
                )}
                <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#19549B]/90 border border-white/40 font-label text-label-sm text-white">
                  {selectedMovement.name}
                </span>
              </div>

              <header className="p-gutter-lg pb-gutter-sm flex items-center justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-title text-title-lg text-light-on-surface">{layout.name}</h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">{layout.description}</p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full font-label text-label-lg tabular-nums shrink-0 ${
                    isBestMatch
                      ? 'bg-white text-[#19549B]'
                      : 'bg-light-surface-container text-light-on-surface'
                  }`}
                >
                  {layout.metrics.total} / 100
                </span>
              </header>

              <div className="px-gutter-lg pb-gutter-lg flex flex-col gap-gutter-sm flex-1">
                <div className="grid grid-cols-3 gap-gutter-md pt-gutter-xs">
                  {(['movement', 'light', 'space'] as const).map((metricKey) => (
                    <div key={metricKey} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between font-label text-label-md text-light-on-surface-variant">
                        <span className="capitalize">{metricKey}</span>
                        <span className="tabular-nums text-light-on-surface">{layout.metrics[metricKey]}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                        <div
                          className="h-full bg-white rounded-full transition-all duration-surface-enter"
                          style={{ width: `${layout.metrics[metricKey]}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <footer className="px-gutter-lg pb-gutter-lg flex items-center gap-gutter-sm">
                <button
                  type="button"
                  onClick={() => handleOpenEditor(layout.id)}
                  className="flex-1 inline-flex items-center justify-center px-gutter-md py-2.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-state-change"
                >
                  Open in 3D editor
                </button>
                <button
                  type="button"
                  onClick={() => toggleCompare(layout.id)}
                  className={`inline-flex items-center justify-center px-gutter-md py-2.5 rounded-sm border font-label text-label-lg transition-colors duration-state-change ${
                    isCompared
                      ? 'bg-white border-white text-[#19549B]'
                      : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low'
                  }`}
                >
                  {isCompared ? 'Comparing' : 'Compare'}
                </button>
              </footer>
            </article>
          );
        })}
      </section>

      {/* Side-by-Side Compare Modal */}
      {showCompareModal && comparedLayouts.length === 2 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compare layouts"
          className="fixed inset-0 z-50 bg-[#0F2A4D]/60 flex items-center justify-center p-gutter-md"
        >
          <div className="w-full max-w-3xl rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">Compare layouts</h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Styled in {selectedMovement.name} ({selectedMovement.period})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCompareModal(false)}
                className="p-1.5 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
              {comparedLayouts.map((layout) => (
                <div
                  key={layout.id}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
                >
                  <div className="aspect-[16/10] rounded-sm overflow-hidden border border-light-outline-variant bg-[#EFF6FF] flex items-center justify-center">
                    <img
                      src={layout.previewImageUrl}
                      alt={layout.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-md text-light-on-surface">{layout.name}</h3>
                    <span className="px-2.5 py-0.5 rounded-full bg-white text-[#19549B] font-label text-label-md tabular-nums">
                      {layout.metrics.total} / 100
                    </span>
                  </div>
                  <p className="font-body text-body-sm text-light-on-surface-variant">{layout.description}</p>
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="p-2 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-center">
                      <div className="font-label text-label-sm text-light-outline">Movement</div>
                      <div className="font-title text-title-md tabular-nums">{layout.metrics.movement}</div>
                    </div>
                    <div className="p-2 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-center">
                      <div className="font-label text-label-sm text-light-outline">Light</div>
                      <div className="font-title text-title-md tabular-nums">{layout.metrics.light}</div>
                    </div>
                    <div className="p-2 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-center">
                      <div className="font-label text-label-sm text-light-outline">Space</div>
                      <div className="font-title text-title-md tabular-nums">{layout.metrics.space}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCompareModal(false);
                      handleOpenEditor(layout.id);
                    }}
                    className="mt-1 w-full py-2 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md transition-colors duration-state-change"
                  >
                    Open in 3D editor
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
