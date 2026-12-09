'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/app/(protected)/layout';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Badge } from '@/components/ui/Badge';
import { OrdenTrabajo, SlaConfig } from '@/types';
import { DEFAULT_SLA_CONFIG, ESTADO_COLORS, ESTADO_LABELS, PRIORIDAD_COLORS, PRIORIDAD_LABELS } from '@/lib/constants';
import { evaluarSlaOT, formatearDuracionSla } from '@/lib/sla';

export default function MobileServiceManagementPage() {
  const { user } = useAuth();
  const [ordenes, setOrdenes] = useState<OrdenTrabajo[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [horasLimite, setHorasLimite] = useState<number>(24);
  const [slaConfig, setSlaConfig] = useState<SlaConfig>(DEFAULT_SLA_CONFIG);
  const [tabFiltro, setTabFiltro] = useState<'activas' | 'cerradas' | 'todas'>('activas');
  const [busqueda, setBusqueda] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const secondaryDateText = useMemo(() => {
    const now = new Date();
    const formatted = now.toLocaleDateString('es-PE', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    return `Hoy, ${formatted}`;
  }, []);

  useEffect(() => {
    if (user?.empresa_id) {
      apiFetch<{ horas_edicion_post_cierre?: number; sla_config?: SlaConfig }>(
        `/empresas/${user.empresa_id}/config`
      )
        .then((cfg) => {
          if (cfg && typeof cfg.horas_edicion_post_cierre === 'number') {
            setHorasLimite(cfg.horas_edicion_post_cierre);
          }
          if (cfg?.sla_config) {
            setSlaConfig(cfg.sla_config);
          }
        })
        .catch(() => {});
    }
  }, [user?.empresa_id]);

  const loadBandeja = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiOrdenes = await apiFetch<OrdenTrabajo[]>('/tecnico/ordenes');
      setOrdenes(Array.isArray(apiOrdenes) ? apiOrdenes : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar sus órdenes asignadas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      setNowMs(Date.now());
      loadBandeja();
    });
  }, [loadBandeja]);

  const activas = useMemo(
    () => ordenes.filter((o) => !['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA'].includes(o.estado)),
    [ordenes]
  );
  const cerradas = useMemo(
    () => ordenes.filter((o) => ['COMPLETADA', 'CERRADA'].includes(o.estado)),
    [ordenes]
  );

  const ordenesMostradas = useMemo(() => {
    const base = tabFiltro === 'activas' ? activas : tabFiltro === 'cerradas' ? cerradas : ordenes;
    const q = busqueda.trim().toLowerCase();
    const filtradas = q
      ? base.filter(
          (o) =>
            o.codigo_interno.toLowerCase().includes(q) ||
            o.titulo.toLowerCase().includes(q) ||
            (o.cliente?.nombre || '').toLowerCase().includes(q)
        )
      : base;

    // Orden natural por urgencia operativa: En curso primero -> SLA crítico/en riesgo -> hora programada
    return [...filtradas].sort((a, b) => {
      const aActive = a.estado === 'EN_EJECUCION' ? 0 : 1;
      const bActive = b.estado === 'EN_EJECUCION' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;

      const slaA = evaluarSlaOT(a, { empresaSla: slaConfig });
      const slaB = evaluarSlaOT(b, { empresaSla: slaConfig });
      const rankSla = (s: ReturnType<typeof evaluarSlaOT>) =>
        !s ? 3 : s.estado === 'critical' ? 0 : s.estado === 'warning' ? 1 : 2;
      const rA = rankSla(slaA);
      const rB = rankSla(slaB);
      if (rA !== rB) return rA - rB;

      const dateA = a.fecha_programada ? new Date(a.fecha_programada).getTime() : Number.MAX_SAFE_INTEGER;
      const dateB = b.fecha_programada ? new Date(b.fecha_programada).getTime() : Number.MAX_SAFE_INTEGER;
      return dateA - dateB;
    });
  }, [tabFiltro, activas, cerradas, ordenes, busqueda, slaConfig]);

  return (
    <div className="w-full max-w-lg mx-auto min-h-[calc(100vh-8rem)] bg-white sm:border sm:border-zinc-200/80 sm:rounded-2xl sm:shadow-sm flex flex-col text-zinc-900 pb-6 overflow-hidden">
      {/* Header */}
      <header className="bg-white border-b border-zinc-200/80 pt-5 px-4 pb-3.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            Mis Órdenes
          </h1>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200/80 tabular-nums">
              {ordenes.length} asignadas
            </span>
            <button
              type="button"
              onClick={() => {
                setNowMs(Date.now());
                loadBandeja();
              }}
              disabled={loading}
              aria-label="Actualizar bandeja de órdenes"
              className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-700 transition-colors cursor-pointer disabled:opacity-50"
            >
              {loading ? 'Cargando...' : 'Actualizar'}
            </button>
          </div>
        </div>

        <div className="text-xs text-zinc-500 flex justify-between items-center">
          <span className="capitalize">{secondaryDateText}</span>
          <span className="text-[11px] text-zinc-400 tabular-nums">
            Edición post-cierre: {horasLimite}h
          </span>
        </div>

        {ordenes.length > 3 && (
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por código OT, título o cliente..."
            className="w-full h-10 px-3 text-xs text-zinc-900 bg-zinc-50 border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-none focus:bg-white focus:ring-2 focus:ring-teal-500"
          />
        )}
      </header>

      {/* Filter Tabs */}
      <div className="px-4 pt-3 pb-2 bg-slate-50/70">
        <div className="bg-zinc-200/70 p-1 rounded-xl flex items-center h-10 w-full gap-1" role="tablist">
          {(
            [
              { key: 'activas', label: 'Activas', count: activas.length },
              { key: 'cerradas', label: 'Cerradas', count: cerradas.length },
              { key: 'todas', label: 'Todas', count: ordenes.length },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tabFiltro === t.key}
              onClick={() => setTabFiltro(t.key)}
              className={`flex-1 flex items-center justify-center gap-1.5 h-full rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                tabFiltro === t.key
                  ? 'bg-white text-zinc-950 shadow-2xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              <span>{t.label}</span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold tabular-nums ${
                  tabFiltro === t.key ? 'bg-teal-50 text-teal-700' : 'bg-zinc-300/60 text-zinc-600'
                }`}
              >
                {t.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Cards List */}
      <div className="px-4 py-3 space-y-3 bg-slate-50/40 flex-1">
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="bg-white border border-zinc-200 rounded-2xl p-4 animate-pulse space-y-3">
                <div className="h-3.5 w-28 bg-zinc-200 rounded" />
                <div className="h-4 w-3/4 bg-zinc-200 rounded" />
                <div className="h-3 w-1/2 bg-zinc-100 rounded" />
              </div>
            ))}
          </div>
        ) : error ? (
          <ErrorMessage title="Error de conexión" message={error} retry={loadBandeja} />
        ) : ordenesMostradas.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-14 text-center bg-white border border-dashed border-zinc-200 rounded-2xl px-6">
            <div className="w-11 h-11 rounded-full bg-zinc-100 text-zinc-400 flex items-center justify-center mb-3">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-sm font-semibold text-zinc-800">
              {tabFiltro === 'activas'
                ? 'Sin órdenes activas en curso'
                : tabFiltro === 'cerradas'
                  ? 'Sin órdenes cerradas registradas'
                  : 'Sin órdenes asignadas'}
            </p>
            <p className="text-xs text-zinc-500 mt-1 max-w-xs">
              {tabFiltro === 'cerradas'
                ? 'Sus órdenes finalizadas aparecerán aquí para consulta o edición dentro del plazo permitido.'
                : 'Cuando coordinación le asigne una nueva orden aparecerá aquí automáticamente.'}
            </p>
          </div>
        ) : (
          ordenesMostradas.map((ot) => {
            const isInProgress = ot.estado === 'EN_EJECUCION';
            const isCerrada = ot.estado === 'COMPLETADA' || ot.estado === 'CERRADA';
            const prio = PRIORIDAD_COLORS[ot.prioridad] || PRIORIDAD_COLORS.media;
            const st = ESTADO_COLORS[ot.estado] || ESTADO_COLORS.RECIBIDA;
            const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });

            const dateObj = ot.fecha_programada
              ? new Date(ot.fecha_programada)
              : ot.created_at
                ? new Date(ot.created_at)
                : null;
            const dateLabel = dateObj
              ? dateObj.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' })
              : 'Sin fecha';
            const timeLabel = dateObj
              ? dateObj.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
              : '';

            let isEditable = false;
            let tiempoRestanteTexto = '';
            if (isCerrada && horasLimite > 0) {
              const fechaRef = ot.fecha_cierre || ot.updated_at;
              if (fechaRef) {
                const elapsedHours = (nowMs - new Date(fechaRef).getTime()) / (1000 * 60 * 60);
                if (elapsedHours <= horasLimite) {
                  isEditable = true;
                  const hRest = Math.max(0, Math.floor(horasLimite - elapsedHours));
                  const mRest = Math.max(0, Math.floor((horasLimite - elapsedHours - hRest) * 60));
                  tiempoRestanteTexto = `${hRest}h ${mRest}m`;
                }
              }
            }

            return (
              <Link
                key={ot.id}
                href={`/tecnico/ordenes/${ot.id}`}
                className={`block rounded-2xl p-4 transition-all border focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  isInProgress
                    ? 'bg-emerald-50/40 border-emerald-300 shadow-xs'
                    : isCerrada
                      ? 'bg-zinc-50 border-zinc-200 hover:border-zinc-300'
                      : 'bg-white border-zinc-200 hover:border-teal-400 shadow-2xs'
                }`}
              >
                {/* Top row: date + badges */}
                <div className="flex items-start justify-between gap-2 mb-2.5">
                  <div className="text-xs text-zinc-600 tabular-nums">
                    <span className="font-semibold text-zinc-800 block">
                      {isCerrada && ot.fecha_cierre
                        ? `Cerrada ${new Date(ot.fecha_cierre).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit' })}`
                        : dateLabel}
                    </span>
                    {timeLabel && <span className="text-[11px] text-zinc-500">{timeLabel}</span>}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    <Badge bg={prio.bg} text={prio.text} border={prio.border} className="text-[10px]">
                      {PRIORIDAD_LABELS[ot.prioridad] || ot.prioridad}
                    </Badge>
                    <Badge bg={st.bg} text={st.text} border={st.border} dot={st.dot} className="text-[10px]">
                      {isInProgress ? 'En curso' : ESTADO_LABELS[ot.estado] || ot.estado}
                    </Badge>
                    {!isCerrada && sla && sla.estado !== 'ok' && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border tabular-nums ${
                          sla.estado === 'critical'
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {sla.estado === 'critical'
                          ? `SLA +${formatearDuracionSla(Math.abs(sla.minutos_restantes))}`
                          : `SLA ${formatearDuracionSla(sla.minutos_restantes)}`}
                      </span>
                    )}
                    {isCerrada && isEditable && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold tabular-nums">
                        Editable ({tiempoRestanteTexto})
                      </span>
                    )}
                  </div>
                </div>

                {/* Title & Client */}
                <h2 className="text-sm font-semibold text-zinc-900 leading-snug line-clamp-2">
                  {ot.titulo}
                </h2>
                <p className="text-xs text-zinc-600 mt-1 truncate">
                  {ot.cliente?.nombre || 'Cliente'}
                </p>

                {/* Footer */}
                <div className="mt-3 pt-2.5 border-t border-zinc-200/70 flex items-center justify-between text-xs">
                  <span className="font-mono text-[11px] font-medium text-zinc-500">
                    {ot.codigo_interno}
                  </span>
                  <span className="text-xs font-semibold text-teal-700 inline-flex items-center gap-1">
                    <span>{isCerrada ? (isEditable ? 'Revisar y editar' : 'Ver informe') : 'Abrir orden'}</span>
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </span>
                </div>
              </Link>
            );
          })
        )}
      </div>
    </div>
  );
}
