import React from 'react';

interface ErrorMessageProps {
  message: string;
  title?: string;
  retry?: () => void;
}

export const ErrorMessage: React.FC<ErrorMessageProps> = ({
  message,
  title = 'Ha ocurrido un error',
  retry,
}) => {
  return (
    <div
      role="alert"
      className="bg-[#FFF5DC] border border-[#F2DCA6] rounded-[14px] p-4 flex gap-3 max-w-xl mx-auto"
    >
      <span className="w-2.5 h-2.5 rounded-full bg-[#B3412F] shrink-0 mt-1.5" aria-hidden="true" />
      <div className="flex-1 flex flex-col gap-1">
        <h4 className="text-[14px] font-semibold text-[#121A19]">{title}</h4>
        <p className="text-[13px] text-[#6B7472] leading-relaxed">{message}</p>
        {retry && (
          <button
            type="button"
            onClick={retry}
            className="text-[13px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] underline underline-offset-2 self-start mt-1.5 transition-colors cursor-pointer"
          >
            Intentar de nuevo
          </button>
        )}
      </div>
    </div>
  );
};
