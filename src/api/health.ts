import { useCallback, useEffect, useState } from 'react';
import { apiClient, USE_MOCK } from './client';
import type { HealthResponse } from './types';

export interface ApiHealthState {
  status: 'checking' | 'online' | 'offline';
  health: HealthResponse | null;
  refresh: () => void;
}

export function useApiHealth(): ApiHealthState {
  const [status, setStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [health, setHealth] = useState<HealthResponse | null>(null);

  const check = useCallback(async () => {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 3500);
    try {
      const res = await apiClient.getHealth(ctrl.signal);
      setHealth(res);
      setStatus(USE_MOCK ? 'online' : res.status === 'ok' ? 'online' : 'offline');
    } catch {
      setHealth(null);
      setStatus('offline');
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  useEffect(() => {
    check();
    const id = window.setInterval(check, 30000);
    return () => window.clearInterval(id);
  }, [check]);

  return { status, health, refresh: check };
}
