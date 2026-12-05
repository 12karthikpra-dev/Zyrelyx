import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useProject } from '../context/ProjectContext';
import type { ThemeIntensity } from '../types/roomfit';
import { computeThemeVars } from './movementTheme';

export function getDefaultIntensityForPath(pathname: string): ThemeIntensity {
  if (pathname === '/' || pathname === '/about' || pathname === '/__backdrop') {
    return 'off';
  }
  if (
    pathname.includes('/layouts') ||
    pathname.includes('/editor') ||
    pathname.includes('/export')
  ) {
    return 'full';
  }
  return 'subtle';
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { state, selectedMovement } = useProject();
  const location = useLocation();

  const isMarketing =
    location.pathname === '/' ||
    location.pathname === '/about' ||
    location.pathname.startsWith('/__');

  const effectiveIntensity: ThemeIntensity = isMarketing
    ? 'off'
    : state.themeIntensity ?? getDefaultIntensityForPath(location.pathname);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-movement', selectedMovement.id);
    root.setAttribute('data-intensity', effectiveIntensity);

    const vars = computeThemeVars(selectedMovement, effectiveIntensity);
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
  }, [selectedMovement, effectiveIntensity]);

  return <>{children}</>;
};
