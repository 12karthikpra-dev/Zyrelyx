import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MovementSelector } from '../components/MovementSelector';
import { RoomCanvas } from '../components/RoomCanvas';
import { useProject } from '../context/ProjectContext';

export const ExportPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    projectName,
    dimensions,
    openings,
    selectedLayout,
    selectedMovement,
    editorItems,
    liveMetrics,
    resetProject,
    markStepReached,
  } = useProject();

  const [previewMode, setPreviewMode] = useState<'3d' | '2d'>('3d');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    markStepReached(4);
  }, []);

  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'roomfit-layout';

  const handleDownloadImage = () => {
    const svgEl = document.getElementById('export-room-svg') as SVGSVGElement | null;
    if (!svgEl) return;
    const serializer = new XMLSerializer();
    const svgStr = serializer.serializeToString(svgEl);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1520;
      canvas.height = 1040;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const pngUrl = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `${slug}-${selectedLayout.id}.png`;
        a.click();
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleDownloadPdf = () => {
    window.print();
  };

  const handleCopyShareLink = async () => {
    const shareUrl = `${window.location.origin}/export?layout=${encodeURIComponent(selectedLayout.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Fallback for restricted clipboard contexts
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleStartNew = () => {
    resetProject();
    navigate('/upload');
  };

  return (
    <main className="flex-1 w-full max-w-[1280px] mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl flex flex-col gap-gutter-lg">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-gutter-sm">
        <div>
          <h1 className="font-headline text-headline-lg text-light-on-surface">Your room layout is ready</h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            Download high-resolution plans or share an interactive link with clients and collaborators.
          </p>
        </div>

        <div className="flex items-center gap-gutter-sm flex-wrap no-print">
          <MovementSelector variant="compact" />
          <div
            role="tablist"
            aria-label="Preview mode"
            className="inline-flex items-center p-1 rounded-sm bg-light-surface-container border border-light-outline-variant gap-1 self-start sm:self-auto"
          >
          <button
            role="tab"
            type="button"
            aria-selected={previewMode === '3d'}
            onClick={() => setPreviewMode('3d')}
            className={
              previewMode === '3d'
                ? 'px-3 py-1 rounded-sm bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md transition-colors duration-state-change'
                : 'px-3 py-1 rounded-sm text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md transition-colors duration-state-change'
            }
          >
            3D Isometric
          </button>
          <button
            role="tab"
            type="button"
            aria-selected={previewMode === '2d'}
            onClick={() => setPreviewMode('2d')}
            className={
              previewMode === '2d'
                ? 'px-3 py-1 rounded-sm bg-light-surface-container-lowest text-light-primary border border-light-outline-variant font-label text-label-md transition-colors duration-state-change'
                : 'px-3 py-1 rounded-sm text-light-on-surface-variant hover:text-light-on-surface font-label text-label-md transition-colors duration-state-change'
            }
          >
            2D Plan
          </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-gutter-lg items-start">
        {/* Left: Large Final Layout Preview */}
        <section className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-md flex flex-col gap-gutter-md">
          <div className="aspect-[4/3] w-full rounded-sm overflow-hidden bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center p-2">
            <RoomCanvas
              svgId="export-room-svg"
              viewMode={previewMode}
              dimensions={dimensions}
              openings={openings}
              items={editorItems}
              selectedId={null}
              palette={selectedMovement.palette}
              interactive={false}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm px-gutter-xs">
            <div className="flex items-center gap-gutter-sm flex-wrap">
              <span className="font-title text-title-md text-light-on-surface">
                {projectName} · {selectedLayout.name}
              </span>
              <span className="font-mono text-mono-sm text-light-outline tabular-nums">
                {dimensions.width.toFixed(2)} × {dimensions.length.toFixed(2)} m
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-md tabular-nums">
              Final score: {liveMetrics.total} / 100
            </span>
          </div>
        </section>

        {/* Right: Export Options & Summary Card */}
        <aside className="flex flex-col gap-gutter-md">
          {/* Export & Share Options */}
          <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-sm no-print">
            <h2 className="font-title text-title-md text-light-on-surface mb-gutter-xs">Export &amp; share</h2>

            <button
              type="button"
              onClick={handleDownloadImage}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                image
              </span>
              <span className="font-label text-label-lg">Download image</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant" aria-hidden="true">
                picture_as_pdf
              </span>
              <span className="font-label text-label-lg">Download PDF</span>
            </button>

            <button
              type="button"
              onClick={handleCopyShareLink}
              className="w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[18px] text-light-on-surface-variant" aria-hidden="true">
                {copied ? 'check' : 'link'}
              </span>
              <span className="font-label text-label-lg">{copied ? 'Share link copied' : 'Copy share link'}</span>
            </button>
          </div>

          {/* Summary Card */}
          <article className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
            <header className="flex items-center justify-between border-b border-light-outline-variant pb-gutter-sm">
              <h2 className="font-title text-title-md text-light-on-surface">Layout summary</h2>
              <span className="font-headline text-title-lg text-light-primary tabular-nums">
                {liveMetrics.total} / 100
              </span>
            </header>

            <div className="grid grid-cols-3 gap-gutter-sm text-center py-gutter-xs bg-light-surface-container-low rounded-sm border border-light-outline-variant">
              <div>
                <div className="font-label text-label-sm text-light-on-surface-variant">Movement</div>
                <div className="font-title text-title-md text-light-on-surface tabular-nums">
                  {liveMetrics.movement}%
                </div>
              </div>
              <div>
                <div className="font-label text-label-sm text-light-on-surface-variant">Light</div>
                <div className="font-title text-title-md text-light-on-surface tabular-nums">
                  {liveMetrics.light}%
                </div>
              </div>
              <div>
                <div className="font-label text-label-sm text-light-on-surface-variant">Space</div>
                <div className="font-title text-title-md text-light-on-surface tabular-nums">
                  {liveMetrics.space}%
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between px-3 py-2 rounded-sm bg-light-surface-container-low border border-light-outline-variant">
              <div>
                <div className="font-label text-label-sm text-light-on-surface-variant">
                  Design movement
                </div>
                <div className="font-title text-title-md text-light-on-surface">
                  #{selectedMovement.number} {selectedMovement.name}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <span className="font-mono text-mono-sm text-light-outline">
                  {selectedMovement.period}
                </span>
                <div className="inline-flex items-center gap-1">
                  {[
                    selectedMovement.palette.wallLeft,
                    selectedMovement.palette.rug,
                    selectedMovement.palette.woodFill,
                    selectedMovement.palette.accentFill,
                  ].map((hex, idx) => (
                    <span
                      key={idx}
                      className="w-3 h-3 rounded-full border border-light-outline-variant"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-gutter-xs">
              <h3 className="font-label text-label-md text-light-on-surface-variant">
                Furniture used ({editorItems.length})
              </h3>
              <ul className="flex flex-col gap-1.5 font-body text-body-sm text-light-on-surface">
                {editorItems.map((item) => (
                  <li key={item.id} className="flex items-center justify-between">
                    <span>{item.name}</span>
                    <span className="font-mono text-mono-sm text-light-outline tabular-nums">
                      {item.widthCm} × {item.depthCm} cm
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </article>

          <div className="flex items-center gap-gutter-sm no-print">
            <Link
              to="/editor"
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-md py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="font-label text-label-lg">Back to editor</span>
            </Link>
            <button
              type="button"
              onClick={handleStartNew}
              className="flex-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2 rounded-sm bg-light-surface-container-lowest text-light-on-surface border border-light-outline-variant hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="font-label text-label-lg">Start new project</span>
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
};
