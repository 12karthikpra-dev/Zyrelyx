import React from 'react';
import type { HealthResponse } from '../../api/types';
import { Pill } from './Pill';

export interface ModelBadgeProps {
  status: 'checking' | 'online' | 'offline';
  health: HealthResponse | null;
  tone?: 'studio' | 'lab';
  className?: string;
}

export const ModelBadge: React.FC<ModelBadgeProps> = ({
  status,
  health,
  tone = 'studio',
  className = '',
}) => {
  if (status === 'checking') {
    return (
      <Pill variant="neutral" tone={tone} dot className={className}>
        Checking server…
      </Pill>
    );
  }

  if (status === 'offline' || !health) {
    return (
      <Pill variant="warn" tone={tone} dot className={className}>
        Backend offline · samples only
      </Pill>
    );
  }

  if (health.trained_weights_ready && health.active_weights) {
    return (
      <Pill variant="good" tone={tone} dot className={className}>
        Model ready · {health.active_weights} · {health.device}
      </Pill>
    );
  }

  return (
    <Pill variant="warn" tone={tone} dot className={className}>
      No trained model loaded · using samples only
    </Pill>
  );
};
