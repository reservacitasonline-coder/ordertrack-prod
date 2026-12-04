import type { EstadoOT, PrioridadOT, SlaConfig, SlaEvaluation, SLAStatus } from '@/types';

export const DEFAULT_SLA_HOURS: SlaConfig = {
  critica: 4,
  alta: 12,
  media: 24,
  baja: 72,
};

const PAUSED_STATES: ReadonlySet<string> = new Set(['PAUSADA', 'ESPERANDO_REPUESTO']);
const TERMINAL_COMPLETED: ReadonlySet<string> = new Set(['COMPLETADA', 'CERRADA']);
const TERMINAL_CANCELLED: ReadonlySet<string> = new Set(['ANULADA', 'RECHAZADA']);

export interface SlaEventoMinimo {
  estado_anterior?: string | null;
  estado_nuevo: string;
  created_at: string;
}

export interface SlaInputOT {
  estado: EstadoOT | string;
  prioridad: PrioridadOT | string;
  fecha_recepcion?: string | null;
  created_at?: string | null;
  fecha_cierre?: string | null;
  cliente?: { contrato?: { sla_horas_comprometido?: number | null } | null } | null;
}

export function normalizarSlaConfig(raw: unknown): SlaConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const parseHours = (val: unknown, fallback: number): number => {
    const n = Number(val);
    if (!Number.isFinite(n) || n < 1 || n > 720) return fallback;
    return Math.round(n);
  };
  return {
    critica: parseHours(obj.critica, DEFAULT_SLA_HOURS.critica),
    alta: parseHours(obj.alta, DEFAULT_SLA_HOURS.alta),
    media: parseHours(obj.media, DEFAULT_SLA_HOURS.media),
    baja: parseHours(obj.baja, DEFAULT_SLA_HOURS.baja),
  };
}

export function resolverObjetivoSlaHoras(
  ot: SlaInputOT,
  empresaSla?: Partial<SlaConfig> | null
): { horas: number; origen: 'contrato' | 'empresa' | 'default' } {
  const contratoHoras = Number(ot.cliente?.contrato?.sla_horas_comprometido);
  if (Number.isFinite(contratoHoras) && contratoHoras >= 1 && contratoHoras <= 720) {
    return { horas: Math.round(contratoHoras), origen: 'contrato' };
  }

  const prio = (ot.prioridad || 'media') as keyof SlaConfig;
  const empVal = empresaSla ? Number(empresaSla[prio]) : NaN;
  if (Number.isFinite(empVal) && empVal >= 1 && empVal <= 720) {
    return { horas: Math.round(empVal), origen: 'empresa' };
  }

  return {
    horas: DEFAULT_SLA_HOURS[prio] ?? DEFAULT_SLA_HOURS.media,
    origen: 'default',
  };
}

/**
 * Calculates paused minutes spent in PAUSADA or ESPERANDO_REPUESTO based on event timeline.
 */
export function calcularMinutosPausados(
  eventos: SlaEventoMinimo[] | undefined,
  endMs: number
): number {
  if (!eventos || eventos.length === 0) return 0;

  const sorted = [...eventos].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  );

  let pausedSince: number | null = null;
  let totalPausedMs = 0;

  for (const ev of sorted) {
    const ts = new Date(ev.created_at).getTime();
    if (!Number.isFinite(ts) || ts > endMs) continue;

    if (PAUSED_STATES.has(ev.estado_nuevo)) {
      if (pausedSince === null) pausedSince = ts;
    } else if (pausedSince !== null) {
      totalPausedMs += Math.max(0, ts - pausedSince);
      pausedSince = null;
    }
  }

  if (pausedSince !== null && endMs > pausedSince) {
    totalPausedMs += endMs - pausedSince;
  }

  return Math.round(totalPausedMs / 60000);
}

/**
 * Evaluates real SLA status for a Work Order using client contract override -> company config -> defaults.
 */
export function evaluarSlaOT(
  ot: SlaInputOT,
  options?: {
    empresaSla?: Partial<SlaConfig> | null;
    eventos?: SlaEventoMinimo[];
    now?: Date;
  }
): SlaEvaluation | null {
  if (TERMINAL_CANCELLED.has(ot.estado)) return null;

  const startStr = ot.fecha_recepcion || ot.created_at;
  if (!startStr) return null;

  const startMs = new Date(startStr).getTime();
  if (!Number.isFinite(startMs)) return null;

  const isClosed = TERMINAL_COMPLETED.has(ot.estado);
  const nowMs = (options?.now ?? new Date()).getTime();
  const endMs =
    isClosed && ot.fecha_cierre && Number.isFinite(new Date(ot.fecha_cierre).getTime())
      ? new Date(ot.fecha_cierre).getTime()
      : nowMs;

  const { horas, origen } = resolverObjetivoSlaHoras(ot, options?.empresaSla);
  const objetivoMin = horas * 60;
  const totalElapsedMin = Math.max(0, Math.round((endMs - startMs) / 60000));
  const pausedMin = Math.min(totalElapsedMin, calcularMinutosPausados(options?.eventos, endMs));
  const effectiveMin = Math.max(0, totalElapsedMin - pausedMin);

  const pct = objetivoMin > 0 ? effectiveMin / objetivoMin : 0;
  const remainingMin = objetivoMin - effectiveMin;
  const vencida = effectiveMin > objetivoMin;

  let estado: SLAStatus = 'ok';
  if (vencida) {
    estado = 'critical';
  } else if (pct >= 0.75) {
    estado = 'warning';
  }

  return {
    objetivo_horas: horas,
    origen,
    minutos_efectivos: effectiveMin,
    minutos_pausados: pausedMin,
    porcentaje_consumido: Math.round(pct * 100),
    minutos_restantes: remainingMin,
    estado,
    vencida,
    cumplido: isClosed ? !vencida : null,
  };
}

export function formatearDuracionSla(minutos: number): string {
  const abs = Math.abs(Math.round(minutos));
  const dias = Math.floor(abs / 1440);
  const horas = Math.floor((abs % 1440) / 60);
  const mins = abs % 60;

  if (dias > 0) return `${dias}d ${horas}h`;
  if (horas > 0) return mins > 0 ? `${horas}h ${mins}m` : `${horas}h`;
  return `${mins}m`;
}
