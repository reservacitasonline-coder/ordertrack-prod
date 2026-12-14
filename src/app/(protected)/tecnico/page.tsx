'use client';

import React, { Suspense, useEffect, useState, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/app/(protected)/layout';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Spinner } from '@/components/ui/Spinner';
import { OrdenTrabajo, SlaConfig } from '@/types';
import { DEFAULT_SLA_CONFIG, ESTADO_LABELS, PRIORIDAD_LABELS } from '@/lib/constants';
import { evaluarSlaOT, formatearDuracionSla } from '@/lib/sla';
import {
  cacheTecnicoOrdenes,
  getCachedTecnicoOrdenes,
  isLikelyNetworkError,
} from '@/lib/offline-sync';
import { SyncStatusBar } from '@/components/tecnico/SyncStatusBar';

type OrdenamientoTecnico = 'sla' | 'fecha_asc' | 'fecha_desc';

function getOrdenFechaIso(ot: OrdenTrabajo): string | null {
  return ot.fecha_programada || ot.fecha_recepcion || ot.created_at || null;
}

function getOrdenFechaMs(ot: OrdenTrabajo): number {
  const iso = getOrdenFechaIso(ot);
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function formatShortDate(iso?: string | null): string {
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

function TecnicoBandejaContent() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get('tab') === 'cerradas' ? 'cerradas' : 'activas';

  const [ordenes, setOrdenes] = useState<OrdenTrabajo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [slaConfig, setSlaConfig] = useState<SlaConfig>(DEFAULT_SLA_CONFIG);
  const [orden, setOrden] = useState<OrdenamientoTecnico>('sla');
  const [busqueda, setBusqueda] = useState('');
  const tabFiltro: 'activas' | 'cerradas' = tabParam;

  const handleSelectTab = (nextTab: 'activas' | 'cerradas') => {
    router.replace(nextTab === 'cerradas' ? '/tecnico?tab=cerradas' : '/tecnico', { scroll: false });
  };

  useEffect(() => {
    if (user?.empresa_id) {
      apiFetch<{ sla_config?: SlaConfig }>(`/empresas/${user.empresa_id}/config`)
        .then((cfg) => {
          if (cfg?.sla_config) setSlaConfig(cfg.sla_config);
        })
        .catch(() => {});
    }
  }, [user?.empresa_id]);

  const loadBandeja = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const apiOrdenes = await apiFetch<OrdenTrabajo[]>('/tecnico/ordenes');
      const list = Array.isArray(apiOrdenes) ? apiOrdenes : [];
      setOrdenes(list);
      await cacheTecnicoOrdenes(list);
    } catch (e) {
      if (isLikelyNetworkError(e)) {
        const cached = await getCachedTecnicoOrdenes();
        if (cached) {
          setOrdenes(cached.ordenes);
          setError(null);
          return;
        }
      }
      setError(e instanceof Error ? e.message : 'No se pudieron cargar sus órdenes asignadas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadBandeja());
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
    const base = tabFiltro === 'activas' ? activas : cerradas;
    const q = busqueda.trim().toLowerCase();
    const filtradas = q
      ? base.filter(
          (o) =>
            o.codigo_interno.toLowerCase().includes(q) ||
            o.titulo.toLowerCase().includes(q) ||
            (o.cliente?.nombre || '').toLowerCase().includes(q)
        )
      : base;

    return [...filtradas].sort((a, b) => {
      if (orden === 'fecha_asc') {
        return getOrdenFechaMs(a) - getOrdenFechaMs(b);
      }
      if (orden === 'fecha_desc') {
        return getOrdenFechaMs(b) - getOrdenFechaMs(a);
      }
      const aActive = a.estado === 'EN_EJECUCION' ? 0 : 1;
      const bActive = b.estado === 'EN_EJECUCION' ? 0 : 1;
      if (aActive !== bActive) return aActive - bActive;
      const slaA = evaluarSlaOT(a, { empresaSla: slaConfig });
      const slaB = evaluarSlaOT(b, { empresaSla: slaConfig });
      return (slaA?.minutos_restantes ?? Infinity) - (slaB?.minutos_restantes ?? Infinity);
    });
  }, [tabFiltro, activas, cerradas, busqueda, slaConfig, orden]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
      <div className="max-w-2xl mx-auto px-5 py-6 flex flex-col gap-5">
        {/* Header with big counter */}
        <header className="flex items-end justify-between gap-4 pb-4 border-b border-[#E9E6E0]">
          <div>
            <p className="text-[12px] font-medium text-[#6B7472]">Mis órdenes asignadas</p>
            <div className="flex items-baseline gap-2.5 mt-1">
              <span className="text-[42px] leading-none font-semibold text-[#121A19] tabular-nums">
                {activas.length}
              </span>
              <span className="text-[14px] text-[#6B7472]">activas</span>
            </div>
          </div>
          <button
            type="button"
            onClick={loadBandeja}
            className="px-3 py-1.5 text-[12.5px] font-medium text-[#6B7472] hover:text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] cursor-pointer"
          >
            Actualizar
          </button>
        </header>

        {/* Estado de conexión + botón Forzar sincronización */}
        <SyncStatusBar onSynced={loadBandeja} />

        {/* Search + tabs */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar código, cliente o servicio..."
            className="flex-1 px-3 py-2 text-[13.5px] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66]"
          />
          <div className="flex gap-1 bg-[#F1EFEA] p-1 rounded-[11px] shrink-0">
            <button
              type="button"
              onClick={() => handleSelectTab('activas')}
              className={`px-3 py-1.5 rounded-[9px] text-[13px] font-medium cursor-pointer transition-colors ${
                tabFiltro === 'activas' ? 'bg-white text-[#0D6A66] shadow-card-soft' : 'text-[#6B7472]'
              }`}
            >
              Activas ({activas.length})
            </button>
            <button
              type="button"
              onClick={() => handleSelectTab('cerradas')}
              className={`px-3 py-1.5 rounded-[9px] text-[13px] font-medium cursor-pointer transition-colors ${
                tabFiltro === 'cerradas' ? 'bg-white text-[#0D6A66] shadow-card-soft' : 'text-[#6B7472]'
              }`}
            >
              Cerradas ({cerradas.length})
            </button>
          </div>
        </div>

        {/* Sort chips */}
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Ordenar órdenes">
          <span className="text-[12px] text-[#6B7472] mr-1">Ordenar:</span>
          {(
            [
              { value: 'sla', label: 'Prioridad SLA' },
              { value: 'fecha_asc', label: 'Fecha ↑ (asc)' },
              { value: 'fecha_desc', label: 'Fecha ↓ (desc)' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setOrden(opt.value)}
              aria-pressed={orden === opt.value}
              className={`px-2.5 py-1 rounded-[9px] text-[12px] transition-colors duration-150 cursor-pointer ${
                orden === opt.value
                  ? 'bg-[#E0EFEC] text-[#0D6A66] font-medium'
                  : 'text-[#6B7472] bg-white border border-[#E9E6E0] hover:bg-[#F1EFEA]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-12 flex flex-col items-center">
            <Spinner size="md" />
            <p className="text-[13px] text-[#6B7472] mt-2">Cargando órdenes...</p>
          </div>
        ) : error ? (
          <ErrorMessage message={error} retry={loadBandeja} />
        ) : ordenesMostradas.length === 0 ? (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] p-8 text-center">
            <p className="text-[14px] font-medium text-[#121A19]">No hay órdenes en esta vista</p>
            <p className="text-[13px] text-[#9AA19F] mt-1">
              Cuando te asignen una nueva orden aparecerá aquí.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {ordenesMostradas.map((ot) => {
              const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });
              const isDone = ot.estado === 'COMPLETADA' || ot.estado === 'CERRADA';
              const dot = isDone
                ? 'bg-[#0D6A66]'
                : sla?.vencida
                  ? 'bg-[#B3412F]'
                  : sla?.estado === 'warning'
                    ? 'bg-[#E0A23A]'
                    : 'bg-[#0D6A66]';

              return (
                <Link
                  key={ot.id}
                  href={`/tecnico/ordenes/${ot.id}`}
                  className="block bg-white border border-[#E9E6E0] hover:border-[#0D6A66]/50 rounded-[14px] p-4 shadow-card-soft transition-all duration-150"
                >
                  {/* Fila superior: Código OT + OT Cliente + Estado */}
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E9E6E0]">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dot}`} />
                      <span className="text-[12px] text-[#6B7472]">Código OT:</span>
                      <span className="text-[13.5px] font-bold font-mono text-[#121A19] tabular-nums">
                        {ot.codigo_interno}
                      </span>
                      {ot.codigo_externo && (
                        <span className="text-[11.5px] font-mono text-[#3B4240] bg-[#F1EFEA] border border-[#E9E6E0] px-2 py-0.5 rounded-[7px]">
                          OT Cliente: {ot.codigo_externo}
                        </span>
                      )}
                    </div>

                    <span
                      className={`px-2.5 py-0.5 rounded-[19px] text-[11.5px] font-semibold shrink-0 ${
                        isDone
                          ? 'bg-[#E0EFEC] text-[#0D6A66]'
                          : 'bg-[#F1EFEA] text-[#121A19]'
                      }`}
                    >
                      {ESTADO_LABELS[ot.estado]}
                    </span>
                  </div>

                  {/* Cuerpo principal: Cliente y Trabajo */}
                  <div className="py-2.5 flex flex-col gap-1.5">
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="text-[12px] font-semibold text-[#6B7472] shrink-0">Cliente:</span>
                      <span className="text-[14.5px] font-semibold text-[#121A19] truncate">
                        {ot.cliente?.nombre || 'Sin cliente'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-1.5 min-w-0">
                      <span className="text-[12px] font-semibold text-[#6B7472] shrink-0">Trabajo:</span>
                      <span className="text-[13.5px] text-[#3B4240] line-clamp-2">
                        {ot.titulo}
                      </span>
                    </div>
                  </div>

                  {/* Pie estructurado: Prioridad, Fecha y SLA */}
                  <div className="pt-2.5 border-t border-[#E9E6E0] grid grid-cols-3 gap-2 text-[12px]">
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-[#6B7472] block">Prioridad</span>
                      <span className="font-medium text-[#121A19] capitalize truncate block">
                        {PRIORIDAD_LABELS[ot.prioridad]}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] font-semibold text-[#6B7472] block">
                        {isDone ? 'Cierre' : 'Programada'}
                      </span>
                      <span className="font-medium text-[#121A19] tabular-nums truncate block">
                        {formatShortDate(getOrdenFechaIso(ot))}
                      </span>
                    </div>
                    <div className="min-w-0 text-right">
                      <span className="text-[11px] font-semibold text-[#6B7472] block">SLA</span>
                      {isDone ? (
                        <span className="font-semibold text-[#0D6A66] block">Finalizada</span>
                      ) : (
                        <span
                          className={`font-semibold tabular-nums block ${
                            sla?.vencida
                              ? 'text-[#B3412F]'
                              : sla?.estado === 'warning'
                                ? 'text-[#B26B12]'
                                : 'text-[#0D6A66]'
                          }`}
                        >
                          {!sla
                            ? 'Sin SLA'
                            : sla.vencida
                              ? 'Vencido'
                              : formatearDuracionSla(sla.minutos_restantes)}
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TecnicoPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center bg-[#FAF9F6]">
          <Spinner size="md" />
        </div>
      }
    >
      <TecnicoBandejaContent />
    </Suspense>
  );
}
