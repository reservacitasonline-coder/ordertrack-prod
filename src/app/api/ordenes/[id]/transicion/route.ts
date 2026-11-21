import { createServiceClient, errorResponse } from '../../../_lib/supabase-server'
import { leerEmpresaConfig } from '../../../_lib/empresa-config'
import { getCurrentUser, requireAuth } from '@/lib/server-auth'

// State machine — valid transitions per role (aligned with ot_estado enum and TRANSICIONES_PERMITIDAS)
const TRANSITIONS: Record<string, string[]> = {
  RECIBIDA: ['EN_REVISION', 'APROBADA', 'PROGRAMADA', 'RECHAZADA', 'ANULADA'],
  EN_REVISION: ['APROBADA', 'PROGRAMADA', 'RECHAZADA', 'ANULADA'],
  APROBADA: ['PROGRAMADA', 'EN_EJECUCION', 'PAUSADA', 'ANULADA'],
  RECHAZADA: ['EN_REVISION'],
  PROGRAMADA: ['EN_EJECUCION', 'PAUSADA', 'ANULADA'],
  EN_EJECUCION: ['PAUSADA', 'COMPLETADA', 'ESPERANDO_REPUESTO', 'PRECIERRE', 'EN_REVISION', 'ANULADA'],
  PAUSADA: ['EN_EJECUCION', 'PROGRAMADA', 'ANULADA'],
  ESPERANDO_REPUESTO: ['EN_EJECUCION', 'PROGRAMADA', 'ANULADA'],
  PRECIERRE: ['EN_EJECUCION', 'COMPLETADA', 'ANULADA'],
  COMPLETADA: ['CERRADA', 'EN_EJECUCION'],
  CERRADA: ['EN_EJECUCION'],
  ANULADA: [],
}

const TECNICO_ALLOWED: Record<string, string[]> = {
  APROBADA: ['EN_EJECUCION'],
  PROGRAMADA: ['EN_EJECUCION', 'PAUSADA'],
  EN_EJECUCION: ['COMPLETADA', 'ESPERANDO_REPUESTO', 'PRECIERRE', 'PAUSADA'],
  PAUSADA: ['EN_EJECUCION'],
  ESPERANDO_REPUESTO: ['EN_EJECUCION'],
  PRECIERRE: ['EN_EJECUCION', 'COMPLETADA'],
  COMPLETADA: ['EN_EJECUCION'],
  CERRADA: ['EN_EJECUCION'],
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr

  const supabase = createServiceClient()
  const { estado_nuevo, comentario } = await request.json()

  let query = supabase.from('ordenes_trabajo').select('*').eq('id', id)
  if (user!.rol !== 'superadmin') query = query.eq('empresa_id', user!.empresa_id)
  const { data: ot, error: fetchErr } = await query.single()
  if (fetchErr) return errorResponse('Orden no encontrada', 404)

  if (user!.rol === 'tecnico' && ot.tecnico_asignado_id !== user!.id) {
    return errorResponse('Sin permisos para esta orden', 403)
  }

  const allowedForState = TRANSITIONS[ot.estado] ?? []
  if (!allowedForState.includes(estado_nuevo)) {
    return errorResponse(`Transición inválida: ${ot.estado} → ${estado_nuevo}`, 422)
  }

  // Anular o rechazar es definitivo: exige un motivo explícito
  if ((estado_nuevo === 'ANULADA' || estado_nuevo === 'RECHAZADA') && !String(comentario ?? '').trim()) {
    return errorResponse('Indique el motivo en el comentario para anular o rechazar la orden', 400)
  }

  if (user!.rol === 'tecnico') {
    const allowedForTech = TECNICO_ALLOWED[ot.estado] ?? []
    if (!allowedForTech.includes(estado_nuevo)) {
      return errorResponse(`El técnico no puede ejecutar esta transición`, 403)
    }

    // Si la orden está en estado cerrado/completado y el técnico solicita reabrirla a EN_EJECUCION:
    if (['COMPLETADA', 'CERRADA'].includes(ot.estado) && estado_nuevo === 'EN_EJECUCION') {
      const config = await leerEmpresaConfig(supabase, ot.empresa_id)
      const horasLimite = config?.horas_edicion_post_cierre ?? 24
      if (horasLimite <= 0) {
        return errorResponse('La empresa no permite la edición de órdenes después de su cierre', 403)
      }
      const fechaCierre = ot.fecha_cierre || ot.updated_at || ot.created_at
      const elapsedMs = Date.now() - new Date(fechaCierre).getTime()
      const elapsedHours = elapsedMs / (1000 * 60 * 60)
      if (elapsedHours > horasLimite) {
        return errorResponse(
          `El plazo límite para editar esta orden cerrada (${horasLimite} horas) ha expirado`,
          403
        )
      }
    }
  }

  const updateData: Record<string, unknown> = { estado: estado_nuevo }
  if (estado_nuevo === 'COMPLETADA') updateData.fecha_cierre = new Date().toISOString()

  const { data, error } = await supabase
    .from('ordenes_trabajo')
    .update(updateData)
    .eq('id', id)
    .select('*, cliente:clientes(id,nombre), canal:canal_ingreso(id,nombre), tecnico_asignado:usuarios!tecnico_asignado_id(id,nombre)')
    .single()

  if (error) return errorResponse(error.message)

  await supabase.from('ot_eventos').insert({
    ot_id: parseInt(id),
    estado_anterior: ot.estado,
    estado_nuevo,
    usuario_id: user!.id,
    comentario: comentario || `Transición de estado: ${ot.estado} → ${estado_nuevo}`,
    origen: 'manual',
  })

  return Response.json(data)
}
