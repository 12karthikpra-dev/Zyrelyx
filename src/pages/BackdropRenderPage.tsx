import React, { Suspense, lazy } from 'react';
import { useSearchParams } from 'react-router-dom';
import { RoomCanvas } from '../components/RoomCanvas';
import { Specks } from '../components/Specks';
import { getMovementById } from '../data/movements';
import { SAMPLE_PRESETS, buildPresetLayouts } from '../data/presets';

const LazyDioramaScene = lazy(() => import('../landing/DioramaScene'));

const PRESET = SAMPLE_PRESETS[0];
const LAYOUT = buildPresetLayouts(
  PRESET.detectedItems
    .filter((d) => d.included)
    .map((d) => ({
      id: d.id,
      catalogId: d.catalogId,
      name: d.name,
      category: d.category,
      widthM: d.widthM,
      depthM: d.depthM,
      heightM: d.heightM,
      shape: 'sofa',
      colorRole: 'primary',
      x: d.x,
      y: d.y,
      rotation: d.rotation,
    })),
  PRESET.dimensions,
  PRESET.openings
)[0];

export const BackdropRenderPage: React.FC = () => {
  const [params] = useSearchParams();
  const movementParam = params.get('movement') || 'world';
  const movement = getMovementById(movementParam === 'world' ? 'contemporary' : movementParam);

  return (
    <div
      className="w-screen h-screen overflow-hidden relative flex items-center justify-center"
      style={{
        backgroundColor: movementParam === 'world' ? 'var(--rf-sea)' : movement.palette.bg,
      }}
    >
      {movementParam === 'world' ? (
        <>
          <Specks count={75} />
          <Suspense fallback={null}>
            <LazyDioramaScene
              movement={movement}
              dollying={false}
              onFpsFallback={() => {}}
            />
          </Suspense>
        </>
      ) : (
        <div className="w-[82vw] h-[82vh]">
          <RoomCanvas
            dimensions={PRESET.dimensions}
            openings={PRESET.openings}
            items={LAYOUT.items}
            movement={movement}
            viewMode="3d"
          />
        </div>
      )}
    </div>
  );
};
