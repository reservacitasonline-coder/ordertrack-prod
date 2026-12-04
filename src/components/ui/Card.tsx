import React from 'react';

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({ children, className = '', ...props }) => {
  return (
    <div
      className={`bg-white border border-zinc-200/80 rounded-xl p-5 shadow-2xs transition-colors duration-150 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};
