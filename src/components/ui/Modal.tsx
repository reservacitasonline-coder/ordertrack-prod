'use client';

import React, { useEffect, useId, useState, useCallback } from 'react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  isDirty?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  isDirty,
  size = 'md',
}) => {
  const titleId = useId();
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const handleCloseAttempt = useCallback(() => {
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    onClose();
  }, [isDirty, confirmDiscard, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (confirmDiscard) {
          setConfirmDiscard(false);
        } else {
          handleCloseAttempt();
        }
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, confirmDiscard, handleCloseAttempt]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        className="fixed inset-0 bg-[#121A19]/35 backdrop-blur-[2px] animate-fade-soft"
        onClick={handleCloseAttempt}
      />

      <div
        className={`relative bg-white border border-[#E9E6E0] rounded-[14px] shadow-doc z-10 w-full ${SIZE_CLASSES[size]} overflow-hidden flex flex-col max-h-[90vh] animate-pop`}
      >
        <div className="px-5 py-4 border-b border-[#E9E6E0] flex items-center justify-between gap-3 shrink-0">
          <h3 id={titleId} className="text-[15px] font-semibold text-[#121A19] truncate">
            {title}
          </h3>
          <button
            type="button"
            onClick={handleCloseAttempt}
            aria-label="Cerrar diálogo"
            className="text-[#9AA19F] hover:text-[#121A19] rounded-[9px] p-1.5 hover:bg-[#FAF9F6] transition-colors duration-150 cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {confirmDiscard && (
          <div className="px-5 py-3 bg-[#FFF5DC] border-b border-[#F2DCA6] flex items-center justify-between gap-3 shrink-0">
            <span className="text-xs font-medium text-[#B26B12]">
              Hay cambios sin guardar. ¿Descartar y cerrar?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="px-2.5 py-1 text-xs font-medium text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] hover:bg-[#FAF9F6] cursor-pointer"
              >
                Seguir editando
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  onClose();
                }}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-[#B3412F] rounded-[9px] hover:bg-[#993525] cursor-pointer"
              >
                Descartar
              </button>
            </div>
          </div>
        )}

        <div className="px-5 py-5 overflow-y-auto flex-1 text-[14px] text-[#121A19]">
          {children}
        </div>

        {footer && (
          <div className="px-5 py-3.5 bg-[#FAF9F6] border-t border-[#E9E6E0] flex justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
