'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { urlDeArchivo } from '@/lib/files';
import { useToast } from '@/components/ui/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { ESTADO_LABELS, PRIORIDAD_LABELS } from '@/lib/constants';
import { OrdenTrabajo, OTNota, PlantillaTrabajo } from '@/types';
import {
  cacheOtDetail,
  enqueueOutboxAction,
  getCachedOtDetail,
  isBrowserOnline,
  isLikelyNetworkError,
} from '@/lib/offline-sync';
import { SyncStatusBar } from '@/components/tecnico/SyncStatusBar';

interface SeguridadItem {
  id: number;
  pregunta: string;
  requerido: boolean;
}

export default function TecnicoOrdenDetallePage() {
  const params = useParams();
  const router = useRouter();
  const id = Number(params?.id);
  const toast = useToast();

  const [ot, setOt] = useState<OrdenTrabajo | null>(null);
  const [notas, setNotas] = useState<OTNota[]>([]);
  const [seguridadItems, setSeguridadItems] = useState<SeguridadItem[]>([]);
  const [segResp, setSegResp] = useState<Record<number, boolean>>({});
  const [checklistResp, setChecklistResp] = useState<Record<number, boolean>>({});

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);

  // Notes & photo evidence
  const [nuevaNota, setNuevaNota] = useState('');
  const [savingNota, setSavingNota] = useState(false);
  const [fotoEvidenciaRuta, setFotoEvidenciaRuta] = useState('');
  const [pendingFotoId, setPendingFotoId] = useState<string | null>(null);
  const [uploadingFoto, setUploadingFoto] = useState(false);

  // Client signature
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [firmaNombre, setFirmaNombre] = useState('');
  const [firmaDocumento, setFirmaDocumento] = useState('');
  const [comentarioCierre, setComentarioCierre] = useState('');

  // Reject order modal
  const [showRechazarModal, setShowRechazarModal] = useState(false);
  const [motivoRechazo, setMotivoRechazo] = useState('');
  const [rechazando, setRechazando] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [otData, notasData, segData] = await Promise.all([
        apiFetch<OrdenTrabajo>(`/ordenes/${id}`),
        apiFetch<OTNota[]>(`/ordenes/${id}/notas`).catch(() => []),
        apiFetch<SeguridadItem[]>(`/tecnico/ordenes/${id}/seguridad`).catch(() => []),
      ]);
      const notasList = Array.isArray(notasData) ? notasData : [];
      const segList = Array.isArray(segData) ? segData : [];
      setOt(otData);
      setNotas(notasList);
      setSeguridadItems(segList);
      await cacheOtDetail({ otId: id, ot: otData, notas: notasList, seguridadItems: segList });

      // Default required checks unchecked until tapped
      setSegResp((prev) => {
        const next = { ...prev };
        for (const item of segList) {
          if (next[item.id] === undefined) next[item.id] = false;
        }
        return next;
      });
    } catch (err) {
      if (isLikelyNetworkError(err)) {
        const cached = await getCachedOtDetail(id);
        if (cached) {
          setOt(cached.ot);
          setNotas(cached.notas);
          setSeguridadItems(cached.seguridadItems);
          setSegResp((prev) => {
            const next = { ...prev };
            for (const item of cached.seguridadItems) {
              if (next[item.id] === undefined) next[item.id] = false;
            }
            return next;
          });
          setError(null);
          return;
        }
      }
      setError(err instanceof Error ? err.message : 'No se pudo cargar la orden.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    Promise.resolve().then(() => loadData());
  }, [loadData]);

  const checklistItems = React.useMemo(() => {
    const items: { id: number; pregunta: string; requerido: boolean }[] = [];
    const plantillas = (ot?.plantillas ?? []) as PlantillaTrabajo[];
    for (const p of plantillas) {
      if (Array.isArray(p.items)) {
        for (const it of p.items) {
          items.push({ id: it.id, pregunta: it.pregunta, requerido: it.requerido });
        }
      }
    }
    return items;
  }, [ot]);

  const getCoords = (): Promise<{ lat: number | null; lng: number | null; denied?: boolean }> =>
    new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve({ lat: null, lng: null });
        return;
      }

      const requestPosition = (highAccuracy: boolean, timeout: number, maximumAge: number) =>
        new Promise<{ lat: number; lng: number }>((res, rej) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => res({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
            (err) => rej(err),
            { enableHighAccuracy: highAccuracy, timeout, maximumAge }
          );
        });

      requestPosition(true, 12000, 0)
        .then((coords) => resolve(coords))
        .catch((err: GeolocationPositionError) => {
          // PERMISSION_DENIED (1): don't retry
          if (err?.code === 1) {
            resolve({ lat: null, lng: null, denied: true });
            return;
          }
          // Fallback to network/cell geolocation (useful indoors on mobile)
          requestPosition(false, 8000, 30000)
            .then((coords) => resolve(coords))
            .catch(() => resolve({ lat: null, lng: null }));
        });
    });

  const handleIniciarTraslado = async () => {
    setActionLoading(true);
    try {
      const { lat, lng, denied } = await getCoords();
      const payload = { latitud_salida: lat, longitud_salida: lng };

      const applyLocalSalida = async () => {
        if (!ot) return;
        const updatedOt: OrdenTrabajo = {
          ...ot,
          estado: 'EN_EJECUCION',
          fecha_salida: new Date().toISOString(),
          latitud_salida: lat,
          longitud_salida: lng,
        };
        setOt(updatedOt);
        await cacheOtDetail({ otId: id, ot: updatedOt, notas, seguridadItems });
      };

      if (!isBrowserOnline()) {
        await enqueueOutboxAction({ otId: id, type: 'salida', payload });
        await applyLocalSalida();
        toast.info('Sin conexión: traslado guardado localmente para sincronizar.');
        return;
      }

      try {
        await apiFetch(`/tecnico/ordenes/${id}/salida`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await enqueueOutboxAction({ otId: id, type: 'salida', payload });
          await applyLocalSalida();
          toast.info('Sin conexión: traslado guardado localmente para sincronizar.');
          return;
        }
        throw err;
      }

      if (lat !== null && lng !== null) {
        toast.success('Traslado iniciado con ubicación registrada.');
      } else if (denied) {
        toast.info('Traslado iniciado sin GPS. Habilita el permiso de ubicación en tu celular.');
      } else {
        toast.success('Traslado iniciado.');
      }
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar la salida.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRegistrarLlegada = async () => {
    setActionLoading(true);
    try {
      const { lat, lng, denied } = await getCoords();
      const payload = { latitud_llegada: lat, longitud_llegada: lng };

      const applyLocalLlegada = async () => {
        if (!ot) return;
        const updatedOt: OrdenTrabajo = {
          ...ot,
          estado: 'EN_EJECUCION',
          fecha_llegada: new Date().toISOString(),
          latitud_llegada: lat,
          longitud_llegada: lng,
        };
        setOt(updatedOt);
        await cacheOtDetail({ otId: id, ot: updatedOt, notas, seguridadItems });
      };

      if (!isBrowserOnline()) {
        await enqueueOutboxAction({ otId: id, type: 'llegada', payload });
        await applyLocalLlegada();
        toast.info('Sin conexión: llegada guardada localmente para sincronizar.');
        return;
      }

      try {
        await apiFetch(`/tecnico/ordenes/${id}/llegada`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await enqueueOutboxAction({ otId: id, type: 'llegada', payload });
          await applyLocalLlegada();
          toast.info('Sin conexión: llegada guardada localmente para sincronizar.');
          return;
        }
        throw err;
      }

      if (lat !== null && lng !== null) {
        toast.success('Llegada confirmada con ubicación registrada.');
      } else if (denied) {
        toast.info('Llegada confirmada sin GPS. Habilita el permiso de ubicación en tu celular.');
      } else {
        toast.success('Llegada confirmada.');
      }
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar la llegada.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleAddNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaNota.trim()) return;
    setSavingNota(true);
    const contenido = nuevaNota.trim();
    const payload = { contenido, es_interna: false };

    const applyLocalNota = async () => {
      const localNota: OTNota = {
        id: -Date.now(),
        ot_id: id,
        usuario: null,
        contenido: `${contenido} (pendiente de sincronizar)`,
        es_interna: false,
        created_at: new Date().toISOString(),
      };
      const nextNotas = [localNota, ...notas];
      setNotas(nextNotas);
      setNuevaNota('');
      if (ot) await cacheOtDetail({ otId: id, ot, notas: nextNotas, seguridadItems });
    };

    try {
      if (!isBrowserOnline()) {
        await enqueueOutboxAction({ otId: id, type: 'nota', payload });
        await applyLocalNota();
        toast.info('Sin conexión: nota guardada localmente para sincronizar.');
        return;
      }

      try {
        await apiFetch(`/ordenes/${id}/notas`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await enqueueOutboxAction({ otId: id, type: 'nota', payload });
          await applyLocalNota();
          toast.info('Sin conexión: nota guardada localmente para sincronizar.');
          return;
        }
        throw err;
      }

      setNuevaNota('');
      toast.success('Nota guardada.');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar la nota.');
    } finally {
      setSavingNota(false);
    }
  };

  const handleUploadFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFoto(true);

    const queueOfflinePhoto = async () => {
      const queued = await enqueueOutboxAction({
        otId: id,
        type: 'foto',
        payload: {},
        fileBlob: file,
        fileName: file.name,
      });
      setPendingFotoId(queued.id);
      setFotoEvidenciaRuta(URL.createObjectURL(file));
      toast.info('Sin conexión: foto guardada en caché local para sincronizar.');
    };

    try {
      if (!isBrowserOnline()) {
        await queueOfflinePhoto();
        return;
      }

      const fd = new FormData();
      fd.append('file', file);
      try {
        const res = await fetch(`/api/tecnico/ordenes/${id}/upload-foto`, {
          method: 'POST',
          body: fd,
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.detail || json.error || 'Error subiendo foto');
        setPendingFotoId(null);
        setFotoEvidenciaRuta(json.ruta);
        toast.success('Foto cargada.');
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await queueOfflinePhoto();
          return;
        }
        throw err;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo subir la foto.');
    } finally {
      setUploadingFoto(false);
    }
  };

  // Canvas signature handlers
  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasPoint(e);
    ctx.strokeStyle = '#121A19';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    isDrawingRef.current = true;
    setHasStroke(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const { x, y } = getCanvasPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
  };

  const handleCerrarOrden = async () => {
    if (!firmaNombre.trim() || !firmaDocumento.trim()) {
      toast.error('Ingrese el nombre y documento de quien firma.');
      return;
    }
    if (!hasStroke || !canvasRef.current) {
      toast.error('Se requiere la firma del cliente para cerrar la orden.');
      return;
    }

    // Validate required security items
    for (const item of seguridadItems) {
      if (item.requerido && !segResp[item.id]) {
        toast.error(`Confirme el requisito de seguridad: ${item.pregunta}`);
        return;
      }
    }

    // Validate required checklist items
    for (const item of checklistItems) {
      if (item.requerido && !checklistResp[item.id]) {
        toast.error(`Complete el ítem obligatorio: ${item.pregunta}`);
        return;
      }
    }

    setActionLoading(true);
    const segPayload = {
      respuestas: seguridadItems.map((it) => ({
        seguridad_item_id: it.id,
        cumple: Boolean(segResp[it.id]),
      })),
    };
    const checklistPayload = {
      respuestas: checklistItems
        .filter((it) => checklistResp[it.id])
        .map((it) => ({
          plantilla_item_id: it.id,
          valor_booleano: true,
        })),
    };
    const firmaBase64 = canvasRef.current.toDataURL('image/png');
    const cerrarPayload: Record<string, unknown> = {
      firma_base64: firmaBase64,
      firma_nombre_cliente: firmaNombre.trim(),
      firma_documento_cliente: firmaDocumento.trim(),
      firma_foto_evidencia: pendingFotoId ? undefined : fotoEvidenciaRuta || undefined,
      comentario: comentarioCierre.trim() || undefined,
      ...(pendingFotoId ? { _pendingFotoId: pendingFotoId } : {}),
    };

    const queueOfflineClose = async () => {
      if (seguridadItems.length > 0) {
        await enqueueOutboxAction({ otId: id, type: 'seguridad', payload: segPayload });
      }
      if (checklistItems.length > 0) {
        await enqueueOutboxAction({ otId: id, type: 'checklist', payload: checklistPayload });
      }
      await enqueueOutboxAction({ otId: id, type: 'cerrar', payload: cerrarPayload });
      if (ot) {
        const updatedOt: OrdenTrabajo = {
          ...ot,
          estado: 'COMPLETADA',
          fecha_cierre: new Date().toISOString(),
          firma_nombre_cliente: firmaNombre.trim(),
          firma_documento_cliente: firmaDocumento.trim(),
        };
        setOt(updatedOt);
        await cacheOtDetail({ otId: id, ot: updatedOt, notas, seguridadItems });
      }
      toast.info('Sin conexión: cierre y firma guardados localmente. Se enviarán al reconectar.');
      router.push('/tecnico');
    };

    try {
      if (!isBrowserOnline()) {
        await queueOfflineClose();
        return;
      }

      try {
        if (seguridadItems.length > 0) {
          await apiFetch(`/tecnico/ordenes/${id}/seguridad`, {
            method: 'POST',
            body: JSON.stringify(segPayload),
          });
        }

        if (checklistItems.length > 0) {
          await apiFetch(`/tecnico/ordenes/${id}/checklist`, {
            method: 'POST',
            body: JSON.stringify(checklistPayload),
          });
        }

        const onlineCerrarPayload = { ...cerrarPayload };
        delete onlineCerrarPayload._pendingFotoId;
        await apiFetch(`/tecnico/ordenes/${id}/cerrar`, {
          method: 'POST',
          body: JSON.stringify(onlineCerrarPayload),
        });
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await queueOfflineClose();
          return;
        }
        throw err;
      }

      toast.success('Orden completada correctamente.');
      router.push('/tecnico');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo cerrar la orden.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleRechazarOrden = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!motivoRechazo.trim()) {
      toast.error('Indique el motivo del rechazo.');
      return;
    }
    setRechazando(true);
    const payload = {
      estado_nuevo: 'RECHAZADA',
      comentario: motivoRechazo.trim(),
    };

    const queueOfflineReject = async () => {
      await enqueueOutboxAction({ otId: id, type: 'rechazar', payload });
      if (ot) {
        const updatedOt: OrdenTrabajo = { ...ot, estado: 'RECHAZADA' };
        setOt(updatedOt);
        await cacheOtDetail({ otId: id, ot: updatedOt, notas, seguridadItems });
      }
      toast.info('Sin conexión: rechazo guardado localmente para sincronizar.');
      setShowRechazarModal(false);
      router.push('/tecnico');
    };

    try {
      if (!isBrowserOnline()) {
        await queueOfflineReject();
        return;
      }

      try {
        await apiFetch(`/ordenes/${id}/transicion`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      } catch (err) {
        if (isLikelyNetworkError(err)) {
          await queueOfflineReject();
          return;
        }
        throw err;
      }

      toast.success('Orden rechazada. Coordinación fue notificada.');
      setShowRechazarModal(false);
      router.push('/tecnico');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo rechazar la orden.');
    } finally {
      setRechazando(false);
    }
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#FAF9F6]">
        <Spinner size="lg" />
        <p className="text-[13px] text-[#6B7472] mt-2">Cargando orden...</p>
      </div>
    );
  }

  if (error || !ot) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[#FAF9F6]">
        <ErrorMessage message={error || 'Orden no encontrada.'} retry={loadData} />
      </div>
    );
  }

  const isClosed = ['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA'].includes(ot.estado);
  const enEjecucion = ['EN_EJECUCION', 'PRECIERRE', 'PAUSADA'].includes(ot.estado);
  const enSitio = enEjecucion && Boolean(ot.fecha_llegada);
  const firmaGuardadaUrl = ot.firma_cliente ? urlDeArchivo(ot.firma_cliente) : null;

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
      <div className="max-w-2xl mx-auto px-5 py-6 flex flex-col gap-5">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/tecnico"
            className="inline-flex items-center gap-1 text-[13.5px] font-medium text-[#0D6A66] hover:text-[#0B4F4C]"
          >
            ← Mis órdenes
          </Link>
          <span className="px-3 py-1 rounded-[19px] bg-[#E0EFEC] text-[#0D6A66] text-[12px] font-medium">
            {ESTADO_LABELS[ot.estado]}
          </span>
        </div>

        {/* Estado de conexión + botón Forzar sincronización */}
        <SyncStatusBar otId={id} onSynced={loadData} compact />

        {/* Document card */}
        <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 shadow-card-soft font-doc-sans flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E9E6E0]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[12px] font-semibold text-[#6B7472]">Código OT:</span>
              <span className="text-[15px] font-bold font-mono text-[#121A19] tabular-nums">
                {ot.codigo_interno}
              </span>
              {ot.codigo_externo && (
                <span className="text-[12px] font-mono font-medium text-[#3B4240] bg-[#F1EFEA] border border-[#E9E6E0] px-2 py-0.5 rounded-[7px]">
                  OT Cliente: {ot.codigo_externo}
                </span>
              )}
            </div>
            <span className="text-[12px] font-semibold text-[#3B4240]">
              Prioridad: <strong className="capitalize text-[#121A19]">{PRIORIDAD_LABELS[ot.prioridad]}</strong>
            </span>
          </div>

          <div className="flex flex-col gap-2">
            <div>
              <span className="text-[11.5px] font-semibold text-[#6B7472] block">Cliente</span>
              <h1 className="font-doc-serif text-[21px] text-[#121A19] leading-snug">
                {ot.cliente?.nombre || 'Sin cliente'}
              </h1>
            </div>

            <div>
              <span className="text-[11.5px] font-semibold text-[#6B7472] block">Trabajo / Servicio</span>
              <p className="text-[15px] font-medium text-[#121A19] mt-0.5">{ot.titulo}</p>
            </div>

            {ot.descripcion && (
              <div>
                <span className="text-[11.5px] font-semibold text-[#6B7472] block">Descripción del trabajo</span>
                <p className="text-[13.5px] text-[#3B4240] mt-0.5 whitespace-pre-line">{ot.descripcion}</p>
              </div>
            )}
          </div>

          {ot.cliente?.direccion && (
            <div className="pt-3 border-t border-[#E9E6E0]">
              <span className="text-[11.5px] font-semibold text-[#6B7472] block">Dirección</span>
              <p className="text-[13px] text-[#121A19] mt-0.5">{ot.cliente.direccion}</p>
            </div>
          )}
        </section>

        {/* Step 1: Start / Arrival */}
        {!isClosed && (
          <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#121A19]">1. Traslado y llegada</h2>
              <button
                type="button"
                onClick={() => {
                  setMotivoRechazo('');
                  setShowRechazarModal(true);
                }}
                className="text-[12.5px] font-semibold text-[#B3412F] hover:text-[#8E3021] bg-[#FDF2F0] hover:bg-[#FCE5E1] border border-[#F2CBC4] px-3 py-1 rounded-[9px] transition-colors cursor-pointer"
              >
                Rechazar orden
              </button>
            </div>
            {!ot.fecha_salida ? (
              <Button onClick={handleIniciarTraslado} isLoading={actionLoading} className="w-full">
                Iniciar traslado
              </Button>
            ) : !ot.fecha_llegada ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-col gap-0.5">
                  <p className="text-[13px] text-[#0D6A66]">✓ Traslado iniciado</p>
                  {ot.latitud_salida !== null && ot.longitud_salida !== null && (
                    <p className="text-[11.5px] text-[#6B7472] tabular-nums">
                      GPS salida: {ot.latitud_salida.toFixed(5)}, {ot.longitud_salida.toFixed(5)}
                    </p>
                  )}
                </div>
                <Button onClick={handleRegistrarLlegada} isLoading={actionLoading} className="w-full">
                  Confirmar llegada al sitio
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-1">
                <p className="text-[13px] text-[#0D6A66] font-medium">✓ Llegada confirmada en sitio</p>
                {ot.latitud_salida !== null && ot.longitud_salida !== null && (
                  <p className="text-[11.5px] text-[#6B7472] tabular-nums">
                    GPS salida: {ot.latitud_salida.toFixed(5)}, {ot.longitud_salida.toFixed(5)}
                  </p>
                )}
                {ot.latitud_llegada !== null && ot.longitud_llegada !== null && (
                  <p className="text-[11.5px] text-[#6B7472] tabular-nums">
                    GPS llegada: {ot.latitud_llegada.toFixed(5)}, {ot.longitud_llegada.toFixed(5)}
                  </p>
                )}
              </div>
            )}
          </section>
        )}

        {/* Paso 2: Checklist de Seguridad (diferenciado visualmente en tono ámbar) */}
        {!isClosed && enSitio && seguridadItems.length > 0 && (() => {
          const segCompletados = seguridadItems.filter((it) => Boolean(segResp[it.id])).length;
          const segPct = Math.round((segCompletados / seguridadItems.length) * 100);
          return (
            <section className="bg-[#FFFDF8] border border-[#E2C99A] rounded-[14px] p-5 shadow-card-soft flex flex-col gap-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-[15px] font-semibold text-[#121A19]">2. Checklist de Seguridad</h2>
                    <span className="px-2 py-0.5 rounded-[19px] bg-[#FBF0DC] border border-[#E8D4B0] text-[#8F530A] text-[11px] font-semibold">
                      Protocolo previo
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#6B7472] mt-0.5">
                    Verifique estas condiciones de seguridad antes de intervenir el equipo.
                  </p>
                </div>
                <span className="text-[12px] font-semibold text-[#8F530A] bg-[#FBF0DC] px-2.5 py-1 rounded-[9px] tabular-nums shrink-0">
                  {segCompletados}/{seguridadItems.length}
                </span>
              </div>

              <div className="w-full h-1.5 bg-[#F2E6CE] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#B26B12] transition-all duration-300"
                  style={{ width: `${segPct}%` }}
                />
              </div>

              <div className="flex flex-col gap-2">
                {seguridadItems.map((it) => {
                  const checked = Boolean(segResp[it.id]);
                  return (
                    <label
                      key={it.id}
                      className={`flex items-start gap-3 p-3 rounded-[10px] border text-[13.5px] cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#FBF0DC]/60 border-[#D9B67A] text-[#121A19]'
                          : 'bg-white border-[#E9E6E0] text-[#3B4240] hover:border-[#D9B67A]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setSegResp((p) => ({ ...p, [it.id]: e.target.checked }))}
                        className="mt-0.5 w-4 h-4 accent-[#B26B12] shrink-0"
                      />
                      <span className="flex-1 leading-snug">
                        {it.pregunta}
                        {it.requerido && (
                          <span className="ml-1.5 text-[11px] font-semibold text-[#B26B12]">
                            (Obligatorio)
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* Paso 3: Checklist de Trabajo (diferenciado visualmente en tono teal operativo) */}
        {!isClosed && enSitio && checklistItems.length > 0 && (() => {
          const chkCompletados = checklistItems.filter((it) => Boolean(checklistResp[it.id])).length;
          const chkPct = Math.round((chkCompletados / checklistItems.length) * 100);
          return (
            <section className="bg-[#F6FBFA] border border-[#BBDCD5] rounded-[14px] p-5 shadow-card-soft flex flex-col gap-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-[15px] font-semibold text-[#121A19]">3. Checklist de Trabajo</h2>
                    <span className="px-2 py-0.5 rounded-[19px] bg-[#E0EFEC] border border-[#C6E2DC] text-[#0D6A66] text-[11px] font-semibold">
                      Ejecución técnica
                    </span>
                  </div>
                  <p className="text-[12.5px] text-[#6B7472] mt-0.5">
                    Marque cada tarea técnica completada durante el servicio.
                  </p>
                </div>
                <span className="text-[12px] font-semibold text-[#0D6A66] bg-[#E0EFEC] px-2.5 py-1 rounded-[9px] tabular-nums shrink-0">
                  {chkCompletados}/{checklistItems.length}
                </span>
              </div>

              <div className="w-full h-1.5 bg-[#E0EFEC] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#0D6A66] transition-all duration-300"
                  style={{ width: `${chkPct}%` }}
                />
              </div>

              <div className="flex flex-col gap-2">
                {checklistItems.map((it, idx) => {
                  const checked = Boolean(checklistResp[it.id]);
                  return (
                    <label
                      key={it.id}
                      className={`flex items-start gap-3 p-3 rounded-[10px] border text-[13.5px] cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#E0EFEC]/50 border-[#8CC6BA] text-[#121A19]'
                          : 'bg-[#FAF9F6] border-[#E9E6E0] text-[#3B4240] hover:border-[#8CC6BA]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => setChecklistResp((p) => ({ ...p, [it.id]: e.target.checked }))}
                        className="mt-0.5 w-4 h-4 accent-[#0D6A66] shrink-0"
                      />
                      <span className="flex-1 leading-snug">
                        <strong className="text-[#0D6A66] font-mono text-[12px] mr-1.5">{idx + 1}.</strong>
                        {it.pregunta}
                        {it.requerido && (
                          <span className="ml-1.5 text-[11px] font-semibold text-[#0D6A66]">
                            (Obligatorio)
                          </span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          );
        })()}

        {/* Notes & Photo evidence */}
        <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 flex flex-col gap-3">
          <h2 className="text-[14px] font-semibold text-[#121A19]">Notas y evidencia</h2>

          {notas.length > 0 && (
            <ul className="space-y-2">
              {notas.map((n) => (
                <li key={n.id} className="p-3 rounded-[9px] bg-[#FAF9F6] border border-[#E9E6E0] text-[13px]">
                  <p className="text-[#121A19]">{n.contenido}</p>
                </li>
              ))}
            </ul>
          )}

          {!isClosed && (
            <>
              <form onSubmit={handleAddNota} className="flex gap-2">
                <input
                  type="text"
                  value={nuevaNota}
                  onChange={(e) => setNuevaNota(e.target.value)}
                  placeholder="Agregar nota de campo..."
                  className="flex-1 px-3 py-2 text-[13.5px] bg-white border border-[#E9E6E0] rounded-[9px] focus:outline-none focus:ring-2 focus:ring-[#0D6A66]"
                />
                <Button type="submit" variant="secondary" size="sm" isLoading={savingNota} disabled={!nuevaNota.trim()}>
                  Guardar
                </Button>
              </form>

              <div className="pt-2 border-t border-[#E9E6E0]">
                <label className="text-[12px] font-medium text-[#6B7472] block mb-1.5">
                  Foto de evidencia (opcional)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadFoto}
                  disabled={uploadingFoto}
                  className="text-[12.5px] text-[#6B7472]"
                />
                {fotoEvidenciaRuta && (
                  <p className="text-[12px] text-[#0D6A66] mt-1">✓ Foto adjuntada</p>
                )}
              </div>
            </>
          )}
        </section>

        {/* Close & Signature */}
        {isClosed ? (
          <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 flex flex-col gap-3">
            <h2 className={`text-[14px] font-semibold ${ot.estado === 'RECHAZADA' ? 'text-[#B3412F]' : 'text-[#0D6A66]'}`}>
              {ot.estado === 'RECHAZADA' ? 'Orden rechazada' : 'Orden finalizada'}
            </h2>
            {firmaGuardadaUrl && (
              <img
                src={firmaGuardadaUrl}
                alt="Firma del cliente"
                className="h-20 max-w-[240px] object-contain border border-[#E9E6E0] rounded-[9px] p-1"
              />
            )}
            {ot.firma_nombre_cliente && (
              <p className="text-[13px] text-[#6B7472]">
                Firmado por <strong className="text-[#121A19]">{ot.firma_nombre_cliente}</strong>
                {ot.firma_documento_cliente ? ` (${ot.firma_documento_cliente})` : ''}
              </p>
            )}
          </section>
        ) : enSitio ? (
          <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 flex flex-col gap-4">
            <h2 className="text-[14px] font-semibold text-[#121A19]">Conformidad y cierre</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Nombre de quien recibe *"
                value={firmaNombre}
                onChange={(e) => setFirmaNombre(e.target.value)}
                placeholder="Nombre completo"
              />
              <Input
                label="Documento (DNI/CE) *"
                value={firmaDocumento}
                onChange={(e) => setFirmaDocumento(e.target.value)}
                placeholder="Número de documento"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[12px] font-medium text-[#6B7472]">Firma del cliente *</span>
                <button
                  type="button"
                  onClick={clearSignature}
                  className="text-[12px] text-[#6B7472] hover:text-[#121A19] cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
              <canvas
                ref={canvasRef}
                aria-label="Área para firma digital del cliente"
                width={560}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerLeave={handlePointerUp}
                className="w-full h-36 bg-[#FAF9F6] border border-[#E9E6E0] rounded-[11px] touch-none cursor-crosshair"
              />
            </div>

            <Input
              label="Comentario final (opcional)"
              value={comentarioCierre}
              onChange={(e) => setComentarioCierre(e.target.value)}
              placeholder="Resumen breve del trabajo realizado"
            />

            <Button onClick={handleCerrarOrden} isLoading={actionLoading} className="w-full">
              Firmar y completar orden
            </Button>
          </section>
        ) : null}
      </div>

      {/* Barra inferior fija estilo app para pantallas medianas/grandes (en móvil usa BottomNav) */}
      <div className="hidden md:flex sticky bottom-0 left-0 right-0 z-30 bg-[#FAF9F6]/95 backdrop-blur-sm border-t border-[#E9E6E0] px-5 py-2.5">
        <div className="max-w-2xl w-full mx-auto flex items-center justify-between">
          <Link
            href="/tecnico"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-[10px] text-[13.5px] font-semibold text-[#121A19] bg-white border border-[#E9E6E0] hover:border-[#0D6A66]/50 transition-colors"
          >
            <svg className="w-4 h-4 text-[#0D6A66]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            <span>Atrás</span>
          </Link>
          <span className="text-[12px] font-mono text-[#6B7472] tabular-nums">
            {ot.codigo_interno}
          </span>
        </div>
      </div>
      {/* Modal de rechazo de orden */}
      <Modal
        isOpen={showRechazarModal}
        onClose={() => !rechazando && setShowRechazarModal(false)}
        title={`Rechazar orden ${ot.codigo_interno}`}
      >
        <form onSubmit={handleRechazarOrden} className="flex flex-col gap-3.5 text-[13px]">
          <p className="text-[#6B7472] leading-relaxed">
            Indique el motivo por el cual no puede atender esta orden. El motivo quedará registrado para coordinación.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {[
              'Fuera de especialidad',
              'Falta de acceso / cliente ausente',
              'Dirección incorrecta',
              'Conflicto de horario',
            ].map((motivo) => (
              <button
                key={motivo}
                type="button"
                onClick={() => setMotivoRechazo(motivo)}
                className="px-2.5 py-1 rounded-[9px] text-[11.5px] font-medium bg-[#F1EFEA] hover:bg-[#E9E6E0] text-[#3B4240] border border-[#E9E6E0] cursor-pointer transition-colors"
              >
                {motivo}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#3B4240] mb-1">
              Motivo del rechazo *
            </label>
            <textarea
              rows={3}
              required
              value={motivoRechazo}
              onChange={(e) => setMotivoRechazo(e.target.value)}
              placeholder="Explique brevemente el motivo del rechazo..."
              className="w-full px-3 py-2 text-[13px] text-[#121A19] bg-white border border-[#E9E6E0] rounded-[10px] focus:outline-none focus:ring-2 focus:ring-[#B3412F]"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E9E6E0]">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={rechazando}
              onClick={() => setShowRechazarModal(false)}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="danger"
              size="sm"
              isLoading={rechazando}
              disabled={!motivoRechazo.trim() || rechazando}
            >
              Confirmar rechazo
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
