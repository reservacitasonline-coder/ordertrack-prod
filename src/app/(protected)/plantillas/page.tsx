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
import { PlantillaTrabajo, PlantillaSeguridad, PlantillaInforme } from '@/types';

type TipoPlantilla = 'trabajo' | 'seguridad' | 'informes';

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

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
  const [informes, setInformes] = useState<PlantillaInforme[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  // Create / Edit modal state (trabajo & seguridad)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [titulo, setTitulo] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [tiempoMin, setTiempoMin] = useState('60');
  const [esDefault, setEsDefault] = useState(false);
  const [items, setItems] = useState<FormItem[]>([{ pregunta: '', requerido: true }]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Report template upload / edit modal state
  const [informeModalOpen, setInformeModalOpen] = useState(false);
  const [editingInforme, setEditingInforme] = useState<PlantillaInforme | null>(null);
  const [informeTitulo, setInformeTitulo] = useState('');
  const [informeDesc, setInformeDesc] = useState('');
  const [informeMargenSup, setInformeMargenSup] = useState('110');
  const [informeMargenInf, setInformeMargenInf] = useState('60');
  const [informeDefault, setInformeDefault] = useState(false);
  const [informeFile, setInformeFile] = useState<File | null>(null);
  const [savingInforme, setSavingInforme] = useState(false);
  const [informeError, setInformeError] = useState<string | null>(null);

  const loadPlantillas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [trabRes, segRes, infRes] = await Promise.all([
        apiFetch<PlantillaTrabajo[]>('/plantillas'),
        apiFetch<PlantillaSeguridad[]>('/plantillas/seguridad').catch(() => []),
        apiFetch<PlantillaInforme[]>('/plantillas/informes').catch(() => []),
      ]);
      setTrabajo(Array.isArray(trabRes) ? trabRes : []);
      setSeguridad(Array.isArray(segRes) ? segRes : []);
      setInformes(Array.isArray(infRes) ? infRes : []);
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
    if (tipo === 'informes') {
      setEditingInforme(null);
      setInformeTitulo('');
      setInformeDesc('');
      setInformeMargenSup('110');
      setInformeMargenInf('60');
      setInformeDefault(informes.length === 0);
      setInformeFile(null);
      setInformeError(null);
      setInformeModalOpen(true);
      return;
    }
    setEditingId(null);
    setTitulo('');
    setDescripcion('');
    setTiempoMin('60');
    setEsDefault(false);
    setItems([{ pregunta: '', requerido: true }]);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditInforme = (p: PlantillaInforme) => {
    setEditingInforme(p);
    setInformeTitulo(p.titulo);
    setInformeDesc(p.descripcion || '');
    setInformeMargenSup(String(p.margen_superior ?? 110));
    setInformeMargenInf(String(p.margen_inferior ?? 60));
    setInformeDefault(Boolean(p.es_default));
    setInformeFile(null);
    setInformeError(null);
    setInformeModalOpen(true);
  };

  const handleSaveInforme = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!informeTitulo.trim()) {
      setInformeError('El título es obligatorio.');
      return;
    }
    if (!editingInforme && !informeFile) {
      setInformeError('Debes seleccionar un archivo PDF, PNG o JPG.');
      return;
    }

    setSavingInforme(true);
    setInformeError(null);
    try {
      const fd = new FormData();
      fd.append('titulo', informeTitulo.trim());
      fd.append('descripcion', informeDesc.trim());
      fd.append('margen_superior', String(Math.max(20, Math.min(350, Number(informeMargenSup) || 110))));
      fd.append('margen_inferior', String(Math.max(20, Math.min(250, Number(informeMargenInf) || 60))));
      fd.append('es_default', String(informeDefault));
      if (informeFile) {
        fd.append('file', informeFile);
      }

      const url = editingInforme
        ? `/api/plantillas/informes/${editingInforme.id}`
        : '/api/plantillas/informes';
      const res = await fetch(url, {
        method: editingInforme ? 'PUT' : 'POST',
        body: fd,
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error((errData as { detail?: string }).detail || 'No se pudo guardar la plantilla de informe.');
      }
      toast.success(editingInforme ? 'Plantilla de informe actualizada.' : 'Plantilla de informe subida.');
      setInformeModalOpen(false);
      await loadPlantillas();
    } catch (err) {
      setInformeError(err instanceof Error ? err.message : 'No se pudo guardar la plantilla de informe.');
    } finally {
      setSavingInforme(false);
    }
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
      const endpoint =
        tipo === 'trabajo'
          ? `/plantillas/${id}`
          : tipo === 'seguridad'
            ? `/plantillas/seguridad/${id}`
            : `/plantillas/informes/${id}`;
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
    if (tipo === 'seguridad') {
      if (!q) return seguridad;
      return seguridad.filter(
        (p) =>
          p.titulo.toLowerCase().includes(q) ||
          (p.descripcion || '').toLowerCase().includes(q)
      );
    }
    if (!q) return informes;
    return informes.filter(
      (p) =>
        p.titulo.toLowerCase().includes(q) ||
        (p.descripcion || '').toLowerCase().includes(q) ||
        p.nombre_archivo.toLowerCase().includes(q)
    );
  }, [tipo, trabajo, seguridad, informes, busqueda]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
      <div className="max-w-4xl mx-auto px-6 py-7 flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E9E6E0]">
          <div>
            <h1 className="text-[20px] font-semibold text-[#121A19]">Plantillas</h1>
            <p className="text-[13px] text-[#6B7472] mt-0.5">
              Checklists de trabajo, protocolos de seguridad y formatos PDF para informes.
            </p>
          </div>
          <Button onClick={openCreate}>
            {tipo === 'informes' ? '+ Subir plantilla PDF' : '+ Nueva plantilla'}
          </Button>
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
            <button
              type="button"
              onClick={() => setTipo('informes')}
              className={`px-3 py-1.5 rounded-[9px] text-[13px] font-medium cursor-pointer transition-colors duration-150 tabular-nums ${
                tipo === 'informes' ? 'bg-white text-[#0D6A66] shadow-card-soft' : 'text-[#6B7472]'
              }`}
            >
              Informes PDF ({informes.length + 1})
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
        ) : listaActual.length === 0 && tipo !== 'informes' ? (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] p-10 text-center">
            <p className="text-[14px] font-medium text-[#121A19]">Sin plantillas aquí</p>
            <p className="text-[13px] text-[#9AA19F] mt-1">
              Crea una plantilla para estandarizar las tareas del equipo en campo.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] overflow-hidden shadow-card-soft divide-y divide-[#E9E6E0]">
            {tipo === 'informes' && (
              <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#FAF9F6]/70">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-[#0D6A66] shrink-0" />
                    <p className="text-[14.5px] font-medium text-[#121A19]">
                      Plantilla estándar OrderTrack
                    </p>
                    <span className="px-2 py-0.5 rounded-[19px] bg-[#F1EFEA] text-[#3B4240] text-[11px] font-semibold">
                      PDF A4
                    </span>
                    <span className="px-2 py-0.5 rounded-[19px] bg-[#EEF6F4] text-[#0D6A66] text-[11px] font-medium">
                      Integrada
                    </span>
                    {!informes.some((inf) => inf.es_default) && (
                      <span className="px-2 py-0.5 rounded-[19px] bg-[#E0EFEC] text-[#0B4F4C] text-[11.5px] font-medium">
                        Por defecto
                      </span>
                    )}
                  </div>
                  <p className="text-[12.5px] text-[#6B7472] mt-1 pl-4">
                    Formato corporativo listo para generar informes PDF de cualquier OT. Puedes subir tu propia hoja membretada (PDF, PNG o JPG) para personalizarlo.
                  </p>
                </div>
              </div>
            )}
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
              : tipo === 'seguridad'
                ? (listaActual as PlantillaSeguridad[]).map((p) => (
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
                ))
                : (listaActual as PlantillaInforme[]).map((p) => {
                    const fmt = p.tipo_mime === 'application/pdf' ? 'PDF' : p.tipo_mime === 'image/png' ? 'PNG' : 'JPG';
                    return (
                      <div
                        key={p.id}
                        className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#FAF9F6]/60 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-[#0D6A66] shrink-0" />
                            <p className="text-[14.5px] font-medium text-[#121A19] truncate">{p.titulo}</p>
                            <span className="px-2 py-0.5 rounded-[19px] bg-[#F1EFEA] text-[#3B4240] text-[11px] font-semibold">
                              {fmt}
                            </span>
                            <span className="text-[12px] text-[#9AA19F] tabular-nums">
                              {formatFileSize(p.tamano_bytes)}
                            </span>
                            {p.es_default && (
                              <span className="px-2 py-0.5 rounded-[19px] bg-[#E0EFEC] text-[#0B4F4C] text-[11.5px] font-medium">
                                Por defecto
                              </span>
                            )}
                          </div>
                          <p className="text-[12px] text-[#6B7472] mt-1 pl-4 truncate">
                            Archivo: {p.nombre_archivo} · Márgenes: sup. {p.margen_superior}pt / inf. {p.margen_inferior}pt
                          </p>
                          {p.descripcion && (
                            <p className="text-[12.5px] text-[#6B7472] mt-0.5 pl-4 line-clamp-1">
                              {p.descripcion}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-4 pl-4 sm:pl-0 shrink-0">
                          <a
                            href={`/api/plantillas/informes/${p.id}`}
                            className="text-[12.5px] font-medium text-[#6B7472] hover:text-[#121A19]"
                          >
                            Descargar
                          </a>
                          <button
                            type="button"
                            onClick={() => openEditInforme(p)}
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
                    );
                  })}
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

      {/* Modal para subir / editar Plantilla de Informe PDF */}
      <Modal
        isOpen={informeModalOpen}
        onClose={() => setInformeModalOpen(false)}
        title={editingInforme ? 'Editar plantilla de informe PDF' : 'Subir plantilla de informe PDF'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setInformeModalOpen(false)} disabled={savingInforme}>
              Cancelar
            </Button>
            <Button onClick={() => handleSaveInforme()} isLoading={savingInforme}>
              {editingInforme ? 'Guardar cambios' : 'Subir plantilla'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSaveInforme} className="flex flex-col gap-4">
          {informeError && (
            <div
              role="alert"
              className="p-3 bg-[#B3412F]/10 border border-[#B3412F]/25 rounded-[11px] text-[13px] text-[#B3412F] font-medium"
            >
              {informeError}
            </div>
          )}

          <Input
            label="Nombre de la plantilla *"
            value={informeTitulo}
            onChange={(e) => setInformeTitulo(e.target.value)}
            placeholder="Ej: Hoja membretada corporativa A4"
            required
          />

          <Input
            label="Descripción (opcional)"
            value={informeDesc}
            onChange={(e) => setInformeDesc(e.target.value)}
            placeholder="Ej: Formato oficial con logo y pie de página para clientes mineros"
          />

          <div className="flex flex-col gap-1.5">
            <label className="text-[12px] font-medium text-[#6B7472]">
              {editingInforme ? 'Reemplazar archivo (opcional)' : 'Archivo de plantilla (PDF, PNG o JPG, máx. 10 MB) *'}
            </label>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
              onChange={(e) => setInformeFile(e.target.files?.[0] ?? null)}
              className="block w-full text-[13px] text-[#121A19] file:mr-3 file:py-1.5 file:px-3 file:rounded-[9px] file:border file:border-[#E9E6E0] file:text-[12.5px] file:font-medium file:bg-[#FAF9F6] file:text-[#0D6A66] hover:file:bg-[#E0EFEC] cursor-pointer"
            />
            {editingInforme && !informeFile && (
              <p className="text-[12px] text-[#6B7472]">
                Archivo actual: <span className="font-medium text-[#121A19]">{editingInforme.nombre_archivo}</span>
              </p>
            )}
            <p className="text-[11.5px] text-[#9AA19F]">
              Si subes un PDF o imagen vertical, se usará como hoja membretada de fondo en cada página. Si subes una imagen panorámica, se colocará como encabezado superior.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Margen superior (pt)"
              type="number"
              min={20}
              max={350}
              value={informeMargenSup}
              onChange={(e) => setInformeMargenSup(e.target.value)}
            />
            <Input
              label="Margen inferior (pt)"
              type="number"
              min={20}
              max={250}
              value={informeMargenInf}
              onChange={(e) => setInformeMargenInf(e.target.value)}
            />
          </div>

          <label className="flex items-center gap-2 text-[13px] text-[#121A19] cursor-pointer">
            <input
              type="checkbox"
              checked={informeDefault}
              onChange={(e) => setInformeDefault(e.target.checked)}
              className="accent-[#0D6A66]"
            />
            Usar esta plantilla por defecto al generar informes PDF
          </label>
        </form>
      </Modal>
    </div>
  );
}
