import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RoomCanvas } from '../components/RoomCanvas';
import { ThreeRoomEditor } from '../components/ThreeRoomEditor';
import { useProject } from '../context/ProjectContext';
import { buildPlacedFromDetected, SAMPLE_PRESETS } from '../data/presets';
import { FurnitureCategory } from '../types/roomfit';
import { formatArea, formatDimensions, formatLength, fromMeters, toMeters } from '../utils/units';

type ReviewView = 'both' | '2d' | '3d' | 'scan';

export const ReviewPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    projectName,
    sampleId,
    planImageUrl,
    additionalImages,
    measurementUnit,
    roomType,
    requirements,
    dimensions,
    openings,
    analysis,
    detectedItems,
    selectedMovement,
    updateDimensions,
    updateAnalysis,
    confirmAnalysis,
    addOpening,
    removeOpening,
    toggleDetectedItem,
    addDetectedItem,
    markStepReached,
  } = useProject();

  const [viewMode, setViewMode] = useState<ReviewView>('both');
  const [widthInput, setWidthInput] = useState(String(fromMeters(dimensions.width, measurementUnit)));
  const [lengthInput, setLengthInput] = useState(String(fromMeters(dimensions.length, measurementUnit)));
  const [heightInput, setHeightInput] = useState(String(fromMeters(dimensions.height, measurementUnit)));

  const [newObstacle, setNewObstacle] = useState('');
  const [showAddOpening, setShowAddOpening] = useState(false);
  const [openingType, setOpeningType] = useState<'door' | 'window'>('window');
  const [openingWall, setOpeningWall] = useState<'top' | 'bottom' | 'left' | 'right'>('top');
  const [openingWidthM, setOpeningWidthM] = useState('1.50');

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<FurnitureCategory>('Seating');
  const [newWidthCm, setNewWidthCm] = useState('90');
  const [newDepthCm, setNewDepthCm] = useState('85');

  useEffect(() => {
    markStepReached(1);
  }, []);

  useEffect(() => {
    setWidthInput(String(fromMeters(dimensions.width, measurementUnit)));
    setLengthInput(String(fromMeters(dimensions.length, measurementUnit)));
    setHeightInput(String(fromMeters(dimensions.height, measurementUnit)));
  }, [dimensions.width, dimensions.length, dimensions.height, measurementUnit]);

  const previewItems = useMemo(() => {
    const preset = SAMPLE_PRESETS.find((s) => s.id === sampleId) ?? SAMPLE_PRESETS[0];
    return buildPlacedFromDetected(detectedItems, dimensions, preset.layouts[0].items);
  }, [detectedItems, dimensions, sampleId]);

  const floorSpaceStats = useMemo(() => {
    const totalSqM = Math.max(0.5, dimensions.width * dimensions.length);
    const usedSqM = detectedItems
      .filter((d) => d.included)
      .reduce((acc, item) => acc + (item.widthCm / 100) * (item.depthCm / 100), 0);
    const freeSqM = Math.max(0, totalSqM - usedSqM);
    const freePct = Math.round((freeSqM / totalSqM) * 100);
    return { totalSqM, freeSqM, freePct };
  }, [dimensions, detectedItems]);

  const handleDimChange = (key: 'width' | 'length' | 'height', raw: string) => {
    if (key === 'width') setWidthInput(raw);
    if (key === 'length') setLengthInput(raw);
    if (key === 'height') setHeightInput(raw);
    const num = parseFloat(raw);
    if (!Number.isNaN(num) && num > 0) {
      const meters = toMeters(num, measurementUnit);
      if (meters >= 1.2 && meters <= 25) {
        updateDimensions({ [key]: meters });
      }
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    addDetectedItem({
      name: trimmed,
      category: newCategory,
      widthCm: Math.max(25, Math.min(350, parseInt(newWidthCm, 10) || 80)),
      depthCm: Math.max(25, Math.min(350, parseInt(newDepthCm, 10) || 80)),
    });
    setNewName('');
    setShowAddForm(false);
  };

  const handleAddOpening = (e: React.FormEvent) => {
    e.preventDefault();
    const wM = Math.max(0.5, Math.min(4.0, parseFloat(openingWidthM) || 1.2));
    addOpening({
      type: openingType,
      wall: openingWall,
      offsetRatio: 0.5,
      widthM: wM,
      label: `${openingType === 'door' ? 'Door' : 'Window'} · ${wM.toFixed(2)} m`,
    });
    setShowAddOpening(false);
  };

  const handleAddObstacle = (e: React.FormEvent) => {
    e.preventDefault();
    const t = newObstacle.trim();
    if (!t) return;
    updateAnalysis({ structuralObstacles: [...analysis.structuralObstacles, t] });
    setNewObstacle('');
  };

  const handleConfirmAndNext = () => {
    confirmAnalysis();
    navigate('/styles');
  };

  const includedCount = detectedItems.filter((d) => d.included).length;

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">
            AI Room Analysis · 2D &amp; 3D Floor Plan Print
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            {roomType} ({formatDimensions(dimensions.width, dimensions.length, measurementUnit)}, height{' '}
            {formatLength(dimensions.height, measurementUnit)}) · User-entered measurements govern physical scale.
          </p>
        </div>

        {/* Print Mode Switcher */}
        <div
          role="tablist"
          aria-label="Review print view"
          className="inline-flex items-center p-1 rounded-sm bg-light-surface-container border border-light-outline-variant gap-1 self-start md:self-auto"
        >
          {(
            [
              ['both', '2D & 3D Print'],
              ['2d', '2D Print'],
              ['3d', '3D Print'],
              ['scan', 'Uploaded Scan'],
            ] as Array<[ReviewView, string]>
          ).map(([key, label]) => {
            const active = viewMode === key;
            return (
              <button
                key={key}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setViewMode(key)}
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

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-gutter-lg items-start">
        {/* Left: 2D & 3D Prints + Architectural Breakdown */}
        <div className="flex flex-col gap-gutter-md">
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-md">
            {viewMode === 'both' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md">
                <div className="rounded-sm bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-title text-title-md text-white">2D Floor Plan Print</span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      {formatDimensions(dimensions.width, dimensions.length, measurementUnit)}
                    </span>
                  </div>
                  <div className="aspect-[4/3] w-full rounded-sm overflow-hidden bg-[#F4F9FF] border border-light-outline-variant flex items-center justify-center">
                    <RoomCanvas
                      viewMode="2d"
                      dimensions={dimensions}
                      openings={openings}
                      items={previewItems}
                      selectedId={null}
                      palette={selectedMovement.palette}
                      interactive={false}
                    />
                  </div>
                </div>

                <div className="rounded-sm bg-light-surface-container-low border border-light-outline-variant p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="font-title text-title-md text-white">3D Floor Plan Print</span>
                    <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      H {formatLength(dimensions.height, measurementUnit)}
                    </span>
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
                </div>

                {/* Source photos strip */}
                <div className="md:col-span-2 rounded-sm bg-light-surface-container-low border border-light-outline-variant p-3 flex items-center justify-between gap-gutter-md flex-wrap">
                  <div className="flex items-center gap-3">
                    <img
                      src={planImageUrl}
                      alt={`${projectName} source floor plan`}
                      className="w-16 h-12 rounded-sm object-cover border border-light-outline-variant bg-white"
                    />
                    {additionalImages.slice(0, 3).map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt={`Angle ${i + 2}`}
                        className="w-12 h-12 rounded-sm object-cover border border-light-outline-variant bg-white"
                      />
                    ))}
                    <div>
                      <div className="font-label text-label-md text-white">
                        {projectName} · {1 + additionalImages.length} photo(s)
                      </div>
                      <div className="font-body text-body-sm text-light-on-surface-variant">
                        Area: {formatArea(dimensions.width, dimensions.length, measurementUnit)} · Available floor space: {floorSpaceStats.freePct}%
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewMode('scan')}
                    className="px-3 py-1.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-white hover:border-white font-label text-label-md"
                  >
                    Inspect detection overlays
                  </button>
                </div>
              </div>
            )}

            {viewMode === '2d' && (
              <div className="aspect-[4/3] w-full rounded-sm overflow-hidden bg-[#F4F9FF] border border-light-outline-variant flex items-center justify-center p-2">
                <RoomCanvas
                  viewMode="2d"
                  dimensions={dimensions}
                  openings={openings}
                  items={previewItems}
                  selectedId={null}
                  palette={selectedMovement.palette}
                  interactive={false}
                />
              </div>
            )}

            {viewMode === '3d' && (
              <div className="w-full h-[500px] rounded-sm overflow-hidden bg-[#E8F3FE] border border-light-outline-variant relative">
                <ThreeRoomEditor
                  dimensions={dimensions}
                  openings={openings}
                  items={previewItems}
                  selectedId={null}
                  palette={selectedMovement.palette}
                  onSelect={() => {}}
                  onItemsChange={() => {}}
                  onCommitHistory={() => {}}
                />
                <div className="absolute bottom-3 right-3 px-3 py-1 rounded-sm bg-light-surface-container-low/90 border border-light-outline-variant font-body text-body-sm text-white pointer-events-none">
                  Drag to orbit 3D floor plan print
                </div>
              </div>
            )}

            {viewMode === 'scan' && (
              <div className="relative w-full aspect-[4/3] rounded-sm overflow-hidden bg-light-surface-container-low border border-light-outline-variant">
                <img
                  src={planImageUrl}
                  alt={`${projectName} floor plan with AI detection overlays`}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-6 border-2 border-[#0284C7]/80 rounded-sm pointer-events-none">
                  <span className="absolute -top-3 left-4 px-2 py-0.5 rounded-sm bg-[#0F3A68] text-white font-mono text-mono-sm tabular-nums">
                    Wall · {formatLength(dimensions.width, measurementUnit)}
                  </span>
                </div>
                {openings.map((op) =>
                  op.type === 'window' ? (
                    <div
                      key={op.id}
                      className="absolute top-4 left-[28%] w-[44%] h-4 bg-info/25 border-2 border-info rounded-sm flex items-center justify-center pointer-events-none"
                    >
                      <span className="px-2 py-0.5 rounded-sm bg-info text-white font-label text-label-sm -mt-7 whitespace-nowrap">
                        {op.label}
                      </span>
                    </div>
                  ) : (
                    <div
                      key={op.id}
                      className="absolute bottom-4 left-[12%] w-16 h-12 bg-warning/20 border-2 border-warning rounded-sm flex items-end justify-center pointer-events-none"
                    >
                      <span className="px-2 py-0.5 rounded-sm bg-warning text-white font-label text-label-sm mb-1 whitespace-nowrap">
                        {op.label}
                      </span>
                    </div>
                  )
                )}
                {detectedItems
                  .filter((item) => item.included)
                  .map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleDetectedItem(item.id)}
                      style={{
                        top: `${item.overlayBox.topPct}%`,
                        left: `${item.overlayBox.leftPct}%`,
                        width: `${item.overlayBox.widthPct}%`,
                        height: `${item.overlayBox.heightPct}%`,
                      }}
                      className="absolute bg-light-primary/25 border-2 border-light-primary rounded-sm flex items-center justify-center"
                    >
                      <span className="px-2 py-0.5 rounded-sm bg-light-primary text-white font-label text-label-sm whitespace-nowrap">
                        {item.name}
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </section>

          {/* Detected Architectural Elements Confirmation Card */}
          <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-title text-title-md text-white">
                  Confirm or correct detected architectural elements
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Review room geometry, flooring, ceiling, natural lighting, obstacles, and placement zones before choosing a style.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-light-surface-container text-white font-label text-label-sm tabular-nums">
                Free space: {floorSpaceStats.freeSqM.toFixed(1)} m² ({floorSpaceStats.freePct}%)
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Room geometry &amp; corners
                </span>
                <input
                  type="text"
                  value={analysis.geometry}
                  onChange={(e) => updateAnalysis({ geometry: e.target.value })}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm text-white"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Flooring</span>
                <input
                  type="text"
                  value={analysis.flooring}
                  onChange={(e) => updateAnalysis({ flooring: e.target.value })}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm text-white"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Ceiling</span>
                <input
                  type="text"
                  value={analysis.ceiling}
                  onChange={(e) => updateAnalysis({ ceiling: e.target.value })}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm text-white"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Natural lighting</span>
                <input
                  type="text"
                  value={analysis.naturalLighting}
                  onChange={(e) => updateAnalysis({ naturalLighting: e.target.value })}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm text-white"
                />
              </label>
            </div>

            {/* Obstacles & Potential Placement Areas */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-md pt-2 border-t border-light-outline-variant">
              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Structural obstacles
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {analysis.structuralObstacles.map((obs, idx) => (
                    <span
                      key={idx}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-white"
                    >
                      {obs}
                      <button
                        type="button"
                        onClick={() =>
                          updateAnalysis({
                            structuralObstacles: analysis.structuralObstacles.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-light-outline hover:text-white"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
                <form onSubmit={handleAddObstacle} className="flex gap-1.5 mt-1">
                  <input
                    type="text"
                    value={newObstacle}
                    onChange={(e) => setNewObstacle(e.target.value)}
                    placeholder="Add obstacle (e.g. Pillar, Radiator)..."
                    className="flex-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2 py-1 font-body text-body-sm text-white"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded-sm bg-light-primary text-white font-label text-label-sm"
                  >
                    Add
                  </button>
                </form>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Potential furniture placement areas
                </span>
                <ul className="flex flex-col gap-1">
                  {analysis.placementZones.map((zone, idx) => (
                    <li
                      key={idx}
                      className="px-2.5 py-1.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-white flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[15px] text-white" aria-hidden="true">
                        check_circle
                      </span>
                      {zone}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>

        {/* Right Panel: Scale Dimensions, Openings, Furniture & Confirm */}
        <aside className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          {/* Room Dimensions */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">
                Primary dimensions ({measurementUnit})
              </h2>
              <span className="font-label text-label-sm text-light-outline">{roomType}</span>
            </div>
            <div className="grid grid-cols-3 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Width ({measurementUnit})
                </span>
                <input
                  type="number"
                  step="0.05"
                  value={widthInput}
                  onChange={(e) => handleDimChange('width', e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-white focus:border-white focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Length ({measurementUnit})
                </span>
                <input
                  type="number"
                  step="0.05"
                  value={lengthInput}
                  onChange={(e) => handleDimChange('length', e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-white focus:border-white focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">
                  Height ({measurementUnit})
                </span>
                <input
                  type="number"
                  step="0.05"
                  value={heightInput}
                  onChange={(e) => handleDimChange('height', e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-white focus:border-white focus:outline-none"
                />
              </label>
            </div>
            {requirements && (
              <p className="font-body text-body-sm text-light-on-surface-variant bg-light-surface-container-low px-2.5 py-1.5 rounded-sm border border-light-outline-variant">
                Brief: {requirements}
              </p>
            )}
          </div>

          <hr className="border-light-outline-variant" />

          {/* Doors & Windows */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-white">Doors &amp; windows</h2>
              <button
                type="button"
                onClick={() => setShowAddOpening((v) => !v)}
                className="font-label text-label-sm text-white underline"
              >
                {showAddOpening ? 'Cancel' : '+ Add opening'}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {openings.map((op) => (
                <span
                  key={op.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant font-label text-label-sm text-white"
                >
                  {op.label} ({op.wall})
                  <button
                    type="button"
                    onClick={() => removeOpening(op.id)}
                    aria-label={`Remove ${op.label}`}
                    className="text-light-outline hover:text-white"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
            {showAddOpening && (
              <form onSubmit={handleAddOpening} className="grid grid-cols-4 gap-1.5 pt-1">
                <select
                  value={openingType}
                  onChange={(e) => setOpeningType(e.target.value as 'door' | 'window')}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-1.5 py-1 text-body-sm text-white"
                >
                  <option value="window">Window</option>
                  <option value="door">Door</option>
                </select>
                <select
                  value={openingWall}
                  onChange={(e) => setOpeningWall(e.target.value as 'top' | 'bottom' | 'left' | 'right')}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-1.5 py-1 text-body-sm text-white"
                >
                  <option value="top">Top</option>
                  <option value="bottom">Bottom</option>
                  <option value="left">Left</option>
                  <option value="right">Right</option>
                </select>
                <input
                  type="number"
                  step="0.1"
                  value={openingWidthM}
                  onChange={(e) => setOpeningWidthM(e.target.value)}
                  className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2 py-1 font-mono text-mono-sm text-white"
                />
                <button type="submit" className="rounded-sm bg-light-primary text-white font-label text-label-sm">
                  Add
                </button>
              </form>
            )}
          </div>

          <hr className="border-light-outline-variant" />

          {/* Existing Furniture List */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">Existing furniture</h2>
              <span className="font-mono text-mono-sm text-light-outline tabular-nums">
                {includedCount} of {detectedItems.length} items
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs max-h-[210px] overflow-y-auto pr-0.5">
              {detectedItems.map((item) => (
                <label
                  key={item.id}
                  className="flex items-center justify-between p-2 rounded-sm bg-light-surface-container-low border border-light-outline-variant cursor-pointer hover:border-white transition-colors duration-state-change"
                >
                  <span className="inline-flex items-center gap-gutter-sm">
                    <input
                      type="checkbox"
                      checked={item.included}
                      onChange={() => toggleDetectedItem(item.id)}
                      className="w-4 h-4 rounded border-light-outline-variant text-light-primary focus:ring-white"
                    />
                    <span className="font-body text-body-md text-light-on-surface">{item.name}</span>
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    {item.widthCm} × {item.depthCm} cm
                  </span>
                </label>
              ))}
            </div>

            {showAddForm ? (
              <form
                onSubmit={handleAddSubmit}
                className="p-3 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-white">Add furniture item</span>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="text-light-outline hover:text-white"
                  >
                    ×
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Item name (e.g. Sideboard)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm text-white"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as FurnitureCategory)}
                    className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1.5 font-body text-body-sm text-white"
                  >
                    <option value="Seating">Seating</option>
                    <option value="Tables">Tables</option>
                    <option value="Beds">Beds</option>
                    <option value="Storage">Storage</option>
                    <option value="Decor">Decor</option>
                  </select>
                  <input
                    type="number"
                    min="25"
                    max="350"
                    value={newWidthCm}
                    onChange={(e) => setNewWidthCm(e.target.value)}
                    className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1.5 font-mono text-mono-sm text-white"
                  />
                  <input
                    type="number"
                    min="25"
                    max="350"
                    value={newDepthCm}
                    onChange={(e) => setNewDepthCm(e.target.value)}
                    className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1.5 font-mono text-mono-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-sm bg-light-primary text-white font-label text-label-md"
                >
                  Add to room
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded-sm bg-light-surface-container-lowest text-white border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  add
                </span>
                <span className="font-label text-label-lg">Add furniture</span>
              </button>
            )}
          </div>

          <hr className="border-light-outline-variant" />

          {/* Bottom Actions */}
          <div className="flex items-center gap-gutter-sm">
            <Link
              to="/upload"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded-sm bg-light-surface-container-lowest text-white border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="font-label text-label-lg">Back</span>
            </Link>
            <button
              type="button"
              onClick={handleConfirmAndNext}
              className="flex-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change"
            >
              <span className="font-label text-label-lg">Confirm &amp; choose design style</span>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};
