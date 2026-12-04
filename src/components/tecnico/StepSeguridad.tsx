'use client';

import React from 'react';
import type { SafetyItemField } from './types';

interface StepSeguridadProps {
  items: SafetyItemField[];
  respuestas: Record<number, 'si' | 'no' | 'na'>;
  justificaciones: Record<number, string>;
  cargaFallida: string;
  showValidationErrors: boolean;
  onRetryLoad: () => void;
  onRespuesta: (itemId: number, val: 'si' | 'no' | 'na') => void;
  onJustificacion: (itemId: number, text: string) => void;
}

export const StepSeguridad: React.FC<StepSeguridadProps> = ({
  items,
  respuestas,
  justificaciones,
  cargaFallida,
  showValidationErrors,
  onRetryLoad,
  onRespuesta,
  onJustificacion,
}) => {
  if (cargaFallida) {
    return (
      <div role="alert" className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col gap-2 text-xs text-red-800">
        <p className="font-semibold">No se pudo cargar el protocolo de seguridad</p>
        <p>{cargaFallida}</p>
        <button
          type="button"
          onClick={onRetryLoad}
          className="self-start px-3 py-1.5 bg-red-600 text-white rounded-lg font-semibold cursor-pointer"
        >
          Reintentar carga
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="bg-white border border-zinc-200 rounded-2xl p-6 text-center text-xs text-zinc-500">
        Esta orden no tiene ítems de seguridad configurados. Puede continuar al checklist técnico.
      </div>
    );
  }

  const respondidos = items.filter((i) => Boolean(respuestas[i.id])).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-zinc-950">Protocolo de Seguridad</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            Verifique cada condición de seguridad antes de intervenir el equipo.
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-zinc-100 text-zinc-700 tabular-nums shrink-0">
          {respondidos}/{items.length}
        </span>
      </div>

      {items.map((item, idx) => {
        const val = respuestas[item.id];
        const justif = justificaciones[item.id] || '';
        const missingResp = showValidationErrors && item.requerido && !val;
        const missingJustif = showValidationErrors && val === 'no' && !justif.trim();

        return (
          <div
            key={item.id}
            className={`bg-white border rounded-2xl p-4 flex flex-col gap-3 transition-colors ${
              missingResp || missingJustif ? 'border-red-300 bg-red-50/20' : 'border-zinc-200'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                {item.plantilla_titulo && (
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block mb-0.5">
                    {item.plantilla_titulo}
                  </span>
                )}
                <p className="text-xs font-semibold text-zinc-900 leading-relaxed">
                  {idx + 1}. {item.pregunta}
                </p>
              </div>
              {item.es_critico && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 shrink-0">
                  Crítico
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { k: 'si', label: 'Cumple', active: 'bg-emerald-600 text-white border-emerald-600' },
                  { k: 'no', label: 'No cumple', active: 'bg-red-600 text-white border-red-600' },
                  { k: 'na', label: 'No aplica', active: 'bg-zinc-800 text-white border-zinc-800' },
                ] as const
              ).map((btn) => {
                const selected = val === btn.k;
                return (
                  <button
                    key={btn.k}
                    type="button"
                    onClick={() => onRespuesta(item.id, btn.k)}
                    className={`h-11 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                      selected
                        ? btn.active
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                    }`}
                  >
                    {btn.label}
                  </button>
                );
              })}
            </div>

            {val === 'no' && (
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-semibold text-red-700">
                  Justificación obligatoria por incumplimiento *
                </label>
                <textarea
                  rows={2}
                  value={justif}
                  onChange={(e) => onJustificacion(item.id, e.target.value)}
                  placeholder="Explique la condición detectada y medida de mitigación..."
                  className="w-full px-3 py-2 text-xs text-zinc-800 bg-white border border-red-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-red-400"
                />
              </div>
            )}

            {missingResp && (
              <p className="text-[11px] text-red-600 font-medium">Seleccione una opción para continuar.</p>
            )}
            {missingJustif && (
              <p className="text-[11px] text-red-600 font-medium">Ingrese la justificación obligatoria.</p>
            )}
          </div>
        );
      })}
    </div>
  );
};
