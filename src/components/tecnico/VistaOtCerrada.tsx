'use client';

import React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { urlDeArchivo } from '@/lib/files';
import { ESTADO_COLORS, ESTADO_LABELS } from '@/lib/constants';
import type { OTNota } from '@/types';
import type { FieldOT, SafetyItemField, ChecklistItemField, RepuestoDisponible } from './types';

interface VistaOtCerradaProps {
  ot: FieldOT;
  horasLimite: number;
  isEditable: boolean;
  tiempoRestanteTexto: string;
  reabriendo: boolean;
  safetyItems: SafetyItemField[];
  seguridadRespuestas: Record<number, 'si' | 'no' | 'na'>;
  checklistItems: ChecklistItemField[];
  checklistRespuestas: Record<number, 'correcto' | 'pendiente'>;
  checklistNotas: Record<number, string>;
  repuestosDisponibles: RepuestoDisponible[];
  repuestosCantidades: Record<string, number>;
  notas: OTNota[];
  onReabrirParaEditar: () => void;
  onOpenNotas: () => void;
}

export const VistaOtCerrada: React.FC<VistaOtCerradaProps> = ({
  ot,
  horasLimite,
  isEditable,
  tiempoRestanteTexto,
  reabriendo,
  safetyItems,
  seguridadRespuestas,
  checklistItems,
  checklistRespuestas,
  checklistNotas,
  repuestosDisponibles,
  repuestosCantidades,
  notas,
  onReabrirParaEditar,
  onOpenNotas,
}) => {
  const st = ESTADO_COLORS[ot.estado as keyof typeof ESTADO_COLORS] || ESTADO_COLORS.COMPLETADA;
  const repuestosUsados = Object.entries(repuestosCantidades)
    .filter(([, qty]) => Number(qty) > 0)
    .map(([matId, qty]) => {
      const found = repuestosDisponibles.find((r) => String(r.material_id) === matId);
      return {
        id: matId,
        nombre: found?.nombre || `Material #${matId}`,
        unidad: found?.unidad || 'unid',
        qty: Number(qty),
      };
    });

  return (
    <div className="w-full max-w-lg mx-auto flex flex-col gap-4 pb-10">
      {/* Header */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <Link href="/tecnico" className="text-xs font-semibold text-zinc-500 hover:text-zinc-900">
            ← Volver a Mis Órdenes
          </Link>
          <Badge bg={st.bg} text={st.text} border={st.border} dot={st.dot}>
            {ESTADO_LABELS[ot.estado as keyof typeof ESTADO_LABELS] || ot.estado}
          </Badge>
        </div>

        <div>
          <span className="font-mono text-xs font-semibold text-zinc-500">{ot.codigo_interno}</span>
          <h1 className="text-base font-bold text-zinc-950 mt-0.5">{ot.equipo}</h1>
          <p className="text-xs text-zinc-600 mt-0.5">{ot.cliente?.nombre || ot.ubicacion}</p>
        </div>

        {/* Post-close edit window banner */}
        {isEditable ? (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex flex-col gap-2.5">
            <div className="text-xs text-emerald-900">
              <p className="font-semibold">Ventana de edición post-cierre activa ({tiempoRestanteTexto})</p>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                Su empresa permite corregir evidencias o datos dentro de las {horasLimite}h posteriores al cierre.
              </p>
            </div>
            <Button size="sm" isLoading={reabriendo} onClick={onReabrirParaEditar} className="w-full">
              Reabrir y Editar Orden
            </Button>
          </div>
        ) : (
          <div className="p-3 bg-zinc-100 border border-zinc-200 rounded-xl text-xs text-zinc-600">
            Orden en modo de solo lectura. El plazo de edición post-cierre ({horasLimite}h) ha concluido.
          </div>
        )}
      </div>

      {/* Acta de Conformidad */}
      {ot.firma_cliente && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">Acta de Conformidad</h2>
          <div className="text-xs text-zinc-700 space-y-1">
            {ot.firma_nombre_cliente && (
              <p><strong>Receptor:</strong> {ot.firma_nombre_cliente}</p>
            )}
            {ot.firma_documento_cliente && (
              <p><strong>Documento:</strong> {ot.firma_documento_cliente}</p>
            )}
            {ot.fecha_cierre && (
              <p className="tabular-nums"><strong>Cierre:</strong> {new Date(ot.fecha_cierre).toLocaleString('es-PE')}</p>
            )}
          </div>
          <div className="border border-zinc-200 rounded-xl p-2 bg-zinc-50 flex justify-center">
            <img src={urlDeArchivo(ot.firma_cliente)} alt="Firma registrada" className="max-h-24 object-contain" />
          </div>
        </div>
      )}

      {/* Safety summary */}
      {safetyItems.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-2">
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
            Protocolo de Seguridad ({safetyItems.length})
          </h2>
          <div className="divide-y divide-zinc-100 text-xs">
            {safetyItems.map((item) => {
              const r = seguridadRespuestas[item.id];
              return (
                <div key={item.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-zinc-700">{item.pregunta}</span>
                  <span className="font-semibold uppercase text-[10px] text-zinc-600 shrink-0">
                    {r === 'si' ? 'Cumple' : r === 'no' ? 'No cumple' : r === 'na' ? 'N/A' : '—'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Checklist summary */}
      {checklistItems.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-2">
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
            Checklist Técnico ({checklistItems.length})
          </h2>
          <div className="divide-y divide-zinc-100 text-xs">
            {checklistItems.map((item) => {
              const r = checklistRespuestas[item.id];
              return (
                <div key={item.id} className="py-2 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-zinc-800 font-medium">{item.pregunta}</span>
                    <span
                      className={`text-[10px] font-semibold uppercase shrink-0 ${
                        r === 'correcto' ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {r === 'correcto' ? 'OK' : r === 'pendiente' ? 'Observado' : '—'}
                    </span>
                  </div>
                  {checklistNotas[item.id] && (
                    <p className="text-[11px] text-zinc-500">{checklistNotas[item.id]}</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Spares summary */}
      {repuestosUsados.length > 0 && (
        <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-2">
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
            Repuestos Registrados ({repuestosUsados.length})
          </h2>
          <div className="divide-y divide-zinc-100 text-xs">
            {repuestosUsados.map((r) => (
              <div key={r.id} className="py-2 flex items-center justify-between">
                <span className="text-zinc-800">{r.nombre}</span>
                <span className="font-semibold tabular-nums text-zinc-700">
                  {r.qty} {r.unidad}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bitácora / Notas (fixed: modal ALWAYS renders in parent!) */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
            Bitácora de Campo ({notas.length})
          </h2>
          <Button variant="secondary" size="sm" onClick={onOpenNotas}>
            Agregar Nota
          </Button>
        </div>
        {notas.length === 0 ? (
          <p className="text-xs text-zinc-400">Sin notas registradas.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {notas.map((n) => (
              <div key={n.id} className="p-2.5 rounded-xl bg-zinc-50 border border-zinc-100 text-xs">
                <div className="flex justify-between text-[10px] text-zinc-500 mb-1">
                  <span className="font-semibold">{n.usuario?.nombre || 'Técnico'}</span>
                  <span className="tabular-nums">{new Date(n.created_at).toLocaleString('es-PE')}</span>
                </div>
                <p className="text-zinc-800 whitespace-pre-wrap">{n.contenido}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
