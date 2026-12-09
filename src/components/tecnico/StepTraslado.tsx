'use client';

import React from 'react';
import { Button } from '@/components/ui/Button';
import type { FieldOT } from './types';

interface StepTrasladoProps {
  ot: FieldOT;
  aceptada: boolean;
  llegadaConfirmada: boolean;
  aceptadaInfo: { fecha: string; hora: string; gps: string } | null;
  submitting: boolean;
  onIniciarTraslado: () => void;
  onConfirmarLlegada: () => void;
}

export const StepTraslado: React.FC<StepTrasladoProps> = ({
  ot,
  aceptada,
  llegadaConfirmada,
  aceptadaInfo,
  submitting,
  onIniciarTraslado,
  onConfirmarLlegada,
}) => {
  return (
    <div className="flex flex-col gap-4">
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
        <div>
          <span className="text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
            Orden asignada
          </span>
          <h2 className="text-base font-semibold text-zinc-950 mt-0.5 leading-snug">
            {ot.equipo}
          </h2>
          {ot.tipo_mantenimiento && (
            <p className="text-xs text-teal-700 font-medium mt-1">{ot.tipo_mantenimiento}</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-zinc-100 text-xs">
          <div>
            <span className="text-[10px] font-semibold text-zinc-400 uppercase block">Cliente</span>
            <span className="font-semibold text-zinc-800">{ot.cliente?.nombre || '—'}</span>
          </div>
          <div>
            <span className="text-[11px] font-semibold text-zinc-400 uppercase block">Ubicación</span>
            <span className="text-zinc-700 block">{ot.ubicacion}</span>
            {ot.ubicacion && ot.ubicacion !== 'Sin dirección registrada' && ot.ubicacion !== '—' && (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ot.ubicacion)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 mt-1 text-xs font-semibold text-teal-700 hover:underline"
              >
                Abrir en mapa
              </a>
            )}
          </div>
          {ot.cliente?.telefono && (
            <div>
              <span className="text-[10px] font-semibold text-zinc-400 uppercase block">Contacto</span>
              <a href={`tel:${ot.cliente.telefono}`} className="font-semibold text-teal-700 hover:underline">
                {ot.cliente.telefono}
              </a>
            </div>
          )}
          {ot.fecha_programada && (
            <div>
              <span className="text-[10px] font-semibold text-zinc-400 uppercase block">Programación</span>
              <span className="text-zinc-700 tabular-nums">
                {new Date(ot.fecha_programada).toLocaleString('es-PE', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Action Card: Salida & Llegada */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
        <h3 className="text-xs font-semibold text-zinc-900 uppercase tracking-wider">
          Registro de Traslado y Llegada
        </h3>

        {!aceptada ? (
          <>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Pulse el botón al iniciar su desplazamiento hacia el sitio del cliente. Se registrará la hora y ubicación GPS del dispositivo (si está disponible).
            </p>
            <Button
              size="lg"
              isLoading={submitting}
              onClick={onIniciarTraslado}
              className="w-full h-12 text-sm font-semibold"
            >
              Aceptar e Iniciar Traslado
            </Button>
          </>
        ) : !llegadaConfirmada ? (
          <>
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex flex-col gap-1">
              <span className="font-semibold">Traslado iniciado</span>
              {aceptadaInfo && (
                <span className="text-[11px] text-emerald-800 tabular-nums">
                  {aceptadaInfo.fecha} · {aceptadaInfo.hora} · {aceptadaInfo.gps}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-600 leading-relaxed">
              Al llegar al sitio del cliente, confirme su llegada para habilitar el protocolo de seguridad y el checklist técnico.
            </p>
            <Button
              size="lg"
              isLoading={submitting}
              onClick={onConfirmarLlegada}
              className="w-full h-12 text-sm font-semibold"
            >
              Confirmar Llegada al Sitio
            </Button>
          </>
        ) : (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-900 flex flex-col gap-1">
            <span className="font-semibold">Llegada confirmada en sitio</span>
            {ot.fecha_llegada && (
              <span className="text-[11px] text-emerald-800 tabular-nums">
                Registrada: {new Date(ot.fecha_llegada).toLocaleString('es-PE')}
              </span>
            )}
            <span className="text-[11px] text-emerald-700 mt-1">
              Puede continuar al Paso 2 (Protocolo de Seguridad).
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
