import React from 'react';

export interface SlabProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  tiltDeg?: number;
  size?: 'sm' | 'md' | 'lg';
}

export const Slab: React.FC<SlabProps> = ({
  variant = 'primary',
  tiltDeg = 0,
  size = 'md',
  className = '',
  children,
  style,
  ...rest
}) => {
  const isPrimary = variant === 'primary';
  const sizeCls =
    size === 'sm'
      ? 'px-3 pt-[7px] pb-1.5 text-[11px] min-h-[36px]'
      : size === 'lg'
      ? 'px-8 pt-[18px] pb-3.5 text-[16px] min-h-[56px] min-w-[200px]'
      : 'px-4 pt-[11px] pb-2 text-xs min-h-[42px]';

  return (
    <button
      {...rest}
      style={{
        transform: tiltDeg ? `rotate(${tiltDeg}deg)` : undefined,
        ...style,
      }}
      className={`group relative inline-flex items-center justify-center gap-2 font-slab uppercase tracking-[0.08em] font-bold border-2 border-rf-ink rounded-[3px] select-none cursor-pointer transition-transform duration-[80ms] ease-out hover:-translate-y-[2px] active:translate-y-[3px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-rf-ink focus-visible:outline-offset-[3px] disabled:opacity-45 disabled:pointer-events-none ${
        isPrimary
          ? 'bg-rf-sun text-rf-ink shadow-[inset_0_6px_0_var(--rf-sun-edge)] active:shadow-[inset_0_2px_0_var(--rf-sun-edge)]'
          : 'bg-rf-cream text-rf-ink shadow-[inset_0_5px_0_var(--rf-sage)] active:shadow-[inset_0_2px_0_var(--rf-sage)]'
      } ${sizeCls} ${className}`}
    >
      <span className="inline-flex items-center gap-2 leading-none group-active:scale-y-95 transition-transform duration-[80ms]">
        {children}
      </span>
    </button>
  );
};
