import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiClient } from '../api/client';
import { PageFormatsSection } from '../components/PageFormatsSection';
import { useProject } from '../context/ProjectContext';
import { SAMPLE_PRESETS } from '../data/presets';
import { MeasurementUnit, RoomType } from '../types/roomfit';
import { fromMeters, toMeters } from '../utils/units';

const ROOM_TYPES: RoomType[] = [
  'Living Room',
  'Bedroom',
  'Study Room',
  'Dining Room',
  'Home Office',
  'Compact Studio',
  'Guest Suite',
];

const QUICK_REQUIREMENTS = [
  'Maximize natural daylight',
  'Work-from-home desk',
  'Extra seating for guests',
  'Cozy reading corner',
  'Keep existing furniture',
  'Kid-friendly open walkway',
];

function createBlueprintPlaceholderDataUrl(title: string): string {
  const safeTitle = title.replace(/[<>&"']/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">
    <rect width="800" height="600" fill="#EBF5FF"/>
    <g stroke="#CFE2F7" stroke-width="1">
      <path d="M0 100 H800 M0 200 H800 M0 300 H800 M0 400 H800 M0 500 H800 M100 0 V600 M200 0 V600 M300 0 V600 M400 0 V600 M500 0 V600 M600 0 V600 M700 0 V600"/>
    </g>
    <rect x="90" y="90" width="620" height="420" fill="#FFFFFF" stroke="#1E40AF" stroke-width="6"/>
    <line x1="250" y1="90" x2="520" y2="90" stroke="#0284C7" stroke-width="8"/>
    <path d="M150 510 A70 70 0 0 1 220 440 L220 510 Z" fill="none" stroke="#0EA5E9" stroke-width="3" stroke-dasharray="6 4"/>
    <text x="400" y="305" text-anchor="middle" font-family="Inter, sans-serif" font-size="22" font-weight="600" fill="#1E3A8A">${safeTitle}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const UploadPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    dimensions,
    measurementUnit,
    roomType,
    requirements,
    additionalImages,
    setMeasurementUnit,
    setRoomType,
    setRequirements,
    updateDimensions,
    addAdditionalImage,
    removeAdditionalImage,
    selectSample,
    uploadCustomPlan,
  } = useProject();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const extraAngleRef = useRef<HTMLInputElement | null>(null);

  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [primaryPreview, setPrimaryPreview] = useState<string | null>(null);
  const [primaryFileName, setPrimaryFileName] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [lenVal, setLenVal] = useState(() => String(fromMeters(dimensions.length, measurementUnit)));
  const [widVal, setWidVal] = useState(() => String(fromMeters(dimensions.width, measurementUnit)));
  const [heiVal, setHeiVal] = useState(() => String(fromMeters(dimensions.height, measurementUnit)));

  const handleUnitSwitch = (nextUnit: MeasurementUnit) => {
    setMeasurementUnit(nextUnit);
    setLenVal(String(fromMeters(dimensions.length, nextUnit)));
    setWidVal(String(fromMeters(dimensions.width, nextUnit)));
    setHeiVal(String(fromMeters(dimensions.height, nextUnit)));
  };

  const handleMeasureChange = (axis: 'length' | 'width' | 'height', raw: string) => {
    if (axis === 'length') setLenVal(raw);
    if (axis === 'width') setWidVal(raw);
    if (axis === 'height') setHeiVal(raw);
    const num = parseFloat(raw);
    if (!Number.isNaN(num) && num > 0) {
      const meters = toMeters(num, measurementUnit);
      if (meters >= 1.2 && meters <= 25) {
        updateDimensions({ [axis]: meters });
      }
    }
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        resolve(createBlueprintPlaceholderDataUrl(file.name));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });

  const handlePrimaryFileSelected = async (file: File) => {
    setErrorMsg(null);
    const maxBytes = 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      setErrorMsg('File exceeds the 25 MB limit. Please choose a smaller image.');
      return;
    }
    if (!file.type.startsWith('image/') && !file.name.toLowerCase().endsWith('.pdf')) {
      setErrorMsg('Unsupported format. Please upload PNG, JPG, WEBP, or PDF.');
      return;
    }
    try {
      const preview = await readFileAsDataUrl(file);
      setPrimaryFile(file);
      setPrimaryPreview(preview);
      setPrimaryFileName(file.name);
    } catch {
      setErrorMsg('Could not read the selected image.');
    }
  };

  const handleExtraAngleFiles = async (files: FileList | null) => {
    if (!files) return;
    for (const file of Array.from(files).slice(0, 4)) {
      if (!file.type.startsWith('image/')) continue;
      const url = await readFileAsDataUrl(file);
      if (url) addAdditionalImage(url);
    }
  };

  const handleAnalyzeAndProceed = async () => {
    if (!primaryFile && !primaryPreview) {
      fileInputRef.current?.click();
      return;
    }
    setIsScanning(true);
    setErrorMsg(null);
    const userDims = {
      width: toMeters(parseFloat(widVal) || 4.8, measurementUnit),
      length: toMeters(parseFloat(lenVal) || 3.9, measurementUnit),
      height: toMeters(parseFloat(heiVal) || 2.75, measurementUnit),
    };
    const previewUrl = primaryPreview || createBlueprintPlaceholderDataUrl(primaryFileName);

    try {
      if (primaryFile && primaryFile.type.startsWith('image/')) {
        const inferred = await apiClient.inferFloorPlan(primaryFile, {
          widthM: userDims.width,
          lengthM: userDims.length,
          heightM: userDims.height,
          roomType,
        });
        uploadCustomPlan(primaryFileName, previewUrl, {
          dimensions: userDims,
          openings: inferred.openings,
          detectedItems: inferred.detected_items,
          analysis: inferred.analysis,
          additionalImages,
          measurementUnit,
          roomType,
          requirements,
          modelSource: inferred.model_source,
          recommendedMovementId: inferred.design_pattern?.recommended_movement_id,
          recommendedLayoutId: inferred.design_pattern?.recommended_layout_id,
        });
      } else {
        uploadCustomPlan(primaryFileName || 'Room Plan', previewUrl, {
          dimensions: userDims,
          additionalImages,
          measurementUnit,
          roomType,
          requirements,
        });
      }
    } catch {
      uploadCustomPlan(primaryFileName || 'Room Plan', previewUrl, {
        dimensions: userDims,
        additionalImages,
        measurementUnit,
        roomType,
        requirements,
      });
    } finally {
      setIsScanning(false);
      navigate('/review');
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handlePrimaryFileSelected(file);
  };

  const toggleQuickReq = (tag: string) => {
    if (requirements.toLowerCase().includes(tag.toLowerCase())) return;
    setRequirements(requirements ? `${requirements.trim()}; ${tag}` : tag);
  };

  const handleChooseSample = (sampleId: 'nordic-living' | 'primary-bedroom' | 'compact-studio') => {
    selectSample(sampleId);
    navigate('/review');
  };

  return (
    <main className="flex-1 w-full max-w-[1180px] mx-auto px-gutter-lg lg:px-page-margin py-gutter-xl flex flex-col gap-gutter-xl">
      {/* Hero Header */}
      <section className="flex flex-col items-center text-center gap-gutter-sm">
        <span className="px-3 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant font-label text-label-md text-white">
          Step 1 · Room Photo, Measurements &amp; Requirements
        </span>
        <h1 className="font-display text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance">
          Tell us about your room
        </h1>
        <p className="font-body text-body-lg text-light-on-surface-variant text-pretty max-w-2xl">
          Upload your room or floor plan photo, add extra angles if available, and enter your exact dimensions so our AI designer plans to real scale.
        </p>
      </section>

      {/* Two-Column Step 1 Studio Form */}
      <section className="grid grid-cols-1 lg:grid-cols-[1.1fr_1fr] gap-gutter-lg items-start">
        {/* Left: Primary Room Image + Multi-Angle Photos */}
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-white">1. Room image &amp; extra angles</h2>
            {primaryFileName && (
              <span className="font-mono text-mono-sm text-light-outline truncate max-w-[180px]">
                {primaryFileName}
              </span>
            )}
          </div>

          <div
            id="dropzone"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`w-full rounded-md border-2 border-dashed p-gutter-lg flex flex-col items-center justify-center text-center gap-gutter-sm transition-colors duration-state-change ${
              isDragging
                ? 'border-white bg-light-secondary-container/35'
                : 'border-light-outline-variant bg-light-surface-container-low hover:border-white'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handlePrimaryFileSelected(file);
              }}
            />

            {primaryPreview ? (
              <div className="w-full flex flex-col items-center gap-3">
                <div className="w-full aspect-[16/10] rounded-sm overflow-hidden border border-light-outline-variant bg-white">
                  <img
                    src={primaryPreview}
                    alt="Uploaded primary room view"
                    className="w-full h-full object-contain"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-sm bg-light-surface-container-lowest border border-light-outline-variant text-white hover:border-white font-label text-label-md"
                >
                  Change primary image
                </button>
              </div>
            ) : (
              <>
                <div className="w-12 h-12 rounded-full bg-light-surface-container-lowest border border-light-outline-variant flex items-center justify-center text-white">
                  <span className="material-symbols-outlined text-[24px]" aria-hidden="true">
                    upload_file
                  </span>
                </div>
                <div className="flex flex-col gap-1">
                  <p className="font-title text-title-md text-light-on-surface">
                    Drag and drop complete room image or floor plan
                  </p>
                  <p className="font-body text-body-sm text-light-outline">
                    PNG, JPG, WEBP, or PDF up to 25 MB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-1 inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container font-label text-label-lg transition-colors duration-state-change"
                >
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                    add_photo_alternate
                  </span>
                  <span>Choose room image</span>
                </button>
              </>
            )}
          </div>

          {errorMsg && (
            <p role="alert" className="font-body text-body-sm text-white bg-light-error-container px-3 py-1.5 rounded-sm">
              {errorMsg}
            </p>
          )}

          {/* Optional Additional Angles */}
          <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-md text-white">
                Additional room angles (optional · {additionalImages.length}/4)
              </span>
              <input
                ref={extraAngleRef}
                type="file"
                accept="image/*"
                multiple
                className="sr-only"
                onChange={(e) => void handleExtraAngleFiles(e.target.files)}
              />
              <button
                type="button"
                onClick={() => extraAngleRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm bg-light-surface-container-low border border-light-outline-variant text-white hover:border-white font-label text-label-sm"
              >
                <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                  add_a_photo
                </span>
                Add angle photo
              </button>
            </div>
            {additionalImages.length > 0 ? (
              <div className="grid grid-cols-4 gap-2">
                {additionalImages.map((src, idx) => (
                  <div
                    key={idx}
                    className="relative aspect-square rounded-sm overflow-hidden border border-light-outline-variant bg-white"
                  >
                    <img src={src} alt={`Room angle ${idx + 2}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeAdditionalImage(idx)}
                      aria-label={`Remove angle ${idx + 2}`}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#0F2A4D]/80 text-white flex items-center justify-center"
                    >
                      <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                        close
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Add photos facing opposite walls, corners, or windows for richer spatial understanding.
              </p>
            )}
          </div>
        </div>

        {/* Right: Measurements, Room Type & Requirements */}
        <div className="rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-lg flex flex-col gap-gutter-md">
          <div>
            <h2 className="font-title text-title-md text-white">2. Room measurements &amp; brief</h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Entered measurements serve as the primary physical dimensions rather than guessing from a photo.
            </p>
          </div>

          {/* Measurement Unit & Room Type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">Measurement unit</span>
              <select
                value={measurementUnit}
                onChange={(e) => handleUnitSwitch(e.target.value as MeasurementUnit)}
                className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-body text-body-md text-white focus:border-white focus:outline-none"
              >
                <option value="m">Metres (m)</option>
                <option value="ft">Feet (ft)</option>
                <option value="cm">Centimetres (cm)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">Room type</span>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as RoomType)}
                className="rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-body text-body-md text-white focus:border-white focus:outline-none"
              >
                {ROOM_TYPES.map((rt) => (
                  <option key={rt} value={rt}>
                    {rt}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Length, Width, Height */}
          <div className="grid grid-cols-3 gap-gutter-sm">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Length ({measurementUnit})
              </span>
              <input
                type="number"
                step="0.05"
                min="1"
                value={lenVal}
                onChange={(e) => handleMeasureChange('length', e.target.value)}
                className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-white focus:border-white focus:outline-none"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-light-on-surface-variant">
                Width ({measurementUnit})
              </span>
              <input
                type="number"
                step="0.05"
                min="1"
                value={widVal}
                onChange={(e) => handleMeasureChange('width', e.target.value)}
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
                min="1"
                value={heiVal}
                onChange={(e) => handleMeasureChange('height', e.target.value)}
                className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-2.5 py-2 font-mono text-mono-sm text-white focus:border-white focus:outline-none"
              />
            </label>
          </div>

          {/* Additional Room Requirements */}
          <div className="flex flex-col gap-1.5">
            <label className="font-label text-label-md text-light-on-surface-variant" htmlFor="room-reqs">
              Additional room requirements
            </label>
            <textarea
              id="room-reqs"
              rows={2}
              value={requirements}
              onChange={(e) => setRequirements(e.target.value)}
              placeholder="e.g. Need a study desk near the window, keep my 3-seat sofa, keep entry walkway open..."
              className="w-full rounded-sm bg-light-surface-container-low border border-light-outline-variant px-3 py-2 font-body text-body-sm text-white placeholder:text-light-outline focus:border-white focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK_REQUIREMENTS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleQuickReq(tag)}
                  className="px-2 py-1 rounded-full bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:border-white hover:text-white font-label text-label-sm transition-colors duration-state-change"
                >
                  + {tag}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={isScanning}
            onClick={() => void handleAnalyzeAndProceed()}
            className="mt-1 w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-2.5 rounded-sm bg-light-primary text-light-on-primary hover:bg-light-primary-container transition-colors duration-state-change disabled:opacity-60"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              {isScanning ? 'progress_activity' : 'architecture'}
            </span>
            <span className="font-label text-label-lg">
              {isScanning
                ? 'Analyzing room architecture...'
                : primaryPreview
                ? 'Analyze room & view 2D / 3D print'
                : 'Upload image & analyze room'}
            </span>
          </button>
        </div>
      </section>

      {/* Try a Sample */}
      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-title-lg text-light-on-surface">Or try a sample room</h2>
          <span className="font-body text-body-sm text-light-on-surface-variant">
            Click any plan to inspect 2D &amp; 3D prints
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-md items-stretch">
          {SAMPLE_PRESETS.map((sample) => (
            <button
              key={sample.id}
              type="button"
              onClick={() => handleChooseSample(sample.id)}
              className="text-left h-full rounded-md bg-light-surface-container-lowest border border-light-outline-variant p-gutter-sm hover:border-white transition-colors duration-state-change flex flex-col gap-gutter-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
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

      <PageFormatsSection />
    </main>
  );
};
