import React from 'react';

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  tone?: 'studio' | 'lab';
  disabled?: boolean;
  className?: string;
}

export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  label,
  description,
  tone = 'studio',
  disabled = false,
  className = '',
}) => {
  const isLab = tone === 'lab';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`flex items-center justify-between gap-3 w-full text-left py-1.5 cursor-pointer disabled:opacity-45 disabled:pointer-events-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 rounded-[4px] ${className}`}
    >
      <span className="flex flex-col">
        <span
          className="font-body text-[13px] font-medium"
          style={{ color: isLab ? 'var(--rf-lab-text)' : 'var(--rf-app-line)' }}
        >
          {label}
        </span>
        {description && (
          <span
            className="font-body text-[12px]"
            style={{ color: isLab ? 'var(--rf-lab-muted)' : 'var(--rf-app-muted)' }}
          >
            {description}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className="relative inline-flex items-center shrink-0 w-10 h-[22px] rounded-[3px] border-[1.5px] transition-colors"
        style={{
          backgroundColor: checked
            ? 'var(--rf-forest)'
            : isLab
            ? 'var(--rf-lab-bg)'
            : 'var(--rf-cream)',
          borderColor: isLab ? 'var(--rf-lab-line)' : 'var(--rf-app-line)',
        }}
      >
        <span
          className="block w-3.5 h-3.5 rounded-[2px] border-[1.5px] transition-transform duration-150"
          style={{
            backgroundColor: checked ? 'var(--rf-sun)' : 'var(--rf-white)',
            borderColor: 'var(--rf-app-line)',
            transform: checked ? 'translateX(20px)' : 'translateX(2px)',
          }}
        />
      </span>
    </button>
  );
};
