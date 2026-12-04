import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { useProject } from '../context/ProjectContext';
import { SAMPLE_PRESETS } from '../data/presets';

function createBlueprintPlaceholderDataUrl(title: string): string {
  const safeTitle = title.replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
    <rect width="800" height="600" fill="#F5F0E8"/>
    <g stroke="#E0D8CA" stroke-width="1">
      <path d="M0 100 H800 M0 200 H800 M0 300 H800 M0 400 H800 M0 500 H800 M100 0 V600 M200 0 V600 M300 0 V600 M400 0 V600 M500 0 V600 M600 0 V600 M700 0 V600"/>
    </g>
    <rect x="90" y="90" width="620" height="420" fill="#FAF7F2" stroke="#1E1B15" stroke-width="6"/>
    <line x1="250" y1="90" x2="520" y2="90" stroke="#1F5F7A" stroke-width="8"/>
    <path d="M150 510 A70 70 0 0 1 220 440 L220 510 Z" fill="none" stroke="#A65E0A" stroke-width="3" stroke-dasharray="6 4"/>
    <text x="400" y="305" text-anchor="middle" font-family="Inter, sans-serif" font-size="22" font-weight="600" fill="#4A463E">${safeTitle}</text>
    <text x="400" y="335" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="14" fill="#7A756C">4.80 m × 3.90 m</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const UploadPage: React.FC = () => {
  const navigate = useNavigate();
  const { selectSample, uploadCustomPlan } = useProject();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFile = (file: File) => {
    setErrorMsg(null);
    const maxBytes = 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMsg('File exceeds the 25 MB limit. Please choose a smaller floor plan.');
      return;
    }

    setIsScanning(true);
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const placeholder = createBlueprintPlaceholderDataUrl(file.name);
      window.setTimeout(() => {
        uploadCustomPlan(file.name, placeholder);
        setIsScanning(false);
        navigate('/review');
      }, 350);
      return;
    }

    if (!file.type.startsWith('image/')) {
      setIsScanning(false);
      setErrorMsg('Unsupported format. Please upload PNG, JPG, SVG, or PDF.');
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const previewUrl = result || createBlueprintPlaceholderDataUrl(file.name);
      try {
        const inferred = await apiClient.inferFloorPlan(file);
        uploadCustomPlan(file.name, previewUrl, {
          dimensions: inferred.dimensions,
          openings: inferred.openings,
          detectedItems: inferred.detected_items,
          modelSource: inferred.model_source,
        });
      } catch {
        uploadCustomPlan(file.name, previewUrl);
      }
      setIsScanning(false);
      navigate('/review');
    };
    reader.onerror = () => {
      setIsScanning(false);
      setErrorMsg('Could not read the selected file. Please try again.');
    };
    reader.readAsDataURL(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handleFile(file);
  };

  const handleChooseSample = (sampleId: 'nordic-living' | 'primary-bedroom' | 'compact-studio') => {
    selectSample(sampleId);
    navigate('/review');
  };

  return (
    <main className="flex-1 w-full max-w-[1120px] mx-auto px-gutter-lg lg:px-page-margin py-section flex flex-col gap-section">
      {/* Hero & Upload Dropzone */}
      <section className="flex flex-col items-center text-center gap-gutter-lg">
        <div className="max-w-2xl flex flex-col gap-gutter-sm">
          <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance">
            Arrange your room the smart way
          </h1>
          <p className="font-body text-body-lg text-light-on-surface-variant text-pretty">
            Upload a floor plan and get AI-optimized furniture layouts in seconds.
          </p>
        </div>

        {/* Drag & Drop Upload Zone */}
        <div
          id="dropzone"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`w-full max-w-3xl rounded-md border-2 border-dashed p-gutter-xl lg:p-section flex flex-col items-center justify-center gap-gutter-md transition-colors duration-state-change ${
            isDragging
              ? 'border-light-primary bg-light-secondary-container/25'
              : 'border-light-outline-variant bg-light-surface-container-lowest hover:border-light-primary'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.pdf"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />

          <div className="w-12 h-12 rounded-full bg-light-surface-container-low border border-light-outline-variant flex items-center justify-center text-light-primary">
            <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
              {isScanning ? 'progress_activity' : 'upload_file'}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            <p className="font-title text-title-md text-light-on-surface">
              {isScanning ? 'Detecting walls, openings, and furniture...' : 'Drag and drop your floor plan here'}
            </p>
            <p className="font-body text-body-sm text-light-outline">
              Supports PNG, JPG, PDF, or hand-drawn architectural sketches up to 25 MB
            </p>
          </div>

          {errorMsg && (
            <p role="alert" className="font-body text-body-sm text-light-error bg-light-error-container px-3 py-1.5 rounded-sm">
              {errorMsg}
            </p>
          )}

          <div className="pt-gutter-xs">
            <button
              type="button"
              disabled={isScanning}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary focus-visible:ring-offset-2 disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                add_photo_alternate
              </span>
              <span className="font-label text-label-lg">
                {isScanning ? 'Analyzing plan...' : 'Upload floor plan'}
              </span>
            </button>
          </div>
        </div>
      </section>

      {/* Try a Sample */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-on-surface">Try a sample</h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Click any plan to preview detection
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
          {SAMPLE_PRESETS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => handleChooseSample(sample.id)}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-sm hover:border-light-primary transition-colors duration-state-change ease-state-change flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
            >
              <div className="aspect-[4/3] w-full rounded-sm overflow-hidden bg-light-surface-container-low border border-light-outline-variant">
                <img
                  src={sample.thumbnailUrl}
                  alt={`${sample.name} floor plan`}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="px-gutter-xs pb-gutter-xs flex items-center justify-between w-full">
                <div>
                  <h3 className="font-title text-title-md text-light-on-surface">{sample.name}</h3>
                  <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    {sample.subtitle}
                  </p>
                </div>
                <span className="material-symbols-outlined text-[18px] text-light-outline" aria-hidden="true">
                  arrow_forward
                </span>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* 3 Feature Cards */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex items-start gap-gutter-md">
          <span className="w-9 h-9 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center text-light-primary shrink-0">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              center_focus_strong
            </span>
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-title text-title-md text-light-on-surface">Detects rooms and furniture</h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Automatically traces walls, doors, windows, and existing pieces.
            </p>
          </div>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex items-start gap-gutter-md">
          <span className="w-9 h-9 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center text-light-primary shrink-0">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              wb_sunny
            </span>
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-title text-title-md text-light-on-surface">
              Optimizes movement, light and space
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Scores walkway clearances, daylight reach, and visual balance.
            </p>
          </div>
        </article>

        <article className="h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex items-start gap-gutter-md">
          <span className="w-9 h-9 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center text-light-primary shrink-0">
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              view_in_ar
            </span>
          </span>
          <div className="flex flex-col gap-1">
            <h3 className="font-title text-title-md text-light-on-surface">Edit in 3D</h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Fine-tune placement, rotate pieces, and get live AI suggestions.
            </p>
          </div>
        </article>
      </section>
    </main>
  );
};
