import React from 'react';

export interface SkeletonProps {
  className?: string;
  height?: number | string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = '', height = 16 }) => (
  <div
    aria-hidden="true"
    className={`rf-skeleton rounded-[4px] ${className}`}
    style={{ height: typeof height === 'number' ? `${height}px` : height }}
  />
);

export const SheetSkeleton: React.FC<{ label?: string }> = ({ label }) => (
  <div className="rf-app-sheet-card p-4 flex flex-col gap-3">
    <div className="flex items-center justify-between gap-2">
      <Skeleton className="w-32" height={18} />
      <Skeleton className="w-16" height={18} />
    </div>
    <Skeleton className="w-full" height={180} />
    <div className="grid grid-cols-3 gap-2">
      <Skeleton height={28} />
      <Skeleton height={28} />
      <Skeleton height={28} />
    </div>
    {label && (
      <p className="font-mono text-[11px] uppercase tracking-[0.06em] text-app-muted">{label}</p>
    )}
  </div>
);
