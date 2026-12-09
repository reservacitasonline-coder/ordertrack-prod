'use client';

import React, { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useAuth } from '../layout';
import { Card } from '@/components/ui/Card';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Modal } from '@/components/ui/Modal';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/ToastProvider';
import { AsignarModal } from '@/components/ordenes/AsignarModal';
import { TransicionModal } from '@/components/ordenes/TransicionModal';
import { EditarOtModal } from '@/components/ordenes/EditarOtModal';
import { NotasOtModal } from '@/components/ordenes/NotasOtModal';
import { SlaConfigModal } from '@/components/ordenes/SlaConfigModal';
import { DespachoAgendaView } from '@/components/ordenes/DespachoAgendaView';
import { apiFetch } from '@/lib/api';
import { downloadCsv } from '@/lib/csv';
import { evaluarSlaOT, formatearDuracionSla } from '@/lib/sla';
import {
  DEFAULT_SLA_CONFIG,
  ESTADO_COLORS,
  ESTADO_LABELS,
  ESTADOS_NO_ASIGNABLES,
  PRIORIDAD_COLORS,
  PRIORIDAD_LABELS,
} from '@/lib/constants';
import { OrdenTrabajo, Cliente, PrioridadOT, EstadoOT, PlantillaSeguridad, SlaConfig } from '@/types';

export default function OrdenesPage() {
  const { user } = useAuth();
  const toast = useToast();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [vistaModo, setVistaModo] = useState<'tabla' | 'agenda'>(() => {
    if (typeof window !== 'undefined') {
      const v = new URLSearchParams(window.location.search).get('vista');
      if (v === 'agenda' || v === 'tabla') return v;
    }
    return 'tabla';
  });

  // Columnas configurables (Operador / Admin)
  type ColKey = 'codigo_externo' | 'titulo' | 'cliente' | 'tecnico' | 'prioridad' | 'estado' | 'sla' | 'fecha' | 'acciones';
  const COLUMN_DEFS: { key: ColKey; label: string }[] = useMemo(
    () => [
      { key: 'codigo_externo', label: 'OT Cliente' },
      { key: 'titulo', label: 'Servicio / Equipo' },
      { key: 'cliente', label: 'Cliente' },
      { key: 'tecnico', label: 'Técnico' },
      { key: 'prioridad', label: 'Prioridad' },
      { key: 'estado', label: 'Estado' },
      { key: 'sla', label: 'SLA' },
      { key: 'fecha', label: 'Fecha' },
      { key: 'acciones', label: 'Acciones' },
    ],
    []
  );
  const DEFAULT_VISIBLE_COLS: Record<ColKey, boolean> = useMemo(
    () => ({
      codigo_externo: true,
      titulo: true,
      cliente: true,
      tecnico: true,
      prioridad: true,
      estado: true,
      sla: true,
      fecha: true,
      acciones: true,
    }),
    []
  );
  const [visibleCols, setVisibleCols] = useState<Record<ColKey, boolean>>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem('ordertrack_ordenes_cols_v1');
        if (saved) return { ...DEFAULT_VISIBLE_COLS, ...JSON.parse(saved) };
      } catch {}
    }
    return DEFAULT_VISIBLE_COLS;
  });
  const [isColsMenuOpen, setIsColsMenuOpen] = useState(false);

  const toggleColumn = (key: ColKey) => {
    setVisibleCols((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('ordertrack_ordenes_cols_v1', JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  // Calendario Semanal para Técnico
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => new Date().toISOString().split('T')[0]);

  const weeklyDays = useMemo(() => {
    const days = [];
    const dayNames = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
    const today = new Date();
    const currentDayOfWeek = today.getDay();
    const sunday = new Date(today);
    sunday.setDate(today.getDate() - currentDayOfWeek);
    sunday.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString().split('T')[0];

    for (let i = 0; i < 7; i++) {
      const dayDate = new Date(sunday);
      dayDate.setDate(sunday.getDate() + i);
      const dateStr = dayDate.toISOString().split('T')[0];
      days.push({
        dayShort: dayNames[i],
        dayNumber: dayDate.getDate(),
        isToday: dateStr === todayStr,
        dateStr,
      });
    }
    return days;
  }, []);

  const secondaryDateText = useMemo(() => {
    const now = new Date();
    const options: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' };
    const formatted = now.toLocaleDateString('es-ES', options);
    return `Hoy, ${formatted}`;
  }, []);

  // Keyboard shortcut '/' to focus search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === '/' && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // States
  const [ordenes, setOrdenes] = useState<OrdenTrabajo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Pagination & Display limits
  const [pageSize] = useState<number>(100);
  const [page, setPage] = useState<number>(1);
  const [hasMore, setHasMore] = useState<boolean>(false);

  // Filters (supports ?cliente_id=, ?estado=, ?sla=, ?tecnico=, ?cola= deep links)
  const [filtroCliente, setFiltroCliente] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('cliente_id') || '' : ''
  );
  const [filtroEstado, setFiltroEstado] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('estado') || '' : ''
  );
  const [filtroPrioridad, setFiltroPrioridad] = useState('');
  const [filtroPlantilla, setFiltroPlantilla] = useState('');
  const [filtroSla, setFiltroSla] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('sla') || '' : ''
  );
  const [filtroTecnico, setFiltroTecnico] = useState(() =>
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tecnico') || '' : ''
  );
  const [colaActiva, setColaActiva] = useState<'' | 'sin_asignar' | 'sla_urgente' | 'repuestos' | 'precierre'>(() => {
    if (typeof window !== 'undefined') {
      const c = new URLSearchParams(window.location.search).get('cola');
      if (c === 'sin_asignar' || c === 'sla_urgente' || c === 'repuestos' || c === 'precierre') return c;
    }
    return '';
  });
  const [searchQuery, setSearchQuery] = useState('');

  const hasActiveFilters = Boolean(
    filtroCliente || filtroEstado || filtroPrioridad || filtroPlantilla || filtroSla || filtroTecnico || colaActiva || searchQuery.trim()
  );

  const handleResetFilters = useCallback(() => {
    setFiltroCliente('');
    setFiltroEstado('');
    setFiltroPrioridad('');
    setFiltroPlantilla('');
    setFiltroSla('');
    setFiltroTecnico('');
    setColaActiva('');
    setSearchQuery('');
  }, []);

  // Modals state for full OT creation
  const [isCrearOpen, setIsCrearOpen] = useState(false);
  const [crearClienteId, setCrearClienteId] = useState('');
  const [crearEquipoId, setCrearEquipoId] = useState('');
  const [crearTitulo, setCrearTitulo] = useState('');
  const [crearCodigoExterno, setCrearCodigoExterno] = useState('');
  const [crearPrioridad, setCrearPrioridad] = useState<PrioridadOT>('media');
  const [crearEstado, setCrearEstado] = useState<EstadoOT>('RECIBIDA');
  const [crearTecnicoId, setCrearTecnicoId] = useState('');
  const [crearFechaProgramada, setCrearFechaProgramada] = useState('');
  const [crearDescripcion, setCrearDescripcion] = useState('');
  const [crearLoading, setCrearLoading] = useState(false);
  const [crearError, setCrearError] = useState<string | null>(null);

  const [equiposDisponibles, setEquiposDisponibles] = useState<{ id: number; nombre: string; numero_serie?: string | null; ubicacion?: string | null; cliente_id?: number | null }[]>([]);

  const [plantillasDisponibles, setPlantillasDisponibles] = useState<{ id: number; titulo: string; tiempo_estimado_minutos: number }[]>([]);
  const [plantillasSeguridadDisponibles, setPlantillasSeguridadDisponibles] = useState<PlantillaSeguridad[]>([]);
  const [tecnicosDisponibles, setTecnicosDisponibles] = useState<{ id: number; nombre: string; email: string; empresa_id: number | null }[]>([]);
  const [selectedPlantillaIds, setSelectedPlantillaIds] = useState<number[]>([]);
  const [selectedPlantillaSeguridadIds, setSelectedPlantillaSeguridadIds] = useState<number[]>([]);

  // Assignment Modal
  const [selectedAsignar, setSelectedAsignar] = useState<{ id: number; empresaId: number } | null>(null);
  // Transition Modal
  const [selectedTransicion, setSelectedTransicion] = useState<{ id: number; estado: EstadoOT } | null>(null);
  // Edit Modal
  const [selectedEditar, setSelectedEditar] = useState<OrdenTrabajo | null>(null);
  // Notas / Bitácora Modal
  const [selectedNotas, setSelectedNotas] = useState<{ id: number; codigoInterno: string; titulo: string } | null>(null);

  // Modal de Configuración de Políticas SLA y Post-Cierre (Admin y Operador)
  const [isConfigCierreOpen, setIsConfigCierreOpen] = useState(false);
  const [horasEdicionPostCierre, setHorasEdicionPostCierre] = useState<number>(24);
  const [slaConfig, setSlaConfig] = useState<SlaConfig>(DEFAULT_SLA_CONFIG);

  useEffect(() => {
    if (user?.empresa_id) {
      apiFetch<{ horas_edicion_post_cierre?: number; sla_config?: SlaConfig }>(`/empresas/${user.empresa_id}/config`)
        .then((cfg) => {
          if (cfg && typeof cfg.horas_edicion_post_cierre === 'number') {
            setHorasEdicionPostCierre(cfg.horas_edicion_post_cierre);
          }
          if (cfg?.sla_config) {
            setSlaConfig(cfg.sla_config);
          }
        })
        .catch(() => {});
    }
  }, [user?.empresa_id]);

  const fetchFiltersAndList = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    setError(null);
    try {
      const promises: [
        Promise<OrdenTrabajo[]>,
        Promise<Cliente[] | null>,
        Promise<{ id: number; titulo: string; tiempo_estimado_minutos: number }[]>,
        Promise<PlantillaSeguridad[]>,
        Promise<{ id: number; nombre: string; email: string; empresa_id: number | null }[]>,
        Promise<{ id: number; nombre: string; numero_serie?: string | null; ubicacion?: string | null; cliente_id?: number | null }[]>
      ] = [
        user?.rol === 'tecnico'
          ? apiFetch<OrdenTrabajo[]>('/ordenes')
          : apiFetch<OrdenTrabajo[]>(`/ordenes?page=${page}&page_size=${pageSize}`),
        user?.rol !== 'tecnico' ? apiFetch<Cliente[]>('/clientes') : Promise.resolve(null),
        apiFetch<{ id: number; titulo: string; tiempo_estimado_minutos: number }[]>('/plantillas').catch(() => []),
        apiFetch<PlantillaSeguridad[]>('/plantillas/seguridad').catch(() => []),
        user?.rol !== 'tecnico'
          ? apiFetch<{ id: number; nombre: string; email: string; empresa_id: number | null }[]>('/usuarios/tecnicos').catch(() => [])
          : Promise.resolve([]),
        user?.rol !== 'tecnico'
          ? apiFetch<{ id: number; nombre: string; numero_serie?: string | null; ubicacion?: string | null; cliente_id?: number | null }[]>('/equipos').catch(() => [])
          : Promise.resolve([]),
      ];

      const [ordenesData, clientesData, plantillasData, plantillasSegData, tecnicosData, equiposData] = await Promise.all(promises);
      const finalOrdenes = Array.isArray(ordenesData) ? ordenesData : [];

      setOrdenes(finalOrdenes);
      setHasMore(finalOrdenes.length === pageSize);
      if (clientesData) setClientes(clientesData);
      if (plantillasData) setPlantillasDisponibles(plantillasData);
      if (plantillasSegData) setPlantillasSeguridadDisponibles(plantillasSegData);
      if (tecnicosData) setTecnicosDisponibles(tecnicosData);
      if (equiposData) setEquiposDisponibles(Array.isArray(equiposData) ? equiposData : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al sincronizar las órdenes de trabajo');
    } finally {
      setLoading(false);
    }
  }, [user, page, pageSize]);

  useEffect(() => {
    Promise.resolve().then(() => {
      fetchFiltersAndList();
    });
  }, [fetchFiltersAndList]);

  // Load Technicians for modal
  const handleOpenCrear = useCallback(async () => {
    setIsCrearOpen(true);
    setCrearError(null);
    try {
      const tecs = await apiFetch<{ id: number; nombre: string; email: string; empresa_id: number | null }[]>('/usuarios/tecnicos');
      setTecnicosDisponibles(tecs || []);
    } catch {
      setTecnicosDisponibles([]);
    }
    // Preseleccionar plantilla de seguridad por defecto si existe
    setSelectedPlantillaSeguridadIds((prev) => {
      if (prev.length > 0) return prev;
      const def = plantillasSeguridadDisponibles.filter((p) => p.es_default).map((p) => p.id);
      return def.length > 0 ? def : (plantillasSeguridadDisponibles.length > 0 ? [plantillasSeguridadDisponibles[0].id] : []);
    });
  }, [plantillasSeguridadDisponibles]);

  useEffect(() => {
    const onOpenCrear = () => {
      handleOpenCrear();
    };
    window.addEventListener('open-crear-ot', onOpenCrear);
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('crear') === 'true') {
      Promise.resolve().then(() => {
        handleOpenCrear();
      });
    }
    return () => window.removeEventListener('open-crear-ot', onOpenCrear);
  }, [handleOpenCrear]);

  const handleCrearOTSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crearClienteId || !crearTitulo.trim()) {
      setCrearError('El cliente y el título son obligatorios');
      return;
    }

    setCrearLoading(true);
    setCrearError(null);

    try {
      await apiFetch('/ordenes', {
        method: 'POST',
        body: JSON.stringify({
          cliente_id: Number(crearClienteId),
          equipo_principal_id: crearEquipoId ? Number(crearEquipoId) : undefined,
          titulo: crearTitulo.trim(),
          codigo_externo: crearCodigoExterno.trim() || undefined,
          prioridad: crearPrioridad,
          estado: crearEstado,
          tecnico_id: crearTecnicoId ? Number(crearTecnicoId) : undefined,
          fecha_programada: crearFechaProgramada || undefined,
          descripcion: crearDescripcion.trim() || undefined,
          plantilla_ids: selectedPlantillaIds,
          plantilla_seguridad_ids: selectedPlantillaSeguridadIds,
        }),
      });

      setIsCrearOpen(false);
      setCrearClienteId('');
      setCrearEquipoId('');
      setCrearTitulo('');
      setCrearCodigoExterno('');
      setCrearPrioridad('media');
      setCrearEstado('RECIBIDA');
      setCrearTecnicoId('');
      setCrearFechaProgramada('');
      setCrearDescripcion('');
      setSelectedPlantillaIds([]);
      setSelectedPlantillaSeguridadIds([]);
      toast.success('Orden de trabajo registrada correctamente.');
      fetchFiltersAndList();
    } catch (err) {
      setCrearError(err instanceof Error ? err.message : 'Error al registrar la orden');
    } finally {
      setCrearLoading(false);
    }
  };

  const contratosPorCliente = useMemo(() => {
    const map = new Map<number, Cliente['contrato']>();
    for (const c of clientes) {
      if (c.contrato) map.set(c.id, c.contrato);
    }
    return map;
  }, [clientes]);

  const ordenesConContrato = useMemo(() => {
    return ordenes.map((ot) => {
      const contrato = ot.cliente?.contrato ?? contratosPorCliente.get(ot.cliente?.id) ?? null;
      return contrato ? { ...ot, cliente: { ...ot.cliente, contrato } } : ot;
    });
  }, [ordenes, contratosPorCliente]);

  const colasCounts = useMemo(() => {
    const CLOSED = new Set(['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA']);
    let sinAsignar = 0;
    let slaUrgente = 0;
    let repuestos = 0;
    let precierre = 0;
    for (const ot of ordenesConContrato) {
      const active = !CLOSED.has(ot.estado);
      if (active && !ot.tecnico_asignado) sinAsignar += 1;
      if (ot.estado === 'ESPERANDO_REPUESTO') repuestos += 1;
      if (ot.estado === 'PRECIERRE') precierre += 1;
      if (active) {
        const ev = evaluarSlaOT(ot, { empresaSla: slaConfig });
        if (ev && (ev.estado === 'critical' || ev.estado === 'warning')) slaUrgente += 1;
      }
    }
    return { sinAsignar, slaUrgente, repuestos, precierre };
  }, [ordenesConContrato, slaConfig]);

  const handleDropSchedule = useCallback(
    async (ot: OrdenTrabajo, targetTecnicoId: number | null, targetDateIso: string) => {
      const existingTime =
        ot.fecha_programada && ot.fecha_programada.length > 11
          ? ot.fecha_programada.substring(11, 16)
          : '09:00';
      const nextDateTime = `${targetDateIso}T${existingTime}`;
      try {
        await apiFetch(`/ordenes/${ot.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            tecnico_asignado_id: targetTecnicoId,
            fecha_programada: nextDateTime,
          }),
        });
        toast.success(`OT ${ot.codigo_interno} reprogramada correctamente.`);
        fetchFiltersAndList();
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'No se pudo reprogramar la orden.');
      }
    },
    [fetchFiltersAndList, toast]
  );

  // Filtered & Sorted OT List
  const filteredAndSortedOrdenes = useMemo(() => {
    let result = [...ordenesConContrato];
    const CLOSED = new Set(['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA']);

    if (colaActiva === 'sin_asignar') {
      result = result.filter((ot) => !CLOSED.has(ot.estado) && !ot.tecnico_asignado);
    } else if (colaActiva === 'sla_urgente') {
      result = result.filter((ot) => {
        if (CLOSED.has(ot.estado)) return false;
        const ev = evaluarSlaOT(ot, { empresaSla: slaConfig });
        return Boolean(ev && (ev.estado === 'critical' || ev.estado === 'warning'));
      });
    } else if (colaActiva === 'repuestos') {
      result = result.filter((ot) => ot.estado === 'ESPERANDO_REPUESTO');
    } else if (colaActiva === 'precierre') {
      result = result.filter((ot) => ot.estado === 'PRECIERRE');
    }

    if (filtroCliente) {
      result = result.filter((ot) => ot.cliente.id === Number(filtroCliente));
    }
    if (filtroEstado) {
      result = result.filter((ot) => ot.estado === filtroEstado);
    }
    if (filtroPrioridad) {
      result = result.filter((ot) => ot.prioridad === filtroPrioridad);
    }
    if (filtroTecnico) {
      if (filtroTecnico === 'unassigned') {
        result = result.filter((ot) => !ot.tecnico_asignado);
      } else {
        result = result.filter((ot) => ot.tecnico_asignado?.id === Number(filtroTecnico));
      }
    }
    if (filtroPlantilla) {
      const pid = Number(filtroPlantilla);
      result = result.filter(
        (ot) => ot.plantillas?.some((p) => p.id === pid) || ot.plantilla_id === pid
      );
    }
    if (filtroSla) {
      result = result.filter((ot) => {
        const ev = evaluarSlaOT(ot, { empresaSla: slaConfig });
        if (!ev) return false;
        return ev.estado === filtroSla;
      });
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (ot) =>
          ot.codigo_interno.toLowerCase().includes(q) ||
          ot.titulo.toLowerCase().includes(q) ||
          ot.cliente.nombre.toLowerCase().includes(q) ||
          (ot.tecnico_asignado && ot.tecnico_asignado.nombre.toLowerCase().includes(q))
      );
    }

    if (user?.rol === 'tecnico' && selectedDateStr) {
      result = result.filter((ot) => {
        const dateStr = ot.fecha_programada || ot.created_at || '';
        return dateStr && dateStr.startsWith(selectedDateStr);
      });
    }

    // Ordenar por defecto de más reciente a más antiguo según la columna Código OT
    result.sort((a, b) => {
      const codeDiff = (b.codigo_interno || '').localeCompare(a.codigo_interno || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      });
      if (codeDiff !== 0) return codeDiff;
      const dateA = new Date(a.created_at || a.fecha_recepcion || 0).getTime();
      const dateB = new Date(b.created_at || b.fecha_recepcion || 0).getTime();
      return dateB - dateA;
    });

    return result;
  }, [ordenesConContrato, colaActiva, filtroCliente, filtroEstado, filtroPrioridad, filtroTecnico, filtroPlantilla, filtroSla, slaConfig, searchQuery, selectedDateStr, user]);

  const handleExportCsv = useCallback(() => {
    const headers = [
      'Código OT',
      'Código Externo',
      'Servicio / Título',
      'Cliente',
      'RUC Cliente',
      'Técnico Asignado',
      'Prioridad',
      'Estado',
      'SLA Objetivo (h)',
      'Estado SLA',
      'Fecha Programada',
      'Fecha Recepción',
      'Fecha Cierre',
    ];
    const rows = filteredAndSortedOrdenes.map((ot) => {
      const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });
      const slaLabel = !sla
        ? 'N/A'
        : sla.cumplido === true
          ? 'Cumplido'
          : sla.cumplido === false
            ? 'Incumplido'
            : sla.estado === 'critical'
              ? 'Vencido'
              : sla.estado === 'warning'
                ? 'En riesgo'
                : 'En plazo';
      return [
        ot.codigo_interno,
        ot.codigo_externo || '',
        ot.titulo,
        ot.cliente?.nombre || '',
        ot.cliente?.ruc || '',
        ot.tecnico_asignado?.nombre || 'Sin asignar',
        PRIORIDAD_LABELS[ot.prioridad] || ot.prioridad,
        ESTADO_LABELS[ot.estado] || ot.estado,
        sla ? sla.objetivo_horas : '',
        slaLabel,
        ot.fecha_programada ? ot.fecha_programada.substring(0, 16).replace('T', ' ') : '',
        ot.fecha_recepcion ? ot.fecha_recepcion.substring(0, 16).replace('T', ' ') : '',
        ot.fecha_cierre ? ot.fecha_cierre.substring(0, 16).replace('T', ' ') : '',
      ];
    });
    const stamp = new Date().toISOString().substring(0, 10);
    downloadCsv(`ordertrack_ordenes_${stamp}.csv`, headers, rows);
    toast.success(`Exportadas ${rows.length} órdenes en CSV.`);
  }, [filteredAndSortedOrdenes, slaConfig, toast]);

  // Count of displayed OTs
  const totalCount = filteredAndSortedOrdenes.length;

  const isOperator = user?.rol === 'admin' || user?.rol === 'operador' || user?.rol === 'superadmin';
  const isTecnico = user?.rol === 'tecnico';

  return (
    <div className="flex flex-col gap-6 text-zinc-900 max-w-7xl mx-auto w-full">
      {/* 1. Header & Executive Control Bar (Estilo Dashboard) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-zinc-200 gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-zinc-950 tracking-tight">
              {isTecnico ? 'Histórico de Órdenes' : 'Órdenes de Trabajo'}
            </h1>
            <span className="text-[10px] font-semibold tracking-wider uppercase text-zinc-500 bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200 tabular-nums">
              {totalCount} OTs
            </span>
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            {isTecnico
              ? 'Bitácora y trazabilidad de servicios técnicos asignados en campo.'
              : 'Gestión operativa, asignación de cuadrillas y seguimiento de servicios en terreno.'}
          </p>
        </div>

        {/* Action Buttons */}
        {isOperator && (
          <div className="flex flex-wrap items-center gap-2">
            {/* View Switcher: Lista / Agenda */}
            <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 shadow-2xs" role="tablist" aria-label="Modo de visualización">
              <button
                type="button"
                role="tab"
                aria-selected={vistaModo === 'tabla'}
                onClick={() => setVistaModo('tabla')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  vistaModo === 'tabla'
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
                Lista
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={vistaModo === 'agenda'}
                onClick={() => setVistaModo('agenda')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  vistaModo === 'agenda'
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                Agenda Despacho
              </button>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filteredAndSortedOrdenes.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-zinc-50 text-zinc-700 border border-zinc-200/90 rounded-lg text-xs font-semibold shadow-2xs transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              title="Exportar órdenes filtradas a CSV"
            >
              <svg className="w-3.5 h-3.5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4" />
              </svg>
              Exportar CSV
            </button>

            <button
              type="button"
              onClick={() => setIsConfigCierreOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-zinc-50 text-zinc-700 border border-zinc-200/90 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer shrink-0"
              title="Configurar SLA por prioridad y ventana de edición post-cierre"
            >
              <svg className="w-3.5 h-3.5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Políticas SLA ({horasEdicionPostCierre}h)</span>
            </button>

            <button
              type="button"
              onClick={handleOpenCrear}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-lg text-xs font-semibold shadow-2xs transition-colors active:scale-[0.98] cursor-pointer shrink-0"
            >
              <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              Nueva Orden
            </button>
          </div>
        )}
      </div>

      {/* Calendario Semanal en caso de Técnico */}
      {isTecnico && (
        <Card className="p-3 border border-zinc-200/90 shadow-2xs flex flex-col gap-2">
          <div className="flex justify-between items-center w-full gap-1 overflow-x-auto">
            {weeklyDays.map((day) => {
              const isSelected = selectedDateStr === day.dateStr;
              return (
                <button
                  key={day.dateStr}
                  type="button"
                  onClick={() => setSelectedDateStr(day.dateStr)}
                  className={`flex flex-col items-center justify-center py-2 px-3 rounded-lg transition-all duration-150 cursor-pointer min-w-[50px] ${
                    isSelected
                      ? 'bg-teal-600 text-white font-semibold shadow-xs'
                      : 'text-zinc-600 hover:bg-zinc-100'
                  }`}
                >
                  <span className={`text-[10px] uppercase tracking-wider ${isSelected ? 'text-teal-100' : 'text-zinc-400'}`}>
                    {day.dayShort}
                  </span>
                  <span className={`text-xs font-bold mt-0.5 ${isSelected ? 'text-white' : 'text-zinc-900'}`}>
                    {day.dayNumber}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="text-[11px] text-zinc-500 font-medium px-1 border-t border-zinc-100 pt-1.5">
            {secondaryDateText}
          </div>
        </Card>
      )}

      {/* 1.5. Colas de Atención Inmediata (Operador / Admin) */}
      {isOperator && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {(
            [
              {
                key: 'sin_asignar',
                label: 'Sin asignar',
                count: colasCounts.sinAsignar,
                desc: 'Pendientes de despacho',
                activeCls: 'border-amber-400 bg-amber-50/70 ring-1 ring-amber-300',
                badgeCls: colasCounts.sinAsignar > 0 ? 'bg-amber-100 text-amber-900' : 'bg-zinc-100 text-zinc-500',
              },
              {
                key: 'sla_urgente',
                label: 'SLA vencido / riesgo',
                count: colasCounts.slaUrgente,
                desc: 'Requieren prioridad',
                activeCls: 'border-red-400 bg-red-50/70 ring-1 ring-red-300',
                badgeCls: colasCounts.slaUrgente > 0 ? 'bg-red-100 text-red-800' : 'bg-zinc-100 text-zinc-500',
              },
              {
                key: 'repuestos',
                label: 'Esperando repuesto',
                count: colasCounts.repuestos,
                desc: 'Detenidas en campo',
                activeCls: 'border-orange-400 bg-orange-50/70 ring-1 ring-orange-300',
                badgeCls: colasCounts.repuestos > 0 ? 'bg-orange-100 text-orange-800' : 'bg-zinc-100 text-zinc-500',
              },
              {
                key: 'precierre',
                label: 'En precierre',
                count: colasCounts.precierre,
                desc: 'Listas para validar',
                activeCls: 'border-teal-400 bg-teal-50/70 ring-1 ring-teal-300',
                badgeCls: colasCounts.precierre > 0 ? 'bg-teal-100 text-teal-800' : 'bg-zinc-100 text-zinc-500',
              },
            ] as const
          ).map((q) => {
            const isSelected = colaActiva === q.key;
            return (
              <button
                key={q.key}
                type="button"
                onClick={() => setColaActiva((prev) => (prev === q.key ? '' : q.key))}
                className={`text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 shadow-2xs ${
                  isSelected
                    ? q.activeCls
                    : 'bg-white border-zinc-200/90 hover:border-zinc-300 hover:bg-zinc-50/60'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-zinc-900 truncate">{q.label}</p>
                  <p className="text-[11px] text-zinc-500 truncate mt-0.5">{q.desc}</p>
                </div>
                <span className={`px-2.5 py-1 rounded-lg text-sm font-bold tabular-nums shrink-0 ${q.badgeCls}`}>
                  {q.count}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 2. Executive Filter and Search Card */}
      <Card className="p-4 border border-zinc-200/90 shadow-2xs flex flex-col gap-3">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Main Search Input */}
          <div className="flex-1 relative">
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por código OT, servicio, cliente o técnico asignado... (Presiona '/' para enfocar)"
              className="w-full pl-9 pr-4 py-2 text-xs text-zinc-900 bg-zinc-50/60 border border-zinc-200 rounded-lg placeholder-zinc-400 focus:outline-none focus:ring-1 focus:ring-zinc-950 focus:bg-white transition-all font-medium"
            />
            <svg
              className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>

          {/* Filters Selectors */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Cliente */}
            <select
              value={filtroCliente}
              onChange={(e) => setFiltroCliente(e.target.value)}
              className="text-xs bg-white border border-zinc-200 text-zinc-800 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all font-medium cursor-pointer"
            >
              <option value="">Todos los Clientes ({clientes.length})</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
            </select>

            {/* Estado */}
            <select
              value={filtroEstado}
              onChange={(e) => setFiltroEstado(e.target.value)}
              className="text-xs bg-white border border-zinc-200 text-zinc-800 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all font-medium cursor-pointer"
            >
              <option value="">Todos los Estados</option>
              {Object.entries(ESTADO_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>

            {/* Prioridad */}
            <select
              value={filtroPrioridad}
              onChange={(e) => setFiltroPrioridad(e.target.value)}
              className="text-xs bg-white border border-zinc-200 text-zinc-800 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all font-medium cursor-pointer"
            >
              <option value="">Todas las Prioridades</option>
              {Object.entries(PRIORIDAD_LABELS).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>

            {/* SLA */}
            <select
              value={filtroSla}
              onChange={(e) => setFiltroSla(e.target.value)}
              aria-label="Filtrar por estado de SLA"
              className="text-xs bg-white border border-zinc-200 text-zinc-800 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all font-medium cursor-pointer"
            >
              <option value="">Todo SLA</option>
              <option value="critical">SLA Vencido</option>
              <option value="warning">SLA En Riesgo (&ge;75%)</option>
              <option value="ok">SLA En Plazo</option>
            </select>

            {/* Técnico */}
            {isOperator && (
              <select
                value={filtroTecnico}
                onChange={(e) => setFiltroTecnico(e.target.value)}
                aria-label="Filtrar por técnico asignado"
                className="text-xs bg-white border border-zinc-200 text-zinc-800 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-1 focus:ring-zinc-950 transition-all font-medium cursor-pointer"
              >
                <option value="">Todos los Técnicos</option>
                <option value="unassigned">Sin asignar</option>
                {tecnicosDisponibles.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
            )}

            {/* Selector de Columnas (Operador / Admin) */}
            {isOperator && vistaModo === 'tabla' && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setIsColsMenuOpen((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-semibold text-zinc-700 hover:text-zinc-950 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors cursor-pointer"
                  title="Elegir columnas visibles en la tabla"
                >
                  <span>Columnas</span>
                  <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>
                {isColsMenuOpen && (
                  <>
                    <div className="fixed inset-0 z-20" onClick={() => setIsColsMenuOpen(false)} />
                    <div className="absolute right-0 mt-1.5 w-52 bg-white border border-zinc-200 rounded-xl shadow-lg p-2.5 z-30 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between pb-1.5 border-b border-zinc-100">
                        <span className="text-[11px] font-bold text-zinc-700">Columnas visibles</span>
                        <button
                          type="button"
                          onClick={() => {
                            setVisibleCols(DEFAULT_VISIBLE_COLS);
                            if (typeof window !== 'undefined') {
                              localStorage.removeItem('ordertrack_ordenes_cols_v1');
                            }
                          }}
                          className="text-[11px] font-semibold text-teal-700 hover:underline cursor-pointer"
                        >
                          Restablecer
                        </button>
                      </div>
                      {COLUMN_DEFS.map((col) => (
                        <label
                          key={col.key}
                          className="flex items-center gap-2 px-1.5 py-1 rounded-md hover:bg-zinc-50 text-xs text-zinc-800 cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={visibleCols[col.key]}
                            onChange={() => toggleColumn(col.key)}
                            className="rounded border-zinc-300 text-teal-600 focus:ring-teal-500"
                          />
                          <span>{col.label}</span>
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Clear Button */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-semibold text-zinc-600 hover:text-zinc-950 bg-zinc-100 hover:bg-zinc-200 rounded-lg transition-colors cursor-pointer"
                title="Restablecer todos los filtros"
              >
                <span>Limpiar</span>
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* 3. Content Area: Lista Ejecutiva o Agenda de Despacho */}
      {loading ? (
        <TableSkeleton rows={7} cols={8} />
      ) : error ? (
        <ErrorMessage
          title="No se pudieron cargar las órdenes"
          message={error}
          retry={fetchFiltersAndList}
        />
      ) : isOperator && vistaModo === 'agenda' ? (
        <DespachoAgendaView
          ordenes={filteredAndSortedOrdenes}
          tecnicos={tecnicosDisponibles}
          slaConfig={slaConfig}
          canEdit={isOperator}
          onAssign={(ot) => setSelectedAsignar({ id: ot.id, empresaId: ot.empresa_id })}
          onEdit={(ot) => setSelectedEditar(ot)}
          onNotas={(ot) => setSelectedNotas({ id: ot.id, codigoInterno: ot.codigo_interno, titulo: ot.titulo })}
          onDropSchedule={handleDropSchedule}
        />
      ) : filteredAndSortedOrdenes.length === 0 ? (
        <EmptyState
          title="Sin órdenes de trabajo"
          description={
            hasActiveFilters
              ? 'No se encontraron órdenes que coincidan con los filtros aplicados.'
              : 'Aún no se han registrado órdenes de trabajo en el sistema.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-3 py-1.5 text-xs font-semibold text-teal-700 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 cursor-pointer"
              >
                Restablecer filtros
              </button>
            ) : undefined
          }
        />
      ) : (
        <Card className="p-0 border border-zinc-200/90 overflow-hidden shadow-2xs">
          {/* Vista Tabla Desktop/Tablet */}
          <div className="hidden md:block w-full overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/80 text-zinc-500 font-medium text-[11px]">
                  <th className="py-2.5 px-3 w-[110px]">
                    <span className="inline-flex items-center gap-1 font-semibold text-zinc-800" title="Ordenado de más reciente a más antiguo">
                      Código OT
                      <svg className="w-3 h-3 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                      </svg>
                    </span>
                  </th>
                  {visibleCols.codigo_externo && <th className="py-2.5 px-3 w-[110px]">OT Cliente</th>}
                  {visibleCols.titulo && <th className="py-2.5 px-3">Servicio / Equipo</th>}
                  {visibleCols.cliente && <th className="py-2.5 px-3 w-[150px]">Cliente</th>}
                  {visibleCols.tecnico && <th className="py-2.5 px-3 w-[130px]">Técnico</th>}
                  {visibleCols.prioridad && <th className="py-2.5 px-3 w-[85px]">Prioridad</th>}
                  {visibleCols.estado && <th className="py-2.5 px-3 w-[130px]">Estado</th>}
                  {visibleCols.sla && <th className="py-2.5 px-3 w-[110px]">SLA</th>}
                  {visibleCols.fecha && <th className="py-2.5 px-3 w-[95px]">Fecha</th>}
                  {visibleCols.acciones && <th className="py-2.5 px-3 text-right w-[90px]">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {filteredAndSortedOrdenes.map((ot) => {
                  const prioColor = PRIORIDAD_COLORS[ot.prioridad];
                  const stateColor = ESTADO_COLORS[ot.estado];
                  const sla = evaluarSlaOT(ot, { empresaSla: slaConfig });
                  return (
                    <tr key={ot.id} className="hover:bg-zinc-50/60 transition-colors">
                      <td className="py-2.5 px-3 font-mono text-xs whitespace-nowrap">
                        <Link
                          href={isTecnico ? `/tecnico/ordenes/${ot.id}` : `/ordenes/${ot.id}`}
                          className="font-bold text-zinc-950 hover:text-teal-700 hover:underline transition-colors"
                          title={`Ver detalle de orden ${ot.codigo_interno}`}
                        >
                          {ot.codigo_interno}
                        </Link>
                      </td>
                      {visibleCols.codigo_externo && (
                        <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-600 whitespace-nowrap">
                          {ot.codigo_externo || <span className="text-zinc-300">—</span>}
                        </td>
                      )}
                      {visibleCols.titulo && (
                        <td className="py-2.5 px-3 text-zinc-800 font-medium max-w-[260px] truncate" title={ot.titulo}>
                          {ot.titulo}
                        </td>
                      )}
                      {visibleCols.cliente && (
                        <td className="py-2.5 px-3 text-zinc-600 font-medium max-w-[150px] truncate" title={ot.cliente?.nombre}>
                          {ot.cliente?.id ? (
                            <Link
                              href={`/clientes/${ot.cliente.id}`}
                              className="hover:underline hover:text-zinc-950 truncate block"
                            >
                              {ot.cliente.nombre}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </td>
                      )}
                      {visibleCols.tecnico && (
                        <td className="py-2.5 px-3 text-zinc-600 max-w-[130px] truncate" title={ot.tecnico_asignado?.nombre || 'Sin asignar'}>
                          {ot.tecnico_asignado?.nombre || (
                            <span className="text-zinc-400 italic">Sin asignar</span>
                          )}
                        </td>
                      )}
                      {visibleCols.prioridad && (
                        <td className="py-2.5 px-3">
                          <Badge bg={prioColor.bg} text={prioColor.text} border={prioColor.border} className="capitalize text-[10px]">
                            {PRIORIDAD_LABELS[ot.prioridad]}
                          </Badge>
                        </td>
                      )}
                      {visibleCols.estado && (
                        <td className="py-2.5 px-3">
                          {isOperator ? (
                            <button
                              type="button"
                              onClick={() => setSelectedTransicion({ id: ot.id, estado: ot.estado })}
                              className="cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 hover:opacity-85 transition-opacity"
                              title="Clic para cambiar estado"
                            >
                              <Badge
                                bg={stateColor.bg}
                                text={stateColor.text}
                                border={stateColor.border}
                                dot={stateColor.dot}
                                className="text-[10px]"
                              >
                                {ESTADO_LABELS[ot.estado]}
                              </Badge>
                            </button>
                          ) : (
                            <Badge
                              bg={stateColor.bg}
                              text={stateColor.text}
                              border={stateColor.border}
                              dot={stateColor.dot}
                              className="text-[10px]"
                            >
                              {ESTADO_LABELS[ot.estado]}
                            </Badge>
                          )}
                        </td>
                      )}
                      {visibleCols.sla && (
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {!sla ? (
                          <span className="text-[11px] text-zinc-400">—</span>
                        ) : sla.cumplido === true ? (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 tabular-nums"
                            title={`Objetivo ${sla.objetivo_horas}h (${sla.origen})`}
                          >
                            OK · {sla.objetivo_horas}h
                          </span>
                        ) : sla.cumplido === false ? (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 tabular-nums"
                            title={`Objetivo ${sla.objetivo_horas}h (${sla.origen})`}
                          >
                            Fuera SLA
                          </span>
                        ) : sla.estado === 'critical' ? (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-red-50 text-red-700 border border-red-200 tabular-nums"
                            title={`Objetivo ${sla.objetivo_horas}h (${sla.origen})`}
                          >
                            +{formatearDuracionSla(Math.abs(sla.minutos_restantes))}
                          </span>
                        ) : sla.estado === 'warning' ? (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 border border-amber-200 tabular-nums"
                            title={`Objetivo ${sla.objetivo_horas}h (${sla.origen})`}
                          >
                            {formatearDuracionSla(sla.minutos_restantes)}
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-zinc-50 text-zinc-600 border border-zinc-200 tabular-nums"
                            title={`Objetivo ${sla.objetivo_horas}h (${sla.origen})`}
                          >
                            {formatearDuracionSla(sla.minutos_restantes)}
                          </span>
                        )}
                      </td>
                      )}
                      {visibleCols.fecha && (
                        <td className="py-2.5 px-3 text-zinc-500 font-mono text-[11px] whitespace-nowrap tabular-nums">
                          {ot.fecha_programada
                            ? ot.fecha_programada.substring(0, 10).split('-').reverse().join('/')
                            : '—'}
                        </td>
                      )}
                      {visibleCols.acciones && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          {isOperator ? (
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => setSelectedEditar(ot)}
                                className="text-[11px] font-medium text-zinc-700 hover:text-zinc-950 border border-zinc-200 hover:bg-zinc-50 px-2.5 py-1 rounded-md transition-colors cursor-pointer"
                                title="Editar orden"
                              >
                                Editar
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-zinc-400">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer */}
          {!isTecnico && (page > 1 || hasMore) && (
            <div className="hidden md:flex items-center justify-between px-4 py-3 border-t border-zinc-100 bg-zinc-50/50 text-xs text-zinc-600">
              <span className="tabular-nums">Página {page} · {filteredAndSortedOrdenes.length} órdenes visibles</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40 font-medium cursor-pointer"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={!hasMore}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1 rounded-md border border-zinc-200 bg-white hover:bg-zinc-50 disabled:opacity-40 font-medium cursor-pointer"
                >
                  Siguiente
                </button>
              </div>
            </div>
          )}

          {/* Vista Mobile Compacta - Sin scroll horizontal */}
          <div className="md:hidden divide-y divide-zinc-100">
            {filteredAndSortedOrdenes.map((ot) => {
              const prioColor = PRIORIDAD_COLORS[ot.prioridad];
              const stateColor = ESTADO_COLORS[ot.estado];
              return (
                <div key={ot.id} className="p-3.5 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <Link
                      href={isTecnico ? `/tecnico/ordenes/${ot.id}` : `/ordenes/${ot.id}`}
                      className="font-mono font-semibold text-xs text-zinc-900 hover:text-teal-600 bg-zinc-100 hover:bg-zinc-200 px-2 py-0.5 rounded border border-zinc-200 transition-colors"
                      title={`Ver detalle de orden ${ot.codigo_interno}`}
                    >
                      {ot.codigo_interno}
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <Badge bg={prioColor.bg} text={prioColor.text} border={prioColor.border} className="text-[10px]">
                        {PRIORIDAD_LABELS[ot.prioridad]}
                      </Badge>
                      {isOperator ? (
                        <button
                          type="button"
                          onClick={() => setSelectedTransicion({ id: ot.id, estado: ot.estado })}
                          className="cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                          title="Clic para cambiar estado"
                        >
                          <Badge bg={stateColor.bg} text={stateColor.text} border={stateColor.border} className="text-[10px]">
                            {ESTADO_LABELS[ot.estado]}
                          </Badge>
                        </button>
                      ) : (
                        <Badge bg={stateColor.bg} text={stateColor.text} border={stateColor.border} className="text-[10px]">
                          {ESTADO_LABELS[ot.estado]}
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-900 truncate">{ot.titulo}</p>
                    <p className="text-[11px] text-zinc-500 mt-0.5 truncate">
                      Cliente: <span className="font-medium text-zinc-800">{ot.cliente?.nombre ?? '—'}</span>
                    </p>
                    <p className="text-[11px] text-zinc-500 truncate">
                      Técnico: <span className="font-medium text-zinc-800">{ot.tecnico_asignado?.nombre || 'Sin asignar'}</span>
                      {ot.fecha_programada && (
                        <span className="font-mono text-zinc-400 ml-2">
                          · {ot.fecha_programada.substring(0, 10).split('-').reverse().join('/')}
                        </span>
                      )}
                    </p>
                  </div>
                  {isOperator && (
                    <div className="flex items-center justify-end gap-1.5 pt-1 border-t border-zinc-100">
                      <button
                        type="button"
                        onClick={() => setSelectedEditar(ot)}
                        className="text-xs font-semibold text-zinc-700 hover:text-zinc-950 border border-zinc-200 hover:bg-zinc-50 px-2.5 py-1 rounded transition-colors cursor-pointer"
                      >
                        Editar
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Modal de Creación de OT */}
      {isCrearOpen && (
        <Modal isOpen={isCrearOpen} onClose={() => setIsCrearOpen(false)} title="Registrar Nueva Orden de Trabajo">
          <form onSubmit={handleCrearOTSubmit} className="space-y-3.5 text-xs max-h-[75vh] overflow-y-auto pr-1">
            {crearError && (
              <div className="p-2.5 bg-red-50 border border-red-200 text-red-700 font-semibold rounded-lg">
                {crearError}
              </div>
            )}
            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Cliente *</label>
              <select
                value={crearClienteId}
                onChange={(e) => {
                  setCrearClienteId(e.target.value);
                  setCrearEquipoId('');
                }}
                className="w-full h-10 border border-zinc-200 rounded-lg px-3 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
                required
              >
                <option value="">Seleccionar Cliente</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>

            {crearClienteId && equiposDisponibles.some((eq) => !eq.cliente_id || String(eq.cliente_id) === String(crearClienteId)) && (
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Equipo / Activo Registrado (Opc.)</label>
                <select
                  value={crearEquipoId}
                  onChange={(e) => {
                    const eqId = e.target.value;
                    setCrearEquipoId(eqId);
                    const found = equiposDisponibles.find((eq) => String(eq.id) === eqId);
                    if (found && !crearTitulo.trim()) {
                      setCrearTitulo(`Servicio técnico — ${found.nombre}${found.numero_serie ? ` (${found.numero_serie})` : ''}`);
                    }
                  }}
                  className="w-full h-10 border border-zinc-200 rounded-lg px-3 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
                >
                  <option value="">Otro / No inventariado</option>
                  {equiposDisponibles
                    .filter((eq) => !eq.cliente_id || String(eq.cliente_id) === String(crearClienteId))
                    .map((eq) => (
                      <option key={eq.id} value={eq.id}>
                        {eq.nombre}
                        {eq.numero_serie ? ` · Serie ${eq.numero_serie}` : ''}
                        {eq.ubicacion ? ` · ${eq.ubicacion}` : ''}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Título del Servicio / Equipo *</label>
              <input
                type="text"
                value={crearTitulo}
                onChange={(e) => setCrearTitulo(e.target.value)}
                placeholder="Ej: Mantenimiento Preventivo Grupo Electrógeno"
                className="w-full h-10 border border-zinc-200 rounded-lg px-3 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Prioridad</label>
                <select
                  value={crearPrioridad}
                  onChange={(e) => setCrearPrioridad(e.target.value as PrioridadOT)}
                  className="w-full h-10 border border-zinc-200 rounded-lg px-3 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
                >
                  <option value="baja">Baja</option>
                  <option value="media">Media</option>
                  <option value="alta">Alta</option>
                  <option value="critica">Crítica</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Código Externo (Opc.)</label>
                <input
                  type="text"
                  value={crearCodigoExterno}
                  onChange={(e) => setCrearCodigoExterno(e.target.value)}
                  placeholder="Ej: INC-902"
                  className="w-full h-10 border border-zinc-200 rounded-lg px-3 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Técnico Asignado (Opc.)</label>
                <select
                  value={crearTecnicoId}
                  onChange={(e) => {
                    setCrearTecnicoId(e.target.value);
                    setCrearEstado(e.target.value ? 'PROGRAMADA' : 'RECIBIDA');
                  }}
                  className="w-full h-10 border border-zinc-200 rounded-lg px-3 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
                >
                  <option value="">Sin asignar aún</option>
                  {tecnicosDisponibles
                    .filter((t) => {
                      const empresaCliente = clientes.find((c) => String(c.id) === String(crearClienteId))?.empresa_id;
                      return !empresaCliente || t.empresa_id === empresaCliente;
                    })
                    .map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.nombre}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Fecha y Hora Programada</label>
                <input
                  type="datetime-local"
                  value={crearFechaProgramada}
                  onChange={(e) => setCrearFechaProgramada(e.target.value)}
                  className="w-full h-10 border border-zinc-200 rounded-lg px-3 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-zinc-700 mb-1">Descripción / Alcance</label>
              <textarea
                rows={3}
                value={crearDescripcion}
                onChange={(e) => setCrearDescripcion(e.target.value)}
                placeholder="Detalle del requerimiento técnico..."
                className="w-full border border-zinc-200 rounded-lg p-2.5 bg-white text-zinc-800 text-xs focus:outline-none focus:ring-1 focus:ring-zinc-950 font-medium"
              />
            </div>

            {plantillasDisponibles.length > 0 && (
              <div>
                <label className="block font-semibold text-zinc-700 mb-1">Plantillas Técnicas de Protocolo</label>
                <div className="max-h-28 overflow-y-auto border border-zinc-200 rounded-lg p-2.5 space-y-1.5 bg-zinc-50/60">
                  {plantillasDisponibles.map((p) => {
                    const checked = selectedPlantillaIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-2 cursor-pointer text-zinc-700 text-xs">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPlantillaIds([...selectedPlantillaIds, p.id]);
                            } else {
                              setSelectedPlantillaIds(selectedPlantillaIds.filter((id) => id !== p.id));
                            }
                          }}
                          className="rounded border-zinc-300 text-teal-600 focus:ring-teal-500"
                        />
                        <span className="truncate">{p.titulo} ({p.tiempo_estimado_minutos} min)</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Selector de Plantillas de Seguridad en Campo */}
            {plantillasSeguridadDisponibles.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-zinc-700 text-xs flex items-center gap-1.5">
                    <span>Protocolos de Seguridad Requeridos</span>
                  </label>
                  <span className="text-[10px] text-zinc-500">Seleccione según el riesgo del trabajo</span>
                </div>
                <div className="max-h-36 overflow-y-auto border border-amber-200/80 rounded-xl p-2.5 space-y-2 bg-amber-50/20">
                  {plantillasSeguridadDisponibles.map((ps) => {
                    const checked = selectedPlantillaSeguridadIds.includes(ps.id);
                    return (
                      <label
                        key={ps.id}
                        className={`flex items-start gap-2.5 p-2 rounded-lg border transition-all cursor-pointer ${
                          checked
                            ? 'bg-amber-50/90 border-amber-300 text-amber-950 font-medium'
                            : 'bg-white border-zinc-200/80 text-zinc-700 hover:bg-zinc-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedPlantillaSeguridadIds([...selectedPlantillaSeguridadIds, ps.id]);
                            } else {
                              setSelectedPlantillaSeguridadIds(selectedPlantillaSeguridadIds.filter((id) => id !== ps.id));
                            }
                          }}
                          className="mt-0.5 rounded border-zinc-300 text-amber-600 focus:ring-amber-500"
                        />
                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold leading-tight">{ps.titulo}</span>
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 uppercase shrink-0">
                              {ps.categoria}
                            </span>
                          </div>
                          {ps.descripcion && (
                            <p className="text-[10px] text-zinc-500 line-clamp-1 mt-0.5">{ps.descripcion}</p>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex gap-2.5 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => setIsCrearOpen(false)}
                className="flex-1 h-10 border border-zinc-200 hover:bg-zinc-50 rounded-lg font-semibold text-zinc-700 text-xs cursor-pointer transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={crearLoading}
                className="flex-1 h-10 bg-teal-600 hover:bg-teal-700 text-white font-semibold rounded-lg text-xs shadow-2xs transition-colors cursor-pointer"
              >
                {crearLoading ? 'Guardando...' : 'Guardar Orden'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Modal de Asignación */}
      {selectedAsignar && (
        <AsignarModal
          isOpen={!!selectedAsignar}
          onClose={() => setSelectedAsignar(null)}
          otId={selectedAsignar.id}
          empresaId={selectedAsignar.empresaId}
          ordenes={ordenesConContrato}
          onSuccess={fetchFiltersAndList}
        />
      )}

      {/* Modal de Transición */}
      {selectedTransicion && (
        <TransicionModal
          isOpen={!!selectedTransicion}
          onClose={() => setSelectedTransicion(null)}
          otId={selectedTransicion.id}
          estadoActual={selectedTransicion.estado}
          onSuccess={fetchFiltersAndList}
        />
      )}

      {/* Modal de Edición de OT */}
      {selectedEditar && (
        <EditarOtModal
          isOpen={!!selectedEditar}
          onClose={() => setSelectedEditar(null)}
          ot={selectedEditar}
          onSuccess={fetchFiltersAndList}
        />
      )}

      {/* Modal de Políticas SLA y Edición Post-Cierre */}
      {user?.empresa_id && (
        <SlaConfigModal
          isOpen={isConfigCierreOpen}
          onClose={() => setIsConfigCierreOpen(false)}
          empresaId={user.empresa_id}
          initialHorasPostCierre={horasEdicionPostCierre}
          initialSlaConfig={slaConfig}
          onSaved={(horas, newSla) => {
            setHorasEdicionPostCierre(horas);
            setSlaConfig(newSla);
          }}
        />
      )}

      {/* Modal de Notas y Bitácora para el Coordinador */}
      {selectedNotas && (
        <NotasOtModal
          isOpen={!!selectedNotas}
          onClose={() => setSelectedNotas(null)}
          otId={selectedNotas.id}
          codigoInterno={selectedNotas.codigoInterno}
          titulo={selectedNotas.titulo}
          onSuccess={fetchFiltersAndList}
        />
      )}
    </div>
  );
}
