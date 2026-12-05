export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  tone?: 'studio' | 'lab';
  size?: 'sm' | 'md';
  className?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = 'Options',
  tone = 'studio',
  size = 'md',
  className = '',
}: SegmentedProps<T>) {
  const isLab = tone === 'lab';
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={`inline-flex items-center p-0.5 rounded-[6px] border-[1.5px] ${className}`}
      style={{
        backgroundColor: isLab ? 'var(--rf-lab-bg)' : 'var(--rf-cream)',
        borderColor: isLab ? 'var(--rf-lab-line)' : 'var(--rf-app-line)',
      }}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={`font-mono font-semibold uppercase tracking-[0.04em] rounded-[4px] transition-colors cursor-pointer disabled:opacity-40 disabled:pointer-events-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 ${
              size === 'sm' ? 'px-2.5 py-1 text-[11px] min-h-[28px]' : 'px-3 py-1.5 text-[12px] min-h-[34px]'
            }`}
            style={{
              backgroundColor: active
                ? isLab
                  ? 'var(--rf-sun)'
                  : 'var(--rf-sun)'
                : 'transparent',
              color: active
                ? 'var(--rf-ink)'
                : isLab
                ? 'var(--rf-lab-muted)'
                : 'var(--rf-app-muted)',
              boxShadow: active ? 'inset 0 -2px 0 var(--rf-sun-edge)' : undefined,
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
