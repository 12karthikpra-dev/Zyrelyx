import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useProject } from '../context/ProjectContext';
import { FurnitureCategory } from '../types/roomfit';

export const ReviewPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    projectName,
    planImageUrl,
    dimensions,
    openings,
    detectedItems,
    updateDimensions,
    toggleDetectedItem,
    addDetectedItem,
    generateLayouts,
    markStepReached,
  } = useProject();

  const [widthInput, setWidthInput] = useState(dimensions.width.toFixed(2));
  const [lengthInput, setLengthInput] = useState(dimensions.length.toFixed(2));
  const [heightInput, setHeightInput] = useState(dimensions.height.toFixed(2));

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<FurnitureCategory>('Seating');
  const [newWidthCm, setNewWidthCm] = useState('90');
  const [newDepthCm, setNewDepthCm] = useState('85');

  useEffect(() => {
    markStepReached(1);
  }, []);

  useEffect(() => {
    setWidthInput(dimensions.width.toFixed(2));
    setLengthInput(dimensions.length.toFixed(2));
    setHeightInput(dimensions.height.toFixed(2));
  }, [dimensions.width, dimensions.length, dimensions.height]);

  const handleDimChange = (key: 'width' | 'length' | 'height', raw: string) => {
    if (key === 'width') setWidthInput(raw);
    if (key === 'length') setLengthInput(raw);
    if (key === 'height') setHeightInput(raw);
    const num = parseFloat(raw);
    if (!Number.isNaN(num) && num >= 1.5 && num <= 20) {
      updateDimensions({ [key]: Number(num.toFixed(2)) });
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

  const handleGenerate = () => {
    generateLayouts();
    navigate('/layouts');
  };

  const includedCount = detectedItems.filter((d) => d.included).length;

  return (
    <main className="flex-1 w-full max-w-[1440px] mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Review detected room</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Verify dimensions and furniture items for <span className="font-medium text-light-on-surface">{projectName}</span> before generating layout options.
          </p>
        </div>
        <div className="flex items-center gap-gutter-md flex-wrap">
          <span className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface-variant">
            <span className="w-2.5 h-2.5 rounded-full bg-light-on-surface" />
            Walls
          </span>
          <span className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface-variant">
            <span className="w-2.5 h-2.5 rounded-full bg-warning" />
            Doors
          </span>
          <span className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface-variant">
            <span className="w-2.5 h-2.5 rounded-full bg-info" />
            Windows
          </span>
          <span className="inline-flex items-center gap-1.5 font-label text-label-md text-light-on-surface-variant">
            <span className="w-2.5 h-2.5 rounded-full bg-light-primary" />
            Furniture
          </span>
        </div>
      </div>

      {/* Two-Column Detection Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-gutter-lg items-start">
        {/* Left: Floor Plan with Colored Detection Overlays */}
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-md">
          <div className="relative w-full aspect-[4/3] rounded-sm overflow-hidden bg-light-surface-container-low border border-light-outline-variant">
            <img
              src={planImageUrl}
              alt={`${projectName} floor plan with AI detection overlays`}
              className="w-full h-full object-cover"
            />

            {/* Wall Overlay */}
            <div className="absolute inset-6 border-2 border-light-on-surface/70 rounded-sm pointer-events-none">
              <span className="absolute -top-3 left-4 px-2 py-0.5 rounded-sm bg-light-on-surface text-light-surface font-mono text-mono-sm tabular-nums">
                Wall · {dimensions.width.toFixed(2)} m
              </span>
            </div>

            {/* Window & Door Overlays */}
            {openings.map((op) =>
              op.type === 'window' ? (
                <div
                  key={op.id}
                  className="absolute top-4 left-[28%] w-[44%] h-4 bg-info/25 border-2 border-info rounded-sm flex items-center justify-center pointer-events-none"
                >
                  <span className="px-2 py-0.5 rounded-sm bg-info text-on-info font-label text-label-sm -mt-7 whitespace-nowrap">
                    {op.label}
                  </span>
                </div>
              ) : (
                <div
                  key={op.id}
                  className="absolute bottom-4 left-[12%] w-16 h-12 bg-warning/20 border-2 border-warning rounded-sm flex items-end justify-center pointer-events-none"
                >
                  <span className="px-2 py-0.5 rounded-sm bg-warning text-on-warning font-label text-label-sm mb-1 whitespace-nowrap">
                    {op.label}
                  </span>
                </div>
              )
            )}

            {/* Furniture Overlays */}
            {detectedItems
              .filter((item) => item.included)
              .map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleDetectedItem(item.id)}
                  title={`Click to toggle ${item.name}`}
                  style={{
                    top: `${item.overlayBox.topPct}%`,
                    left: `${item.overlayBox.leftPct}%`,
                    width: `${item.overlayBox.widthPct}%`,
                    height: `${item.overlayBox.heightPct}%`,
                  }}
                  className="absolute bg-light-primary/20 border-2 border-light-primary rounded-sm flex items-center justify-center hover:bg-light-primary/30 transition-colors duration-state-change"
                >
                  <span className="px-2 py-0.5 rounded-sm bg-light-primary text-light-on-primary font-label text-label-sm whitespace-nowrap">
                    {item.name}
                  </span>
                </button>
              ))}
          </div>
        </section>

        {/* Right Panel: Dimensions & Detected Furniture */}
        <aside className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-lg">
          {/* Room Dimensions */}
          <div className="flex flex-col gap-gutter-sm">
            <h2 className="font-title text-title-md text-light-on-surface">Room dimensions</h2>
            <div className="grid grid-cols-3 gap-gutter-sm">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">Width (m)</span>
                <input
                  type="number"
                  step="0.05"
                  min="1.5"
                  max="20"
                  value={widthInput}
                  onChange={(e) => handleDimChange('width', e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">Length (m)</span>
                <input
                  type="number"
                  step="0.05"
                  min="1.5"
                  max="20"
                  value={lengthInput}
                  onChange={(e) => handleDimChange('length', e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface-variant">Height (m)</span>
                <input
                  type="number"
                  step="0.05"
                  min="2.0"
                  max="6.0"
                  value={heightInput}
                  onChange={(e) => handleDimChange('height', e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
              </label>
            </div>
          </div>

          <hr className="border-light-outline-variant" />

          {/* Detected Furniture List */}
          <div className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">Detected furniture</h2>
              <span className="font-mono text-mono-sm text-light-outline tabular-nums">
                {includedCount} of {detectedItems.length} items
              </span>
            </div>

            <div className="flex flex-col gap-gutter-xs max-h-[280px] overflow-y-auto pr-0.5">
              {detectedItems.map((item) => (
                <label
                  key={item.id}
                  className="flex items-center justify-between p-2.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant cursor-pointer hover:border-light-primary transition-colors duration-state-change"
                >
                  <span className="inline-flex items-center gap-gutter-sm">
                    <input
                      type="checkbox"
                      checked={item.included}
                      onChange={() => toggleDetectedItem(item.id)}
                      className="w-4 h-4 rounded border-light-outline-variant text-light-primary focus:ring-light-primary"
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
                className="mt-gutter-xs p-3 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-md text-light-on-surface">New furniture item</span>
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="text-light-outline hover:text-light-on-surface"
                  >
                    <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                      close
                    </span>
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Item name (e.g. Sideboard)"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:ring-1 focus:ring-light-primary focus:outline-none"
                />
                <div className="grid grid-cols-3 gap-2">
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as FurnitureCategory)}
                    className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1.5 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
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
                    placeholder="W cm"
                    className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1.5 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                  <input
                    type="number"
                    min="25"
                    max="350"
                    value={newDepthCm}
                    onChange={(e) => setNewDepthCm(e.target.value)}
                    placeholder="D cm"
                    className="rounded-sm bg-light-surface-container-lowest border border-light-outline-variant px-2 py-1.5 font-mono text-mono-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-md transition-colors duration-state-change"
                >
                  Add to room
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowAddForm(true)}
                className="mt-gutter-xs w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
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
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="font-label text-label-lg">Back</span>
            </Link>
            <button
              type="button"
              onClick={handleGenerate}
              className="flex-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change"
            >
              <span className="font-label text-label-lg">Generate layouts</span>
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};
