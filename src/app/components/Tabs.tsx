export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

export interface TabsProps<T extends string> {
  items: TabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  tone?: 'studio' | 'lab';
  className?: string;
}

export function Tabs<T extends string>({
  items,
  activeId,
  onChange,
  tone = 'studio',
  className = '',
}: TabsProps<T>) {
  const isLab = tone === 'lab';
  return (
    <div
      role="tablist"
      className={`flex items-center gap-1 border-b-[1.5px] overflow-x-auto ${className}`}
      style={{ borderColor: isLab ? 'var(--rf-lab-line)' : 'var(--rf-app-line)' }}
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className="relative inline-flex items-center gap-1.5 px-3 py-2 font-mono text-[12px] uppercase tracking-[0.05em] font-semibold whitespace-nowrap cursor-pointer transition-colors focus-visible:outline focus-visible:outline-2"
            style={{
              color: active
                ? isLab
                  ? 'var(--rf-sun)'
                  : 'var(--rf-app-line)'
                : isLab
                ? 'var(--rf-lab-muted)'
                : 'var(--rf-app-muted)',
              backgroundColor: active
                ? isLab
                  ? 'color-mix(in srgb, var(--rf-lab-panel) 80%, transparent)'
                  : 'var(--rf-app-sheet)'
                : 'transparent',
            }}
          >
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span
                className="px-1.5 py-0.5 rounded-[3px] text-[10px] tabular-nums"
                style={{
                  backgroundColor: active
                    ? 'var(--rf-sun)'
                    : isLab
                    ? 'var(--rf-lab-bg)'
                    : 'var(--rf-cream)',
                  color: active ? 'var(--rf-ink)' : isLab ? 'var(--rf-lab-muted)' : 'var(--rf-app-muted)',
                }}
              >
                {item.count}
              </span>
            )}
            {active && (
              <span
                aria-hidden="true"
                className="absolute inset-x-0 -bottom-[1.5px] h-[3px]"
                style={{ backgroundColor: isLab ? 'var(--rf-sun)' : 'var(--rf-forest)' }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
