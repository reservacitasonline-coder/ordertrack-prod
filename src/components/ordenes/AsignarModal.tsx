'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { useToast } from '../ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import type { OrdenTrabajo } from '@/types';

interface AsignarModalProps {
  isOpen: boolean;
  onClose: () => void;
  otId: number;
  empresaId: number;
  ordenes?: OrdenTrabajo[];
  onSuccess: () => void;
}

export const AsignarModal: React.FC<AsignarModalProps> = ({
  isOpen,
  onClose,
  otId,
  empresaId,
  ordenes: ordenesProp,
  onSuccess,
}) => {
  const toast = useToast();
  const [tecnicos, setTecnicos] = useState<{ id: number; nombre: string; email: string }[]>([]);
  const [ordenesLocal, setOrdenesLocal] = useState<OrdenTrabajo[]>([]);
  const [tecnicoId, setTecnicoId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setTecnicoId('');
      setError(null);
      setIsLoading(true);
      try {
        const [resTecs, resOts] = await Promise.all([
          apiFetch<{ id: number; nombre: string; email: string }[]>(
            `/usuarios/tecnicos?empresa_id=${empresaId}`
          ),
          ordenesProp ? Promise.resolve(null) : apiFetch<OrdenTrabajo[]>('/ordenes?page_size=100').catch(() => []),
        ]);
        if (active) {
          setTecnicos(resTecs || []);
          if (resOts) setOrdenesLocal(Array.isArray(resOts) ? resOts : []);
        }
      } catch {
        if (active) setError('No se pudieron cargar los técnicos disponibles.');
      } finally {
        if (active) setIsLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, empresaId, ordenesProp]);

  const handleAsignar = async () => {
    if (!tecnicoId) {
      setError('Debe seleccionar un técnico.');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      await apiFetch(`/ordenes/${otId}/asignar`, {
        method: 'POST',
        body: JSON.stringify({ tecnico_asignado_id: Number(tecnicoId) }),
      });
      toast.success('Técnico asignado correctamente.');
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al asignar el técnico.');
    } finally {
      setIsLoading(false);
    }
  };

  const selectOptions = useMemo(() => {
    const ots = ordenesProp ?? ordenesLocal;
    const todayIso = new Date().toISOString().substring(0, 10);
    const CLOSED = new Set(['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA']);

    const stats = new Map<number, { hoy: number; activas: number; enCampo: boolean }>();
    for (const ot of ots) {
      const tid = ot.tecnico_asignado?.id;
      if (!tid || CLOSED.has(ot.estado)) continue;
      const curr = stats.get(tid) ?? { hoy: 0, activas: 0, enCampo: false };
      curr.activas += 1;
      if (ot.fecha_programada && ot.fecha_programada.startsWith(todayIso)) curr.hoy += 1;
      if (ot.estado === 'EN_EJECUCION') curr.enCampo = true;
      stats.set(tid, curr);
    }

    return [...tecnicos]
      .sort((a, b) => {
        const sA = stats.get(a.id)?.activas ?? 0;
        const sB = stats.get(b.id)?.activas ?? 0;
        if (sA !== sB) return sA - sB;
        return a.nombre.localeCompare(b.nombre, 'es');
      })
      .map((t) => {
        const s = stats.get(t.id) ?? { hoy: 0, activas: 0, enCampo: false };
        return {
          value: t.id,
          label: `${t.nombre} — ${s.activas} activas (${s.enCampo ? 'En campo' : 'Disponible'})`,
        };
      });
  }, [tecnicos, ordenesProp, ordenesLocal]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Asignar técnico"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={isLoading}>
            Cancelar
          </Button>
          <Button onClick={handleAsignar} isLoading={isLoading} disabled={tecnicos.length === 0}>
            Confirmar asignación
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-[#6B7472] leading-relaxed">
          Seleccione un técnico activo para asignarle esta orden de trabajo.
        </p>

        {error && (
          <div role="alert" className="p-3 bg-[#FFF5DC] border border-[#F2DCA6] rounded-[11px] text-[13px] text-[#B3412F] font-medium">
            {error}
          </div>
        )}

        {tecnicos.length === 0 && !isLoading ? (
          <div className="p-3 bg-[#FFF5DC] border border-[#F2DCA6] rounded-[11px] text-[13px] text-[#B26B12]">
            No hay técnicos activos registrados. Cree uno desde Usuarios.
          </div>
        ) : (
          <Select
            label="Técnico disponible"
            placeholder="Seleccione un técnico..."
            options={selectOptions}
            value={tecnicoId}
            onChange={(e) => setTecnicoId(e.target.value)}
          />
        )}
      </div>
    </Modal>
  );
};
