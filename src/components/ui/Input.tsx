import React, { useId, forwardRef } from 'react';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(({ label, error, className = '', id, ...props }, ref) => {
  const generatedId = useId();
  const inputId = id || generatedId;

  return (
    <div className="w-full flex flex-col gap-1.5">
      {label && (
        <label htmlFor={inputId} className="text-[12px] font-medium text-[#6B7472]">
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={inputId}
        className={`w-full px-3 py-2 text-[14px] text-[#121A19] bg-white border ${
          error ? 'border-[#B3412F] focus:ring-[#B3412F]' : 'border-[#E9E6E0] focus:ring-[#0D6A66]'
        } rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-offset-0 focus:border-transparent transition-all duration-150 ${className}`}
        {...props}
      />
      {error && <span className="text-xs text-[#B3412F] font-medium">{error}</span>}
    </div>
  );
});

Input.displayName = 'Input';
