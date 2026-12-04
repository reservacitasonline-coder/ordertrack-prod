export interface FieldOT {
  id: number;
  codigo_interno: string;
  equipo: string;
  tipo_mantenimiento?: string;
  ubicacion: string;
  prioridad: 'critica' | 'alta' | 'media' | 'baja';
  estado: string;
  fecha_recepcion?: string;
  fecha_programada?: string;
  fecha_salida?: string;
  fecha_llegada?: string;
  fecha_cierre?: string;
  created_at?: string;
  updated_at?: string;
  firma_cliente?: string;
  firma_nombre_cliente?: string;
  firma_documento_cliente?: string;
  firma_foto_evidencia?: string;
  cliente?: {
    id: number;
    nombre: string;
    ruc?: string | null;
    direccion?: string | null;
    telefono?: string | null;
    email?: string | null;
  };
}

export interface ProgressState {
  currentStep: number;
  aceptada: boolean;
  aceptadaFecha?: string;
  aceptadaHora?: string;
  aceptadaGps?: string;
  seguridadRespuestas: Record<number, 'si' | 'no' | 'na'>;
  seguridadJustificaciones?: Record<number, string>;
  checklistRespuestas: Record<number, 'correcto' | 'pendiente'>;
  checklistNotas?: Record<number, string>;
  checklistFotosAntes?: Record<number, string>;
  checklistFotosDespues?: Record<number, string>;
  repuestosCantidades: Record<string, number>;
  repuestosFotosAntes?: Record<string, string>;
  repuestosFotosDespues?: Record<string, string>;
  noRepuestosUsed: boolean;
  firmaSaved: boolean;
  firmaDataUrl?: string | null;
  firmaNombreCliente?: string;
  firmaDocumentoCliente?: string;
  firmaFotoEvidencia?: string;
  encuestaPuntuacion?: number;
  encuestaComentario?: string;
  savedAt?: string;
}

export interface SafetyItemField {
  id: number;
  pregunta: string;
  requerido: boolean;
  es_critico?: boolean;
  plantilla_titulo?: string;
}

export interface ChecklistItemField {
  id: number;
  pregunta: string;
  requerido: boolean;
  plantilla_titulo?: string;
}

export interface RepuestoDisponible {
  material_id: number;
  nombre: string;
  unidad: string;
  stock: number | null;
}

export interface CatalogoRepuesto {
  id: number;
  nombre: string;
  codigo: string;
  unidad_medida: string;
}

export interface RepuestoFaltanteLocal {
  material_id: number | null;
  nombre: string;
  cantidad: number;
}

export const mensajeDeError = (e: unknown, respaldo: string): string => {
  if (e instanceof Error && e.message) {
    if (e.message === 'Failed to fetch' || e.message.includes('NetworkError')) {
      return 'Sin conexión con el servidor. Su borrador sigue guardado en el dispositivo; reintente al recuperar señal.';
    }
    return e.message;
  }
  return respaldo;
};

export const soloIdsDeMaterial = (raw: Record<string, number> | undefined): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    if (/^\d+$/.test(k) && Number(v) > 0) out[k] = Number(v);
  }
  return out;
};

export const parseUTC = (dateStr: string | null | undefined): Date => {
  if (!dateStr) return new Date();
  if (!dateStr.endsWith('Z') && !dateStr.includes('+')) {
    return new Date(dateStr + 'Z');
  }
  return new Date(dateStr);
};

export const STEP_LABELS = ['Traslado', 'Seguridad', 'Checklist', 'Repuestos', 'Cierre'] as const;
