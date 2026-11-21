// Configuración por empresa que el admin o coordinador (operador) pueden cambiar.
// La columna vive en `empresas`; si la migración aún no se aplicó, se asume el
// comportamiento histórico para no romper producción.
import type { SupabaseClient } from '@supabase/supabase-js'

export const COLUMNA_AUTOTRANSFERENCIA = 'tecnico_autotransferencia'
export const COLUMNA_HORAS_EDICION_POST_CIERRE = 'horas_edicion_post_cierre'

export interface EmpresaConfig {
  tecnico_autotransferencia: boolean
  horas_edicion_post_cierre: number
  migracion_pendiente: boolean
}

export async function leerEmpresaConfig(
  supabase: SupabaseClient,
  empresaId: number
): Promise<EmpresaConfig | null> {
  const { data, error } = await supabase.from('empresas').select('*').eq('id', empresaId).maybeSingle()
  if (error || !data) return null
  const fila = data as Record<string, unknown>
  const existeAutotransferencia = COLUMNA_AUTOTRANSFERENCIA in fila
  const existeHoras = COLUMNA_HORAS_EDICION_POST_CIERRE in fila

  const horas = existeHoras && fila[COLUMNA_HORAS_EDICION_POST_CIERRE] !== null && fila[COLUMNA_HORAS_EDICION_POST_CIERRE] !== undefined
    ? Number(fila[COLUMNA_HORAS_EDICION_POST_CIERRE])
    : 24

  return {
    tecnico_autotransferencia: existeAutotransferencia ? fila[COLUMNA_AUTOTRANSFERENCIA] !== false : true,
    horas_edicion_post_cierre: Number.isFinite(horas) ? horas : 24,
    migracion_pendiente: !existeAutotransferencia || !existeHoras,
  }
}

// PostgREST / Postgres cuando la columna no existe todavía
export function esColumnaInexistente(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false
  return (
    error.code === '42703' ||
    error.code === 'PGRST204' ||
    Boolean(error.message?.includes(COLUMNA_AUTOTRANSFERENCIA)) ||
    Boolean(error.message?.includes(COLUMNA_HORAS_EDICION_POST_CIERRE))
  )
}
