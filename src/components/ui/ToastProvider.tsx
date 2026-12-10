'use client';

import React, { createContext, useContext, useState, useCallback, useRef } from 'react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

interface ToastItem {
  id: number;
  message: string;
  title?: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  notify: (message: string, variant?: ToastVariant, title?: string) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
});

export const useToast = () => useContext(ToastContext);

const VARIANT_STYLES: Record<ToastVariant, { container: string; dot: string }> = {
  success: {
    container: 'bg-white border-[#E9E6E0] text-[#121A19]',
    dot: 'bg-[#0D6A66]',
  },
  error: {
    container: 'bg-white border-[#B3412F]/30 text-[#121A19]',
    dot: 'bg-[#B3412F]',
  },
  warning: {
    container: 'bg-[#FFF5DC] border-[#F2DCA6] text-[#121A19]',
    dot: 'bg-[#E0A23A]',
  },
  info: {
    container: 'bg-white border-[#E9E6E0] text-[#121A19]',
    dot: 'bg-[#0D6A66]',
  },
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, variant: ToastVariant = 'info', title?: string) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, message, variant, title }]);
      const duration = variant === 'error' ? 5500 : 3500;
      setTimeout(() => dismiss(id), duration);
    },
    [dismiss]
  );

  const value: ToastContextValue = {
    notify,
    success: useCallback((m: string, t?: string) => notify(m, 'success', t), [notify]),
    error: useCallback((m: string, t?: string) => notify(m, 'error', t), [notify]),
    warning: useCallback((m: string, t?: string) => notify(m, 'warning', t), [notify]),
    info: useCallback((m: string, t?: string) => notify(m, 'info', t), [notify]),
  };

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-16 md:bottom-5 right-5 z-[90] flex flex-col gap-2 w-[calc(100vw-2.5rem)] max-w-sm pointer-events-none"
      >
        {toasts.map((t) => {
          const style = VARIANT_STYLES[t.variant];
          return (
            <div
              key={t.id}
              role={t.variant === 'error' ? 'alert' : 'status'}
              className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-[14px] border shadow-menu-soft animate-toast ${style.container}`}
            >
              <span className={`w-2 h-2 rounded-full shrink-0 ${style.dot}`} />
              <div className="flex-1 min-w-0">
                {t.title && <p className="text-[13px] font-semibold text-[#121A19]">{t.title}</p>}
                <p className="text-[13px] text-[#6B7472] leading-snug break-words">{t.message}</p>
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Cerrar notificación"
                className="text-[#9AA19F] hover:text-[#121A19] p-1 rounded-[9px] hover:bg-[#F1EFEA] transition-colors duration-150 cursor-pointer"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
