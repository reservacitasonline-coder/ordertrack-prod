'use client';

import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { useToast } from '../ui/ToastProvider';
import { TRANSICIONES_PERMITIDAS, ESTADO_LABELS, ESTADOS_REQUIEREN_MOTIVO } from '@/lib/constants';
import { apiFetch } from '@/lib/api';
import { EstadoOT } from '@/types';

interface TransicionModalProps {
  isOpen: boolean;
  onClose: () => void;
  otId: number;
  estadoActual: EstadoOT;
  estadoInicial?: EstadoOT;
  onSuccess: () => void;
}

export const TransicionModal: React.FC<TransicionModalProps> = ({
  isOpen,
  onClose,
  otId,
  estadoActual,
  estadoInicial,
  onSuccess,
}) => {
  const toast = useToast();
  const [nuevoEstado, setNuevoEstado] = useState<string>('');
  const [comentario, setComentario] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    Promise.resolve().then(() => {
      setNuevoEstado(estadoInicial || '');
      setComentario('');
      setError(null);
    });
  }, [isOpen, estadoActual, estadoInicial, otId]);

  const transiciones = TRANSICIONES_PERMITIDAS[estadoActual] || [];
  const requiereMotivo = ESTADOS_REQUIEREN_MOTIVO.includes(nuevoEstado as EstadoOT);

  const handleTransicion = async () => {
    if (!nuevoEstado) {
      setError('Debe seleccionar un nuevo estado.');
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
      title="Cambiar estado de la OT"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancelar
          </Button>
          <Button
            variant={nuevoEstado === 'ANULADA' || nuevoEstado === 'RECHAZADA' ? 'danger' : 'primary'}
            onClick={handleTransicion}
            isLoading={isLoading}
            disabled={transiciones.length === 0 || !nuevoEstado}
          >
            Confirmar cambio
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-[#6B7472]">
          Estado actual: <span className="font-semibold text-[#121A19]">{ESTADO_LABELS[estadoActual]}</span>
        </p>

        {error && (
          <div role="alert" className="p-3 bg-[#FFF5DC] border border-[#F2DCA6] rounded-[11px] text-[13px] text-[#B3412F] font-medium">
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
