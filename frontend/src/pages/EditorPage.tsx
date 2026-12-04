import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MovementSelector } from '../components/MovementSelector';
import { RoomCanvas } from '../components/RoomCanvas';
import { ThreeRoomEditor } from '../components/ThreeRoomEditor';
import { useProject } from '../context/ProjectContext';
import { FURNITURE_CATALOG } from '../data/presets';
import { CatalogItem, FurnitureCategory, PlacedFurnitureItem } from '../types/roomfit';

const CATEGORIES: Array<'All' | FurnitureCategory> = ['All', 'Seating', 'Tables', 'Beds', 'Storage', 'Decor'];

export const EditorPage: React.FC = () => {
  const {
    dimensions,
    openings,
    selectedLayout,
    selectedMovement,
    editorItems,
    liveMetrics,
    aiSuggestions,
    canUndo,
    canRedo,
    updateEditorItems,
    commitHistorySnapshot,
    undoEditor,
    redoEditor,
    applyAISuggestion,
    runReoptimize,
    markStepReached,
  } = useProject();

  const [viewMode, setViewMode] = useState<'2d' | '3d'>('3d');
  const [selectedId, setSelectedId] = useState<string | null>(editorItems[2]?.id ?? editorItems[0]?.id ?? null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'All' | FurnitureCategory>('Seating');
  const [draggedCatalogItem, setDraggedCatalogItem] = useState<CatalogItem | null>(null);

  useEffect(() => {
    markStepReached(3);
  }, []);

  useEffect(() => {
    if (selectedId && !editorItems.some((i) => i.id === selectedId)) {
      setSelectedId(editorItems[0]?.id ?? null);
    }
  }, [editorItems, selectedId]);

  const selectedItem = useMemo(
    () => editorItems.find((i) => i.id === selectedId) ?? null,
    [editorItems, selectedId]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FURNITURE_CATALOG.filter((item) => {
      const matchesCat = q ? true : activeCategory === 'All' || item.category === activeCategory;
      const matchesSearch = !q || item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [searchQuery, activeCategory]);

  const addFurnitureFromCatalog = (catItem: CatalogItem, x?: number, y?: number) => {
    const newPiece: PlacedFurnitureItem = {
      id: `${catItem.id}-${Date.now()}`,
      name: catItem.name,
      category: catItem.category,
      widthCm: catItem.widthCm,
      depthCm: catItem.depthCm,
      x: x ?? Number((dimensions.width / 2).toFixed(2)),
      y: y ?? Number((dimensions.length / 2).toFixed(2)),
      rotation: 0,
      icon: catItem.icon,
      variant: catItem.variant,
    };
    updateEditorItems([...editorItems, newPiece], true);
    setSelectedId(newPiece.id);
  };

  const handleRotateSelected = () => {
    if (!selectedItem) return;
    const next = editorItems.map((item) =>
      item.id === selectedItem.id ? { ...item, rotation: (item.rotation + 15) % 360 } : item
    );
    updateEditorItems(next, true);
  };

  const handleDeleteSelected = () => {
    if (!selectedItem) return;
    const next = editorItems.filter((item) => item.id !== selectedItem.id);
    updateEditorItems(next, true);
    setSelectedId(next[0]?.id ?? null);
  };

  const handleDropOnCanvas = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!draggedCatalogItem) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0.2), 0.8);
    const relY = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0.2), 0.8);
    addFurnitureFromCatalog(
      draggedCatalogItem,
      Number((relX * dimensions.width).toFixed(2)),
      Number((relY * dimensions.length).toFixed(2))
    );
    setDraggedCatalogItem(null);
  };

  const scoreCircumference = 264;
  const strokeDashoffset = Math.round(scoreCircumference * (1 - liveMetrics.total / 100));
  const scoreBadge =
    liveMetrics.total >= 88 ? 'Optimal' : liveMetrics.total >= 75 ? 'Balanced' : 'Needs space';

  return (
    <div className="flex-1 flex flex-col">
      {/* Editor Top Toolbar */}
      <div className="bg-light-surface-container-low border-b border-light-outline-variant">
        <div className="max-w-[1440px] mx-auto px-gutter-lg lg:px-page-margin py-2.5 flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <span className="font-title text-title-md text-light-on-surface pr-gutter-sm">
              {selectedLayout.name}
            </span>
            <div className="h-5 w-px bg-light-outline-variant hidden sm:block" />
            <button
              type="button"
              aria-label="Undo"
              disabled={!canUndo}
              onClick={undoEditor}
              className="inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container transition-colors duration-state-change disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                undo
              </span>
            </button>
            <button
              type="button"
              aria-label="Redo"
              disabled={!canRedo}
              onClick={redoEditor}
              className="inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container transition-colors duration-state-change disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                redo
              </span>
            </button>
            <button
              type="button"
              aria-label="Rotate selected item"
              disabled={!selectedItem}
              onClick={handleRotateSelected}
              className="inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container transition-colors duration-state-change disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                rotate_right
              </span>
            </button>
            <button
              type="button"
              aria-label="Delete selected item"
              disabled={!selectedItem}
              onClick={handleDeleteSelected}
              className="inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-error-container hover:text-light-error transition-colors duration-state-change disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                delete
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-gutter-sm">
            <MovementSelector variant="compact" />

            {/* 2D / 3D View Toggle */}
            <div
              role="tablist"
              aria-label="View mode"
              className="inline-flex items-center p-1 rounded-sm bg-light-surface-container border border-light-outline-variant gap-1"
            >
              <button
                role="tab"
                type="button"
                aria-selected={viewMode === '2d'}
                onClick={() => setViewMode('2d')}
                className={
                  viewMode === '2d'
                    ? 'px-3 py-1 rounded-sm bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md transition-colors duration-state-change'
                    : 'px-3 py-1 rounded-sm text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md transition-colors duration-state-change'
                }
              >
                2D
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={viewMode === '3d'}
                onClick={() => setViewMode('3d')}
                className={
                  viewMode === '3d'
                    ? 'px-3 py-1 rounded-sm bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md transition-colors duration-state-change'
                    : 'px-3 py-1 rounded-sm text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md transition-colors duration-state-change'
                }
              >
                3D
              </button>
            </div>

            <button
              type="button"
              onClick={runReoptimize}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change shrink-0 whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                auto_awesome
              </span>
              <span className="font-label text-label-lg">Re-optimize</span>
            </button>

            <Link
              to="/export"
              className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container transition-colors duration-state-change"
            >
              <span className="font-label text-label-lg">Export</span>
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                arrow_forward
              </span>
            </Link>
          </div>
        </div>
      </div>

      {/* 3-Column Editor Workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-[260px_1fr_300px]">
        {/* Left Sidebar: Furniture Library */}
        <aside className="bg-light-surface-container-low border-b lg:border-b-0 lg:border-r border-light-outline-variant p-gutter-md flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-light-on-surface">Furniture library</h2>
            <span className="font-label text-label-sm text-light-on-surface-variant">Drag or click</span>
          </div>

          <label className="relative flex items-center">
            <span
              className="material-symbols-outlined text-[18px] text-light-outline absolute left-3 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search furniture..."
              className="w-full rounded-sm bg-light-surface-container-lowest border border-light-outline-variant pl-9 pr-3 py-1.5 font-body text-body-sm text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
            />
          </label>

          {/* Categories */}
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={
                    active
                      ? 'px-2.5 py-1 rounded-full bg-light-primary text-light-on-primary font-label text-label-md transition-colors duration-state-change'
                      : 'px-2.5 py-1 rounded-full bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md transition-colors duration-state-change'
                  }
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Draggable / Clickable Thumbnails */}
          <div className="grid grid-cols-2 gap-gutter-sm">
            {filteredCatalog.map((item) => (
              <button
                key={item.id}
                type="button"
                draggable
                onDragStart={() => setDraggedCatalogItem(item)}
                onDragEnd={() => setDraggedCatalogItem(null)}
                onClick={() => addFurnitureFromCatalog(item)}
                className="text-left rounded-sm bg-light-surface-container-lowest border border-light-outline-variant p-2.5 hover:border-light-primary cursor-grab active:cursor-grabbing flex flex-col gap-1.5 transition-colors duration-state-change"
              >
                <div className="h-14 w-full rounded-sm bg-light-surface-container flex items-center justify-center text-light-on-surface-variant">
                  <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                    {item.icon}
                  </span>
                </div>
                <span className="font-label text-label-md text-light-on-surface">{item.name}</span>
                <span className="font-mono text-mono-sm text-light-outline tabular-nums">
                  {item.widthCm} × {item.depthCm} cm
                </span>
              </button>
            ))}
          </div>
        </aside>

        {/* Center: Interactive 2D/3D Room Canvas */}
        <section className="bg-light-surface p-gutter-lg flex flex-col gap-gutter-md min-h-[540px]">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={handleDropOnCanvas}
            className="flex-1 rounded-md bg-light-surface-container-lowest border border-light-outline-variant relative overflow-hidden flex items-center justify-center p-gutter-md"
          >
            {/* Room Dimension Pill */}
            <div className="absolute top-gutter-md left-gutter-md px-3 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex items-center gap-gutter-sm flex-wrap z-10">
              <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                {dimensions.width.toFixed(2)} × {dimensions.length.toFixed(2)} × {dimensions.height.toFixed(2)} m
              </span>
              <span className="text-light-outline">·</span>
              <span className="font-label text-label-md text-light-primary">
                {selectedItem ? `Selected: ${selectedItem.name} (${selectedItem.rotation}°)` : 'Click an item to edit'}
              </span>
            </div>

            {viewMode === '3d' ? (
              <ThreeRoomEditor
                dimensions={dimensions}
                openings={openings}
                items={editorItems}
                selectedId={selectedId}
                palette={selectedMovement.palette}
                onSelect={setSelectedId}
                onItemsChange={updateEditorItems}
                onCommitHistory={commitHistorySnapshot}
              />
            ) : (
              <RoomCanvas
                viewMode="2d"
                dimensions={dimensions}
                openings={openings}
                items={editorItems}
                selectedId={selectedId}
                palette={selectedMovement.palette}
                interactive
                onSelect={setSelectedId}
                onItemsChange={updateEditorItems}
                onCommitHistory={commitHistorySnapshot}
              />
            )}

            {/* Bottom Canvas Hint */}
            <div className="absolute bottom-gutter-md right-gutter-md px-3 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex items-center gap-gutter-sm pointer-events-none">
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {viewMode === '3d'
                  ? 'Three.js 3D · Drag furniture to move · Drag empty space to orbit'
                  : '2D Plan · Drag pieces to move or top handle to rotate · Snap 15°'}
              </span>
            </div>
          </div>
        </section>

        {/* Right Sidebar: Live Score & AI Suggestions */}
        <aside className="bg-light-surface-container-low border-t lg:border-t-0 lg:border-l border-light-outline-variant p-gutter-md flex flex-col gap-gutter-lg">
          {/* Circular Score Gauge */}
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col items-center gap-gutter-md">
            <div className="w-full flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">Live layout score</h2>
              <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
                {scoreBadge}
              </span>
            </div>

            <div className="relative w-28 h-28 flex items-center justify-center">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle cx="50" cy="50" r="42" fill="none" stroke="#EFE9DF" strokeWidth="8" />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  stroke="#004440"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={scoreCircumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-surface-enter"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-headline text-headline-md text-light-on-surface tabular-nums">
                  {liveMetrics.total}
                </span>
                <span className="font-label text-label-sm text-light-outline tabular-nums">out of 100</span>
              </div>
            </div>

            {/* 3 Metric Bars */}
            <div className="w-full flex flex-col gap-gutter-sm">
              {(['movement', 'light', 'space'] as const).map((key) => (
                <div key={key} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between font-label text-label-md text-light-on-surface-variant">
                    <span className="capitalize">{key}</span>
                    <span className="tabular-nums text-light-on-surface">{liveMetrics[key]}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-light-surface-container overflow-hidden">
                    <div
                      className="h-full bg-light-primary rounded-full transition-all duration-surface-enter"
                      style={{ width: `${liveMetrics[key]}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* AI Suggestion Cards */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[18px] text-light-primary" aria-hidden="true">
                auto_awesome
              </span>
              <h2 className="font-title text-title-md text-light-on-surface">AI suggestions</h2>
            </div>

            {aiSuggestions.map((sug) => (
              <article
                key={sug.id}
                className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-sm"
              >
                <p className="font-body text-body-sm text-light-on-surface">{sug.text}</p>
                <div className="flex items-center justify-between">
                  <span
                    className={`font-label text-label-sm tabular-nums ${
                      sug.verifiedOnly ? 'text-light-outline' : 'text-success'
                    }`}
                  >
                    {sug.deltaLabel}
                  </span>
                  {!sug.verifiedOnly && (
                    <button
                      type="button"
                      onClick={() => applyAISuggestion(sug)}
                      className="px-2.5 py-1 rounded-sm bg-light-secondary-container text-light-on-secondary-container font-label text-label-md hover:bg-light-primary hover:text-light-on-primary transition-colors duration-state-change"
                    >
                      Apply
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </aside>
      </main>
    </div>
  );
};
