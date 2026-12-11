'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../layout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { useToast } from '@/components/ui/ToastProvider';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { apiFetch } from '@/lib/api';
import { PlantillaTrabajo, PlantillaSeguridad } from '@/types';

type TipoPlantilla = 'trabajo' | 'seguridad';

interface FormItem {
  pregunta: string;
  requerido: boolean;
}

export default function PlantillasPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [tipo, setTipo] = useState<TipoPlantilla>('trabajo');
  const [trabajo, setTrabajo] = useState<PlantillaTrabajo[]>([]);
  const [seguridad, setSeguridad] = useState<PlantillaSeguridad[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [tiempoMin, setTiempoMin] = useState('60');
  const [esDefault, setEsDefault] = useState(false);
  const [items, setItems] = useState<FormItem[]>([{ pregunta: '', requerido: true }]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadPlantillas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [trabRes, segRes] = await Promise.all([
        apiFetch<PlantillaTrabajo[]>('/plantillas'),
        apiFetch<PlantillaSeguridad[]>('/plantillas/seguridad').catch(() => []),
      ]);
      setTrabajo(Array.isArray(trabRes) ? trabRes : []);
      setSeguridad(Array.isArray(segRes) ? segRes : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las plantillas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.rol === 'tecnico') {
      router.replace('/tecnico');
      return;
    }
    Promise.resolve().then(() => loadPlantillas());
  }, [user, router, loadPlantillas]);

  const openCreate = () => {
    setEditingId(null);
    setTitulo('');
    setDescripcion('');
    setTiempoMin('60');
    setEsDefault(false);
    setItems([{ pregunta: '', requerido: true }]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditTrabajo = (p: PlantillaTrabajo) => {
    setEditingId(p.id);
    setTitulo(p.titulo);
    setDescripcion(p.descripcion || '');
    setTiempoMin(String(p.tiempo_estimado_minutos ?? 60));
    setItems(
      p.items && p.items.length > 0
        ? p.items.map((it) => ({ pregunta: it.pregunta, requerido: it.requerido !== false }))
        : [{ pregunta: '', requerido: true }]
    );
    setFormError(null);
    setModalOpen(true);
  };

  const openEditSeguridad = (p: PlantillaSeguridad) => {
    setEditingId(p.id);
    setTitulo(p.titulo);
    setDescripcion(p.descripcion || '');
    setEsDefault(Boolean(p.es_default));
    setItems(
      p.items && p.items.length > 0
        ? p.items.map((it) => ({ pregunta: it.pregunta, requerido: it.requerido !== false }))
        : [{ pregunta: '', requerido: true }]
    );
    setFormError(null);
    setModalOpen(true);
  };

  const handleAddItem = () => {
    setItems((prev) => [...prev, { pregunta: '', requerido: true }]);
  };

  const handleUpdateItem = (index: number, pregunta: string) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, pregunta } : it)));
  };

  const handleRemoveItem = (index: number) => {
    setItems((prev) => (prev.length === 1 ? [{ pregunta: '', requerido: true }] : prev.filter((_, i) => i !== index)));
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!titulo.trim()) {
      setFormError('El título es obligatorio.');
      return;
    }

    const cleanItems = items
      .map((it) => ({ pregunta: it.pregunta.trim(), requerido: it.requerido }))
      .filter((it) => it.pregunta.length > 0);

    setSaving(true);
    setFormError(null);
    try {
      if (tipo === 'trabajo') {
        const mins = Math.max(5, Number(tiempoMin) || 60);
        const payload = {
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          tiempo_estimado_minutos: mins,
          items: cleanItems.map((it, idx) => ({
            pregunta: it.pregunta,
            tipo_respuesta: 'SI_NO',
            requerido: it.requerido,
            orden: idx + 1,
          })),
        };
        if (editingId) {
          await apiFetch(`/plantillas/${editingId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
          toast.success('Plantilla actualizada.');
        } else {
          await apiFetch('/plantillas', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          toast.success('Plantilla creada.');
        }
      } else {
        const payload = {
          titulo: titulo.trim(),
          descripcion: descripcion.trim() || null,
          es_default: esDefault,
          items: cleanItems.map((it, idx) => ({
            pregunta: it.pregunta,
            requerido: it.requerido,
            es_critico: false,
            orden: idx + 1,
          })),
        };
        if (editingId) {
          await apiFetch(`/plantillas/seguridad/${editingId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
          toast.success('Plantilla de seguridad actualizada.');
        } else {
          await apiFetch('/plantillas/seguridad', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
          toast.success('Plantilla de seguridad creada.');
        }
      }
      setModalOpen(false);
      await loadPlantillas();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la plantilla.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number, nombre: string) => {
    const ok = await confirm({
      title: `Eliminar "${nombre}"`,
      description: 'Esta plantilla dejará de estar disponible para nuevas órdenes.',
      confirmLabel: 'Eliminar',
      variant: 'danger',
    });
    if (!ok) return;

    try {
      const endpoint = tipo === 'trabajo' ? `/plantillas/${id}` : `/plantillas/seguridad/${id}`;
      await apiFetch(endpoint, { method: 'DELETE' });
      toast.success('Plantilla eliminada.');
      await loadPlantillas();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar la plantilla.');
    }
  };

  const listaActual = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (tipo === 'trabajo') {
      if (!q) return trabajo;
      return trabajo.filter(
        (p) =>
          p.titulo.toLowerCase().includes(q) ||
          (p.descripcion || '').toLowerCase().includes(q)
      );
    }
    if (!q) return seguridad;
    return seguridad.filter(
      (p) =>
        p.titulo.toLowerCase().includes(q) ||
        (p.descripcion || '').toLowerCase().includes(q)
    );
  }, [tipo, trabajo, seguridad, busqueda]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
      <div className="max-w-4xl mx-auto px-6 py-7 flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E9E6E0]">
          <div>
            <h1 className="text-[20px] font-semibold text-[#121A19]">Plantillas</h1>
            <p className="text-[13px] text-[#6B7472] mt-0.5">
              Checklists simples de trabajo y seguridad para reutilizar en tus órdenes.
            </p>
          </div>
          <Button onClick={openCreate}>+ Nueva plantilla</Button>
        </header>

        {/* Minimalist tab switch + search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex gap-1 bg-[#F1EFEA] p-1 rounded-[11px] self-start">
            <button
              type="button"
              onClick={() => setTipo('trabajo')}
              className={`px-3 py-1.5 rounded-[9px] text-[13px] font-medium cursor-pointer transition-colors duration-150 tabular-nums ${
                tipo === 'trabajo' ? 'bg-white text-[#0D6A66] shadow-card-soft' : 'text-[#6B7472]'
              }`}
            >
              Trabajo ({trabajo.length})
            </button>
            <button
              type="button"
              onClick={() => setTipo('seguridad')}
              className={`px-3 py-1.5 rounded-[9px] text-[13px] font-medium cursor-pointer transition-colors duration-150 tabular-nums ${
                tipo === 'seguridad' ? 'bg-white text-[#0D6A66] shadow-card-soft' : 'text-[#6B7472]'
              }`}
            >
              Seguridad ({seguridad.length})
            </button>
          </div>

          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar plantilla..."
            className="w-full sm:max-w-xs px-3 py-2 text-[13.5px] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66]"
          />
        </div>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : error ? (
          <ErrorMessage message={error} retry={loadPlantillas} />
        ) : listaActual.length === 0 ? (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] p-10 text-center">
            <p className="text-[14px] font-medium text-[#121A19]">Sin plantillas aquí</p>
            <p className="text-[13px] text-[#9AA19F] mt-1">
              Crea una plantilla para estandarizar las tareas del equipo en campo.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] overflow-hidden shadow-card-soft divide-y divide-[#E9E6E0]">
            {tipo === 'trabajo'
              ? (listaActual as PlantillaTrabajo[]).map((p) => (
                  <div
                    key={p.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F6]/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#0D6A66] shrink-0" />
                        <p className="text-[14.5px] font-medium text-[#121A19] truncate">{p.titulo}</p>
                        <span className="px-2 py-0.5 rounded-[19px] bg-[#EEF6F4] text-[#0D6A66] text-[11.5px] font-medium tabular-nums">
                          {p.items?.length ?? 0} {(p.items?.length ?? 0) === 1 ? 'ítem' : 'ítems'}
                        </span>
                        <span className="text-[12px] text-[#9AA19F] tabular-nums">
                          · {p.tiempo_estimado_minutos} min
                        </span>
                      </div>
                      {p.descripcion && (
                        <p className="text-[12.5px] text-[#6B7472] mt-1 pl-4 line-clamp-1">
                          {p.descripcion}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-4 pl-4 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTrabajo(p)}
                        className="text-[12.5px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p.id, p.titulo)}
                        className="text-[12.5px] text-[#9AA19F] hover:text-[#B3412F] cursor-pointer transition-colors"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                ))
              : (listaActual as PlantillaSeguridad[]).map((p) => (
                  <div
                    key={p.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F6]/60 transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#0D6A66] shrink-0" />
                        <p className="text-[14.5px] font-medium text-[#121A19] truncate">{p.titulo}</p>
                        <span className="px-2 py-0.5 rounded-[19px] bg-[#EEF6F4] text-[#0D6A66] text-[11.5px] font-medium tabular-nums">
                          {p.items?.length ?? 0} {(p.items?.length ?? 0) === 1 ? 'ítem' : 'ítems'}
                        </span>
                        {p.es_default && (
                          <span className="px-2 py-0.5 rounded-[19px] bg-[#E0EFEC] text-[#0B4F4C] text-[11.5px] font-medium">
                            Por defecto
                          </span>
                        )}
                      </div>
                      {p.descripcion && (
                        <p className="text-[12.5px] text-[#6B7472] mt-1 pl-4 line-clamp-1">
                          {p.descripcion}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-4 pl-4 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditSeguridad(p)}
                        className="text-[12.5px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] cursor-pointer"
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(p.id, p.titulo)}
                        className="text-[12.5px] text-[#9AA19F] hover:text-[#B3412F] cursor-pointer transition-colors"
                      >
                        Eliminar
                      </button>
                    </div>
                  </div>
                ))}
          </div>
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editingId
            ? `Editar plantilla de ${tipo}`
            : `Nueva plantilla de ${tipo}`
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={() => handleSave()} isLoading={saving}>
              {editingId ? 'Guardar cambios' : 'Crear plantilla'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {formError && (
            <div
              role="alert"
              className="p-3 bg-[#B3412F]/10 border border-[#B3412F]/25 rounded-[11px] text-[13px] text-[#B3412F] font-medium"
            >
              {formError}
            </div>
          )}

          <Input
            label="Título *"
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder={tipo === 'trabajo' ? 'Ej: Mantenimiento preventivo de tablero' : 'Ej: Seguridad eléctrica básica'}
            required
          />

          <Input
            label="Descripción (opcional)"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Breve contexto de cuándo usar esta plantilla"
          />

          {tipo === 'trabajo' ? (
            <Input
              label="Tiempo estimado (minutos)"
              type="number"
              min={5}
              step={5}
              value={tiempoMin}
              onChange={(e) => setTiempoMin(e.target.value)}
            />
          ) : (
            <label className="flex items-center gap-2 text-[13px] text-[#121A19] cursor-pointer">
              <input
                type="checkbox"
                checked={esDefault}
                onChange={(e) => setEsDefault(e.target.checked)}
                className="accent-[#0D6A66]"
              />
              Aplicar por defecto en nuevas órdenes
            </label>
          )}

          {/* Minimal checklist items */}
          <div className="flex flex-col gap-2 pt-2 border-t border-[#E9E6E0]">
            <div className="flex items-center justify-between">
              <label className="text-[12px] font-medium text-[#6B7472]">
                Ítems del checklist
              </label>
              <button
                type="button"
                onClick={handleAddItem}
                className="text-[12px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] cursor-pointer"
              >
                + Agregar ítem
              </button>
            </div>

            <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-0.5">
              {items.map((item, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="text-[11.5px] text-[#9AA19F] w-5 text-right tabular-nums shrink-0">
                    {idx + 1}.
                  </span>
                  <input
                    type="text"
                    value={item.pregunta}
                    onChange={(e) => handleUpdateItem(idx, e.target.value)}
                    placeholder="Ej: Verificar ausencia de tensión..."
                    className="flex-1 px-3 py-1.5 text-[13.5px] text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66] focus:border-transparent"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(idx)}
                    aria-label="Quitar ítem"
                    className="w-7 h-7 rounded-[9px] text-[#9AA19F] hover:text-[#B3412F] hover:bg-[#F1EFEA] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
