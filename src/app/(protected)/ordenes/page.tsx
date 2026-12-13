'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useAuth } from '../layout';
import { apiFetch } from '@/lib/api';
import { evaluarSlaOT, formatearDuracionSla } from '@/lib/sla';
import { DEFAULT_SLA_CONFIG, ESTADO_LABELS, PRIORIDAD_LABELS } from '@/lib/constants';
import { OrdenTrabajo, OTEvento, OTNota, OTAdjunto, SlaConfig, EstadoOT } from '@/types';
import { OtDocumento } from '@/components/ordenes/OtDocumento';
import { OtPanelDatos, ChecklistRespuestaResumen } from '@/components/ordenes/OtPanelDatos';
import { CrearOtModal } from '@/components/ordenes/CrearOtModal';
import { EditarOtModal } from '@/components/ordenes/EditarOtModal';
import { AsignarModal } from '@/components/ordenes/AsignarModal';
import { TransicionModal } from '@/components/ordenes/TransicionModal';
import { GenerarInformePdfModal } from '@/components/ordenes/GenerarInformePdfModal';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { useToast } from '@/components/ui/ToastProvider';
import { useConfirm } from '@/components/ui/ConfirmDialog';

type FiltroBandeja = 'TODAS' | EstadoOT;

const ESTADOS_FINALES: EstadoOT[] = ['CERRADA', 'ANULADA', 'RECHAZADA'];
const ESTADOS_PRINCIPALES: EstadoOT[] = [
  'RECIBIDA',
  'PROGRAMADA',
  'EN_EJECUCION',
  'ESPERANDO_REPUESTO',
];
const ESTADOS_DROPDOWN: EstadoOT[] = [
  'PAUSADA',
  'COMPLETADA',
  'CERRADA',
  'RECHAZADA',
  'ANULADA',
];

export default function OrdenesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();

  const [ordenes, setOrdenes] = useState<OrdenTrabajo[]>([]);
  const [slaConfig, setSlaConfig] = useState<SlaConfig>(DEFAULT_SLA_CONFIG);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filtro, setFiltro] = useState<FiltroBandeja>('TODAS');
  const [busqueda, setBusqueda] = useState('');
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  // Selected OT details
  const [selectedDetail, setSelectedDetail] = useState<OrdenTrabajo | null>(null);
  const [eventos, setEventos] = useState<OTEvento[]>([]);
  const [notas, setNotas] = useState<OTNota[]>([]);
  const [adjuntos, setAdjuntos] = useState<OTAdjunto[]>([]);
  const [checklistRespuestas, setChecklistRespuestas] = useState<ChecklistRespuestaResumen[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const detailCacheRef = useRef<
    Map<
      number,
      {
        ot: OrdenTrabajo;
        eventos: OTEvento[];
        notas: OTNota[];
        adjuntos: OTAdjunto[];
        checklist_respuestas: ChecklistRespuestaResumen[];
      }
    >
  >(new Map());

  // Modals
  const [isCrearOpen, setIsCrearOpen] = useState(false);
  const [isEditarOpen, setIsEditarOpen] = useState(false);
  const [isAsignarOpen, setIsAsignarOpen] = useState(false);
  const [isInformePdfOpen, setIsInformePdfOpen] = useState(false);
  const [transicionState, setTransicionState] = useState<{ open: boolean; inicial?: EstadoOT }>({
    open: false,
  });
  const [reabriendo, setReabriendo] = useState(false);

  useEffect(() => {
    const onReturnToList = (ev: Event) => {
      if (mobileShowDetail) {
        ev.preventDefault();
        setMobileShowDetail(false);
        if (typeof window !== 'undefined' && window.location.search.includes('ot=')) {
          window.history.replaceState(null, '', '/ordenes');
        }
      }
    };
    window.addEventListener('ordertrack:ordenes-list', onReturnToList);
    return () => window.removeEventListener('ordertrack:ordenes-list', onReturnToList);
  }, [mobileShowDetail]);

  const loadOrdenes = useCallback(async () => {
    setError(null);
    try {
      const data = await apiFetch<OrdenTrabajo[]>('/ordenes?page_size=200');
      const list = Array.isArray(data) ? data : [];
      setOrdenes(list);

      // Respect ?ot=ID query parameter on first load
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const otParam = Number(params.get('ot'));
        if (otParam && list.some((o) => o.id === otParam)) {
          setSelectedId(otParam);
          setMobileShowDetail(true);
          return;
        }
      }

      setSelectedId((prev) => {
        if (prev && list.some((o) => o.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las órdenes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => loadOrdenes());
    if (user?.empresa_id) {
      apiFetch<{ sla_config?: SlaConfig }>(`/empresas/${user.empresa_id}/config`)
        .then((cfg) => {
          if (cfg?.sla_config) setSlaConfig(cfg.sla_config);
        })
        .catch(() => {});
    }
  }, [loadOrdenes, user?.empresa_id]);

  const loadSelectedDetail = useCallback(async (id: number) => {
    const cached = detailCacheRef.current.get(id);
    if (cached) {
      setSelectedDetail(cached.ot);
      setEventos(cached.eventos);
      setNotas(cached.notas);
      setAdjuntos(cached.adjuntos);
      setChecklistRespuestas(cached.checklist_respuestas);
    } else {
      setLoadingDetail(true);
    }

    try {
      const fullRes = await apiFetch<
        OrdenTrabajo & {
          eventos?: OTEvento[];
          notas?: OTNota[];
          adjuntos?: OTAdjunto[];
          checklist_respuestas?: ChecklistRespuestaResumen[];
        }
      >(`/ordenes/${id}?full=1`);

      const nextEventos = Array.isArray(fullRes.eventos) ? fullRes.eventos : [];
      const nextNotas = Array.isArray(fullRes.notas) ? fullRes.notas : [];
      const nextAdjuntos = Array.isArray(fullRes.adjuntos) ? fullRes.adjuntos : [];
      const nextChecklist = Array.isArray(fullRes.checklist_respuestas)
        ? fullRes.checklist_respuestas
        : [];

      detailCacheRef.current.set(id, {
        ot: fullRes,
        eventos: nextEventos,
        notas: nextNotas,
        adjuntos: nextAdjuntos,
        checklist_respuestas: nextChecklist,
      });

      setSelectedDetail(fullRes);
      setEventos(nextEventos);
      setNotas(nextNotas);
      setAdjuntos(nextAdjuntos);
      setChecklistRespuestas(nextChecklist);
    } catch {
      // Fallback to list item if detail fetch fails
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      if (selectedId) {
        loadSelectedDetail(selectedId);
      } else {
        setSelectedDetail(null);
        setEventos([]);
        setNotas([]);
        setAdjuntos([]);
        setChecklistRespuestas([]);
      }
    });
  }, [selectedId, loadSelectedDetail]);

  const selectedOt = useMemo(() => {
    if (!selectedId) return null;
    if (selectedDetail && selectedDetail.id === selectedId) return selectedDetail;
    return ordenes.find((o) => o.id === selectedId) ?? null;
  }, [selectedId, selectedDetail, ordenes]);

  // Helper: does an OT require human review? (Amber/Red rule)
  const requiereRevision = useCallback(
    (ot: OrdenTrabajo) => {
      if (ESTADOS_FINALES.includes(ot.estado)) return false;
      const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });
      if (sla && (sla.vencida || sla.estado === 'warning')) return true;
      if (!ot.tecnico_asignado) return true;
      if (ot.estado === 'PAUSADA' || ot.estado === 'ESPERANDO_REPUESTO') return true;
      if (ot.estado === 'COMPLETADA') return true;
      return false;
    },
    [slaConfig]
  );

  const countPorRevisar = useMemo(
    () => ordenes.filter((o) => requiereRevision(o)).length,
    [ordenes, requiereRevision]
  );

  const cerradasHoyEnSla = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return ordenes.filter((o) => {
      if (o.estado !== 'CERRADA' && o.estado !== 'COMPLETADA') return false;
      const refDate = o.fecha_cierre || o.updated_at;
      if (!refDate || !refDate.startsWith(today)) return false;
      const sla = evaluarSlaOT(o, { empresaSla: slaConfig });
      return sla ? sla.cumplido !== false : true;
    }).length;
  }, [ordenes, slaConfig]);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [moreMenuOpen]);

  const conteosPorEstado = useMemo(() => {
    const map = new Map<EstadoOT, number>();
    for (const o of ordenes) {
      map.set(o.estado, (map.get(o.estado) ?? 0) + 1);
    }
    return map;
  }, [ordenes]);

  const filtroEnDropdown = filtro !== 'TODAS' && ESTADOS_DROPDOWN.includes(filtro);

  const ordenesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return ordenes.filter((o) => {
      if (filtro !== 'TODAS' && o.estado !== filtro) return false;

      if (!q) return true;
      return (
        o.codigo_interno.toLowerCase().includes(q) ||
        o.titulo.toLowerCase().includes(q) ||
        (o.cliente?.nombre || '').toLowerCase().includes(q) ||
        (o.tecnico_asignado?.nombre || '').toLowerCase().includes(q)
      );
    });
  }, [ordenes, filtro, busqueda]);

  const handleRefreshAll = async () => {
    await loadOrdenes();
    if (selectedId) await loadSelectedDetail(selectedId);
  };

  const handleReabrir = async () => {
    if (!selectedOt) return;
    const ok = await confirm({
      title: `Reabrir ${selectedOt.codigo_interno}`,
      description: 'La orden volverá a estado En Ejecución para continuar su atención.',
      confirmLabel: 'Reabrir',
    });
    if (!ok) return;
    setReabriendo(true);
    try {
      await apiFetch(`/ordenes/${selectedOt.id}/reabrir`, {
        method: 'POST',
        body: JSON.stringify({ motivo: 'Reapertura desde control de órdenes' }),
      });
      toast.success('Orden reabierta.');
      await handleRefreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo reabrir la orden.');
    } finally {
      setReabriendo(false);
    }
  };

  const handleSelectOt = (id: number) => {
    setSelectedId(id);
    setMobileShowDetail(true);
  };

  if (loading) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center bg-[#FAF9F6]">
        <Spinner size="lg" />
        <p className="text-[13px] text-[#6B7472] mt-3">Cargando órdenes de trabajo...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-[#FAF9F6]">
        <ErrorMessage message={error} retry={loadOrdenes} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex min-h-0 overflow-hidden bg-[#FAF9F6]">
      {/* Column 2: Bandeja (336px on desktop) */}
      <section
        aria-label="Bandeja de órdenes"
        className={`${
          mobileShowDetail ? 'hidden lg:flex' : 'flex'
        } w-full lg:w-[336px] bg-[#FAF9F6] border-r border-[#E9E6E0] flex-col shrink-0 overflow-hidden`}
      >
        {/* Header + Large counter */}
        <div className="px-6 pt-5 pb-4 border-b border-[#E9E6E0] shrink-0">
          <div className="flex items-center justify-between mb-3">
            <h1 className="text-[14px] font-semibold text-[#121A19]">Bandeja</h1>
            {user?.rol !== 'tecnico' && (
              <button
                type="button"
                onClick={() => setIsCrearOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[9px] bg-[#0B4F4C] hover:bg-[#0D6A66] text-white text-[12px] font-medium transition-colors duration-150 cursor-pointer"
              >
                <span>+</span> Nueva OT
              </button>
            )}
          </div>

          <div className="flex items-baseline gap-2.5">
            <span className="text-[46px] leading-none font-semibold tracking-tight text-[#121A19] tabular-nums">
              {countPorRevisar}
            </span>
            <div className="flex items-center gap-1.5">
              {countPorRevisar > 0 && (
                <span className="w-2 h-2 rounded-full bg-[#E0A23A] animate-pulse-live" />
              )}
              <span className="text-[15px] text-[#6B7472]">por revisar</span>
            </div>
          </div>

          {/* Search */}
          <div className="mt-4">
            <input
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar OT o cliente..."
              className="w-full px-3 py-1.5 text-[13px] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] text-[#121A19] focus:outline-none focus:ring-2 focus:ring-[#0D6A66] focus:border-transparent"
            />
          </div>

          {/* Filter chips: Todas + 4 primary states + 3-line dropdown for remaining states */}
          <div className="flex flex-wrap items-center gap-1.5 mt-3">
            <button
              type="button"
              onClick={() => setFiltro('TODAS')}
              className={`px-2.5 py-1 rounded-[9px] text-[12px] transition-colors duration-150 cursor-pointer tabular-nums ${
                filtro === 'TODAS'
                  ? 'bg-[#E0EFEC] text-[#0D6A66] font-medium'
                  : 'text-[#6B7472] bg-white border border-[#E9E6E0] hover:bg-[#F1EFEA]'
              }`}
            >
              Todas ({ordenes.length})
            </button>

            {ESTADOS_PRINCIPALES.map((estado) => {
              const count = conteosPorEstado.get(estado) ?? 0;
              return (
                <button
                  key={estado}
                  type="button"
                  onClick={() => setFiltro(estado)}
                  className={`px-2.5 py-1 rounded-[9px] text-[12px] transition-colors duration-150 cursor-pointer tabular-nums ${
                    filtro === estado
                      ? 'bg-[#E0EFEC] text-[#0D6A66] font-medium'
                      : 'text-[#6B7472] bg-white border border-[#E9E6E0] hover:bg-[#F1EFEA]'
                  }`}
                >
                  {ESTADO_LABELS[estado]} ({count})
                </button>
              );
            })}

            {/* 3-line menu dropdown for secondary states */}
            <div className="relative" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-label="Más estados"
                aria-expanded={moreMenuOpen}
                aria-haspopup="menu"
                title="Más estados"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[9px] text-[12px] transition-colors duration-150 cursor-pointer ${
                  filtroEnDropdown
                    ? 'bg-[#E0EFEC] text-[#0D6A66] font-medium'
                    : 'text-[#6B7472] bg-white border border-[#E9E6E0] hover:bg-[#F1EFEA] hover:text-[#121A19]'
                }`}
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                  <path strokeLinecap="round" d="M2.5 4.25h11M2.5 8h11M2.5 11.75h11" />
                </svg>
                {filtroEnDropdown && (
                  <span className="tabular-nums">
                    {ESTADO_LABELS[filtro as EstadoOT]} ({conteosPorEstado.get(filtro as EstadoOT) ?? 0})
                  </span>
                )}
              </button>

              {moreMenuOpen && (
                <div
                  role="menu"
                  className="absolute left-0 mt-1.5 w-48 bg-white border border-[#E9E6E0] rounded-[11px] shadow-menu-soft py-1.5 z-30 animate-pop"
                >
                  {ESTADOS_DROPDOWN.map((estado) => {
                    const count = conteosPorEstado.get(estado) ?? 0;
                    const active = filtro === estado;
                    return (
                      <button
                        key={estado}
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setFiltro(estado);
                          setMoreMenuOpen(false);
                        }}
                        className={`w-full px-3 py-1.5 text-left text-[12.5px] flex items-center justify-between transition-colors duration-150 cursor-pointer ${
                          active
                            ? 'bg-[#EEF6F4] text-[#0D6A66] font-medium'
                            : 'text-[#121A19] hover:bg-[#FAF9F6]'
                        }`}
                      >
                        <span>{ESTADO_LABELS[estado]}</span>
                        <span className="text-[11.5px] text-[#9AA19F] tabular-nums">{count}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable rows */}
        <div className="flex-1 overflow-y-auto px-3 py-2.5 flex flex-col gap-1">
          {ordenesFiltradas.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <p className="text-[13.5px] font-medium text-[#121A19]">Sin órdenes aquí</p>
              <p className="text-[12.5px] text-[#9AA19F] mt-1">
                Cambia el filtro o crea una nueva orden de trabajo.
              </p>
            </div>
          ) : (
            ordenesFiltradas.map((ot) => {
              const isSelected = ot.id === selectedId;
              const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });
              const isNeg = ot.estado === 'RECHAZADA' || ot.estado === 'ANULADA';
              const needsHuman = requiereRevision(ot);

              const dotColor =
                isNeg || sla?.vencida
                  ? 'bg-[#B3412F]'
                  : needsHuman
                    ? 'bg-[#E0A23A]'
                    : 'bg-[#0D6A66]';

              const rightTag =
                ot.estado === 'CERRADA'
                  ? 'Cerrada'
                  : isNeg
                    ? ESTADO_LABELS[ot.estado]
                    : !sla
                      ? '—'
                      : sla.vencida
                        ? 'Vencida'
                        : formatearDuracionSla(sla.minutos_restantes);

              return (
                <button
                  key={ot.id}
                  type="button"
                  onClick={() => handleSelectOt(ot.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-[11px] border transition-all duration-150 cursor-pointer ${
                    isSelected
                      ? 'bg-white border-[#E9E6E0] shadow-card-soft'
                      : 'bg-transparent border-transparent hover:bg-white/70'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${dotColor}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[14px] font-medium text-[#121A19] truncate">
                          {ot.cliente?.nombre || 'Sin cliente'}
                        </span>
                        <span className="text-[11.5px] text-[#6B7472] shrink-0">
                          {PRIORIDAD_LABELS[ot.prioridad]}
                        </span>
                      </div>
                      <div className="flex items-baseline justify-between gap-2 mt-0.5">
                        <span className="text-[12px] text-[#6B7472] truncate tabular-nums">
                          {ot.codigo_interno} · {ot.titulo}
                        </span>
                        <span
                          className={`text-[11.5px] shrink-0 tabular-nums ${
                            isNeg || sla?.vencida
                              ? 'text-[#B3412F] font-medium'
                              : needsHuman
                                ? 'text-[#B26B12]'
                                : 'text-[#9AA19F]'
                          }`}
                        >
                          {rightTag}
                        </span>
                      </div>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Fixed footer automation/SLA metric */}
        <div className="px-6 py-3 border-t border-[#E9E6E0] bg-[#FAF9F6] shrink-0 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#0D6A66] shrink-0" />
          <span className="text-[12px] text-[#6B7472] tabular-nums">
            <strong className="font-semibold text-[#121A19]">{cerradasHoyEnSla}</strong> cerradas en SLA hoy
          </span>
        </div>
      </section>

      {/* Columns 3 & 4: Panel de datos + Documento */}
      <div
        className={`${
          mobileShowDetail ? 'flex' : 'hidden lg:flex'
        } flex-1 flex-col lg:flex-row min-w-0 overflow-y-auto lg:overflow-hidden`}
      >
        <OtPanelDatos
          ot={selectedOt}
          eventos={eventos}
          notas={notas}
          adjuntos={adjuntos}
          checklistRespuestas={checklistRespuestas}
          slaConfig={slaConfig}
          canEditTerminalState={
            user?.rol === 'admin' || user?.rol === 'operador' || user?.rol === 'superadmin'
          }
          reabriendo={reabriendo}
          onAsignar={() => setIsAsignarOpen(true)}
          onTransicion={(inicial) => setTransicionState({ open: true, inicial })}
          onReabrir={handleReabrir}
          onEdit={() => setIsEditarOpen(true)}
          onImprimirInforme={() => setIsInformePdfOpen(true)}
          onBackMobile={() => setMobileShowDetail(false)}
        />

        <OtDocumento
          ot={selectedOt}
          notas={notas}
          adjuntos={adjuntos}
          loadingDetail={loadingDetail}
          onEdit={() => setIsEditarOpen(true)}
          onImprimirInforme={() => setIsInformePdfOpen(true)}
          onNotaAdded={() => selectedId && loadSelectedDetail(selectedId)}
        />
      </div>

      {/* Modals */}
      <CrearOtModal
        isOpen={isCrearOpen}
        onClose={() => setIsCrearOpen(false)}
        onSuccess={(created) => {
          loadOrdenes().then(() => {
            if (created?.id) {
              setSelectedId(created.id);
              setMobileShowDetail(true);
            }
          });
        }}
      />

      {selectedOt && (
        <>
          <EditarOtModal
            isOpen={isEditarOpen}
            onClose={() => setIsEditarOpen(false)}
            ot={selectedOt}
            onSuccess={handleRefreshAll}
          />
          <AsignarModal
            isOpen={isAsignarOpen}
            onClose={() => setIsAsignarOpen(false)}
            otId={selectedOt.id}
            empresaId={selectedOt.empresa_id}
            ordenes={ordenes}
            onSuccess={handleRefreshAll}
          />
          <TransicionModal
            isOpen={transicionState.open}
            onClose={() => setTransicionState({ open: false })}
            otId={selectedOt.id}
            estadoActual={selectedOt.estado}
            estadoInicial={transicionState.inicial}
            fechaProgramadaActual={selectedOt.fecha_programada}
            plantillasActuales={selectedOt.plantillas?.map((p) => p.id) ?? []}
            onSuccess={handleRefreshAll}
          />
          <GenerarInformePdfModal
            isOpen={isInformePdfOpen}
            onClose={() => setIsInformePdfOpen(false)}
            ot={selectedOt}
          />
        </>
      )}
    </div>
  );
}
