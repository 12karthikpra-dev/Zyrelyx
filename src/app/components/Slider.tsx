import React from 'react';

export interface SliderProps {
  id?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  formatValue?: (val: number) => string;
  onChange: (val: number) => void;
  tone?: 'studio' | 'lab';
  className?: string;
}

export const Slider: React.FC<SliderProps> = ({
  id,
  label,
  value,
  min,
  max,
  step = 0.1,
  unit = '',
  formatValue,
  onChange,
  tone = 'studio',
  className = '',
}) => {
  const isLab = tone === 'lab';
  const display = formatValue ? formatValue(value) : `${value}${unit}`;
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold"
          style={{ color: isLab ? 'var(--rf-lab-muted)' : 'var(--rf-app-muted)' }}
        >
          {label}
        </label>
        <span
          className="font-mono text-[12px] font-semibold tabular-nums"
          style={{ color: isLab ? 'var(--rf-lab-text)' : 'var(--rf-app-line)' }}
        >
          {display}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="rf-app-slider w-full"
      />
    </div>
  );
};
