'use client';

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { Button } from './Button';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn>(async () => false);

export const useConfirm = () => useContext(ConfirmContext);

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dialog, setDialog] = useState<ConfirmOptions | null>(null);
  const resolverRef = useRef<((value: boolean) => void) | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setDialog(options);
    });
  }, []);

  const handleResolve = useCallback((result: boolean) => {
    setDialog(null);
    const fn = resolverRef.current;
    resolverRef.current = null;
    if (fn) fn(result);
  }, []);

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleResolve(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, handleResolve]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {dialog && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dialog-title"
        >
          <div
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-xs animate-fade-in"
            onClick={() => handleResolve(false)}
          />
          <div className="relative z-10 w-full max-w-md bg-white border border-zinc-200 rounded-2xl shadow-xl overflow-hidden animate-slide-up">
            <div className="px-5 py-5 flex items-start gap-3.5">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  dialog.variant === 'danger'
                    ? 'bg-red-50 text-red-600 border border-red-100'
                    : 'bg-teal-50 text-teal-600 border border-teal-100'
                }`}
              >
                {dialog.variant === 'danger' ? (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9.879 7.519c1.171-1.025 3.071-1.025 4.242 0 1.172 1.025 1.172 2.687 0 3.712-.203.179-.43.326-.67.442-.745.361-1.45.999-1.45 1.827v.75M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9 5.25h.008v.008H12v-.008z" />
                  </svg>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h3 id="confirm-dialog-title" className="text-sm font-semibold text-zinc-900">
                  {dialog.title}
                </h3>
                {dialog.description && (
                  <p className="text-xs text-zinc-600 mt-1.5 leading-relaxed">{dialog.description}</p>
                )}
              </div>
            </div>
            <div className="px-5 py-3.5 bg-zinc-50 border-t border-zinc-100 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => handleResolve(false)}>
                {dialog.cancelLabel || 'Cancelar'}
              </Button>
              <Button
                variant={dialog.variant === 'danger' ? 'danger' : 'primary'}
                size="sm"
                onClick={() => handleResolve(true)}
                autoFocus
              >
                {dialog.confirmLabel || 'Confirmar'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
};
