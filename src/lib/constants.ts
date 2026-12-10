import { EstadoOT, PrioridadOT, RolUsuario, FaseMECE, SlaConfig } from '@/types';

export const ESTADO_LABELS: Record<EstadoOT, string> = {
  RECIBIDA: 'Recibida',
  EN_REVISION: 'En Revisión',
  APROBADA: 'Aprobada',
  RECHAZADA: 'Rechazada',
  PROGRAMADA: 'Programada',
  EN_EJECUCION: 'En Ejecución',
  PAUSADA: 'Pausada',
  COMPLETADA: 'Completada',
  CERRADA: 'Cerrada',
  ANULADA: 'Anulada',
  ESPERANDO_REPUESTO: 'Esperando Repuesto',
  PRECIERRE: 'Precierre',
};

export const ESTADO_COLORS: Record<EstadoOT, { bg: string; text: string; border: string; dot: string }> = {
  RECIBIDA: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', dot: 'bg-blue-500' },
  EN_REVISION: { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', dot: 'bg-sky-500' },
  APROBADA: { bg: 'bg-teal-50', text: 'text-teal-700', border: 'border-teal-200', dot: 'bg-teal-500' },
  RECHAZADA: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', dot: 'bg-red-500' },
  PROGRAMADA: { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200', dot: 'bg-cyan-500' },
  EN_EJECUCION: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: 'border-emerald-200', dot: 'bg-emerald-500' },
  PAUSADA: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-500' },
  COMPLETADA: { bg: 'bg-teal-50', text: 'text-teal-800', border: 'border-teal-200', dot: 'bg-teal-600' },
  CERRADA: { bg: 'bg-zinc-100', text: 'text-zinc-700', border: 'border-zinc-300', dot: 'bg-zinc-500' },
  ANULADA: { bg: 'bg-zinc-50', text: 'text-zinc-500', border: 'border-zinc-200', dot: 'bg-zinc-400' },
  ESPERANDO_REPUESTO: { bg: 'bg-rose-50', text: 'text-rose-700', border: 'border-rose-200', dot: 'bg-rose-500' },
  PRECIERRE: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', dot: 'bg-amber-600' },
};

export const PRIORIDAD_LABELS: Record<PrioridadOT, string> = {
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
  critica: 'Crítica',
};

export const PRIORIDAD_COLORS: Record<PrioridadOT, { bg: string; text: string; border: string }> = {
  baja: { bg: 'bg-slate-50', text: 'text-slate-600', border: 'border-slate-200' },
  media: { bg: 'bg-amber-50', text: 'text-amber-700', border: 'border-amber-200' },
  alta: { bg: 'bg-orange-50', text: 'text-orange-700', border: 'border-orange-200' },
  critica: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200' },
};

export const ROL_LABELS: Record<RolUsuario, string> = {
  superadmin: 'Superadmin',
  admin: 'Administrador',
  operador: 'Operador',
  tecnico: 'Técnico de Campo',
};

// Synchronized transition matrix (matches backend /api/ordenes/[id]/transicion)
export const TRANSICIONES_PERMITIDAS: Record<EstadoOT, EstadoOT[]> = {
  RECIBIDA: ['EN_REVISION', 'APROBADA', 'PROGRAMADA', 'RECHAZADA', 'ANULADA'],
  EN_REVISION: ['APROBADA', 'PROGRAMADA', 'RECHAZADA', 'ANULADA'],
  APROBADA: ['PROGRAMADA', 'EN_EJECUCION', 'PAUSADA', 'ANULADA'],
  RECHAZADA: ['EN_REVISION'],
  PROGRAMADA: ['EN_EJECUCION', 'PAUSADA', 'ANULADA'],
  EN_EJECUCION: ['EN_REVISION', 'PAUSADA', 'ESPERANDO_REPUESTO', 'PRECIERRE', 'COMPLETADA', 'ANULADA'],
  PAUSADA: ['PROGRAMADA', 'EN_EJECUCION', 'ANULADA'],
  ESPERANDO_REPUESTO: ['PROGRAMADA', 'EN_EJECUCION', 'ANULADA'],
  PRECIERRE: ['EN_EJECUCION', 'COMPLETADA', 'ANULADA'],
  COMPLETADA: ['CERRADA', 'EN_EJECUCION'],
  CERRADA: ['EN_EJECUCION'],
  ANULADA: ['EN_REVISION', 'RECIBIDA', 'PROGRAMADA'],
};

// States requiring a mandatory reason/comment on transition
export const ESTADOS_REQUIEREN_MOTIVO: readonly EstadoOT[] = ['RECHAZADA', 'ANULADA', 'PAUSADA'];

// Terminal states where technicians cannot be assigned/reassigned
export const ESTADOS_NO_ASIGNABLES: readonly EstadoOT[] = ['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA'];

// Valid PostgreSQL enum values for equipos.estado_operativo
export const EQUIPO_ESTADOS = [
  { value: 'OPERATIVO', label: 'Operativo' },
  { value: 'EN_MANTENIMIENTO', label: 'En Mantenimiento' },
  { value: 'INOPERATIVO', label: 'Inoperativo / Fuera de Servicio' },
  { value: 'DE_BAJA', label: 'De Baja' },
] as const;

// Default SLA hours by priority (overridable per company and per client contract)
export const DEFAULT_SLA_CONFIG: SlaConfig = {
  critica: 4,
  alta: 12,
  media: 24,
  baja: 72,
};

// ── MECE Kanban Phase Configuration ─────────────────────────────────
export const FASES_MECE: { fase: FaseMECE; label: string; icon: string; estados: EstadoOT[] }[] = [
  { fase: 'INBOX', label: 'Inbox', icon: 'inbox', estados: ['RECIBIDA'] },
  { fase: 'ASIGNADAS', label: 'Asignadas', icon: 'assigned', estados: ['EN_REVISION', 'APROBADA', 'PROGRAMADA'] },
  { fase: 'EJECUCION', label: 'En Ejecución', icon: 'execution', estados: ['EN_EJECUCION', 'PAUSADA', 'ESPERANDO_REPUESTO', 'PRECIERRE'] },
  { fase: 'DOCUMENTACION', label: 'Documentación', icon: 'docs', estados: ['COMPLETADA'] },
  { fase: 'CERRADAS', label: 'Cerradas', icon: 'closed', estados: ['CERRADA', 'RECHAZADA', 'ANULADA'] },
];

export const FASE_LABELS: Record<FaseMECE, string> = {
  INBOX: 'Inbox',
  ASIGNADAS: 'Asignadas',
  EJECUCION: 'En Ejecución',
  DOCUMENTACION: 'Documentación',
  CERRADAS: 'Cerradas',
};

export const FASE_COLORS: Record<FaseMECE, { bg: string; text: string; border: string; accent: string }> = {
  INBOX: { bg: 'bg-blue-50', text: 'text-blue-700', border: 'border-blue-200', accent: 'bg-blue-500' },
  ASIGNADAS: { bg: 'bg-cyan-50', text: 'text-cyan-700', border: 'border-cyan-200', accent: 'bg-cyan-500' },
  EJECUCION: { bg: 'bg-amber-50', text: 'text-amber-800', border: 'border-amber-200', accent: 'bg-amber-500' },
  DOCUMENTACION: { bg: 'bg-sky-50', text: 'text-sky-700', border: 'border-sky-200', accent: 'bg-sky-500' },
  CERRADAS: { bg: 'bg-teal-50', text: 'text-teal-800', border: 'border-teal-200', accent: 'bg-teal-600' },
};

// ── SLA Thresholds ──────────────────────────────────────────────────
export const SLA_THRESHOLDS = {
  warningPercent: 0.75,  // 75% of SLA target → warning
  criticalPercent: 1.0,  // 100% of SLA target → breached
};

// ── Quick Reply Templates for Technician Text Fields ────────────────
export const QUICK_REPLIES: { category: string; replies: string[] }[] = [
  {
    category: 'Estado General',
    replies: [
      'Sin novedad',
      'Equipo operativo',
      'Funcionamiento normal',
      'Requiere seguimiento',
    ],
  },
  {
    category: 'Hallazgos',
    replies: [
      'Componente desgastado',
      'Cambio de pieza realizado',
      'Conexión restablecida',
      'Limpieza y ajuste realizado',
      'Calibración completada',
    ],
  },
  {
    category: 'Observaciones',
    replies: [
      'Se recomienda visita adicional',
      'Cliente informado del estado',
      'Se requiere repuesto para próxima visita',
      'Acceso restringido, coordinar con cliente',
    ],
  },
];
