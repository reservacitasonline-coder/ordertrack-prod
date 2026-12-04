import React from 'react';

export const Skeleton: React.FC<{ className?: string }> = ({ className = 'h-4 w-full' }) => (
  <div className={`animate-pulse rounded-md bg-zinc-200/70 ${className}`} aria-hidden="true" />
);

export const KpiRowSkeleton: React.FC<{ count?: number }> = ({ count = 4 }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" aria-busy="true" aria-label="Cargando indicadores">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="bg-white border border-zinc-200/80 rounded-xl p-5 flex flex-col gap-3">
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-7 w-16" />
        <Skeleton className="h-3 w-32" />
      </div>
    ))}
  </div>
);

export const TableSkeleton: React.FC<{ rows?: number; cols?: number }> = ({ rows = 6, cols = 5 }) => (
  <div className="bg-white border border-zinc-200/80 rounded-xl overflow-hidden" aria-busy="true" aria-label="Cargando tabla">
    <div className="px-5 py-3.5 bg-zinc-50 border-b border-zinc-200/80 flex gap-4">
      {Array.from({ length: cols }).map((_, i) => (
        <Skeleton key={i} className="h-3 flex-1" />
      ))}
    </div>
    <div className="divide-y divide-zinc-100">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="px-5 py-4 flex items-center gap-4">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={`h-3.5 flex-1 ${c === 0 ? 'max-w-[110px]' : ''}`} />
          ))}
        </div>
      ))}
    </div>
  </div>
);
