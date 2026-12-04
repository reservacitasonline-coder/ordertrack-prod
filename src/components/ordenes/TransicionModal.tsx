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
  onSuccess: () => void;
}

export const TransicionModal: React.FC<TransicionModalProps> = ({
  isOpen,
  onClose,
  otId,
  estadoActual,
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
      setNuevoEstado('');
      setComentario('');
      setError(null);
    });
  }, [isOpen, estadoActual, otId]);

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
      setError(err instanceof Error ? err.message : 'Error al transicionar el estado.');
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
        <p className="text-xs text-zinc-500 leading-relaxed">
          Estado actual:{' '}
          <span className="font-semibold text-zinc-900">{ESTADO_LABELS[estadoActual]}</span>.
        </p>

        {error && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {transiciones.length === 0 ? (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 font-medium leading-relaxed">
            No se permiten transiciones desde este estado final ({ESTADO_LABELS[estadoActual]}).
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
              <label className="text-xs font-semibold text-zinc-600">
                {requiereMotivo ? 'Motivo obligatorio *' : 'Comentario de auditoría (opcional)'}
              </label>
              <textarea
                rows={3}
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                placeholder={
                  requiereMotivo
                    ? 'Explique el motivo de la pausa, rechazo o anulación...'
                    : 'Describa brevemente el contexto del cambio...'
                }
                className="w-full px-3 py-2 text-sm text-zinc-800 bg-white border border-zinc-200 rounded-lg placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent"
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};
