'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { ESTADO_COLORS, ESTADO_LABELS, PRIORIDAD_COLORS, PRIORIDAD_LABELS } from '@/lib/constants';
import { evaluarSlaOT } from '@/lib/sla';
import type { OrdenTrabajo, SlaConfig } from '@/types';

interface TecnicoItem {
  id: number;
  nombre: string;
  email: string;
}

interface DespachoAgendaViewProps {
  ordenes: OrdenTrabajo[];
  tecnicos: TecnicoItem[];
  slaConfig: SlaConfig;
  canEdit: boolean;
  onAssign: (ot: OrdenTrabajo) => void;
  onEdit: (ot: OrdenTrabajo) => void;
  onNotas?: (ot: OrdenTrabajo) => void;
  onDropSchedule?: (ot: OrdenTrabajo, targetTecnicoId: number | null, targetDateIso: string) => Promise<void> | void;
}

function getMonday(date: Date): Date {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const DAY_NAMES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

export const DespachoAgendaView: React.FC<DespachoAgendaViewProps> = ({
  ordenes,
  tecnicos,
  slaConfig,
  canEdit,
  onAssign,
  onEdit,
  onNotas,
  onDropSchedule,
}) => {
  const [weekStart, setWeekStart] = useState<Date>(() => getMonday(new Date()));
  const [draggingOtId, setDraggingOtId] = useState<number | null>(null);
  const [dragOverCell, setDragOverCell] = useState<string | null>(null);
  const todayStr = useMemo(() => toIsoDate(new Date()), []);

  const ordenesById = useMemo(() => {
    const m = new Map<number, OrdenTrabajo>();
    for (const o of ordenes) m.set(o.id, o);
    return m;
  }, [ordenes]);

  const handleDragStart = (e: React.DragEvent, ot: OrdenTrabajo) => {
    if (!canEdit || !onDropSchedule) return;
    setDraggingOtId(ot.id);
    e.dataTransfer.setData('text/plain', String(ot.id));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setDraggingOtId(null);
    setDragOverCell(null);
  };

  const handleDropOnCell = (e: React.DragEvent, targetTecnicoId: number | null, targetDateIso: string) => {
    e.preventDefault();
    setDragOverCell(null);
    setDraggingOtId(null);
    if (!canEdit || !onDropSchedule) return;
    const rawId = e.dataTransfer.getData('text/plain');
    const ot = ordenesById.get(Number(rawId));
    if (!ot) return;
    const currentTechId = ot.tecnico_asignado?.id ?? null;
    const currentDateIso = ot.fecha_programada ? ot.fecha_programada.substring(0, 10) : null;
    if (currentTechId === targetTecnicoId && currentDateIso === targetDateIso) return;
    onDropSchedule(ot, targetTecnicoId, targetDateIso);
  };

  const days = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + i);
      return {
        date: d,
        iso: toIsoDate(d),
        dayName: DAY_NAMES[i],
        dayNum: d.getDate(),
        monthShort: d.toLocaleDateString('es-PE', { month: 'short' }),
        isToday: toIsoDate(d) === todayStr,
      };
    });
  }, [weekStart, todayStr]);

  const weekSet = useMemo(() => new Set(days.map((d) => d.iso)), [days]);

  // Split orders into scheduled within visible week vs unscheduled / backlog
  const { scheduledGrid, unscheduledActive } = useMemo(() => {
    const grid = new Map<string, OrdenTrabajo[]>();
    const unscheduled: OrdenTrabajo[] = [];

    for (const ot of ordenes) {
      if (['ANULADA', 'RECHAZADA'].includes(ot.estado)) continue;
      const dateStr = ot.fecha_programada ? ot.fecha_programada.substring(0, 10) : null;
      if (dateStr && weekSet.has(dateStr)) {
        const techKey = ot.tecnico_asignado?.id ? String(ot.tecnico_asignado.id) : 'unassigned';
        const cellKey = `${techKey}|${dateStr}`;
        const list = grid.get(cellKey) ?? [];
        list.push(ot);
        grid.set(cellKey, list);
      } else if (!dateStr && !['COMPLETADA', 'CERRADA'].includes(ot.estado)) {
        unscheduled.push(ot);
      }
    }

    return { scheduledGrid: grid, unscheduledActive: unscheduled };
  }, [ordenes, weekSet]);

  // Combine technicians from prop + any technician referenced in orders
  const rows = useMemo(() => {
    const map = new Map<number, TecnicoItem>();
    for (const t of tecnicos) map.set(t.id, t);
    for (const ot of ordenes) {
      if (ot.tecnico_asignado && !map.has(ot.tecnico_asignado.id)) {
        map.set(ot.tecnico_asignado.id, {
          id: ot.tecnico_asignado.id,
          nombre: ot.tecnico_asignado.nombre,
          email: ot.tecnico_asignado.email,
        });
      }
    }
    return [
      { key: 'unassigned', nombre: 'Sin asignar', subtitle: 'Requiere despacho', id: null as number | null },
      ...Array.from(map.values())
        .sort((a, b) => a.nombre.localeCompare(b.nombre))
        .map((t) => ({ key: String(t.id), nombre: t.nombre, subtitle: t.email, id: t.id })),
    ];
  }, [tecnicos, ordenes]);

  const shiftWeek = (deltaDays: number) => {
    setWeekStart((prev) => {
      const next = new Date(prev);
      next.setDate(prev.getDate() + deltaDays);
      return next;
    });
  };

  const rangeLabel = `${days[0].dayNum} ${days[0].monthShort} – ${days[6].dayNum} ${days[6].monthShort} ${days[6].date.getFullYear()}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <Card className="p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => shiftWeek(-7)}>
            Semana anterior
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setWeekStart(getMonday(new Date()))}>
            Hoy
          </Button>
          <Button variant="secondary" size="sm" onClick={() => shiftWeek(7)}>
            Semana siguiente
          </Button>
          <span className="text-xs font-semibold text-zinc-900 ml-2 capitalize tabular-nums">
            {rangeLabel}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
          {canEdit && onDropSchedule && (
            <span className="text-teal-700 font-medium">
              Arrastra tarjetas entre técnicos y días para reprogramar
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500" />
            Sobrecarga (&ge; 3 OTs/día)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-red-500" />
            SLA vencido
          </span>
        </div>
      </Card>

      {/* Weekly Technician Dispatch Grid */}
      <Card className="p-0 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] border-collapse text-left">
            <thead>
              <tr className="bg-zinc-50/90 border-b border-zinc-200">
                <th className="w-52 px-4 py-3 text-[11px] font-semibold text-zinc-600 sticky left-0 bg-zinc-50 z-10 border-r border-zinc-200/80">
                  Técnico / Cuadrilla
                </th>
                {days.map((d) => (
                  <th
                    key={d.iso}
                    className={`px-2.5 py-2.5 text-center border-r last:border-r-0 border-zinc-200/70 ${
                      d.isToday ? 'bg-teal-50/70' : ''
                    }`}
                  >
                    <div className="flex flex-col items-center">
                      <span className={`text-[10px] font-semibold uppercase ${d.isToday ? 'text-teal-700' : 'text-zinc-500'}`}>
                        {d.dayName}
                      </span>
                      <span
                        className={`text-sm font-semibold tabular-nums mt-0.5 w-7 h-7 rounded-full flex items-center justify-center ${
                          d.isToday ? 'bg-teal-600 text-white' : 'text-zinc-900'
                        }`}
                      >
                        {d.dayNum}
                      </span>
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200/70">
              {rows.map((row) => {
                const weekTotal = days.reduce(
                  (acc, d) => acc + (scheduledGrid.get(`${row.key}|${d.iso}`)?.length ?? 0),
                  0
                );
                return (
                  <tr key={row.key} className="align-top hover:bg-zinc-50/30">
                    <td className="px-4 py-3 sticky left-0 bg-white z-10 border-r border-zinc-200/80">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className={`text-xs font-semibold truncate ${row.id === null ? 'text-amber-700' : 'text-zinc-900'}`}>
                            {row.nombre}
                          </p>
                          <p className="text-[11px] text-zinc-400 truncate mt-0.5">{row.subtitle}</p>
                        </div>
                        <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-700 text-[10px] font-semibold tabular-nums shrink-0">
                          {weekTotal}
                        </span>
                      </div>
                    </td>

                    {days.map((d) => {
                      const cellKey = `${row.key}|${d.iso}`;
                      const cellOts = scheduledGrid.get(cellKey) ?? [];
                      const isOverloaded = row.id !== null && cellOts.length >= 3;
                      const isDropTarget = dragOverCell === cellKey;
                      return (
                        <td
                          key={d.iso}
                          onDragOver={(e) => {
                            if (!canEdit || !onDropSchedule) return;
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverCell !== cellKey) setDragOverCell(cellKey);
                          }}
                          onDragLeave={() => {
                            if (dragOverCell === cellKey) setDragOverCell(null);
                          }}
                          onDrop={(e) => handleDropOnCell(e, row.id, d.iso)}
                          className={`p-2 border-r last:border-r-0 border-zinc-100 min-h-[84px] transition-colors ${
                            isDropTarget
                              ? 'bg-teal-50/70 ring-2 ring-inset ring-teal-500'
                              : isOverloaded
                                ? 'bg-amber-50/50'
                                : d.isToday
                                  ? 'bg-teal-50/20'
                                  : ''
                          }`}
                        >
                          {isOverloaded && (
                            <div className="mb-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold text-center">
                              Carga alta ({cellOts.length})
                            </div>
                          )}
                          <div className="flex flex-col gap-1.5">
                            {cellOts.map((ot) => {
                              const st = ESTADO_COLORS[ot.estado];
                              const pr = PRIORIDAD_COLORS[ot.prioridad];
                              const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });
                              const hora = ot.fecha_programada && ot.fecha_programada.length > 11
                                ? ot.fecha_programada.substring(11, 16)
                                : null;
                              const isDragging = draggingOtId === ot.id;
                              return (
                                <div
                                  key={ot.id}
                                  draggable={Boolean(canEdit && onDropSchedule)}
                                  onDragStart={(e) => handleDragStart(e, ot)}
                                  onDragEnd={handleDragEnd}
                                  className={`p-2 rounded-lg border bg-white shadow-2xs transition-all hover:border-teal-400 ${
                                    canEdit && onDropSchedule ? 'cursor-grab active:cursor-grabbing' : ''
                                  } ${isDragging ? 'opacity-45 scale-[0.98]' : ''} ${
                                    sla?.vencida ? 'border-red-300' : 'border-zinc-200/90'
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <Link
                                      href={`/ordenes/${ot.id}`}
                                      className="text-[11px] font-mono font-semibold text-zinc-900 hover:text-teal-700 hover:underline truncate"
                                    >
                                      {ot.codigo_interno}
                                    </Link>
                                    {hora && (
                                      <span className="text-[10px] font-mono text-zinc-400 tabular-nums shrink-0">
                                        {hora}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-zinc-700 font-medium line-clamp-2 mt-0.5 leading-snug" title={ot.titulo}>
                                    {ot.titulo}
                                  </p>
                                  <p className="text-[10px] text-zinc-500 truncate mt-0.5">
                                    {ot.cliente?.nombre || '—'}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1 mt-1.5">
                                    <Badge bg={st.bg} text={st.text} border={st.border} className="text-[10px] px-1.5 py-0">
                                      {ESTADO_LABELS[ot.estado]}
                                    </Badge>
                                    <Badge bg={pr.bg} text={pr.text} border={pr.border} className="text-[10px] px-1.5 py-0">
                                      {PRIORIDAD_LABELS[ot.prioridad]}
                                    </Badge>
                                    {sla?.vencida && (
                                      <span className="text-[10px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-full px-1.5">
                                        SLA
                                      </span>
                                    )}
                                  </div>
                                  {canEdit && (
                                    <div className="flex items-center gap-2 mt-1.5 pt-1.5 border-t border-zinc-100 flex-wrap">
                                      {onNotas && (
                                        <button
                                          type="button"
                                          onClick={() => onNotas(ot)}
                                          className="text-[11px] font-semibold text-zinc-600 hover:text-zinc-950 cursor-pointer"
                                        >
                                          Notas
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => onEdit(ot)}
                                        className="text-[11px] font-semibold text-zinc-600 hover:text-teal-700 cursor-pointer"
                                      >
                                        Reprogramar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onAssign(ot)}
                                        className="text-[11px] font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                                      >
                                        Asignar
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Unscheduled Active Orders Backlog */}
      {unscheduledActive.length > 0 && (
        <Card className="p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-xs font-semibold text-zinc-900">
                Órdenes activas sin fecha programada ({unscheduledActive.length})
              </h3>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Asigne una fecha y técnico para incorporarlas a la agenda semanal.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {unscheduledActive.slice(0, 9).map((ot) => {
              const pr = PRIORIDAD_COLORS[ot.prioridad];
              return (
                <div
                  key={ot.id}
                  draggable={Boolean(canEdit && onDropSchedule)}
                  onDragStart={(e) => handleDragStart(e, ot)}
                  onDragEnd={handleDragEnd}
                  className={`p-3 rounded-xl border border-zinc-200/80 bg-zinc-50/50 flex items-center justify-between gap-3 ${
                    canEdit && onDropSchedule ? 'cursor-grab active:cursor-grabbing hover:border-teal-400' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Link
                        href={`/ordenes/${ot.id}`}
                        className="text-xs font-mono font-semibold text-zinc-900 hover:text-teal-700 hover:underline"
                      >
                        {ot.codigo_interno}
                      </Link>
                      <Badge bg={pr.bg} text={pr.text} border={pr.border} className="text-[10px]">
                        {PRIORIDAD_LABELS[ot.prioridad]}
                      </Badge>
                    </div>
                    <p className="text-xs text-zinc-700 truncate mt-0.5">{ot.titulo}</p>
                    <p className="text-[11px] text-zinc-500 truncate">{ot.cliente?.nombre}</p>
                  </div>
                  {canEdit && (
                    <Button variant="secondary" size="sm" onClick={() => onEdit(ot)}>
                      Programar
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
};
