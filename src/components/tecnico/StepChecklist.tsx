'use client';

import React from 'react';
import { urlDeArchivo } from '@/lib/files';
import type { ChecklistItemField } from './types';

interface StepChecklistProps {
  items: ChecklistItemField[];
  respuestas: Record<number, 'correcto' | 'pendiente'>;
  notas: Record<number, string>;
  fotosAntes: Record<number, string>;
  fotosDespues: Record<number, string>;
  uploadingKey: string | null;
  cargaFallida: string;
  showValidationErrors: boolean;
  onRetryLoad: () => void;
  onMarkAllCorrect: () => void;
  onRespuesta: (itemId: number, val: 'correcto' | 'pendiente') => void;
  onNota: (itemId: number, text: string) => void;
  onUploadPhoto: (itemId: number, slot: 'antes' | 'despues', file: File) => void;
}

export const StepChecklist: React.FC<StepChecklistProps> = ({
  items,
  respuestas,
  notas,
  fotosAntes,
  fotosDespues,
  uploadingKey,
  cargaFallida,
  showValidationErrors,
  onRetryLoad,
  onMarkAllCorrect,
  onRespuesta,
  onNota,
  onUploadPhoto,
}) => {
  if (cargaFallida) {
    return (
      <div role="alert" className="bg-red-50 border border-red-200 rounded-2xl p-4 flex flex-col gap-2 text-xs text-red-800">
        <p className="font-semibold">No se pudo cargar el checklist técnico</p>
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
        Esta orden no tiene una plantilla técnica vinculada. Puede registrar detalles en Bitácora y continuar al paso de Repuestos.
      </div>
    );
  }

  const completed = items.filter((i) => Boolean(respuestas[i.id])).length;
  const pct = Math.round((completed / items.length) * 100);

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">Inspección Técnica</h2>
            <p className="text-xs text-zinc-500 mt-0.5 tabular-nums">
              {completed} de {items.length} ítems evaluados ({pct}%)
            </p>
          </div>
          <button
            type="button"
            onClick={onMarkAllCorrect}
            className="px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-semibold cursor-pointer shrink-0"
          >
            Marcar todos OK
          </button>
        </div>
        <div className="w-full h-1.5 bg-zinc-100 rounded-full overflow-hidden">
          <div className="h-full bg-teal-600 transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
      </div>

      {items.map((item, idx) => {
        const val = respuestas[item.id];
        const nota = notas[item.id] || '';
        const fAntes = fotosAntes[item.id];
        const fDespues = fotosDespues[item.id];
        const missing = showValidationErrors && item.requerido && !val;

        return (
          <div
            key={item.id}
            className={`bg-white border rounded-2xl p-4 flex flex-col gap-3 ${
              missing ? 'border-red-300 bg-red-50/20' : 'border-zinc-200'
            }`}
          >
            <div>
              {item.plantilla_titulo && (
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400 block mb-0.5">
                  {item.plantilla_titulo}
                </span>
              )}
              <p className="text-xs font-semibold text-zinc-900 leading-relaxed">
                {idx + 1}. {item.pregunta}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onRespuesta(item.id, 'correcto')}
                className={`h-11 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  val === 'correcto'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                }`}
              >
                Conforme / OK
              </button>
              <button
                type="button"
                onClick={() => onRespuesta(item.id, 'pendiente')}
                className={`h-11 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                  val === 'pendiente'
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100'
                }`}
              >
                Observado / Pendiente
              </button>
            </div>

            {/* Nota técnica del ítem */}
            <input
              type="text"
              value={nota}
              onChange={(e) => onNota(item.id, e.target.value)}
              placeholder="Nota técnica o medición (opcional)..."
              className="w-full px-3 py-2 text-xs text-zinc-800 bg-zinc-50/70 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
            />

            {/* Fotos Antes / Después */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              {(['antes', 'despues'] as const).map((slot) => {
                const fotoUrl = slot === 'antes' ? fAntes : fDespues;
                const upKey = `chk-${item.id}-${slot}`;
                const isUp = uploadingKey === upKey;
                return (
                  <label
                    key={slot}
                    className="flex flex-col items-center justify-center gap-1 p-2.5 rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 hover:border-teal-500 cursor-pointer text-center min-h-[72px]"
                  >
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      disabled={isUp}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) onUploadPhoto(item.id, slot, file);
                        e.target.value = '';
                      }}
                    />
                    {fotoUrl ? (
                      <>
                        <img
                          src={urlDeArchivo(fotoUrl)}
                          alt={`Foto ${slot}`}
                          className="h-14 w-full object-cover rounded-lg border border-zinc-200"
                        />
                        <span className="text-[10px] font-semibold text-teal-700">
                          {isUp ? 'Subiendo...' : `Cambiar (${slot === 'antes' ? 'Antes' : 'Después'})`}
                        </span>
                      </>
                    ) : (
                      <span className="text-[11px] font-medium text-zinc-600">
                        {isUp ? 'Subiendo foto...' : `Foto ${slot === 'antes' ? 'Antes' : 'Después'}`}
                      </span>
                    )}
                  </label>
                );
              })}
            </div>

            {missing && (
              <p className="text-[11px] text-red-600 font-medium">Evalúe este punto para continuar.</p>
            )}
          </div>
        );
      })}
    </div>
  );
};
