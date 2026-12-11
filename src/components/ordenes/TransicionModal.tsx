'use client';

import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { useToast } from '../ui/ToastProvider';
import { TRANSICIONES_PERMITIDAS, ESTADO_LABELS, ESTADOS_REQUIEREN_MOTIVO } from '@/lib/constants';
import { apiFetch } from '@/lib/api';
import { EstadoOT, PlantillaTrabajo } from '@/types';

interface TransicionModalProps {
  isOpen: boolean;
  onClose: () => void;
  otId: number;
  estadoActual: EstadoOT;
  estadoInicial?: EstadoOT;
  fechaProgramadaActual?: string | null;
  plantillasActuales?: number[];
  onSuccess: () => void;
}

function toDatetimeLocal(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const TransicionModal: React.FC<TransicionModalProps> = ({
  isOpen,
  onClose,
  otId,
  estadoActual,
  estadoInicial,
  fechaProgramadaActual,
  plantillasActuales,
  onSuccess,
}) => {
  const toast = useToast();
  const [nuevoEstado, setNuevoEstado] = useState<string>('');
  const [fechaProgramada, setFechaProgramada] = useState<string>('');
  const [plantillas, setPlantillas] = useState<PlantillaTrabajo[]>([]);
  const [selectedPlantillaIds, setSelectedPlantillaIds] = useState<number[]>([]);
  const [comentario, setComentario] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setNuevoEstado(estadoInicial || '');
      setFechaProgramada(toDatetimeLocal(fechaProgramadaActual));
      setSelectedPlantillaIds(plantillasActuales ?? []);
      setComentario('');
      setError(null);
      try {
        const res = await apiFetch<PlantillaTrabajo[]>('/plantillas');
        if (active) setPlantillas(Array.isArray(res) ? res : []);
      } catch {
        if (active) setPlantillas([]);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, estadoActual, estadoInicial, fechaProgramadaActual, plantillasActuales, otId]);

  const togglePlantilla = (pid: number) => {
    setSelectedPlantillaIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const transiciones = TRANSICIONES_PERMITIDAS[estadoActual] || [];
  const requiereMotivo = ESTADOS_REQUIEREN_MOTIVO.includes(nuevoEstado as EstadoOT);
  const esProgramar = nuevoEstado === 'PROGRAMADA';

  const handleTransicion = async () => {
    if (!nuevoEstado) {
      setError('Debe seleccionar un nuevo estado.');
      return;
    }
    if (esProgramar && !fechaProgramada) {
      setError('Debe indicar la fecha programada.');
      return;
    }
    if (requiereMotivo && !comentario.trim()) {
      setError(`Debe especificar un motivo para cambiar a ${ESTADO_LABELS[nuevoEstado as EstadoOT]}.`);
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      await apiFetch(`/ordenes/${otId}/transicion`, {
        method: 'POST',
        body: JSON.stringify({
          estado_nuevo: nuevoEstado as EstadoOT,
          comentario: comentario.trim() || undefined,
          fecha_programada: esProgramar && fechaProgramada ? new Date(fechaProgramada).toISOString() : undefined,
          plantilla_ids: esProgramar ? selectedPlantillaIds : undefined,
        }),
      });
      toast.success(`Estado actualizado a ${ESTADO_LABELS[nuevoEstado as EstadoOT]}.`);
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cambiar el estado.');
    } finally {
      setIsLoading(false);
    }
  };

  const selectOptions = transiciones.map((t) => ({
    value: t,
    label: ESTADO_LABELS[t],
  }));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={esProgramar ? 'Programar orden' : 'Cambiar estado de la OT'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancelar
          </Button>
          <Button
            variant={nuevoEstado === 'ANULADA' || nuevoEstado === 'RECHAZADA' ? 'danger' : 'primary'}
            onClick={handleTransicion}
            isLoading={isLoading}
            disabled={transiciones.length === 0 || !nuevoEstado || (esProgramar && !fechaProgramada)}
          >
            {esProgramar ? 'Confirmar programación' : 'Confirmar cambio'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-[#6B7472]">
          Estado actual: <span className="font-semibold text-[#121A19]">{ESTADO_LABELS[estadoActual]}</span>
        </p>

        {error && (
          <div role="alert" className="p-3 bg-[#B3412F]/10 border border-[#B3412F]/25 rounded-[11px] text-[13px] text-[#B3412F] font-medium">
            {error}
          </div>
        )}

        {transiciones.length === 0 ? (
          <div className="p-3 bg-[#FFF5DC] border border-[#F2DCA6] rounded-[11px] text-[13px] text-[#B26B12]">
            No hay transiciones disponibles desde {ESTADO_LABELS[estadoActual]}.
          </div>
        ) : (
          <>
            <Select
              label="Nuevo estado"
              placeholder="Seleccione el próximo estado..."
              options={selectOptions}
              value={nuevoEstado}
              onChange={(e) => {
                setNuevoEstado(e.target.value);
                setError(null);
              }}
            />

            {esProgramar && (
              <>
                <Input
                  label="Fecha programada *"
                  type="datetime-local"
                  value={fechaProgramada}
                  onChange={(e) => {
                    setFechaProgramada(e.target.value);
                    setError(null);
                  }}
                  required
                />

                {plantillas.length > 0 && (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-[12px] font-medium text-[#6B7472]">
                      Trabajos programados (plantillas)
                    </label>
                    <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto p-2 bg-[#FAF9F6] border border-[#E9E6E0] rounded-[9px]">
                      {plantillas.map((p) => {
                        const checked = selectedPlantillaIds.includes(p.id);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[7px] text-[13px] cursor-pointer transition-colors ${
                              checked
                                ? 'bg-[#E0EFEC] text-[#0B4F4C] font-medium'
                                : 'bg-white text-[#121A19] hover:bg-[#F1EFEA]'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => togglePlantilla(p.id)}
                                className="accent-[#0D6A66] shrink-0"
                              />
                              <span className="truncate">{p.titulo}</span>
                            </span>
                            <span className="text-[11.5px] text-[#6B7472] tabular-nums shrink-0">
                              {p.items?.length ?? 0} ítems · {p.tiempo_estimado_minutos}m
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </>
            )}

            <div className="flex flex-col gap-1.5">
              <label className="text-[12px] font-medium text-[#6B7472]">
                {requiereMotivo ? 'Motivo obligatorio *' : 'Comentario de auditoría (opcional)'}
              </label>
              <textarea
                rows={3}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                placeholder={
                  requiereMotivo
                    ? 'Indique el motivo del cambio...'
                    : 'Contexto breve para el registro de auditoría...'
                }
                className="w-full px-3 py-2 text-[14px] text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66] focus:border-transparent resize-none"
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
