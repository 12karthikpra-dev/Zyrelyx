import React, { useEffect } from 'react';
import { Slab } from '../../components/Slab';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  tone?: 'studio' | 'lab';
  maxWidthClass?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  tone = 'studio',
  maxWidthClass = 'max-w-[540px]',
  children,
  footer,
}) => {
  const isLab = tone === 'lab';

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rf-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'color-mix(in srgb, var(--rf-ink) 48%, transparent)' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`rf-modal-in w-full ${maxWidthClass} max-h-[88vh] flex flex-col overflow-hidden ${
          isLab ? 'rf-lab-card' : 'rf-app-sheet-card'
        }`}
      >
        <div
          className="flex items-start justify-between gap-3 px-5 py-4 border-b-[1.5px]"
          style={{ borderColor: isLab ? 'var(--rf-lab-line)' : 'var(--rf-app-line)' }}
        >
          <div>
            <h2
              id="rf-modal-title"
              className="font-display text-[19px] font-bold leading-tight"
              style={{ color: isLab ? 'var(--rf-lab-text)' : 'var(--rf-app-line)' }}
            >
              {title}
            </h2>
            {subtitle && (
              <p
                className="font-body text-[13px] mt-0.5"
                style={{ color: isLab ? 'var(--rf-lab-muted)' : 'var(--rf-app-muted)' }}
              >
                {subtitle}
              </p>
            )}
          </div>
          <Slab variant="secondary" size="sm" onClick={onClose} aria-label="Close modal">
            ESC
          </Slab>
        </div>

        <div className="p-5 overflow-y-auto flex-1">{children}</div>

        {footer && (
          <div
            className="flex items-center justify-end gap-2.5 px-5 py-3.5 border-t-[1.5px]"
            style={{
              borderColor: isLab ? 'var(--rf-lab-line)' : 'var(--rf-app-line)',
              backgroundColor: isLab ? 'var(--rf-lab-bg)' : 'var(--rf-cream)',
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
