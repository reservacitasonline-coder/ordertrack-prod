import { createServiceClient, errorResponse } from '../../../_lib/supabase-server'
import {
  COLUMNA_AUTOTRANSFERENCIA,
  COLUMNA_HORAS_EDICION_POST_CIERRE,
  COLUMNA_SLA_CONFIG,
  esColumnaInexistente,
  leerEmpresaConfig,
} from '../../../_lib/empresa-config'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'

// Configuración operativa de la empresa. La lee cualquier usuario de la empresa
// (el técnico la necesita para saber qué puede hacer); admin y operador (coordinador) la cambian.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr

  const { id } = await params
  const empresaId = Number(id)
  if (!Number.isInteger(empresaId) || empresaId <= 0) return errorResponse('Empresa inválida', 400)
  if (user!.rol !== 'superadmin' && user!.empresa_id !== empresaId) {
    return errorResponse('Sin permisos para esta acción', 403)
  }

  const config = await leerEmpresaConfig(createServiceClient(), empresaId)
  if (!config) return errorResponse('Empresa no encontrada', 404)
  return Response.json(config)
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (rolesErr) return rolesErr

  const { id } = await params
  const empresaId = Number(id)
  if (!Number.isInteger(empresaId) || empresaId <= 0) return errorResponse('Empresa inválida', 400)
  if (user!.rol !== 'superadmin' && user!.empresa_id !== empresaId) {
    return errorResponse('Sin permisos para esta acción', 403)
  }

  const body = (await request.json()) as Record<string, unknown>
  const updatePayload: Record<string, unknown> = {}

  if ('tecnico_autotransferencia' in body) {
    if (typeof body.tecnico_autotransferencia !== 'boolean') {
      return errorResponse('tecnico_autotransferencia debe ser true o false', 400)
    }
    updatePayload[COLUMNA_AUTOTRANSFERENCIA] = body.tecnico_autotransferencia
  }

  if ('horas_edicion_post_cierre' in body) {
    const horas = Number(body.horas_edicion_post_cierre)
    if (!Number.isFinite(horas) || horas < 0 || horas > 720) {
      return errorResponse('horas_edicion_post_cierre debe ser un número entre 0 y 720 horas', 400)
    }
    updatePayload[COLUMNA_HORAS_EDICION_POST_CIERRE] = Math.round(horas)
  }

  if ('sla_config' in body) {
    const raw = body.sla_config as Record<string, unknown> | null
    if (!raw || typeof raw !== 'object') {
      return errorResponse('sla_config debe ser un objeto con prioridades critica, alta, media y baja', 400)
    }
    const keys = ['critica', 'alta', 'media', 'baja'] as const
    const cleanSla: Record<string, number> = {}
    for (const k of keys) {
      const val = Number(raw[k])
      if (!Number.isFinite(val) || val < 1 || val > 720) {
        return errorResponse(`El SLA para prioridad "${k}" debe estar entre 1 y 720 horas`, 400)
      }
      cleanSla[k] = Math.round(val)
    }
    updatePayload[COLUMNA_SLA_CONFIG] = cleanSla
  }

  if (Object.keys(updatePayload).length === 0) {
    return errorResponse('No se especificaron cambios en la configuración', 400)
  }

  const supabase = createServiceClient()
  const { error } = await supabase
    .from('empresas')
    .update(updatePayload)
    .eq('id', empresaId)

  if (error) {
    if (esColumnaInexistente(error)) {
      return errorResponse(
        'Falta aplicar las migraciones de configuración en la base de datos',
        409
      )
    }
    return errorResponse(error.message)
  }

  const config = await leerEmpresaConfig(supabase, empresaId)
  return Response.json(config)
}

export const PATCH = PUT
