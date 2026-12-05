import React from 'react';

export interface FieldProps {
  label?: string;
  hint?: string;
  error?: string;
  unit?: string;
  tone?: 'studio' | 'lab';
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}

export const Field: React.FC<FieldProps> = ({
  label,
  hint,
  error,
  unit,
  tone = 'studio',
  htmlFor,
  className = '',
  children,
}) => {
  const isLab = tone === 'lab';
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="font-mono text-[11px] uppercase tracking-[0.06em] font-semibold"
          style={{ color: isLab ? 'var(--rf-lab-muted)' : 'var(--rf-app-muted)' }}
        >
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        {children}
        {unit && (
          <span
            className="pointer-events-none absolute right-2.5 font-mono text-[11px] font-medium"
            style={{ color: isLab ? 'var(--rf-lab-muted)' : 'var(--rf-app-muted)' }}
          >
            {unit}
          </span>
        )}
      </div>
      {error ? (
        <p className="font-mono text-[11px] font-medium" style={{ color: 'var(--rf-bad)' }}>
          {error}
        </p>
      ) : hint ? (
        <p
          className="font-body text-[12px]"
          style={{ color: isLab ? 'var(--rf-lab-muted)' : 'var(--rf-app-muted)' }}
        >
          {hint}
        </p>
      ) : null}
    </div>
  );
};

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  tone?: 'studio' | 'lab';
  hasUnit?: boolean;
}

export const TextInput: React.FC<InputProps> = ({
  tone = 'studio',
  hasUnit = false,
  className = '',
  style,
  ...rest
}) => {
  const isLab = tone === 'lab';
  return (
    <input
      {...rest}
      className={`w-full min-h-[38px] rounded-[5px] border-[1.5px] px-3 py-1.5 font-body text-[14px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-offset-1 ${
        hasUnit ? 'pr-9' : ''
      } ${className}`}
      style={{
        backgroundColor: isLab ? 'var(--rf-lab-bg)' : 'var(--rf-app-sheet)',
        borderColor: isLab ? 'var(--rf-lab-line)' : 'var(--rf-app-line)',
        color: isLab ? 'var(--rf-lab-text)' : 'var(--rf-app-line)',
        ...style,
      }}
    />
  );
};

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  tone?: 'studio' | 'lab';
}

export const SelectInput: React.FC<SelectProps> = ({
  tone = 'studio',
  className = '',
  style,
  children,
  ...rest
}) => {
  const isLab = tone === 'lab';
  return (
    <select
      {...rest}
      className={`w-full min-h-[38px] rounded-[5px] border-[1.5px] px-3 py-1.5 font-body text-[14px] outline-none cursor-pointer focus-visible:ring-2 focus-visible:ring-offset-1 ${className}`}
      style={{
        backgroundColor: isLab ? 'var(--rf-lab-bg)' : 'var(--rf-app-sheet)',
        borderColor: isLab ? 'var(--rf-lab-line)' : 'var(--rf-app-line)',
        color: isLab ? 'var(--rf-lab-text)' : 'var(--rf-app-line)',
        ...style,
      }}
    >
      {children}
    </select>
  );
};
