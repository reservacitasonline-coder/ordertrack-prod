'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select } from '../ui/Select';
import { useToast } from '../ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import { OrdenTrabajo, Cliente, PlantillaTrabajo, PrioridadOT } from '@/types';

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
  const [plantillas, setPlantillas] = useState<PlantillaTrabajo[]>([]);
  const [selectedPlantillaIds, setSelectedPlantillaIds] = useState<number[]>([]);
  const [plantillasMenuOpen, setPlantillasMenuOpen] = useState(false);
  const plantillasMenuRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!plantillasMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (plantillasMenuRef.current && !plantillasMenuRef.current.contains(e.target as Node)) {
        setPlantillasMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPlantillasMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [plantillasMenuOpen]);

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
      const initialIds =
        ot.plantillas && ot.plantillas.length > 0
          ? ot.plantillas.map((p) => p.id)
          : ot.plantilla_id
            ? [ot.plantilla_id]
            : [];
      setSelectedPlantillaIds(initialIds);
      setPlantillasMenuOpen(false);
      setError(null);
      setLoading(true);
      try {
        const [cls, pls] = await Promise.all([
          apiFetch<Cliente[]>('/clientes').catch(() => []),
          apiFetch<PlantillaTrabajo[]>('/plantillas').catch(() => []),
        ]);
        if (active) {
          setClientes(Array.isArray(cls) ? cls : []);
          setPlantillas(Array.isArray(pls) ? pls : []);
        }
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [isOpen, ot]);

  const togglePlantilla = (pid: number) => {
    setSelectedPlantillaIds((prev) =>
      prev.includes(pid) ? prev.filter((id) => id !== pid) : [...prev, pid]
    );
  };

  const plantillasResumen = (() => {
    if (selectedPlantillaIds.length === 0) return 'Sin plantillas seleccionadas';
    if (selectedPlantillaIds.length === 1) {
      const found = plantillas.find((p) => p.id === selectedPlantillaIds[0]);
      return found ? found.titulo : '1 plantilla seleccionada';
    }
    return `${selectedPlantillaIds.length} plantillas seleccionadas`;
  })();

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
          plantilla_ids: selectedPlantillaIds,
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

        {/* Dropdown selector for work templates */}
        <div className="flex flex-col gap-1.5 relative" ref={plantillasMenuRef}>
          <label className="text-[12px] font-medium text-[#6B7472]">
            Trabajos programados (plantillas)
          </label>
          <button
            type="button"
            onClick={() => setPlantillasMenuOpen((v) => !v)}
            disabled={loading || plantillas.length === 0}
            aria-expanded={plantillasMenuOpen}
            aria-haspopup="listbox"
            className="w-full px-3 py-2 text-[14px] bg-white border border-[#E9E6E0] rounded-[9px] flex items-center justify-between gap-2 text-left focus:outline-none focus:ring-2 focus:ring-[#0D6A66] disabled:opacity-60 cursor-pointer"
          >
            <span
              className={`truncate ${
                selectedPlantillaIds.length > 0 ? 'text-[#121A19]' : 'text-[#9AA19F]'
              }`}
            >
              {loading
                ? 'Cargando plantillas...'
                : plantillas.length === 0
                  ? 'Sin plantillas disponibles'
                  : plantillasResumen}
            </span>
            <svg
              className={`w-4 h-4 text-[#6B7472] shrink-0 transition-transform duration-150 ${
                plantillasMenuOpen ? 'rotate-180' : ''
              }`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </button>

          {plantillasMenuOpen && plantillas.length > 0 && (
            <div
              role="listbox"
              aria-multiselectable="true"
              className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-white border border-[#E9E6E0] rounded-[11px] shadow-menu-soft p-1.5 max-h-48 overflow-y-auto flex flex-col gap-1 animate-pop"
            >
              {plantillas.map((p) => {
                const checked = selectedPlantillaIds.includes(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[8px] text-[13px] cursor-pointer transition-colors ${
                      checked
                        ? 'bg-[#E0EFEC] text-[#0B4F4C] font-medium'
                        : 'text-[#121A19] hover:bg-[#FAF9F6]'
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
          )}
        </div>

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
