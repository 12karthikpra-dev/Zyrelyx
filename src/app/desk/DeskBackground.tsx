import React from 'react';
import { FloatingFurniture } from '../../components/FloatingFurniture';
import { Grain } from '../../components/Grain';
import { useAutoDegrade } from '../motion/autoDegrade';
import { useMotionMode } from '../stage/MotionMode';
import { BlobField } from './BlobField';
import { DeskCanvas } from './DeskCanvas';

export const DeskBackground: React.FC<{
  pathname: string;
  tone?: 'studio' | 'lab';
  isDetecting?: boolean;
}> = ({ pathname, tone = 'studio', isDetecting = false }) => {
  const { effectiveMode, isInteracting, isSmallScreen, specksBoost } = useMotionMode();
  const isEditor = pathname.endsWith('/editor');

  useAutoDegrade(tone === 'studio' && !isEditor && !isSmallScreen);

  const furnitureCount = isSmallScreen ? 8 : isEditor ? 9 : 16;
  const furnitureOpacity = isEditor ? 0.14 : isDetecting ? 0.44 : 0.34;
  const furnitureSpeed = (isEditor ? 0.45 : isDetecting ? 1.35 : 1) * specksBoost;

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <BlobField tone={tone} ambientLow={isEditor} />
      {tone === 'studio' && (
        <>
          <FloatingFurniture
            count={furnitureCount}
            opacity={furnitureOpacity}
            speedMultiplier={furnitureSpeed}
            paused={isInteracting || effectiveMode !== 'full'}
          />
          <DeskCanvas ambientLow={isEditor} />
          {effectiveMode !== 'off' && <Grain opacity={0.05} />}
        </>
      )}
    </div>
  );
};
