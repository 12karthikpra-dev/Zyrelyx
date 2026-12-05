import React, { createContext, useCallback, useContext, useState } from 'react';

export type ToastTone = 'good' | 'warn' | 'bad' | 'info';

export interface ToastItem {
  id: string;
  title: string;
  detail?: string;
  tone?: ToastTone;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_COLOR: Record<ToastTone, string> = {
  good: 'var(--rf-forest)',
  warn: 'var(--rf-orange)',
  bad: 'var(--rf-bad)',
  info: 'var(--rf-info)',
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => {
        dismissToast(id);
      }, 4200);
    },
    [dismissToast],
  );

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast }}>
      {children}
      <div
        aria-live="polite"
        aria-label="Notifications"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-[340px] w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((t) => {
          const accent = TONE_COLOR[t.tone ?? 'info'];
          return (
            <div
              key={t.id}
              role="status"
              className="rf-app-card pointer-events-auto flex items-start gap-2.5 p-3"
              style={{ borderLeftWidth: '5px', borderLeftColor: accent }}
            >
              <div className="flex-1 min-w-0">
                <p className="font-mono text-[12px] font-bold text-app-line leading-snug">
                  {t.title}
                </p>
                {t.detail && (
                  <p className="font-body text-[12px] text-app-muted mt-0.5 leading-snug">
                    {t.detail}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismissToast(t.id)}
                className="font-mono text-[12px] font-bold text-app-muted hover:text-app-line px-1 cursor-pointer"
              >
                ×
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      pushToast: () => {},
      dismissToast: () => {},
    };
  }
  return ctx;
}
