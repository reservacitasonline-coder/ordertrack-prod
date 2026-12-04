'use client';

import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { OrdenTrabajo, OTEvento, OTNota } from '@/types';
import { ESTADO_LABELS, PRIORIDAD_LABELS } from '@/lib/constants';
import { Button } from '@/components/ui/Button';

export interface ChecklistRespuestaItem {
  id?: number;
  plantilla_item_id: number;
  pregunta?: string | null;
  plantilla_item?: { id: number; pregunta: string; tipo_respuesta?: string; orden?: number } | null;
  valor_booleano?: boolean | null;
  valor_texto?: string | null;
  valor_numerico?: number | null;
  foto_antes?: string | null;
  foto_despues?: string | null;
  ruta_foto?: string | null;
}

export interface RepuestoUsadoItem {
  id?: number;
  material_id: number;
  cantidad: string | number;
  foto_antes?: string | null;
  foto_despues?: string | null;
  material?: {
    id: number;
    nombre: string;
    codigo: string;
    unidad_medida: string;
  } | null;
}

export interface SeguridadRespuestaItem {
  id?: number;
  seguridad_item_id: number;
  cumple?: boolean | null;
  motivo_no_cumplimiento?: string | null;
  respuesta?: string | null;
  justificacion?: string | null;
  ruta_foto?: string | null;
  seguridad_item?: {
    id: number;
    pregunta: string;
    requerido?: boolean;
    es_critico?: boolean;
  } | null;
}

export interface EncuestaResumenItem {
  puntuacion?: number;
  calificacion?: number;
  comentario?: string | null;
  comentarios?: string | null;
}

interface InformePdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  ot: OrdenTrabajo;
  empresaNombre?: string | null;
  empresaRuc?: string | null;
  checklistRespuestas: ChecklistRespuestaItem[];
  repuestosUsados: RepuestoUsadoItem[];
  seguridadRespuestas: SeguridadRespuestaItem[];
  notas: OTNota[];
  eventos: OTEvento[];
  encuesta?: EncuestaResumenItem | null;
  getFileUrl: (filename: string | null) => string;
}

export const InformePdfModal: React.FC<InformePdfModalProps> = ({
  isOpen,
  onClose,
  ot,
  empresaNombre,
  empresaRuc,
  checklistRespuestas,
  repuestosUsados,
  seguridadRespuestas,
  notas,
  eventos,
  encuesta,
  getFileUrl,
}) => {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [logoSize, setLogoSize] = useState<number>(56);
  const [includeSafety, setIncludeSafety] = useState(true);
  const [includeTechnical, setIncludeTechnical] = useState(true);
  const [includeSpares, setIncludeSpares] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [includeSignatures, setIncludeSignatures] = useState(true);
  const [includeEvents, setIncludeEvents] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.body.classList.remove('ot-printing');
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onloadend = () => setLogoUrl(reader.result as string);
    reader.readAsDataURL(file);
  };

  const triggerPrint = () => {
    document.body.classList.add('ot-printing');
    const cleanup = () => {
      document.body.classList.remove('ot-printing');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    setTimeout(() => {
      window.print();
    }, 60);
  };

  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return '—';
    try {
      const date = new Date(dateStr);
      if (Number.isNaN(date.getTime())) return '—';
      return date.toLocaleDateString('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const calcDurationMinutes = (from?: string | null, to?: string | null): number | null => {
    if (!from || !to) return null;
    const diff = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60000);
    return Number.isFinite(diff) && diff >= 0 ? diff : null;
  };

  const trasladoMin = calcDurationMinutes(ot.fecha_salida, ot.fecha_llegada);
  const ejecucionMin = calcDurationMinutes(ot.fecha_llegada || ot.fecha_inicio_real, ot.fecha_cierre);
  const ratingValue = encuesta ? (encuesta.puntuacion ?? encuesta.calificacion ?? null) : null;
  const ratingComment = encuesta ? (encuesta.comentario ?? encuesta.comentarios ?? null) : null;

  const renderReportSheet = () => (
    <div className="bg-white text-zinc-900 flex flex-col gap-6 font-sans">
      {/* Corporate Letterhead */}
      <div className="flex justify-between items-start border-b-2 border-zinc-900 pb-4 gap-4">
        <div className="flex flex-col gap-1.5">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="Logotipo corporativo"
              style={{ height: `${logoSize}px` }}
              className="object-contain self-start mb-1"
            />
          ) : (
            <div className="flex items-center gap-2 mb-1">
              <div className="w-7 h-7 rounded-md bg-teal-700 text-white flex items-center justify-center font-bold text-xs">
                OT
              </div>
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-bold text-zinc-900">{empresaNombre || 'OrderTrack'}</span>
                {empresaRuc && <span className="text-[10px] font-mono text-zinc-500">RUC {empresaRuc}</span>}
              </div>
            </div>
          )}
          <h1 className="text-lg font-bold tracking-tight text-zinc-950">
            INFORME TÉCNICO DE SERVICIO
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600">
            <span className="font-mono font-semibold text-zinc-900">{ot.codigo_interno}</span>
            {ot.codigo_externo && (
              <span className="font-mono text-zinc-500">· Ref. Cliente: {ot.codigo_externo}</span>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 text-right shrink-0">
          <span
            className={`px-2.5 py-1 rounded-md text-[10px] font-bold border uppercase tracking-wider ${
              ot.estado === 'COMPLETADA' || ot.estado === 'CERRADA'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-amber-50 border-amber-200 text-amber-800'
            }`}
          >
            {ESTADO_LABELS[ot.estado] || ot.estado}
          </span>
          <span className="text-[10px] text-zinc-500 font-medium mt-1 tabular-nums">
            Emisión: {new Date().toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })}
          </span>
        </div>
      </div>

      {/* Executive Summary & General Info */}
      <div className="print-avoid-break bg-zinc-50 border border-zinc-200 rounded-xl p-4 flex flex-col gap-3">
        <h2 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider border-b border-zinc-200 pb-1.5">
          Resumen del Servicio
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-5 gap-y-2.5 text-xs">
          <div className="col-span-2 sm:col-span-3">
            <span className="text-[10px] font-semibold text-zinc-500 uppercase block">Servicio / Alcance</span>
            <span className="font-semibold text-zinc-900 text-sm">{ot.titulo}</span>
            {ot.descripcion && (
              <p className="text-xs text-zinc-600 mt-1 whitespace-pre-wrap">{ot.descripcion}</p>
            )}
          </div>
          <div>
            <span className="text-[10px] font-semibold text-zinc-500 uppercase block">Cliente</span>
            <span className="font-semibold text-zinc-900">{ot.cliente?.nombre || '—'}</span>
            {ot.cliente?.ruc && (
              <span className="block text-[10px] font-mono text-zinc-500">RUC {ot.cliente.ruc}</span>
            )}
          </div>
          <div>
            <span className="text-[10px] font-semibold text-zinc-500 uppercase block">Técnico Responsable</span>
            <span className="font-semibold text-zinc-900">{ot.tecnico_asignado?.nombre || 'No asignado'}</span>
          </div>
          <div>
            <span className="text-[10px] font-semibold text-zinc-500 uppercase block">Prioridad</span>
            <span className="font-semibold text-zinc-800">{PRIORIDAD_LABELS[ot.prioridad] || ot.prioridad}</span>
          </div>
          <div>
            <span className="text-[10px] font-semibold text-zinc-500 uppercase block">Programación</span>
            <span className="font-medium text-zinc-700 tabular-nums">{formatDate(ot.fecha_programada)}</span>
          </div>
          <div>
            <span className="text-[10px] font-semibold text-zinc-500 uppercase block">Llegada / Inicio</span>
            <span className="font-medium text-zinc-700 tabular-nums">
              {formatDate(ot.fecha_llegada || ot.fecha_inicio_real)}
            </span>
          </div>
          <div>
            <span className="text-[10px] font-semibold text-zinc-500 uppercase block">Finalización</span>
            <span className="font-medium text-zinc-700 tabular-nums">{formatDate(ot.fecha_cierre)}</span>
          </div>
          {(trasladoMin !== null || ejecucionMin !== null) && (
            <div className="col-span-2 sm:col-span-3 pt-2 border-t border-zinc-200 flex flex-wrap gap-6 text-[11px] text-zinc-600">
              {trasladoMin !== null && (
                <span>
                  Tiempo de traslado: <strong className="text-zinc-900 tabular-nums">{trasladoMin} min</strong>
                </span>
              )}
              {ejecucionMin !== null && (
                <span>
                  Tiempo de ejecución en sitio: <strong className="text-zinc-900 tabular-nums">{ejecucionMin} min</strong>
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 1. Safety Checklist */}
      {includeSafety && seguridadRespuestas.length > 0 && (
        <div className="print-avoid-break flex flex-col gap-2.5">
          <h2 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider border-b border-zinc-200 pb-1.5">
            1. Protocolo de Seguridad en Campo
          </h2>
          <table className="w-full text-left text-xs border border-zinc-200 border-collapse">
            <thead>
              <tr className="bg-zinc-100 border-b border-zinc-200 text-zinc-600">
                <th className="p-2.5 font-semibold">Verificación de Seguridad</th>
                <th className="p-2.5 font-semibold text-center w-28">Resultado</th>
                <th className="p-2.5 font-semibold w-52">Observación / Justificación</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {seguridadRespuestas.map((ans, idx) => {
                const isSi = ans.cumple === true || ans.respuesta === 'si';
                const isNo = ans.cumple === false || ans.respuesta === 'no';
                const justif = ans.motivo_no_cumplimiento || ans.justificacion;
                return (
                  <tr key={idx}>
                    <td className="p-2.5 font-medium text-zinc-800">
                      {ans.seguridad_item?.pregunta || `Verificación #${ans.seguridad_item_id}`}
                    </td>
                    <td className="p-2.5 text-center">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isSi
                            ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                            : isNo
                              ? 'bg-red-50 border border-red-200 text-red-700'
                              : 'bg-zinc-100 border border-zinc-200 text-zinc-600'
                        }`}
                      >
                        {isSi ? 'Cumple' : isNo ? 'No cumple' : 'N/A'}
                      </span>
                    </td>
                    <td className="p-2.5 text-zinc-600">{justif || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 2. Technical Checklist (including valor_texto observations + photos) */}
      {includeTechnical && checklistRespuestas.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h2 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider border-b border-zinc-200 pb-1.5">
            2. Inspección Técnica y Evidencias
          </h2>
          <table className="w-full text-left text-xs border border-zinc-200 border-collapse">
            <thead>
              <tr className="bg-zinc-100 border-b border-zinc-200 text-zinc-600">
                <th className="p-2.5 font-semibold">Punto de Inspección y Detalle</th>
                <th className="p-2.5 font-semibold text-center w-28">Estado</th>
                <th className="p-2.5 font-semibold text-center w-44">Evidencia Fotográfica</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {checklistRespuestas.map((ans, idx) => (
                <tr key={idx} className="print-avoid-break">
                  <td className="p-2.5">
                    <p className="font-semibold text-zinc-800">
                      {ans.pregunta || ans.plantilla_item?.pregunta || `Ítem #${ans.plantilla_item_id}`}
                    </p>
                    {ans.valor_texto && (
                      <p className="text-[11px] text-zinc-600 mt-1 whitespace-pre-wrap">
                        Nota: {ans.valor_texto}
                      </p>
                    )}
                    {ans.valor_numerico !== null && ans.valor_numerico !== undefined && (
                      <p className="text-[11px] text-zinc-600 mt-0.5 font-mono">
                        Medición: {ans.valor_numerico}
                      </p>
                    )}
                  </td>
                  <td className="p-2.5 text-center align-top">
                    <span
                      className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                        ans.valor_booleano
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                          : 'bg-amber-50 border border-amber-200 text-amber-800'
                      }`}
                    >
                      {ans.valor_booleano ? 'Conforme' : 'Observado'}
                    </span>
                  </td>
                  <td className="p-2.5 text-center align-top">
                    <div className="flex gap-2 justify-center flex-wrap">
                      {ans.foto_antes && (
                        <figure className="flex flex-col items-center gap-0.5">
                          <img
                            src={getFileUrl(ans.foto_antes)}
                            alt="Evidencia antes"
                            className="h-16 w-16 object-cover rounded border border-zinc-200"
                          />
                          <figcaption className="text-[9px] text-zinc-500 font-semibold">Antes</figcaption>
                        </figure>
                      )}
                      {ans.foto_despues && (
                        <figure className="flex flex-col items-center gap-0.5">
                          <img
                            src={getFileUrl(ans.foto_despues)}
                            alt="Evidencia después"
                            className="h-16 w-16 object-cover rounded border border-zinc-200"
                          />
                          <figcaption className="text-[9px] text-zinc-500 font-semibold">Después</figcaption>
                        </figure>
                      )}
                      {!ans.foto_antes && !ans.foto_despues && (
                        <span className="text-zinc-400 text-[10px]">Sin fotos</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. Spares and Materials */}
      {includeSpares && repuestosUsados.length > 0 && (
        <div className="print-avoid-break flex flex-col gap-2.5">
          <h2 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider border-b border-zinc-200 pb-1.5">
            3. Materiales y Repuestos Utilizados
          </h2>
          <table className="w-full text-left text-xs border border-zinc-200 border-collapse">
            <thead>
              <tr className="bg-zinc-100 border-b border-zinc-200 text-zinc-600">
                <th className="p-2.5 font-semibold">Descripción</th>
                <th className="p-2.5 font-semibold w-28">Código</th>
                <th className="p-2.5 font-semibold text-right w-28">Cantidad</th>
                <th className="p-2.5 font-semibold text-center w-40">Evidencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {repuestosUsados.map((rep, idx) => (
                <tr key={idx}>
                  <td className="p-2.5 font-semibold text-zinc-800">{rep.material?.nombre || `Material #${rep.material_id}`}</td>
                  <td className="p-2.5 text-zinc-600 font-mono">{rep.material?.codigo || '—'}</td>
                  <td className="p-2.5 text-right font-semibold text-zinc-900 tabular-nums">
                    {parseFloat(String(rep.cantidad))} {rep.material?.unidad_medida || ''}
                  </td>
                  <td className="p-2.5 text-center">
                    <div className="flex gap-2 justify-center">
                      {rep.foto_antes && (
                        <img src={getFileUrl(rep.foto_antes)} alt="Repuesto antes" className="h-14 w-14 object-cover rounded border border-zinc-200" />
                      )}
                      {rep.foto_despues && (
                        <img src={getFileUrl(rep.foto_despues)} alt="Repuesto después" className="h-14 w-14 object-cover rounded border border-zinc-200" />
                      )}
                      {!rep.foto_antes && !rep.foto_despues && (
                        <span className="text-zinc-400 text-[10px]">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. Notes */}
      {includeNotes && notas.length > 0 && (
        <div className="print-avoid-break flex flex-col gap-2.5">
          <h2 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider border-b border-zinc-200 pb-1.5">
            4. Bitácora y Observaciones de Campo
          </h2>
          <div className="flex flex-col gap-2 bg-zinc-50 border border-zinc-200 rounded-xl p-3">
            {notas.map((n) => (
              <div key={n.id} className="bg-white border border-zinc-200/80 rounded-lg p-2.5 text-xs">
                <div className="flex justify-between items-center text-[10px] text-zinc-500 font-semibold mb-1">
                  <span>{n.usuario?.nombre || 'Técnico'}</span>
                  <span className="tabular-nums">{formatDate(n.created_at)}</span>
                </div>
                <p className="text-zinc-800 whitespace-pre-wrap leading-relaxed">{n.contenido}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Audit Events */}
      {includeEvents && eventos.length > 0 && (
        <div className="print-avoid-break flex flex-col gap-2.5">
          <h2 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider border-b border-zinc-200 pb-1.5">
            5. Trazabilidad de Estados (Auditoría)
          </h2>
          <div className="border border-zinc-200 rounded-xl divide-y divide-zinc-100">
            {eventos.map((ev) => (
              <div key={ev.id} className="flex justify-between items-start gap-3 text-xs p-2.5">
                <div className="min-w-0">
                  <span className="font-semibold text-zinc-900">
                    {ESTADO_LABELS[ev.estado_nuevo] || ev.estado_nuevo}
                  </span>
                  {ev.estado_anterior && (
                    <span className="text-[10px] text-zinc-500 ml-1.5">
                      (desde {ESTADO_LABELS[ev.estado_anterior] || ev.estado_anterior})
                    </span>
                  )}
                  {ev.comentario && (
                    <p className="text-[11px] text-zinc-600 mt-0.5">{ev.comentario}</p>
                  )}
                </div>
                <span className="text-[10px] text-zinc-500 font-mono tabular-nums shrink-0">
                  {formatDate(ev.created_at)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6. Conformity & Signature */}
      {includeSignatures && (ot.firma_cliente || ratingValue) && (
        <div className="print-avoid-break flex flex-col gap-3 border-t-2 border-zinc-900 pt-4">
          <h2 className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider">
            Acta de Conformidad y Cierre
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3.5 flex flex-col gap-1.5">
              <span className="text-[10px] font-bold text-zinc-500 uppercase">Receptor del Servicio</span>
              <p><strong>Nombre:</strong> {ot.firma_nombre_cliente || '—'}</p>
              <p><strong>Documento:</strong> {ot.firma_documento_cliente || '—'}</p>
              <p><strong>Fecha de cierre:</strong> {formatDate(ot.fecha_cierre)}</p>
              {ratingValue && (
                <p className="pt-1 border-t border-zinc-200 mt-1">
                  <strong>Satisfacción cliente:</strong> {ratingValue} / 5
                  {ratingComment ? ` — "${ratingComment}"` : ''}
                </p>
              )}
            </div>

            <div className="flex gap-4 items-center justify-around bg-white border border-zinc-200 rounded-xl p-3">
              {ot.firma_cliente && (
                <div className="flex flex-col items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-zinc-500 uppercase">Firma del Cliente</span>
                  <img
                    src={getFileUrl(ot.firma_cliente)}
                    alt="Firma del cliente"
                    className="max-h-16 max-w-[160px] object-contain"
                  />
                </div>
              )}
              {ot.firma_foto_evidencia && (
                <div className="flex flex-col items-center gap-1.5">
                  <span className="text-[10px] font-semibold text-zinc-500 uppercase">Evidencia Final</span>
                  <img
                    src={getFileUrl(ot.firma_foto_evidencia)}
                    alt="Evidencia final"
                    className="max-h-16 max-w-[140px] object-cover rounded border border-zinc-200"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex justify-between items-center text-[10px] text-zinc-400 border-t border-zinc-200 pt-3 mt-2 print-avoid-break">
        <span>{empresaNombre || 'OrderTrack'} · Documento generado electrónicamente</span>
        <span className="font-mono">{ot.codigo_interno}</span>
      </div>
    </div>
  );

  return (
    <>
      {/* Dedicated Print Portal directly under <body> so @media print NEVER renders blank */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="ot-print-portal" className="hidden print:block">
            {renderReportSheet()}
          </div>,
          document.body
        )}

      {/* Interactive Modal Preview */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Vista previa del Informe Técnico PDF"
        className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 print:hidden"
      >
        <div className="bg-white rounded-2xl w-full max-w-6xl h-[92vh] flex flex-col md:flex-row overflow-hidden shadow-2xl border border-zinc-200">
          {/* Config Sidebar */}
          <div className="w-full md:w-72 bg-zinc-50 border-b md:border-b-0 md:border-r border-zinc-200 p-5 flex flex-col gap-5 shrink-0 overflow-y-auto max-h-[38vh] md:max-h-none">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-zinc-900">Informe Técnico</h2>
                <p className="text-xs text-zinc-500 mt-0.5">Personalizar y exportar en A4 / PDF</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar vista previa"
                className="text-zinc-400 hover:text-zinc-700 p-1 rounded-lg hover:bg-zinc-200/60 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            {/* Logo Upload */}
            <div className="flex flex-col gap-2">
              <span className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider">
                Logotipo en membrete
              </span>
              {logoUrl ? (
                <div className="border border-zinc-200 rounded-lg p-2.5 flex items-center justify-between bg-white">
                  <img src={logoUrl} alt="Vista previa de logotipo" className="max-h-9 object-contain" />
                  <button
                    type="button"
                    onClick={() => setLogoUrl(null)}
                    className="text-red-600 text-xs font-semibold hover:underline cursor-pointer"
                  >
                    Quitar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-3 border border-dashed border-zinc-300 hover:border-teal-500 rounded-lg bg-white text-xs font-medium text-zinc-600 flex flex-col gap-0.5 items-center justify-center transition-colors cursor-pointer"
                >
                  <span>Cargar logotipo propio</span>
                  <span className="text-[10px] text-zinc-400">PNG o JPG (máx. 2MB)</span>
                </button>
              )}
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleLogoUpload}
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
              />
              {logoUrl && (
                <div className="flex flex-col gap-1">
                  <div className="flex justify-between text-[11px] text-zinc-600">
                    <span>Altura</span>
                    <span className="tabular-nums">{logoSize}px</span>
                  </div>
                  <input
                    type="range"
                    min="36"
                    max="100"
                    value={logoSize}
                    onChange={(e) => setLogoSize(Number(e.target.value))}
                    className="w-full accent-teal-600 h-1.5 bg-zinc-200 rounded-lg cursor-pointer"
                  />
                </div>
              )}
            </div>

            {/* Sections */}
            <div className="flex flex-col gap-2.5 pt-3 border-t border-zinc-200">
              <span className="text-[11px] font-semibold text-zinc-600 uppercase tracking-wider">
                Secciones incluidas
              </span>
              {[
                { label: 'Protocolo de seguridad', checked: includeSafety, set: setIncludeSafety },
                { label: 'Inspección técnica y fotos', checked: includeTechnical, set: setIncludeTechnical },
                { label: 'Repuestos y materiales', checked: includeSpares, set: setIncludeSpares },
                { label: 'Bitácora de notas', checked: includeNotes, set: setIncludeNotes },
                { label: 'Acta de conformidad y firma', checked: includeSignatures, set: setIncludeSignatures },
                { label: 'Auditoría de eventos', checked: includeEvents, set: setIncludeEvents },
              ].map((opt) => (
                <label key={opt.label} className="flex items-center gap-2.5 text-xs text-zinc-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={opt.checked}
                    onChange={(e) => opt.set(e.target.checked)}
                    className="w-4 h-4 rounded accent-teal-600"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            <div className="mt-auto flex flex-col gap-2 pt-3 border-t border-zinc-200">
              <Button onClick={triggerPrint} className="w-full">
                Imprimir / Guardar PDF
              </Button>
              <Button variant="secondary" onClick={onClose} className="w-full">
                Volver al detalle
              </Button>
            </div>
          </div>

          {/* A4 Preview Canvas */}
          <div className="flex-1 bg-zinc-200/70 p-4 sm:p-8 overflow-auto flex justify-center">
            <div className="w-full max-w-[794px] bg-white border border-zinc-300/80 shadow-md p-6 sm:p-10 h-fit rounded-sm">
              {renderReportSheet()}
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
