'use client';

import React, { useState } from 'react';
import { OrdenTrabajo, OTNota, OTAdjunto } from '@/types';
import { ESTADO_LABELS, PRIORIDAD_LABELS } from '@/lib/constants';
import { urlDeArchivo } from '@/lib/files';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/ui/ToastProvider';
import { Button } from '@/components/ui/Button';

interface OtDocumentoProps {
  ot: OrdenTrabajo | null;
  notas: OTNota[];
  adjuntos: OTAdjunto[];
  loadingDetail: boolean;
  onEdit: () => void;
  onImprimirInforme: () => void;
  onNotaAdded: () => void;
  onBackMobile?: () => void;
}

function formatDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const OtDocumento: React.FC<OtDocumentoProps> = ({
  ot,
  notas,
  adjuntos,
  loadingDetail,
  onEdit,
  onImprimirInforme,
  onNotaAdded,
  onBackMobile,
}) => {
  const toast = useToast();
  const [nuevaNota, setNuevaNota] = useState('');
  const [savingNota, setSavingNota] = useState(false);

  const handleAddNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ot || !nuevaNota.trim()) return;
    setSavingNota(true);
    try {
      await apiFetch(`/ordenes/${ot.id}/notas`, {
        method: 'POST',
        body: JSON.stringify({ contenido: nuevaNota.trim(), es_interna: false }),
      });
      setNuevaNota('');
      toast.success('Nota agregada.');
      onNotaAdded();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar la nota.');
    } finally {
      setSavingNota(false);
    }
  };

  if (!ot) {
    return (
      <section className="flex-1 bg-[#F1EFEA] flex flex-col items-center justify-center p-8 text-center min-w-0">
        <div className="max-w-xs flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-[14px] bg-white border border-[#E9E6E0] flex items-center justify-center text-[#0D6A66] shadow-card-soft">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
            </svg>
          </div>
          <h2 className="text-[16px] font-semibold text-[#121A19]">Sin orden abierta</h2>
          <p className="text-[13px] text-[#6B7472] leading-relaxed">
            Selecciona una orden de la bandeja para revisar sus datos, evidencias y estado.
          </p>
        </div>
      </section>
    );
  }

  const imageAdjuntos = adjuntos.filter(
    (a) => a.tipo_mime?.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(a.nombre_archivo)
  );
  const otherAdjuntos = adjuntos.filter((a) => !imageAdjuntos.includes(a));
  const firmaUrl = ot.firma_cliente ? urlDeArchivo(ot.firma_cliente) : null;
  const firmaFotoUrl = ot.firma_foto_evidencia ? urlDeArchivo(ot.firma_foto_evidencia) : null;

  return (
    <section className="flex-1 bg-[#F1EFEA] flex flex-col min-w-0 overflow-hidden">
      {/* Top document bar */}
      <div className="h-12 px-5 border-b border-[#E9E6E0] bg-[#FAF9F6] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="lg:hidden inline-flex items-center gap-1 text-[13px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Bandeja
            </button>
          )}
          <span className="text-[13px] font-medium text-[#121A19] truncate tabular-nums">
            {ot.codigo_interno}
          </span>
          <span className="text-[#9AA19F]">·</span>
          <span className="text-[13px] text-[#6B7472] truncate">{ot.cliente?.nombre}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onImprimirInforme}
            className="px-2.5 py-1 text-[12px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] bg-[#EEF6F4] border border-[#BBDCD5] rounded-[9px] hover:bg-[#E0EFEC] transition-colors duration-150 cursor-pointer"
          >
            Imprimir informe PDF
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="px-2.5 py-1 text-[12px] font-medium text-[#6B7472] hover:text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] hover:bg-[#FAF9F6] transition-colors duration-150 cursor-pointer"
          >
            Editar
          </button>
        </div>
      </div>

      {/* Scrollable paper tray */}
      <div className="flex-1 overflow-y-auto p-5 md:p-7">
        <article
          key={ot.id}
          className="max-w-[740px] mx-auto bg-white border border-[#E9E6E0] rounded-[6px] shadow-doc p-6 md:p-9 font-doc-sans text-[#121A19] animate-fade-soft"
        >
          {/* 1. Header: Brand/Client + Doc type + Number */}
          <header className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-[#E9E6E0]">
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.12em] text-[#6B7472] font-medium mb-1">
                Orden de Trabajo
              </p>
              <h1 className="font-doc-serif text-[24px] leading-tight text-[#121A19]">
                {ot.cliente?.nombre || 'Cliente sin nombre'}
              </h1>
              {ot.cliente?.ruc && (
                <p className="text-[12px] text-[#6B7472] mt-1 tabular-nums">RUC {ot.cliente.ruc}</p>
              )}
            </div>

            <div className="text-right shrink-0">
              <div className="inline-block px-2.5 py-1 rounded-[5px] border border-[#0D6A66]/35 bg-[#E0EFEC]/60 animate-field-highlight">
                <span className="text-[14px] font-semibold text-[#0B4F4C] tabular-nums">
                  {ot.codigo_interno}
                </span>
              </div>
              {ot.codigo_externo && (
                <p className="text-[12px] text-[#6B7472] mt-1.5 tabular-nums">
                  Ref. {ot.codigo_externo}
                </p>
              )}
            </div>
          </header>

          {/* 2. Metadata row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-5 border-b border-[#E9E6E0] text-[12px]">
            <div>
              <p className="text-[#6B7472] mb-0.5">Recepción</p>
              <p className="font-medium text-[#121A19] tabular-nums">{formatDate(ot.fecha_recepcion)}</p>
            </div>
            <div>
              <p className="text-[#6B7472] mb-0.5">Programada</p>
              <p className="font-medium text-[#121A19] tabular-nums">
                {ot.fecha_programada ? formatDate(ot.fecha_programada) : 'Sin programar'}
              </p>
            </div>
            <div>
              <p className="text-[#6B7472] mb-0.5">Prioridad</p>
              <p className="font-medium text-[#121A19]">{PRIORIDAD_LABELS[ot.prioridad]}</p>
            </div>
            <div>
              <p className="text-[#6B7472] mb-0.5">Estado actual</p>
              <p
                className={`font-medium ${
                  ot.estado === 'RECHAZADA' || ot.estado === 'ANULADA'
                    ? 'text-[#B3412F]'
                    : ot.estado === 'PAUSADA' || ot.estado === 'ESPERANDO_REPUESTO'
                      ? 'text-[#B26B12]'
                      : 'text-[#0D6A66]'
                }`}
              >
                {ESTADO_LABELS[ot.estado]}
              </p>
            </div>
          </div>

          {/* 3. Parties: Sitio / Contacto / Técnico asignado */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 py-5 border-b border-[#E9E6E0] text-[13px]">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-1.5">
                Sitio
              </p>
              <p className="font-medium text-[#121A19]">{ot.cliente?.nombre || 'Sin cliente'}</p>
              {ot.cliente?.ruc && (
                <p className="text-[#6B7472] mt-0.5 tabular-nums">RUC {ot.cliente.ruc}</p>
              )}
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-1.5">
                Contacto
              </p>
              <p className="text-[#121A19] tabular-nums">
                {ot.cliente?.telefono || 'Sin teléfono'}
              </p>
              {ot.cliente?.email ? (
                <p className="text-[#6B7472] mt-0.5 break-all">{ot.cliente.email}</p>
              ) : (
                <p className="text-[#9AA19F] mt-0.5">Sin correo</p>
              )}
            </div>

            <div>
              <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-1.5">
                Técnico asignado
              </p>
              {ot.tecnico_asignado ? (
                <div className="inline-flex flex-col px-2.5 py-1.5 rounded-[5px] border border-[#0D6A66]/30 bg-[#EEF6F4]">
                  <span className="font-medium text-[#121A19]">{ot.tecnico_asignado.nombre}</span>
                  <span className="text-[12px] text-[#6B7472] break-all">{ot.tecnico_asignado.email}</span>
                </div>
              ) : (
                <p className="text-[#B26B12] font-medium">Pendiente de asignación</p>
              )}
            </div>
          </div>

          {/* 4. Work description */}
          <div className="py-5 border-b border-[#E9E6E0]">
            <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-2">
              Servicio solicitado
            </p>
            <h2 className="font-doc-serif text-[18px] text-[#121A19] mb-2">{ot.titulo}</h2>
            <p className="text-[13.5px] text-[#3B4240] leading-relaxed whitespace-pre-line">
              {ot.descripcion?.trim() || 'Sin descripción adicional registrada.'}
            </p>
          </div>

          {/* 4b. Scheduled work templates */}
          {ot.plantillas && ot.plantillas.length > 0 && (
            <div className="py-5 border-b border-[#E9E6E0]">
              <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-2.5">
                Trabajos programados ({ot.plantillas.length})
              </p>
              <div className="flex flex-col gap-2">
                {ot.plantillas.map((pl) => (
                  <div
                    key={pl.id}
                    className="p-3 rounded-[9px] bg-[#FAF9F6] border border-[#E9E6E0]"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13.5px] font-medium text-[#121A19]">{pl.titulo}</span>
                      <span className="text-[11.5px] text-[#6B7472] tabular-nums shrink-0">
                        {pl.tiempo_estimado_minutos} min
                      </span>
                    </div>
                    {Array.isArray(pl.items) && pl.items.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {pl.items.map((it) => (
                          <li key={it.id} className="text-[12.5px] text-[#6B7472] flex items-start gap-2">
                            <span className="text-[#0D6A66] mt-0.5">·</span>
                            <span>{it.pregunta}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. Evidence photos & files */}
          {(imageAdjuntos.length > 0 || otherAdjuntos.length > 0 || firmaFotoUrl) && (
            <div className="py-5 border-b border-[#E9E6E0]">
              <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-3">
                Evidencias ({imageAdjuntos.length + (firmaFotoUrl ? 1 : 0) + otherAdjuntos.length})
              </p>

              {(imageAdjuntos.length > 0 || firmaFotoUrl) && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-3">
                  {imageAdjuntos.map((adj) => {
                    const src = adj.url_publica || urlDeArchivo(adj.ruta);
                    if (!src) return null;
                    return (
                      <a
                        key={adj.id}
                        href={src}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group block rounded-[9px] overflow-hidden border border-[#E9E6E0] bg-[#FAF9F6]"
                      >
                        <img
                          src={src}
                          alt={adj.nombre_archivo}
                          className="w-full h-28 object-cover group-hover:opacity-90 transition-opacity"
                        />
                        <p className="px-2 py-1.5 text-[11px] text-[#6B7472] truncate">
                          {adj.nombre_archivo}
                        </p>
                      </a>
                    );
                  })}
                  {firmaFotoUrl && (
                    <a
                      href={firmaFotoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group block rounded-[9px] overflow-hidden border border-[#E9E6E0] bg-[#FAF9F6]"
                    >
                      <img
                        src={firmaFotoUrl}
                        alt="Evidencia de cierre"
                        className="w-full h-28 object-cover group-hover:opacity-90 transition-opacity"
                      />
                      <p className="px-2 py-1.5 text-[11px] text-[#6B7472] truncate">
                        Evidencia de cierre
                      </p>
                    </a>
                  )}
                </div>
              )}

              {otherAdjuntos.length > 0 && (
                <ul className="space-y-1.5">
                  {otherAdjuntos.map((adj) => {
                    const href = adj.url_publica || urlDeArchivo(adj.ruta);
                    return (
                      <li key={adj.id} className="text-[12.5px]">
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#0D6A66] hover:underline"
                          >
                            {adj.nombre_archivo}
                          </a>
                        ) : (
                          <span className="text-[#6B7472]">{adj.nombre_archivo}</span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* 6. Notes */}
          <div className="py-5 border-b border-[#E9E6E0]">
            <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-3">
              Notas de seguimiento ({notas.length})
            </p>

            {loadingDetail ? (
              <p className="text-[12.5px] text-[#9AA19F]">Cargando notas...</p>
            ) : notas.length === 0 ? (
              <p className="text-[12.5px] text-[#9AA19F] mb-3">Aún no hay notas registradas.</p>
            ) : (
              <ul className="space-y-2.5 mb-4">
                {notas.map((n) => (
                  <li
                    key={n.id}
                    className="p-3 rounded-[9px] bg-[#FAF9F6] border border-[#E9E6E0] text-[13px]"
                  >
                    <p className="text-[#121A19] whitespace-pre-line">{n.contenido}</p>
                    <p className="text-[11px] text-[#9AA19F] mt-1.5">
                      {n.usuario?.nombre || 'Sistema'} · {formatDate(n.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <form onSubmit={handleAddNota} className="flex gap-2">
              <input
                type="text"
                value={nuevaNota}
                onChange={(e) => setNuevaNota(e.target.value)}
                placeholder="Agregar una nota a esta orden..."
                className="flex-1 px-3 py-2 text-[13px] font-sans text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66] focus:border-transparent"
              />
              <Button type="submit" variant="secondary" size="sm" isLoading={savingNota} disabled={!nuevaNota.trim()}>
                Guardar
              </Button>
            </form>
          </div>

          {/* 7. Client signature / Conformity */}
          <footer className="pt-5">
            <p className="text-[11px] uppercase tracking-wider text-[#6B7472] font-medium mb-3">
              Conformidad del cliente
            </p>
            {firmaUrl ? (
              <div className="flex flex-wrap items-center gap-5 p-4 rounded-[9px] bg-[#FAF9F6] border border-[#E9E6E0]">
                <img
                  src={firmaUrl}
                  alt="Firma del cliente"
                  className="h-16 max-w-[200px] object-contain bg-white rounded border border-[#E9E6E0] p-1"
                />
                <div className="text-[12.5px]">
                  <p className="font-medium text-[#121A19]">{ot.firma_nombre_cliente || 'Firmado'}</p>
                  {ot.firma_documento_cliente && (
                    <p className="text-[#6B7472] tabular-nums">Doc. {ot.firma_documento_cliente}</p>
                  )}
                  {ot.fecha_cierre && (
                    <p className="text-[#9AA19F] text-[11.5px] mt-0.5 tabular-nums">
                      Cierre: {formatDate(ot.fecha_cierre)}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] text-[#9AA19F]">Sin firma registrada todavía.</p>
            )}
          </footer>
        </article>
      </div>
    </section>
  );
};
