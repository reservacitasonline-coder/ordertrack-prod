'use client';

import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { urlDeArchivo } from '@/lib/files';
import { useToast } from '@/components/ui/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { ESTADO_LABELS, PRIORIDAD_LABELS } from '@/lib/constants';
import { OrdenTrabajo, OTNota, PlantillaTrabajo } from '@/types';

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
  const [uploadingFoto, setUploadingFoto] = useState(false);

  // Client signature
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [hasStroke, setHasStroke] = useState(false);
  const [firmaNombre, setFirmaNombre] = useState('');
  const [firmaDocumento, setFirmaDocumento] = useState('');
  const [comentarioCierre, setComentarioCierre] = useState('');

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
      setOt(otData);
      setNotas(Array.isArray(notasData) ? notasData : []);
      const segList = Array.isArray(segData) ? segData : [];
      setSeguridadItems(segList);

      // Default required checks unchecked until tapped
      setSegResp((prev) => {
        const next = { ...prev };
        for (const item of segList) {
          if (next[item.id] === undefined) next[item.id] = false;
        }
        return next;
      });
    } catch (err) {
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
      await apiFetch(`/tecnico/ordenes/${id}/salida`, {
        method: 'POST',
        body: JSON.stringify({ latitud_salida: lat, longitud_salida: lng }),
      });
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
      await apiFetch(`/tecnico/ordenes/${id}/llegada`, {
        method: 'POST',
        body: JSON.stringify({ latitud_llegada: lat, longitud_llegada: lng }),
      });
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
    try {
      await apiFetch(`/ordenes/${id}/notas`, {
        method: 'POST',
        body: JSON.stringify({ contenido: nuevaNota.trim(), es_interna: false }),
      });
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
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/tecnico/ordenes/${id}/upload-foto`, {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.detail || json.error || 'Error subiendo foto');
      setFotoEvidenciaRuta(json.ruta);
      toast.success('Foto cargada.');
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
    try {
      if (seguridadItems.length > 0) {
        await apiFetch(`/tecnico/ordenes/${id}/seguridad`, {
          method: 'POST',
          body: JSON.stringify({
            respuestas: seguridadItems.map((it) => ({
              seguridad_item_id: it.id,
              cumple: Boolean(segResp[it.id]),
            })),
          }),
        });
      }

      if (checklistItems.length > 0) {
        await apiFetch(`/tecnico/ordenes/${id}/checklist`, {
          method: 'POST',
          body: JSON.stringify({
            respuestas: checklistItems
              .filter((it) => checklistResp[it.id])
              .map((it) => ({
                plantilla_item_id: it.id,
                valor_booleano: true,
              })),
          }),
        });
      }

      const firmaBase64 = canvasRef.current.toDataURL('image/png');
      await apiFetch(`/tecnico/ordenes/${id}/cerrar`, {
        method: 'POST',
        body: JSON.stringify({
          firma_base64: firmaBase64,
          firma_nombre_cliente: firmaNombre.trim(),
          firma_documento_cliente: firmaDocumento.trim(),
          firma_foto_evidencia: fotoEvidenciaRuta || undefined,
          comentario: comentarioCierre.trim() || undefined,
        }),
      });

      toast.success('Orden completada correctamente.');
      router.push('/tecnico');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo cerrar la orden.');
    } finally {
      setActionLoading(false);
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

        {/* Document card */}
        <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 shadow-card-soft font-doc-sans">
          <p className="text-[11.5px] uppercase tracking-wider text-[#6B7472] tabular-nums">
            {ot.codigo_interno} · {PRIORIDAD_LABELS[ot.prioridad]}
          </p>
          <h1 className="font-doc-serif text-[22px] text-[#121A19] mt-1">
            {ot.cliente?.nombre || 'Cliente'}
          </h1>
          <p className="text-[15px] font-medium text-[#121A19] mt-2">{ot.titulo}</p>
          {ot.descripcion && (
            <p className="text-[13.5px] text-[#6B7472] mt-1.5 whitespace-pre-line">{ot.descripcion}</p>
          )}
          {ot.cliente?.direccion && (
            <p className="text-[12.5px] text-[#6B7472] mt-3 pt-3 border-t border-[#E9E6E0]">
              Dirección: {ot.cliente.direccion}
            </p>
          )}
        </section>

        {/* Step 1: Start / Arrival */}
        {!isClosed && (
          <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 flex flex-col gap-3">
            <h2 className="text-[14px] font-semibold text-[#121A19]">1. Traslado y llegada</h2>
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

        {/* Conditional Security / Work Checklist (only shown once arrived on site) */}
        {!isClosed && enSitio && (seguridadItems.length > 0 || checklistItems.length > 0) && (
          <section className="bg-white border border-[#E9E6E0] rounded-[14px] p-5 flex flex-col gap-4">
            <h2 className="text-[14px] font-semibold text-[#121A19]">Validaciones requeridas</h2>

            {seguridadItems.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-[12px] font-medium text-[#6B7472]">Seguridad</p>
                {seguridadItems.map((it) => (
                  <label key={it.id} className="flex items-start gap-2.5 text-[13.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(segResp[it.id])}
                      onChange={(e) => setSegResp((p) => ({ ...p, [it.id]: e.target.checked }))}
                      className="mt-1 accent-[#0D6A66]"
                    />
                    <span>
                      {it.pregunta}
                      {it.requerido && <span className="text-[#B26B12] ml-1">*</span>}
                    </span>
                  </label>
                ))}
              </div>
            )}

            {checklistItems.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-[12px] font-medium text-[#6B7472]">Checklist de trabajo</p>
                {checklistItems.map((it) => (
                  <label key={it.id} className="flex items-start gap-2.5 text-[13.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(checklistResp[it.id])}
                      onChange={(e) => setChecklistResp((p) => ({ ...p, [it.id]: e.target.checked }))}
                      className="mt-1 accent-[#0D6A66]"
                    />
                    <span>
                      {it.pregunta}
                      {it.requerido && <span className="text-[#B26B12] ml-1">*</span>}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </section>
        )}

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
            <h2 className="text-[14px] font-semibold text-[#0D6A66]">Orden finalizada</h2>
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
    </div>
  );
}
