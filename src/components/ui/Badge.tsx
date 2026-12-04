import React from 'react';

interface BadgeProps {
  children: React.ReactNode;
  bg?: string;
  text?: string;
  border?: string;
  dot?: string;
  className?: string;
}

export const Badge: React.FC<BadgeProps> = ({
  children,
  bg = 'bg-zinc-100',
  text = 'text-zinc-700',
  border = 'border-zinc-200',
  dot,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${bg} ${text} ${border} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dot}`} aria-hidden="true" />}
      {children}
    </span>
  );
};
