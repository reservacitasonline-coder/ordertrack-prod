'use client';

import React, { useState, useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import type { RepuestoDisponible, RepuestoFaltanteLocal } from './types';

interface StepRepuestosProps {
  repuestosDisponibles: RepuestoDisponible[];
  origenRepuestos: 'kit' | 'catalogo' | 'vacio';
  cantidades: Record<string, number>;
  noRepuestosUsed: boolean;
  faltantesLocales: RepuestoFaltanteLocal[];
  enviandoFaltantes: boolean;
  showValidationErrors: boolean;
  onQuantityChange: (materialId: number, delta: number, stockMax: number | null) => void;
  onQuantitySet?: (materialId: number, qty: number, stockMax: number | null) => void;
  onToggleNoRepuestos: (val: boolean) => void;
  onOpenFaltanteModal: () => void;
  onRemoveFaltante: (idx: number) => void;
  onEnviarFaltantes: () => void;
}

export const StepRepuestos: React.FC<StepRepuestosProps> = ({
  repuestosDisponibles,
  origenRepuestos,
  cantidades,
  noRepuestosUsed,
  faltantesLocales,
  enviandoFaltantes,
  showValidationErrors,
  onQuantityChange,
  onQuantitySet,
  onToggleNoRepuestos,
  onOpenFaltanteModal,
  onRemoveFaltante,
  onEnviarFaltantes,
}) => {
  const [busqueda, setBusqueda] = useState('');
  const totalSelected = Object.values(cantidades).reduce((acc, q) => acc + (Number(q) || 0), 0);
  const missingChoice = showValidationErrors && !noRepuestosUsed && totalSelected === 0;

  const repuestosFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return repuestosDisponibles;
    return repuestosDisponibles.filter((r) => r.nombre.toLowerCase().includes(q));
  }, [repuestosDisponibles, busqueda]);

  return (
    <div className="flex flex-col gap-3">
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">Consumo de Repuestos</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {origenRepuestos === 'kit'
                ? 'Mostrando stock real asignado en su kit vehicular.'
                : origenRepuestos === 'catalogo'
                  ? 'Kit vehicular sin stock; mostrando catálogo de la empresa.'
                  : 'No hay materiales cargados en el catálogo de la empresa.'}
            </p>
          </div>
        </div>

        <label
          className={`mt-2 flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer select-none transition-colors ${
            noRepuestosUsed
              ? 'bg-teal-50 border-teal-300 text-teal-900'
              : 'bg-zinc-50 border-zinc-200 text-zinc-700'
          }`}
        >
          <input
            type="checkbox"
            checked={noRepuestosUsed}
            onChange={(e) => onToggleNoRepuestos(e.target.checked)}
            className="w-4 h-4 rounded accent-teal-600"
          />
          <span className="text-xs font-semibold">No utilicé repuestos ni materiales en esta intervención</span>
        </label>

        {missingChoice && (
          <p className="text-xs text-red-600 font-medium">
            Seleccione al menos un repuesto consumido o marque la casilla &ldquo;No utilicé repuestos&rdquo;.
          </p>
        )}
      </div>

      {!noRepuestosUsed && repuestosDisponibles.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-2xl overflow-hidden">
          {repuestosDisponibles.length > 6 && (
            <div className="p-3 border-b border-zinc-100 bg-zinc-50/50">
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar repuesto o material..."
                className="w-full h-10 px-3 text-xs text-zinc-900 bg-white border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          )}
          <div className="divide-y divide-zinc-100">
            {repuestosFiltrados.length === 0 ? (
              <div className="p-4 text-center text-xs text-zinc-500">
                No se encontraron materiales para &ldquo;{busqueda}&rdquo;.
              </div>
            ) : (
              repuestosFiltrados.map((rep) => {
                const qty = cantidades[String(rep.material_id)] || 0;
                const atLimit = rep.stock !== null && qty >= rep.stock;
                return (
                  <div key={rep.material_id} className="p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-zinc-900 truncate">{rep.nombre}</p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">
                        Unidad: {rep.unidad}
                        {rep.stock !== null ? ` · Disponible: ${rep.stock}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={qty <= 0}
                        onClick={() => onQuantityChange(rep.material_id, -1, rep.stock)}
                        aria-label={`Disminuir cantidad de ${rep.nombre}`}
                        className="w-11 h-11 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 disabled:opacity-40 text-zinc-800 text-base font-bold cursor-pointer active:scale-95"
                      >
                        −
                      </button>
                      <input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={rep.stock !== null ? rep.stock : undefined}
                        step="any"
                        aria-label={`Cantidad de ${rep.nombre}`}
                        value={qty === 0 ? '' : qty}
                        placeholder="0"
                        onChange={(e) => {
                          const parsed = parseFloat(e.target.value);
                          const val = Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
                          if (onQuantitySet) {
                            onQuantitySet(rep.material_id, val, rep.stock);
                          } else {
                            onQuantityChange(rep.material_id, val - qty, rep.stock);
                          }
                        }}
                        className="w-14 h-11 text-center text-xs font-bold tabular-nums text-zinc-900 bg-white border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                      <button
                        type="button"
                        disabled={atLimit}
                        onClick={() => onQuantityChange(rep.material_id, 1, rep.stock)}
                        aria-label={`Aumentar cantidad de ${rep.nombre}`}
                        className="w-11 h-11 rounded-xl border border-teal-600 bg-teal-600 hover:bg-teal-700 disabled:opacity-40 text-white text-base font-bold cursor-pointer active:scale-95"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Solicitud de repuesto faltante */}
      <div className="bg-amber-50/60 border border-amber-200 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-semibold text-amber-950">¿Falta algún repuesto para completar?</h3>
            <p className="text-[11px] text-amber-800 mt-0.5">
              Puede solicitar suministro a coordinación; la OT pasará a Esperando Repuesto.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenFaltanteModal}>
            Solicitar repuesto
          </Button>
        </div>

        {faltantesLocales.length > 0 && (
          <div className="flex flex-col gap-2 pt-2 border-t border-amber-200/80">
            {faltantesLocales.map((f, idx) => (
              <div key={idx} className="flex items-center justify-between bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs">
                <span className="font-medium text-zinc-800">
                  {f.nombre} × <strong className="tabular-nums">{f.cantidad}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onRemoveFaltante(idx)}
                  className="text-red-600 text-[11px] font-semibold hover:underline cursor-pointer"
                >
                  Quitar
                </button>
              </div>
            ))}
            <Button
              variant="danger"
              size="sm"
              isLoading={enviandoFaltantes}
              onClick={onEnviarFaltantes}
              className="w-full"
            >
              Enviar solicitud y pausar OT
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
