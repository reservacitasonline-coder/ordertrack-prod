'use client';

import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { useToast } from '../ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import { OrdenTrabajo, Cliente, PrioridadOT } from '@/types';

interface EditarOtModalProps {
  isOpen: boolean;
  onClose: () => void;
  ot: OrdenTrabajo;
  onSuccess: () => void;
}

export const EditarOtModal: React.FC<EditarOtModalProps> = ({
  isOpen,
  onClose,
  ot,
  onSuccess,
}) => {
  const toast = useToast();
  const [titulo, setTitulo] = useState(ot.titulo || '');
  const [descripcion, setDescripcion] = useState(ot.descripcion || '');
  const [clienteId, setClienteId] = useState<string>(ot.cliente?.id ? String(ot.cliente.id) : '');
  const [prioridad, setPrioridad] = useState<PrioridadOT>(ot.prioridad || 'media');
  const [codigoExterno, setCodigoExterno] = useState(ot.codigo_externo || '');
  const [fechaProgramada, setFechaProgramada] = useState<string>(
    ot.fecha_programada ? ot.fecha_programada.substring(0, 16) : ''
  );

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setTitulo(ot.titulo || '');
      setDescripcion(ot.descripcion || '');
      setClienteId(ot.cliente?.id ? String(ot.cliente.id) : '');
      setPrioridad(ot.prioridad || 'media');
      setCodigoExterno(ot.codigo_externo || '');
      setFechaProgramada(ot.fecha_programada ? ot.fecha_programada.substring(0, 16) : '');
      setError(null);
      setLoading(true);
      try {
        const cls = await apiFetch<Cliente[]>('/clientes').catch(() => []);
        if (active) setClientes(Array.isArray(cls) ? cls : []);
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, ot]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!titulo.trim()) {
      setError('El título de la orden es obligatorio.');
      return;
    }
    if (!clienteId) {
      setError('Debe seleccionar un cliente.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await apiFetch(`/ordenes/${ot.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          cliente_id: Number(clienteId),
          prioridad,
          codigo_externo: codigoExterno.trim() || null,
          fecha_programada: fechaProgramada ? new Date(fechaProgramada).toISOString() : null,
        }),
      });
      toast.success('Orden actualizada.');
      onSuccess();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar cambios.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Editar ${ot.codigo_interno}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button onClick={() => handleSubmit()} isLoading={submitting}>
            Guardar cambios
          </Button>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {error && (
          <div role="alert" className="p-3 bg-[#FFF5DC] border border-[#F2DCA6] rounded-[11px] text-[13px] text-[#B3412F] font-medium">
            {error}
          </div>
        )}

        <Select
          label="Cliente *"
          placeholder="Seleccionar cliente..."
          options={clientes.map((c) => ({ value: c.id, label: c.nombre }))}
          value={clienteId}
          onChange={(e) => setClienteId(e.target.value)}
          disabled={loading}
          required
        />

        <Input
          label="Título / Servicio *"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          required
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            label="Prioridad *"
            options={[
              { value: 'baja', label: 'Baja' },
              { value: 'media', label: 'Media' },
              { value: 'alta', label: 'Alta' },
              { value: 'critica', label: 'Crítica' },
            ]}
            value={prioridad}
            onChange={(e) => setPrioridad(e.target.value as PrioridadOT)}
          />
          <Input
            label="Referencia externa"
            value={codigoExterno}
            onChange={(e) => setCodigoExterno(e.target.value)}
            placeholder="Ej: TKT-10492"
          />
        </div>

        <Input
          label="Fecha programada"
          type="datetime-local"
          value={fechaProgramada}
          onChange={(e) => setFechaProgramada(e.target.value)}
        />

        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-medium text-[#6B7472]">Descripción</label>
          <textarea
            rows={3}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            className="w-full px-3 py-2 text-[14px] text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66] focus:border-transparent resize-none"
          />
        </div>
      </form>
    </Modal>
  );
};
