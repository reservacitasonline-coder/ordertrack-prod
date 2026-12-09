'use client';

import React, { useEffect, useState, use, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../layout';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { useToast } from '@/components/ui/ToastProvider';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { AsignarModal } from '@/components/ordenes/AsignarModal';
import { TransicionModal } from '@/components/ordenes/TransicionModal';
import { InformePdfModal } from '@/components/ordenes/InformePdfModal';
import { EditarOtModal } from '@/components/ordenes/EditarOtModal';
import { RepuestosPendientesPanel } from '@/components/ordenes/RepuestosPendientesPanel';
import { apiFetch } from '@/lib/api';
import { urlDeArchivo } from '@/lib/files';
import { ESTADO_COLORS, ESTADO_LABELS, ESTADOS_NO_ASIGNABLES, PRIORIDAD_COLORS, PRIORIDAD_LABELS } from '@/lib/constants';
import { OrdenTrabajo, OTEvento, OTNota, OTAdjunto, PlantillaTrabajo, Empresa } from '@/types';

interface ChecklistRespuestaView {
  id?: number;
  plantilla_item_id: number;
  pregunta?: string;
  plantilla_item?: { id: number; pregunta: string; tipo_respuesta?: string };
  valor_booleano?: boolean | null;
  valor_numerico?: number | null;
  valor_texto?: string | null;
  ruta_foto?: string | null;
  foto_antes?: string | null;
  foto_despues?: string | null;
}

interface RepuestoUsadoView {
  id?: number;
  material_id: number;
  cantidad: string | number;
  foto_antes?: string | null;
  foto_despues?: string | null;
  material: {
    id: number;
    nombre: string;
    codigo: string;
    unidad_medida: string;
  };
}

interface SeguridadRespuestaView {
  id?: number;
  seguridad_item_id: number;
  cumple: boolean | null;
  justificacion?: string | null;
  motivo_no_cumplimiento?: string | null;
  seguridad_item?: {
    id: number;
    pregunta: string;
    es_critico?: boolean;
  };
}

interface EncuestaView {
  id?: number;
  calificacion: number;
  comentarios?: string | null;
}

export default function OrdenDetallePage({ params }: { params: Promise<{ id: string }> }) {
  const { user } = useAuth();
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  
  // Unwrap params using React.use()
  const unwrappedParams = use(params);
  const otId = Number(unwrappedParams.id);

  // Los archivos se sirven por /api/archivos (sesión + acceso a la orden)
  const getFileUrl = (filename: string | null) => urlDeArchivo(filename);

  const getQuestionText = (itemId: number) => {
    if (!ot?.plantillas) return `Item #${itemId}`;
    for (const p of ot.plantillas as PlantillaTrabajo[]) {
      const found = p.items?.find((i) => i.id === itemId);
      if (found) return found.pregunta;
    }
    return `Item #${itemId}`;
  };

  // States
  const [ot, setOt] = useState<OrdenTrabajo | null>(null);
  const [eventos, setEventos] = useState<OTEvento[]>([]);
  const [notas, setNotas] = useState<OTNota[]>([]);
  const [adjuntos, setAdjuntos] = useState<OTAdjunto[]>([]);
  const [checklistRespuestas, setChecklistRespuestas] = useState<ChecklistRespuestaView[]>([]);
  const [repuestosUsados, setRepuestosUsados] = useState<RepuestoUsadoView[]>([]);
  const [seguridadRespuestas, setSeguridadRespuestas] = useState<SeguridadRespuestaView[]>([]);
  const [encuestas, setEncuestas] = useState<EncuestaView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Notes action
  const [nuevaNota, setNuevaNota] = useState('');
  const [notaInterna, setNotaInterna] = useState(false);
  const [notaLoading, setNotaLoading] = useState(false);
  const [notaError, setNotaError] = useState<string | null>(null);

  // Attachment upload action
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadLoading, setUploadLoading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Modals & Enterprise info
  const [isAsignarOpen, setIsAsignarOpen] = useState(false);
  const [isTransicionOpen, setIsTransicionOpen] = useState(false);
  const [isInformeOpen, setIsInformeOpen] = useState(false);
  const [isEditarOpen, setIsEditarOpen] = useState(false);
  const [reabriendo, setReabriendo] = useState(false);
  const [expandedEventIds, setExpandedEventIds] = useState<Record<number, boolean>>({});
  const [empresaInfo, setEmpresaInfo] = useState<{ nombre: string; ruc: string } | null>(null);

  const fetchAllOTDetails = useCallback(async () => {
    // Avoid synchronous cascading render trigger in useEffect
    await Promise.resolve();
    setLoading(true);
    setError(null);
    try {
      const [otData, eventosData, notasData, adjuntosData, checklistData, repuestosData, seguridadData, encuestasData] = await Promise.all([
        apiFetch<OrdenTrabajo>(`/ordenes/${otId}`),
        apiFetch<OTEvento[]>(`/ordenes/${otId}/eventos`),
        apiFetch<OTNota[]>(`/ordenes/${otId}/notas`),
        apiFetch<OTAdjunto[]>(`/ordenes/${otId}/adjuntos`),
        apiFetch<ChecklistRespuestaView[]>(`/ordenes/${otId}/checklist-respuestas`).catch(() => []),
        apiFetch<RepuestoUsadoView[]>(`/ordenes/${otId}/repuestos-usados`).catch(() => []),
        apiFetch<SeguridadRespuestaView[]>(`/ordenes/${otId}/seguridad-respuestas`).catch(() => []),
        apiFetch<EncuestaView[]>(`/ordenes/${otId}/encuestas`).catch(() => []),
      ]);
      setOt(otData);
      setEventos(eventosData);
      setChecklistRespuestas(checklistData);
      setRepuestosUsados(repuestosData);
      setSeguridadRespuestas(seguridadData);
      setEncuestas(encuestasData);
      
      // Filter internal notes client-side based on user role
      const filteredNotes = user?.rol === 'tecnico'
        ? notasData.filter((n) => !n.es_interna || n.usuario?.id === user.id)
        : notasData;
      setNotas(filteredNotes);
      
      setAdjuntos(adjuntosData);
      if (otData?.empresa_id) {
        apiFetch<Empresa>(`/empresas/${otData.empresa_id}`)
          .then((emp) => {
            if (emp?.nombre) setEmpresaInfo({ nombre: emp.nombre, ruc: emp.ruc });
          })
          .catch(() => {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar los detalles de la orden');
    } finally {
      setLoading(false);
    }
  }, [otId, user]);

  useEffect(() => {
    if (otId) {
      Promise.resolve().then(() => {
        fetchAllOTDetails();
      });
    }
  }, [otId, fetchAllOTDetails]);

  const handleAgregarNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaNota.trim()) return;

    setNotaLoading(true);
    setNotaError(null);
    try {
      const created = await apiFetch<OTNota>(`/ordenes/${otId}/notas`, {
        method: 'POST',
        body: JSON.stringify({
          contenido: nuevaNota.trim(),
          es_interna: notaInterna,
        }),
      });

      // Insert at the top
      setNotas([created, ...notas]);
      setNuevaNota('');
    } catch (err) {
      setNotaError(err instanceof Error ? err.message : 'Error al guardar la nota');
    } finally {
      setNotaLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setUploadError(null);

      // Max 5MB check
      if (file.size > 5 * 1024 * 1024) {
        setUploadError('El archivo excede el tamaño máximo permitido de 5MB');
        setUploadFile(null);
        return;
      }

      // Allowed extensions check
      const allowedExt = ['.png', '.jpg', '.jpeg', '.pdf', '.txt'];
      const fileExt = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
      if (!allowedExt.includes(fileExt)) {
        setUploadError('Extensión no permitida. Permitidas: PNG, JPG, JPEG, PDF, TXT');
        setUploadFile(null);
        return;
      }

      setUploadFile(file);
    }
  };

  const handleUploadAdjunto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setUploadLoading(true);
    setUploadError(null);

    const formData = new FormData();
    formData.append('file', uploadFile);

    try {
      const created = await apiFetch<OTAdjunto>(`/ordenes/${otId}/adjuntos`, {
        method: 'POST',
        body: formData,
      });

      setAdjuntos([created, ...adjuntos]);
      setUploadFile(null);
      // Reset input element
      const fileInput = document.getElementById('adjunto-file-input') as HTMLInputElement;
      if (fileInput) fileInput.value = '';
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Error al subir el archivo');
    } finally {
      setUploadLoading(false);
    }
  };

  const handleReabrirGarantia = async () => {
    if (!ot || reabriendo) return;
    const ok = await confirm({
      title: `Reabrir ${ot.codigo_interno} por garantía`,
      description: 'Se creará una nueva Orden de Trabajo vinculada como garantía, conservando cliente, equipo, técnico y plantillas.',
      confirmLabel: 'Crear orden de garantía',
    });
    if (!ok) return;
    setReabriendo(true);
    try {
      const nueva = await apiFetch<OrdenTrabajo>(`/ordenes/${ot.id}/reabrir`, { method: 'POST' });
      toast.success(`Orden de garantía ${nueva.codigo_interno} creada.`);
      router.push(`/ordenes/${nueva.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo reabrir la orden');
    } finally {
      setReabriendo(false);
    }
  };

  const handleEliminarAdjunto = async (file: OTAdjunto) => {
    const ok = await confirm({
      title: 'Eliminar documento adjunto',
      description: `Se eliminará "${file.nombre_archivo}" permanentemente de esta orden.`,
      confirmLabel: 'Eliminar',
      variant: 'danger',
    });
    if (!ok) return;
    try {
      await apiFetch(`/ordenes/${otId}/adjuntos?adjunto_id=${file.id}`, { method: 'DELETE' });
      setAdjuntos((prev) => prev.filter((a) => a.id !== file.id));
      toast.success('Adjunto eliminado.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar el adjunto');
    }
  };

  const isOperator = user?.rol === 'admin' || user?.rol === 'superadmin' || user?.rol === 'operador';

  if (loading) {
    return (
      <div className="flex-1 flex flex-col justify-center items-center py-20">
        <Spinner size="lg" />
        <span className="text-xs text-zinc-500 font-medium mt-3">Cargando ficha técnica...</span>
      </div>
    );
  }

  if (error || !ot) {
    return <ErrorMessage message={error || 'No se pudo cargar la orden de trabajo.'} retry={fetchAllOTDetails} />;
  }

  const prioColor = PRIORIDAD_COLORS[ot.prioridad];
  const stateColor = ESTADO_COLORS[ot.estado];

  return (
    <div className="flex flex-col gap-6">
      {/* Back link & actions */}
      <div className="flex flex-wrap justify-between items-center gap-3">
        <Link
          href="/ordenes"
          className="inline-flex items-center text-xs font-semibold text-zinc-500 hover:text-zinc-900 transition-colors"
        >
          <svg className="w-4 h-4 mr-1" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Volver al listado
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => setIsInformeOpen(true)} className="print:hidden">
            Informe Técnico PDF
          </Button>
          {isOperator && (
            <>
              <Button size="sm" variant="secondary" onClick={() => setIsEditarOpen(true)}>
                Editar Orden
              </Button>
              {!ESTADOS_NO_ASIGNABLES.includes(ot.estado) && (
                <Button size="sm" variant="secondary" onClick={() => setIsAsignarOpen(true)}>
                  Asignar Técnico
                </Button>
              )}
              {['COMPLETADA', 'CERRADA'].includes(ot.estado) && (
                <Button size="sm" variant="secondary" isLoading={reabriendo} onClick={handleReabrirGarantia}>
                  Reabrir por Garantía
                </Button>
              )}
              <Button size="sm" onClick={() => setIsTransicionOpen(true)}>
                Cambiar Estado
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Bloque compacto de Validación de Cierre (Control de Calidad Operativo) */}
      {isOperator && ['PRECIERRE', 'COMPLETADA', 'CERRADA'].includes(ot.estado) && (() => {
        const segNoCumple = seguridadRespuestas.filter((s) => s.cumple === false).length;
        const chkObservados = checklistRespuestas.filter((c) => c.valor_booleano === false).length;
        const fotosCount =
          checklistRespuestas.reduce(
            (acc, c) => acc + (c.foto_antes ? 1 : 0) + (c.foto_despues ? 1 : 0) + (c.ruta_foto ? 1 : 0),
            0
          ) + (ot.firma_foto_evidencia ? 1 : 0);
        const tieneFirma = Boolean(ot.firma_cliente);
        const todoOk = segNoCumple === 0 && chkObservados === 0 && tieneFirma;

        return (
          <Card className={`p-4 border ${todoOk ? 'border-emerald-200 bg-emerald-50/30' : 'border-amber-200 bg-amber-50/30'}`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-900">
                    Validación de Cierre Operativo
                  </h2>
                  <Badge
                    bg={todoOk ? 'bg-emerald-100' : 'bg-amber-100'}
                    text={todoOk ? 'text-emerald-800' : 'text-amber-900'}
                    border={todoOk ? 'border-emerald-200' : 'border-amber-200'}
                    className="text-[10px]"
                  >
                    {todoOk ? 'Completa' : 'Revisar observaciones'}
                  </Badge>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-700 pt-0.5">
                  <span>
                    Seguridad:{' '}
                    <strong className={segNoCumple > 0 ? 'text-red-700' : 'text-zinc-900'}>
                      {seguridadRespuestas.length > 0
                        ? segNoCumple > 0
                          ? `${segNoCumple} no cumple`
                          : `${seguridadRespuestas.length} OK`
                        : 'Sin registro'}
                    </strong>
                  </span>
                  <span>
                    Checklist:{' '}
                    <strong className={chkObservados > 0 ? 'text-amber-800' : 'text-zinc-900'}>
                      {checklistRespuestas.length > 0
                        ? chkObservados > 0
                          ? `${chkObservados} observado(s) de ${checklistRespuestas.length}`
                          : `${checklistRespuestas.length}/${checklistRespuestas.length} OK`
                        : 'Sin ítems'}
                    </strong>
                  </span>
                  <span>
                    Evidencia fotográfica: <strong className="text-zinc-900">{fotosCount}</strong>
                  </span>
                  <span>
                    Firma cliente:{' '}
                    <strong className={tieneFirma ? 'text-emerald-700' : 'text-amber-800'}>
                      {tieneFirma ? 'Registrada' : 'Pendiente'}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {ot.estado === 'PRECIERRE' && (
                  <Button size="sm" onClick={() => setIsTransicionOpen(true)}>
                    Aprobar / Cambiar Estado
                  </Button>
                )}
                {['COMPLETADA', 'CERRADA'].includes(ot.estado) && (
                  <Button size="sm" variant="secondary" isLoading={reabriendo} onClick={handleReabrirGarantia}>
                    Reabrir Orden
                  </Button>
                )}
              </div>
            </div>
          </Card>
        );
      })()}

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left Column: Details card */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          <Card className="flex flex-col gap-4">
            <div className="flex justify-between items-start gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-zinc-950 font-mono tracking-tight">
                    Código Interno: {ot.codigo_interno}
                  </span>
                  {ot.codigo_externo && (
                    <span className="text-xs font-semibold font-mono text-zinc-700 bg-zinc-100 border border-zinc-200 px-2 py-0.5 rounded-md">
                      OT Cliente: {ot.codigo_externo}
                    </span>
                  )}
                </div>
                <h1 className="text-lg font-bold text-zinc-950 mt-1.5">{ot.titulo}</h1>
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <Badge bg={prioColor.bg} text={prioColor.text} border={prioColor.border} className="capitalize">
                  Prioridad {PRIORIDAD_LABELS[ot.prioridad]}
                </Badge>
                <Badge bg={stateColor.bg} text={stateColor.text} border={stateColor.border}>
                  {ESTADO_LABELS[ot.estado]}
                </Badge>
              </div>
            </div>

            <div className="border-t border-zinc-100 pt-4 grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
              <div>
                <span className="font-semibold text-zinc-600 block mb-1">Cliente Contratante</span>
                <span className="text-zinc-900 font-medium">{ot.cliente.nombre}</span>
              </div>
              {user?.rol !== 'operador' && (
                <div>
                  <span className="font-semibold text-zinc-600 block mb-1">RUC Cliente</span>
                  <span className="text-zinc-900 font-medium">{ot.cliente.ruc}</span>
                </div>
              )}
              <div>
                <span className="font-semibold text-zinc-600 block mb-1">Tipo de Orden</span>
                <span className="text-teal-800 font-semibold inline-flex items-center gap-1 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md text-[11px]">
                  {ot.plantillas && ot.plantillas.length > 0 ? ot.plantillas.map(p => p.titulo).join(', ') : (ot.plantilla?.titulo || 'Mantto General')}
                </span>
              </div>
              {/* Canal de Ingesta oculto en v1.0: no hay canales de ingesta reales. */}
              {ot.codigo_externo && (
                <div>
                  <span className="font-semibold text-zinc-600 block mb-1">Código del Cliente</span>
                  <span className="text-zinc-900 font-medium font-mono">{ot.codigo_externo}</span>
                </div>
              )}
              {ot.prioridad_origen && (
                <div>
                  <span className="font-semibold text-zinc-600 block mb-1">Prioridad Original</span>
                  <span className="text-zinc-900 font-medium uppercase">{ot.prioridad_origen}</span>
                </div>
              )}
              <div>
                <span className="font-semibold text-zinc-600 block mb-1">Técnico Asignado</span>
                <span className="font-semibold text-teal-700">
                  {ot.tecnico_asignado ? ot.tecnico_asignado.nombre : 'Sin Técnico Asignado'}
                </span>
              </div>
            </div>

            {ot.descripcion && (
              <div className="border-t border-zinc-100 pt-4 flex flex-col gap-1.5">
                <span className="text-xs font-semibold text-zinc-600">Descripción del Trabajo / Comentario</span>
                <p className="text-xs text-zinc-800 leading-relaxed whitespace-pre-wrap bg-zinc-50 border border-zinc-100 p-3 rounded-lg">
                  {ot.descripcion}
                </p>
              </div>
            )}

            <RepuestosPendientesPanel
              otId={otId}
              estadoOt={ot.estado}
              puedeGestionar={user?.rol !== 'tecnico'}
              onCambio={fetchAllOTDetails}
            />

            {/* Plantillas Asociadas */}
            {(ot.plantillas?.length > 0) && (
              <div className="border-t border-zinc-100 pt-4 flex flex-col gap-2">
                <span className="text-xs font-semibold text-zinc-500">
                  Plantillas de Trabajo Asociadas ({ot.plantillas.length})
                </span>
                <div className="flex flex-wrap gap-2">
                  {ot.plantillas.map((p, idx) => (
                    <span
                      key={p.id}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                        idx === 0 ? 'bg-sky-50 text-sky-800 border-sky-200' :
                        idx === 1 ? 'bg-amber-50 text-amber-800 border-amber-200' :
                        'bg-teal-50 text-teal-800 border-teal-200'
                      }`}
                    >
                      {p.titulo}
                      <span className="text-[10px] opacity-70 tabular-nums">({p.tiempo_estimado_minutos} min)</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </Card>

          {/* Resumen de Ejecución en Campo */}
          {(ot.fecha_salida || checklistRespuestas.length > 0 || repuestosUsados.length > 0 || ot.firma_cliente) && (
            <Card className="flex flex-col gap-5 p-5 border border-zinc-200">
              <h3 className="text-sm font-semibold text-zinc-900 border-b border-zinc-100 pb-2">
                Resumen de Ejecución en Campo
              </h3>
              
              {/* Telemetría GPS e Hitos de Tiempo */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs bg-zinc-50 p-3.5 rounded-xl border border-zinc-200">
                {ot.fecha_salida && (
                  <div>
                    <span className="font-semibold text-zinc-500 block mb-0.5">Salida a Traslado</span>
                    <span className="text-zinc-800 font-medium tabular-nums">
                      {new Date(ot.fecha_salida).toLocaleString('es-PE')}
                    </span>
                    {ot.latitud_salida !== null && (
                      <span className="block text-[10px] text-zinc-400 font-mono mt-0.5">
                        GPS: {ot.latitud_salida}, {ot.longitud_salida}
                      </span>
                    )}
                  </div>
                )}
                {ot.fecha_llegada && (
                  <div>
                    <span className="font-semibold text-zinc-500 block mb-0.5">Llegada al Sitio</span>
                    <span className="text-zinc-800 font-medium tabular-nums">
                      {new Date(ot.fecha_llegada).toLocaleString('es-PE')}
                    </span>
                    {ot.latitud_llegada !== null && (
                      <span className="block text-[10px] text-zinc-400 font-mono mt-0.5">
                        GPS: {ot.latitud_llegada}, {ot.longitud_llegada}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Respuestas del Checklist */}
              {checklistRespuestas.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wide">Resultados del Checklist</span>
                  <div className="flex flex-col gap-2 bg-white rounded-lg">
                    {checklistRespuestas.map((ans, idx) => (
                      <div key={idx} className="flex flex-col gap-1.5 p-2.5 bg-zinc-50/50 rounded-lg border border-zinc-100 text-xs">
                        <div className="flex justify-between items-center">
                          <span className="font-semibold text-zinc-700 max-w-[240px]">
                            {ans.pregunta || ans.plantilla_item?.pregunta || getQuestionText(ans.plantilla_item_id)}
                          </span>
                          <span className="text-zinc-900 font-bold flex items-center gap-2">
                            {typeof ans.valor_booleano === 'boolean' && (ans.valor_booleano ? 'SÍ' : 'NO')}
                            {ans.valor_numerico !== null && ans.valor_numerico !== undefined && ans.valor_numerico}
                            {ans.ruta_foto && (
                              <a
                                href={getFileUrl(ans.ruta_foto)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-teal-600 font-semibold hover:underline"
                              >
                                Ver Foto
                              </a>
                            )}
                            {ans.foto_antes && (
                              <a
                                href={getFileUrl(ans.foto_antes)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-teal-600 font-semibold hover:underline"
                              >
                                Antes
                              </a>
                            )}
                            {ans.foto_despues && (
                              <a
                                href={getFileUrl(ans.foto_despues)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-teal-600 font-semibold hover:underline"
                              >
                                Después
                              </a>
                            )}
                          </span>
                        </div>
                        {ans.valor_texto && (
                          <div className="text-[11px] text-zinc-600 bg-white p-2 rounded border border-zinc-200/80">
                            <span className="font-semibold text-zinc-700">Nota del trabajo:</span> {ans.valor_texto}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Materiales Consumidos */}
              {repuestosUsados.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wide">Materiales y Repuestos Utilizados</span>
                  <div className="flex flex-col gap-1.5 bg-white rounded-lg">
                    {repuestosUsados.map((rep, idx) => (
                      <div key={idx} className="flex flex-col gap-2 p-2.5 bg-zinc-50/50 rounded-lg border border-zinc-100">
                        <div className="flex justify-between items-center text-xs">
                          <div className="flex flex-col">
                            <span className="font-semibold text-zinc-700">{rep.material.nombre}</span>
                            <span className="text-[10px] text-zinc-400 font-mono">Código: {rep.material.codigo}</span>
                          </div>
                          <Badge bg="bg-teal-50" text="text-teal-700" border="border-teal-200">
                            Cant: {parseFloat(String(rep.cantidad))} {rep.material.unidad_medida}
                          </Badge>
                        </div>
                        {(rep.foto_antes || rep.foto_despues) && (
                          <div className="flex gap-4 text-[10px] pt-1.5 border-t border-zinc-100 mt-1">
                            {rep.foto_antes && (
                              <a
                                href={getFileUrl(rep.foto_antes)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-teal-700 font-semibold hover:underline"
                              >
                                Ver evidencia antes
                              </a>
                            )}
                            {rep.foto_despues && (
                              <a
                                href={getFileUrl(rep.foto_despues)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-teal-700 font-semibold hover:underline"
                              >
                                Ver evidencia después
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Respuestas del Checklist de Seguridad Obligatorio */}
              {seguridadRespuestas.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wide">
                    Validaciones de Seguridad en Campo
                  </span>
                  <div className="flex flex-col gap-2 bg-white rounded-lg">
                    {seguridadRespuestas.map((ans, idx) => (
                      <div key={idx} className="flex justify-between items-start gap-3 text-xs p-2.5 bg-zinc-50/50 rounded-lg border border-zinc-100">
                        <div className="flex flex-col gap-1 min-w-0">
                          <span className="font-semibold text-zinc-700">{ans.seguridad_item?.pregunta}</span>
                          {ans.cumple === false && (ans.justificacion || ans.motivo_no_cumplimiento) && (
                            <span className="text-[10px] text-orange-700 bg-orange-50 border border-orange-100 rounded px-1.5 py-0.5 mt-1 block">
                              <strong>Justificación NO cumple:</strong> &ldquo;{ans.justificacion || ans.motivo_no_cumplimiento}&rdquo;
                            </span>
                          )}
                        </div>
                        <Badge
                          bg={ans.cumple === true ? 'bg-emerald-50' : ans.cumple === false ? 'bg-red-50' : 'bg-zinc-100'}
                          text={ans.cumple === true ? 'text-emerald-700' : ans.cumple === false ? 'text-red-700' : 'text-zinc-600'}
                          border={ans.cumple === true ? 'border-emerald-200' : ans.cumple === false ? 'border-red-200' : 'border-zinc-300'}
                          className="font-bold uppercase tracking-wider text-[9px]"
                        >
                          {ans.cumple === true ? 'Cumple' : ans.cumple === false ? 'No cumple' : 'No aplica'}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wide">
                      Protocolo de Seguridad en Campo
                    </span>
                    <span className="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full">
                      Pendiente en campo
                    </span>
                  </div>
                  <div className="p-3 bg-amber-50/40 rounded-xl border border-amber-200/60 text-xs text-amber-900">
                    El técnico debe validar el protocolo de seguridad y EPP en su vista móvil antes de iniciar labores.
                  </div>
                </div>
              )}

              {/* Encuesta de Calidad de Servicio */}
              {encuestas.length > 0 && (
                <div className="flex flex-col gap-2.5">
                  <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wide">Encuesta de Calidad de Servicio</span>
                  <div className="flex flex-col gap-2.5 bg-white rounded-lg">
                    {encuestas.map((enc, idx) => (
                      <div key={idx} className="flex flex-col gap-1.5 p-3 bg-zinc-50/50 rounded-lg border border-zinc-100">
                        <div className="flex items-center gap-2">
                          <span className="text-zinc-600 font-bold text-xs">Calificación:</span>
                          <span className="text-amber-600 font-bold text-xs tabular-nums">
                            {enc.calificacion} / 5
                          </span>
                        </div>
                        {enc.comentarios && (
                          <p className="text-xs text-zinc-600 bg-white border border-zinc-100 p-2 rounded leading-relaxed italic">
                            &ldquo;{enc.comentarios}&rdquo;
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Firma de Cliente */}
              {ot.firma_cliente && (
                <div className="flex flex-col gap-4 border-t border-zinc-100 pt-4">
                  <div>
                    <span className="text-[11px] font-bold text-zinc-500 uppercase tracking-wide block mb-2">Conformidad del Cliente</span>
                    <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 flex flex-col gap-2 text-xs text-zinc-700 max-w-md">
                      {ot.firma_nombre_cliente && (
                        <p><strong>Nombre:</strong> {ot.firma_nombre_cliente}</p>
                      )}
                      {ot.firma_documento_cliente && (
                        <p><strong>Documento:</strong> {ot.firma_documento_cliente}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-4 items-start flex-wrap">
                    <div>
                      <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wide block mb-1">Firma Digital</span>
                      <div className="border border-zinc-200 rounded-xl overflow-hidden bg-white max-w-xs p-2.5 shadow-sm">
                        <img src={getFileUrl(ot.firma_cliente)} alt="Firma del Cliente" className="max-h-24 object-contain mx-auto" />
                      </div>
                    </div>

                    {ot.firma_foto_evidencia && (
                      <div>
                        <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wide block mb-1">Foto de Evidencia de Cierre</span>
                        <div className="border border-zinc-200 rounded-xl overflow-hidden bg-white max-w-xs p-2.5 shadow-sm">
                          <img src={getFileUrl(ot.firma_foto_evidencia)} alt="Evidencia Cierre" className="max-h-24 object-contain mx-auto" />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Technical Notes / Bitácora Section */}
          <Card className="flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900">Bitácora y Detalles Escritos de la OT</h3>
              <span className="text-xs font-mono text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200">
                {notas.length} notas
              </span>
            </div>

            {/* Note form */}
            <form onSubmit={handleAgregarNota} className="flex flex-col gap-3">
              {notaError && (
                <div className="p-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
                  {notaError}
                </div>
              )}
              {/* Plantillas rápidas */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] text-zinc-400 font-medium">Sugerencias:</span>
                {[
                  'Instrucción para campo',
                  'Incidencia detectada',
                  'Diagnóstico previo',
                  'Aprobación de cambio',
                ].map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setNuevaNota((prev) => (prev ? `${prev}\n${chip}: ` : `${chip}: `))}
                    className="text-[10px] font-medium px-2 py-0.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-full border border-zinc-200 transition-colors cursor-pointer"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                placeholder="Escriba un detalle técnico, indicación para campo o nota de avance..."
                className="w-full px-3 py-2 text-xs text-zinc-800 bg-white border border-zinc-200 focus:ring-teal-500 rounded-lg shadow-2xs placeholder-zinc-400 focus:outline-none focus:ring-1 focus:border-transparent transition-all"
                value={nuevaNota}
                onChange={(e) => setNuevaNota(e.target.value)}
                required
              />

              {user?.rol !== 'tecnico' && (
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setNotaInterna(false)}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                        !notaInterna ? 'bg-white text-teal-800 shadow-2xs' : 'text-zinc-500 hover:text-zinc-800'
                      }`}
                    >
                      Compartida con técnico
                    </button>
                    <button
                      type="button"
                      onClick={() => setNotaInterna(true)}
                      className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                        notaInterna ? 'bg-amber-100 text-amber-900 shadow-2xs' : 'text-zinc-500 hover:text-zinc-800'
                      }`}
                    >
                      Solo interna
                    </button>
                  </div>
                  <Button type="submit" size="sm" isLoading={notaLoading}>
                    Guardar Detalle
                  </Button>
                </div>
              )}

              {user?.rol === 'tecnico' && (
                <Button type="submit" size="sm" isLoading={notaLoading} className="self-end">
                  Guardar Detalle
                </Button>
              )}
            </form>

            {/* Notes list */}
            <div className="flex flex-col gap-3 max-h-[400px] overflow-y-auto pr-1">
              {notas.length === 0 ? (
                <span className="text-xs text-zinc-400 italic text-center py-4">
                  No hay notas técnicas registradas en esta orden.
                </span>
              ) : (
                notas.map((n) => {
                  const isTech = n.usuario?.rol === 'tecnico';
                  const isCoord = n.usuario?.rol === 'operador' || n.usuario?.rol === 'admin';

                  return (
                    <div
                      key={n.id}
                      className={`p-3 rounded-lg border text-xs leading-relaxed ${
                        n.es_interna
                          ? 'bg-amber-50/60 border-amber-200/80'
                          : isTech
                          ? 'bg-emerald-50/50 border-emerald-200/80'
                          : 'bg-zinc-50/50 border-zinc-200/60'
                      }`}
                    >
                      <div className="flex justify-between items-center mb-1.5 text-[10px] gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-zinc-800">
                            {n.usuario?.nombre || 'Sistema'}
                          </span>
                          {isTech && (
                            <span className="text-[9px] font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 rounded-sm">
                              Técnico de campo
                            </span>
                          )}
                          {isCoord && (
                            <span className="text-[9px] font-bold text-sky-800 bg-sky-100 border border-sky-300 px-1.5 py-0.5 rounded-sm">
                              Coordinación
                            </span>
                          )}
                          {n.es_interna && (
                            <span className="text-[9px] font-bold text-amber-700 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded-sm uppercase tracking-wide">
                              Interna
                            </span>
                          )}
                        </div>
                        <span className="text-zinc-400">
                          {new Date(n.created_at).toLocaleString('es-ES', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                            hour12: true,
                          })}
                        </span>
                      </div>
                      <p className="text-zinc-800 whitespace-pre-wrap">{n.contenido}</p>
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          {/* Protocolos de Seguridad Requeridos (al final, debajo de Bitácora) */}
          {ot.plantillas_seguridad && ot.plantillas_seguridad.length > 0 && (
            <Card className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">
                  Protocolos de Seguridad Requeridos ({ot.plantillas_seguridad.length})
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {ot.plantillas_seguridad.map((ps) => (
                  <span
                    key={ps.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200"
                  >
                    <span>{ps.titulo}</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200/60 text-amber-900 uppercase">
                      {ps.categoria}
                    </span>
                  </span>
                ))}
              </div>
            </Card>
          )}
        </div>

        {/* Right Column: Files & Timeline */}
        <div className="flex flex-col gap-6">
          
          {/* Attachments card */}
          <Card className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold text-zinc-900">Documentos Adjuntos</h3>

            {/* File upload form */}
            <form onSubmit={handleUploadAdjunto} className="flex flex-col gap-3">
              {uploadError && (
                <div className="p-2 bg-red-50 border border-red-200 rounded-md text-[10px] text-red-700 font-medium">
                  {uploadError}
                </div>
              )}

              <input
                id="adjunto-file-input"
                type="file"
                onChange={handleFileChange}
                className="text-xs text-zinc-500 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-[10px] file:font-semibold file:bg-zinc-100 file:text-zinc-700 hover:file:bg-zinc-200 cursor-pointer w-full border border-dashed border-zinc-200 rounded-lg p-1.5 bg-zinc-50/50"
                accept=".png,.jpg,.jpeg,.pdf,.txt"
              />

              <Button type="submit" size="sm" isLoading={uploadLoading} disabled={!uploadFile} className="w-full">
                Subir Archivo
              </Button>
            </form>

            {/* Files list */}
            <div className="flex flex-col gap-2 mt-2">
              {adjuntos.length === 0 ? (
                <span className="text-xs text-zinc-400 italic text-center py-2">
                  Sin archivos adjuntos.
                </span>
              ) : (
                adjuntos.map((file) => (
                  <div
                    key={file.id}
                    className="p-2 border border-zinc-100 bg-white rounded-lg flex items-center justify-between gap-3 text-xs hover:border-zinc-200 transition-colors"
                  >
                    <div className="min-w-0">
                      <span className="font-semibold text-zinc-800 block truncate max-w-[120px]" title={file.nombre_archivo}>
                        {file.nombre_archivo}
                      </span>
                      <span className="text-[9px] text-zinc-400 block mt-0.5">
                        {new Date(file.created_at).toLocaleDateString('es-ES')}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={getFileUrl(file.ruta || file.url_publica || null)}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={file.nombre_archivo}
                        className="text-[10px] text-teal-700 hover:text-teal-900 font-semibold hover:bg-teal-50 border border-teal-200 px-2 py-1 rounded-md transition-colors"
                      >
                        Descargar
                      </a>
                      {isOperator && (
                        <button
                          type="button"
                          onClick={() => handleEliminarAdjunto(file)}
                          aria-label={`Eliminar ${file.nombre_archivo}`}
                          className="text-[10px] text-red-600 hover:text-red-800 font-semibold hover:bg-red-50 border border-red-200 px-2 py-1 rounded-md transition-colors cursor-pointer"
                        >
                          Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          {/* Immutable events log */}
          <Card className="flex flex-col gap-4 flex-1">
            <h3 className="text-sm font-semibold text-zinc-900">Historial de Auditoría</h3>

            <div className="relative border-l border-zinc-200 pl-4 ml-2 flex flex-col gap-5 max-h-[350px] overflow-y-auto pr-1">
              {eventos.length === 0 ? (
                <span className="text-xs text-zinc-400 italic text-center py-4">
                  Sin eventos registrados.
                </span>
              ) : (
                eventos.map((ev) => {
                  const showFullTime = Boolean(expandedEventIds[ev.id]);
                  return (
                  <div key={ev.id} className="relative text-xs leading-relaxed">
                    {/* Circle marker */}
                    <span className="absolute -left-[21px] top-1.5 w-2 h-2 rounded-full bg-zinc-300 border border-white" />
                    
                    <div className="flex justify-between items-center text-[11px] text-zinc-500 mb-0.5 gap-2">
                      <span className="font-semibold text-zinc-700">
                        {ev.usuario?.nombre || 'Sistema'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedEventIds((prev) => ({ ...prev, [ev.id]: !prev[ev.id] }))
                        }
                        title="Clic para ver fecha y hora exacta"
                        className="font-mono text-[11px] text-zinc-500 hover:text-teal-700 hover:underline cursor-pointer tabular-nums shrink-0"
                      >
                        {showFullTime
                          ? new Date(ev.created_at).toLocaleString('es-PE', {
                              day: '2-digit',
                              month: '2-digit',
                              year: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              hour12: true,
                            })
                          : new Date(ev.created_at).toLocaleDateString('es-PE', {
                              day: '2-digit',
                              month: '2-digit',
                            })}
                      </button>
                    </div>
                    <p className="text-zinc-800">
                      Estado: <span className="font-semibold">{ESTADO_LABELS[ev.estado_nuevo]}</span>
                      {ev.estado_anterior && (
                        <span className="text-zinc-500 text-[11px]"> (antes: {ESTADO_LABELS[ev.estado_anterior]})</span>
                      )}
                    </p>
                    {ev.comentario && (
                      <p className="text-[11px] text-zinc-600 italic mt-0.5">
                        &ldquo;{ev.comentario}&rdquo;
                      </p>
                    )}
                  </div>
                  );
                })
              )}
            </div>
          </Card>

          {/* Protocolos de Seguridad Requeridos (al final, debajo de Bitácora) */}
          {ot.plantillas_seguridad && ot.plantillas_seguridad.length > 0 && (
            <Card className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-zinc-900">
                  Protocolos de Seguridad Requeridos ({ot.plantillas_seguridad.length})
                </h3>
              </div>
              <div className="flex flex-wrap gap-2">
                {ot.plantillas_seguridad.map((ps) => (
                  <span
                    key={ps.id}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200"
                  >
                    <span>{ps.titulo}</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-200/60 text-amber-900 uppercase">
                      {ps.categoria}
                    </span>
                  </span>
                ))}
              </div>
            </Card>
          )}
        </div>

      </div>

      {/* Assignment Modal Hook */}
      {isAsignarOpen && ot && (
        <AsignarModal
          isOpen={isAsignarOpen}
          onClose={() => setIsAsignarOpen(false)}
          otId={ot.id}
          empresaId={ot.empresa_id}
          onSuccess={fetchAllOTDetails}
        />
      )}

      {/* Transition Modal Hook */}
      {isTransicionOpen && ot && (
        <TransicionModal
          isOpen={isTransicionOpen}
          onClose={() => setIsTransicionOpen(false)}
          otId={ot.id}
          estadoActual={ot.estado}
          onSuccess={fetchAllOTDetails}
        />
      )}

      {/* Informe PDF Modal Hook */}
      {isInformeOpen && ot && (
        <InformePdfModal
          isOpen={isInformeOpen}
          onClose={() => setIsInformeOpen(false)}
          ot={ot}
          empresaNombre={empresaInfo?.nombre}
          empresaRuc={empresaInfo?.ruc}
          checklistRespuestas={checklistRespuestas}
          repuestosUsados={repuestosUsados}
          seguridadRespuestas={seguridadRespuestas}
          notas={notas}
          eventos={eventos}
          encuesta={encuestas[0] ?? null}
          getFileUrl={getFileUrl}
        />
      )}

      {/* Editar OT Modal Hook */}
      {isEditarOpen && ot && (
        <EditarOtModal
          isOpen={isEditarOpen}
          onClose={() => setIsEditarOpen(false)}
          ot={ot}
          onSuccess={fetchAllOTDetails}
        />
      )}
    </div>
  );
}
