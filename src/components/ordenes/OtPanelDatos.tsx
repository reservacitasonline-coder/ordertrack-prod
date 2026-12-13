'use client';

import React from 'react';
import { OrdenTrabajo, OTEvento, OTNota, OTAdjunto, SlaConfig, EstadoOT } from '@/types';
import { ESTADO_LABELS, ESTADOS_NO_ASIGNABLES, PRIORIDAD_LABELS } from '@/lib/constants';
import { evaluarSlaOT, formatearDuracionSla } from '@/lib/sla';
import { Button } from '@/components/ui/Button';

export interface ChecklistRespuestaResumen {
  plantilla_item_id: number;
  valor_booleano?: boolean | null;
}

interface OtPanelDatosProps {
  ot: OrdenTrabajo | null;
  eventos: OTEvento[];
  notas: OTNota[];
  adjuntos: OTAdjunto[];
  checklistRespuestas?: ChecklistRespuestaResumen[];
  slaConfig: SlaConfig;
  canEditTerminalState?: boolean;
  reabriendo: boolean;
  onAsignar: () => void;
  onTransicion: (estadoInicial?: EstadoOT) => void;
  onReabrir: () => void;
  onEdit: () => void;
  onImprimirInforme: () => void;
  onBackMobile?: () => void;
}

function formatShortDate(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const OtPanelDatos: React.FC<OtPanelDatosProps> = ({
  ot,
  eventos,
  notas,
  adjuntos,
  checklistRespuestas = [],
  slaConfig,
  canEditTerminalState = false,
  reabriendo,
  onAsignar,
  onTransicion,
  onReabrir,
  onEdit,
  onImprimirInforme,
  onBackMobile,
}) => {
  if (!ot) {
    return (
      <aside className="w-full lg:w-[392px] bg-white border-b lg:border-b-0 lg:border-r border-[#E9E6E0] flex flex-col items-center justify-center p-8 text-center shrink-0">
        <p className="text-[14px] font-medium text-[#121A19]">Esperando selección</p>
        <p className="text-[13px] text-[#9AA19F] mt-1">
          Aquí verás el estado, las validaciones y la siguiente acción de cada orden.
        </p>
      </aside>
    );
  }

  const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });
  const isClosed = ot.estado === 'CERRADA';
  const isNegative = ot.estado === 'RECHAZADA' || ot.estado === 'ANULADA';
  const isPausedOrWaiting = ot.estado === 'PAUSADA' || ot.estado === 'ESPERANDO_REPUESTO';
  const canAssign = !ESTADOS_NO_ASIGNABLES.includes(ot.estado);

  // Real operational checks
  const hasTecnico = Boolean(ot.tecnico_asignado);
  const slaOk = !sla || sla.estado === 'ok';
  const hasEvidencia = adjuntos.length > 0 || notas.length > 0 || Boolean(ot.firma_foto_evidencia);
  const hasFirma = Boolean(ot.firma_cliente);

  // Checklist completion check
  const checklistItemIds = Array.from(
    new Set(
      (ot.plantillas ?? []).flatMap((p) => (Array.isArray(p.items) ? p.items.map((it) => it.id) : []))
    )
  );
  const totalChecklistItems = checklistItemIds.length;
  const answeredChecklistIds = new Set(
    checklistRespuestas
      .filter((r) => r.valor_booleano !== false)
      .map((r) => r.plantilla_item_id)
  );
  const completedChecklistCount = checklistItemIds.filter((itemId) =>
    answeredChecklistIds.has(itemId)
  ).length;
  const hasChecklist = totalChecklistItems > 0;
  const checklistCompleted = hasChecklist && completedChecklistCount >= totalChecklistItems;

  // Determine if a human-review amber alert should be shown (only when there is a real problem)
  let alerta: { titulo: string; detalle: string; accionLabel?: string; onAccion?: () => void } | null = null;
  if (!isClosed && !isNegative) {
    if (sla?.vencida) {
      alerta = {
        titulo: 'SLA vencido',
        detalle: `Objetivo ${sla.objetivo_horas}h · consumido ${Math.round(sla.porcentaje_consumido * 100)}% (${formatearDuracionSla(Math.abs(sla.minutos_restantes))} de exceso).`,
      };
    } else if (sla?.estado === 'warning') {
      alerta = {
        titulo: 'SLA en riesgo',
        detalle: `Objetivo ${sla.objetivo_horas}h · quedan ${formatearDuracionSla(sla.minutos_restantes)} para vencer.`,
      };
    } else if (!hasTecnico) {
      alerta = {
        titulo: 'Sin técnico asignado',
        detalle: `Prioridad ${PRIORIDAD_LABELS[ot.prioridad]} · requiere asignación para iniciar atención.`,
        accionLabel: 'Asignar ahora',
        onAccion: onAsignar,
      };
    } else if (ot.estado === 'ESPERANDO_REPUESTO') {
      alerta = {
        titulo: 'Esperando repuesto',
        detalle: 'La atención está detenida hasta confirmar disponibilidad del repuesto.',
      };
    } else if (ot.estado === 'PAUSADA') {
      alerta = {
        titulo: 'Orden pausada',
        detalle: 'La ejecución se encuentra pausada y requiere seguimiento para reanudar.',
      };
    } else if (ot.estado === 'COMPLETADA' && !hasFirma) {
      alerta = {
        titulo: 'Falta firma de conformidad',
        detalle: 'La orden fue marcada como completada sin firma del cliente registrada.',
      };
    }
  }

  const statusTone =
    isNegative || sla?.vencida
      ? { dot: 'bg-[#B3412F]', text: 'text-[#B3412F]', label: isNegative ? ESTADO_LABELS[ot.estado] : 'SLA vencido' }
      : alerta
        ? { dot: 'bg-[#E0A23A]', text: 'text-[#B26B12]', label: 'Requiere revisión' }
        : { dot: 'bg-[#0D6A66]', text: 'text-[#0D6A66]', label: isClosed ? 'Cerrada' : 'En regla' };

  const estadoPillClass = isNegative
    ? 'bg-[#B3412F]/10 text-[#B3412F]'
    : isPausedOrWaiting
      ? 'bg-[#FFF5DC] text-[#B26B12]'
      : 'bg-[#EEF6F4] text-[#0D6A66]';

  // Primary contextual action (single clear next step; never duplicated in secondary actions)
  type ActivePrimaryAction =
    | { kind: 'assign'; label: string }
    | { kind: 'specific_transition'; label: string; target: EstadoOT }
    | { kind: 'generic_transition'; label: string };

  const activePrimaryAction: ActivePrimaryAction | null = (() => {
    if (isClosed || isNegative) return null;
    if (!hasTecnico && canAssign) {
      return { kind: 'assign', label: 'Asignar técnico' };
    }
    if (ot.estado === 'RECIBIDA' || ot.estado === 'EN_REVISION') {
      return { kind: 'specific_transition', label: 'Programar orden', target: 'PROGRAMADA' };
    }
    if (ot.estado === 'PROGRAMADA') {
      return { kind: 'specific_transition', label: 'Iniciar ejecución', target: 'EN_EJECUCION' };
    }
    if (ot.estado === 'PAUSADA' || ot.estado === 'ESPERANDO_REPUESTO') {
      return { kind: 'specific_transition', label: 'Reanudar orden', target: 'EN_EJECUCION' };
    }
    if (ot.estado === 'COMPLETADA') {
      return { kind: 'specific_transition', label: 'Cerrar orden', target: 'CERRADA' };
    }
    return { kind: 'generic_transition', label: 'Cambiar estado' };
  })();

  const renderPrimaryAction = () => {
    if (isClosed) {
      return (
        <div className="flex flex-col gap-2.5">
          <div className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[19px] bg-[#E0EFEC] text-[#0D6A66] text-[13px] font-medium">
            <span className="w-2 h-2 rounded-full bg-[#0D6A66]" />
            Cerrada{ot.fecha_cierre ? ` el ${formatShortDate(ot.fecha_cierre)}` : ''}
          </div>
          <Button variant="secondary" size="sm" onClick={onReabrir} isLoading={reabriendo} className="w-full">
            Reabrir orden
          </Button>
        </div>
      );
    }

    if (isNegative) {
      return (
        <div className="flex flex-col gap-2.5">
          <div className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-[19px] bg-[#B3412F]/10 text-[#B3412F] text-[13px] font-medium w-full">
            <span className="w-2 h-2 rounded-full bg-[#B3412F]" />
            {ESTADO_LABELS[ot.estado]}
          </div>
          {canEditTerminalState && (
            <Button variant="secondary" size="sm" onClick={() => onTransicion()} className="w-full">
              Cambiar estado
            </Button>
          )}
        </div>
      );
    }

    if (!activePrimaryAction) return null;

    if (activePrimaryAction.kind === 'assign') {
      return (
        <Button onClick={onAsignar} className="w-full">
          {activePrimaryAction.label}
        </Button>
      );
    }

    if (activePrimaryAction.kind === 'specific_transition') {
      return (
        <Button onClick={() => onTransicion(activePrimaryAction.target)} className="w-full">
          {activePrimaryAction.label}
        </Button>
      );
    }

    return (
      <Button onClick={() => onTransicion()} className="w-full">
        {activePrimaryAction.label}
      </Button>
    );
  };

  return (
    <aside className="w-full lg:w-[392px] bg-white border-b lg:border-b-0 lg:border-r border-[#E9E6E0] flex flex-col shrink-0 overflow-hidden">
      {/* 1. Panel header: OT code + status */}
      <div className="h-12 px-6 border-b border-[#E9E6E0] flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackMobile && (
            <button
              type="button"
              onClick={onBackMobile}
              className="lg:hidden inline-flex items-center gap-1 text-[13px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] cursor-pointer shrink-0"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
              </svg>
              Bandeja
            </button>
          )}
          <span className="text-[14px] font-semibold font-mono text-[#121A19] truncate tabular-nums">
            {ot.codigo_interno}
          </span>
        </div>
        <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium shrink-0 ${statusTone.text}`}>
          <span className={`w-2 h-2 rounded-full ${statusTone.dot}`} />
          {statusTone.label}
        </span>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
        {/* 2. Key fields */}
        <dl className="flex flex-col gap-3 text-[13.5px]">
          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#6B7472]">Estado</dt>
            <dd className={`font-medium px-2.5 py-0.5 rounded-[19px] text-[12.5px] ${estadoPillClass}`}>
              {ESTADO_LABELS[ot.estado]}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#6B7472]">Prioridad</dt>
            <dd className="font-medium text-[#121A19]">{PRIORIDAD_LABELS[ot.prioridad]}</dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#6B7472]">SLA{sla ? ` (${sla.objetivo_horas}h)` : ''}</dt>
            <dd
              className={`font-medium tabular-nums ${
                sla?.vencida
                  ? 'text-[#B3412F]'
                  : sla?.estado === 'warning'
                    ? 'text-[#B26B12]'
                    : 'text-[#0D6A66]'
              }`}
            >
              {!sla
                ? '—'
                : isClosed || ot.estado === 'COMPLETADA'
                  ? sla.cumplido === false
                    ? 'Incumplido'
                    : 'Cumplido'
                  : sla.vencida
                    ? `Vencido (${formatearDuracionSla(Math.abs(sla.minutos_restantes))})`
                    : `${formatearDuracionSla(sla.minutos_restantes)} restantes`}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#6B7472]">Técnico</dt>
            <dd className="flex items-center gap-2 min-w-0">
              <span className={`truncate font-medium ${hasTecnico ? 'text-[#121A19]' : 'text-[#B26B12]'}`}>
                {ot.tecnico_asignado?.nombre || 'Sin asignar'}
              </span>
              {canAssign && (
                <button
                  type="button"
                  onClick={onAsignar}
                  className="text-[12px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] shrink-0 cursor-pointer"
                >
                  {hasTecnico ? 'Cambiar' : 'Asignar'}
                </button>
              )}
            </dd>
          </div>

          <div className="flex items-center justify-between gap-3">
            <dt className="text-[#6B7472]">Fecha Programada</dt>
            <dd className="font-medium text-[#121A19] tabular-nums">
              {ot.fecha_programada ? formatShortDate(ot.fecha_programada) : 'Sin programar'}
            </dd>
          </div>
        </dl>

        <hr className="border-[#E9E6E0]" />

        {/* 3. Checks */}
        <div>
          <p className="text-[12px] font-medium text-[#6B7472] mb-2.5">Validaciones</p>
          <ul className="flex flex-col gap-2 text-[13px]">
            <CheckRow ok={hasTecnico} label={hasTecnico ? 'Técnico asignado' : 'Falta asignar técnico'} />
            <CheckRow
              ok={slaOk}
              warn={sla?.estado === 'warning'}
              negative={Boolean(sla?.vencida)}
              label={sla?.vencida ? 'SLA fuera de plazo' : sla?.estado === 'warning' ? 'SLA próximo a vencer' : 'SLA dentro de plazo'}
            />
            <CheckRow
              ok={hasEvidencia}
              neutral={!hasEvidencia}
              label={hasEvidencia ? 'Notas o evidencia adjunta' : 'Sin notas ni fotos aún'}
            />
            <CheckRow
              ok={checklistCompleted}
              neutral={!hasChecklist || (!checklistCompleted && ot.estado !== 'COMPLETADA')}
              label={
                !hasChecklist
                  ? 'Sin checklist asignado'
                  : checklistCompleted
                    ? `Check list completado (${completedChecklistCount}/${totalChecklistItems})`
                    : `Check list pendiente (${completedChecklistCount}/${totalChecklistItems})`
              }
            />
            <CheckRow
              ok={hasFirma}
              neutral={!hasFirma && ot.estado !== 'COMPLETADA'}
              label={hasFirma ? 'Firma del cliente registrada' : 'Firma del cliente pendiente'}
            />
          </ul>
        </div>

        {/* 4. Amber alert card (ONLY when there is an issue) */}
        {alerta && (
          <div className="p-4 rounded-[14px] bg-[#FFF5DC] border border-[#F2DCA6] flex flex-col gap-1.5 animate-pop">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E0A23A] shrink-0" />
              <p className="text-[13.5px] font-semibold text-[#B26B12]">{alerta.titulo}</p>
            </div>
            <p className="text-[12.5px] text-[#7A4B0E] leading-relaxed">{alerta.detalle}</p>
            {alerta.accionLabel && alerta.onAccion && (
              <button
                type="button"
                onClick={alerta.onAccion}
                className="self-start mt-1 text-[12.5px] font-semibold text-[#B26B12] hover:underline cursor-pointer"
              >
                {alerta.accionLabel} →
              </button>
            )}
          </div>
        )}

        {/* 5. Primary & secondary actions */}
        <div className="flex flex-col gap-2">
          {renderPrimaryAction()}
          {activePrimaryAction &&
            (activePrimaryAction.kind === 'generic_transition' ? (
              <Button variant="secondary" size="sm" onClick={onEdit} className="w-full">
                Editar datos
              </Button>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <Button variant="secondary" size="sm" onClick={() => onTransicion()}>
                  {activePrimaryAction.kind === 'specific_transition' ? 'Otro estado' : 'Cambiar estado'}
                </Button>
                <Button variant="secondary" size="sm" onClick={onEdit}>
                  Editar datos
                </Button>
              </div>
            ))}
          <Button
            variant="secondary"
            size="sm"
            onClick={onImprimirInforme}
            className="w-full !bg-[#EEF6F4] !border-[#BBDCD5] !text-[#0D6A66] hover:!bg-[#E0EFEC]"
          >
            Generar PDF
          </Button>
        </div>

        <hr className="border-[#E9E6E0]" />

        {/* 6. Audit log */}
        <div>
          <p className="text-[12px] font-medium text-[#6B7472] mb-3">
            Historial ({eventos.length})
          </p>
          {eventos.length === 0 ? (
            <p className="text-[12.5px] text-[#9AA19F]">Sin movimientos registrados.</p>
          ) : (
            <ol className="flex flex-col gap-3">
              {eventos.slice(0, 12).map((ev) => (
                <li key={ev.id} className="flex gap-2.5 text-[12.5px]">
                  <span
                    className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${
                      ev.estado_nuevo === 'RECHAZADA' || ev.estado_nuevo === 'ANULADA'
                        ? 'bg-[#B3412F]'
                        : ev.origen === 'sistema' || ev.origen === 'automatico'
                          ? 'bg-[#0D6A66]'
                          : 'bg-[#9AA19F]'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-[#121A19] leading-snug">
                      <span className="font-medium">{ESTADO_LABELS[ev.estado_nuevo] || ev.estado_nuevo}</span>
                      {ev.usuario?.nombre ? ` · ${ev.usuario.nombre}` : ' · Sistema'}
                    </p>
                    {ev.comentario && (
                      <p className="text-[#6B7472] text-[12px] mt-0.5 break-words">{ev.comentario}</p>
                    )}
                    <p className="text-[#9AA19F] text-[11px] mt-0.5 tabular-nums">
                      {formatShortDate(ev.created_at)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </aside>
  );
};

const CheckRow: React.FC<{
  ok: boolean;
  warn?: boolean;
  negative?: boolean;
  neutral?: boolean;
  label: string;
}> = ({ ok, warn, negative, neutral, label }) => {
  const color = negative
    ? 'text-[#B3412F]'
    : warn
      ? 'text-[#B26B12]'
      : ok
        ? 'text-[#0D6A66]'
        : neutral
          ? 'text-[#9AA19F]'
          : 'text-[#B26B12]';

  return (
    <li className="flex items-center gap-2.5">
      <span className={`w-4 h-4 flex items-center justify-center shrink-0 font-semibold ${color}`}>
        {ok ? '✓' : negative ? '×' : neutral ? '·' : '!'}
      </span>
      <span className={ok ? 'text-[#121A19]' : 'text-[#6B7472]'}>{label}</span>
    </li>
  );
};
