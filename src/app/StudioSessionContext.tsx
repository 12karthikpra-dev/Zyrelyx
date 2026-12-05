import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiClient } from '../api/client';
import { useApiHealth } from '../api/health';
import type { HealthResponse, InferResponse } from '../api/types';

export type SaveStatus = 'saved' | 'saving' | 'offline' | 'error';

export interface StudioSessionValue {
  projectId: string;
  setProjectId: (id: string) => void;
  saveStatus: SaveStatus;
  setSaveStatus: (s: SaveStatus) => void;
  healthStatus: 'checking' | 'online' | 'offline';
  health: HealthResponse | null;
  refreshHealth: () => void;
  lastInfer: InferResponse | null;
  setLastInfer: (res: InferResponse | null) => void;
  isDetecting: boolean;
  setIsDetecting: (v: boolean) => void;
  commandOpen: boolean;
  setCommandOpen: (open: boolean) => void;
  movementModalOpen: boolean;
  setMovementModalOpen: (open: boolean) => void;
  triggerForwardWipe: (toPath: string) => void;
}

const StudioSessionContext = createContext<StudioSessionValue | null>(null);

export const StudioSessionProvider: React.FC<{
  children: React.ReactNode;
  triggerForwardWipe: (toPath: string) => void;
}> = ({ children, triggerForwardWipe }) => {
  const { status: healthStatus, health, refresh: refreshHealth } = useApiHealth();
  const [projectId, setProjectId] = useState<string>(() => {
    try {
      return window.localStorage.getItem('roomfit_active_project_id_v1') || 'draft-1';
    } catch {
      return 'draft-1';
    }
  });
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [lastInfer, setLastInfer] = useState<InferResponse | null>(null);
  const [isDetecting, setIsDetecting] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [movementModalOpen, setMovementModalOpen] = useState(false);

  const persistProjectId = useCallback((id: string) => {
    setProjectId(id);
    try {
      window.localStorage.setItem('roomfit_active_project_id_v1', id);
    } catch {
      // ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    if (healthStatus === 'offline') {
      setSaveStatus((prev) => (prev === 'saving' ? 'saving' : 'offline'));
    } else if (healthStatus === 'online') {
      setSaveStatus((prev) => (prev === 'offline' ? 'saved' : prev));
    }
  }, [healthStatus]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <StudioSessionContext.Provider
      value={{
        projectId,
        setProjectId: persistProjectId,
        saveStatus,
        setSaveStatus,
        healthStatus,
        health,
        refreshHealth,
        lastInfer,
        setLastInfer,
        isDetecting,
        setIsDetecting,
        commandOpen,
        setCommandOpen,
        movementModalOpen,
        setMovementModalOpen,
        triggerForwardWipe,
      }}
    >
      {children}
    </StudioSessionContext.Provider>
  );
};

export function useStudioSession(): StudioSessionValue {
  const ctx = useContext(StudioSessionContext);
  if (!ctx) {
    throw new Error('useStudioSession must be used inside StudioSessionProvider');
  }
  return ctx;
}

export async function pingProjectSave(
  projectId: string,
  payload: Parameters<typeof apiClient.saveProject>[0],
  setSaveStatus: (s: SaveStatus) => void,
) {
  setSaveStatus('saving');
  try {
    const res = await apiClient.saveProject({ ...payload, id: projectId });
    setSaveStatus('saved');
    return res;
  } catch {
    setSaveStatus('offline');
    return null;
  }
}
