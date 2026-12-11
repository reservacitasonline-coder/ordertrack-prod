'use client';

import React, { useState, useEffect } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { useToast } from '../ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import { Cliente, OrdenTrabajo, PlantillaTrabajo, PrioridadOT } from '@/types';

interface CrearOtModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (created?: OrdenTrabajo) => void;
}

export const CrearOtModal: React.FC<CrearOtModalProps> = ({ isOpen, onClose, onSuccess }) => {
  const toast = useToast();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [plantillas, setPlantillas] = useState<PlantillaTrabajo[]>([]);
  const [selectedPlantillaIds, setSelectedPlantillaIds] = useState<number[]>([]);
  const [clienteId, setClienteId] = useState('');
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [prioridad, setPrioridad] = useState<PrioridadOT>('media');
  const [fechaProgramada, setFechaProgramada] = useState('');
  const [loadingClientes, setLoadingClientes] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setClienteId('');
      setTitulo('');
      setDescripcion('');
      setPrioridad('media');
      setFechaProgramada('');
      setSelectedPlantillaIds([]);
      setError(null);
      setLoadingClientes(true);
      try {
        const [resClientes, resPlantillas] = await Promise.all([
          apiFetch<Cliente[]>('/clientes'),
          apiFetch<PlantillaTrabajo[]>('/plantillas').catch(() => []),
        ]);
        if (active) {
          setClientes(Array.isArray(resClientes) ? resClientes.filter((c) => c.activo !== false) : []);
          setPlantillas(Array.isArray(resPlantillas) ? resPlantillas : []);
        }
      } catch {
        if (active) setError('No se pudo cargar la lista de clientes.');
      } finally {
        if (active) setLoadingClientes(false);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const togglePlantilla = (pid: number) => {
    setSelectedPlantillaIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!clienteId) {
      setError('Seleccione un cliente.');
      return;
    }
    if (!titulo.trim()) {
      setError('El título de la orden es obligatorio.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await apiFetch<OrdenTrabajo>('/ordenes', {
        method: 'POST',
        body: JSON.stringify({
          cliente_id: Number(clienteId),
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || undefined,
          prioridad,
          fecha_programada: fechaProgramada ? new Date(fechaProgramada).toISOString() : undefined,
          plantilla_ids: selectedPlantillaIds.length > 0 ? selectedPlantillaIds : undefined,
        }),
      });
      toast.success(`Orden ${created?.codigo_interno || ''} creada.`);
      onSuccess(created);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la orden.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Nueva Orden de Trabajo"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancelar
          </Button>
          <Button onClick={() => handleSubmit()} isLoading={submitting} disabled={loadingClientes}>
            Crear orden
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
          placeholder={loadingClientes ? 'Cargando clientes...' : 'Seleccione un cliente...'}
          options={clientes.map((c) => ({ value: c.id, label: c.nombre }))}
          value={clienteId}
          onChange={(e) => setClienteId(e.target.value)}
          disabled={loadingClientes}
          required
        />

        <Input
          label="Título / Servicio *"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Ej: Revisión de tablero eléctrico principal"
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
            label="Fecha programada"
            type="datetime-local"
            value={fechaProgramada}
            onChange={(e) => setFechaProgramada(e.target.value)}
          />
        </div>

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
                      checked ? 'bg-[#E0EFEC] text-[#0B4F4C] font-medium' : 'bg-white text-[#121A19] hover:bg-[#F1EFEA]'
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

        <div className="flex flex-col gap-1.5">
          <label className="text-[12px] font-medium text-[#6B7472]">Descripción</label>
          <textarea
            rows={3}
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Alcance del trabajo, ubicación o instrucciones clave..."
            className="w-full px-3 py-2 text-[14px] text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66] focus:border-transparent resize-none"
          />
        </div>
      </form>
    </Modal>
  );
};
