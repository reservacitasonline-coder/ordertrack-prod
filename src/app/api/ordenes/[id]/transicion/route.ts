import { createServiceClient, errorResponse } from '../../../_lib/supabase-server'
import { leerEmpresaConfig } from '../../../_lib/empresa-config'
import { esFuncionInexistente, validarRefsOT } from '../../../_lib/ordenes'
import { getCurrentUser, requireAuth } from '@/lib/server-auth'
import { notificarOtRechazada } from '@/lib/notifications'

// State machine — valid transitions per role (aligned with ot_estado enum and TRANSICIONES_PERMITIDAS)
const TRANSITIONS: Record<string, string[]> = {
  RECIBIDA: ['EN_REVISION', 'APROBADA', 'PROGRAMADA', 'RECHAZADA', 'ANULADA'],
  EN_REVISION: ['APROBADA', 'PROGRAMADA', 'RECHAZADA', 'ANULADA'],
  APROBADA: ['PROGRAMADA', 'EN_EJECUCION', 'PAUSADA', 'RECHAZADA', 'ANULADA'],
  RECHAZADA: ['EN_REVISION', 'RECIBIDA', 'PROGRAMADA'],
  PROGRAMADA: ['EN_EJECUCION', 'PAUSADA', 'RECHAZADA', 'ANULADA'],
  EN_EJECUCION: ['PAUSADA', 'COMPLETADA', 'ESPERANDO_REPUESTO', 'PRECIERRE', 'EN_REVISION', 'RECHAZADA', 'ANULADA'],
  PAUSADA: ['EN_EJECUCION', 'PROGRAMADA', 'RECHAZADA', 'ANULADA'],
  ESPERANDO_REPUESTO: ['EN_EJECUCION', 'PROGRAMADA', 'ANULADA'],
  PRECIERRE: ['EN_EJECUCION', 'COMPLETADA', 'ANULADA'],
  COMPLETADA: ['CERRADA', 'EN_EJECUCION'],
  CERRADA: ['EN_EJECUCION'],
  ANULADA: ['EN_REVISION', 'RECIBIDA', 'PROGRAMADA'],
}

// Technicians cannot bypass /api/tecnico/ordenes/[id]/cerrar to reach COMPLETADA
const TECNICO_ALLOWED: Record<string, string[]> = {
  RECIBIDA: ['RECHAZADA'],
  EN_REVISION: ['RECHAZADA'],
  APROBADA: ['EN_EJECUCION', 'RECHAZADA'],
  PROGRAMADA: ['EN_EJECUCION', 'PAUSADA', 'RECHAZADA'],
  EN_EJECUCION: ['ESPERANDO_REPUESTO', 'PRECIERRE', 'PAUSADA', 'RECHAZADA'],
  PAUSADA: ['EN_EJECUCION', 'RECHAZADA'],
  ESPERANDO_REPUESTO: ['EN_EJECUCION'],
  PRECIERRE: ['EN_EJECUCION'],
  COMPLETADA: ['EN_EJECUCION'],
  CERRADA: ['EN_EJECUCION'],
}

const ESTADOS_CON_MOTIVO = new Set(['ANULADA', 'RECHAZADA', 'PAUSADA'])

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const supabase = createServiceClient()
  const { estado_nuevo, comentario, fecha_programada, plantilla_ids } = await request.json()

  let query = supabase.from('ordenes_trabajo').select('*').eq('id', id)
  if (user!.rol !== 'superadmin') query = query.eq('empresa_id', user!.empresa_id)
  const { data: ot, error: fetchErr } = await query.single()
  if (fetchErr || !ot) return errorResponse('Orden no encontrada', 404)

  if (user!.rol === 'tecnico' && ot.tecnico_asignado_id !== user!.id) {
    return errorResponse('Sin permisos para esta orden', 403)
  }

  const allowedForState = TRANSITIONS[ot.estado] ?? []
  if (!allowedForState.includes(estado_nuevo)) {
    return errorResponse(`Transición inválida: ${ot.estado} → ${estado_nuevo}`, 422)
  }

  const comentarioLimpio = String(comentario ?? '').trim()
  if (ESTADOS_CON_MOTIVO.has(estado_nuevo) && !comentarioLimpio) {
    return errorResponse(
      'Indique el motivo en el comentario para pausar, rechazar o anular la orden',
      400
    )
  }

  let fechaProgramadaIso: string | null = null
  if (estado_nuevo === 'PROGRAMADA' && fecha_programada !== undefined && fecha_programada !== null && String(fecha_programada).trim() !== '') {
    const parsed = new Date(String(fecha_programada))
    if (Number.isNaN(parsed.getTime())) {
      return errorResponse('La fecha programada no es válida', 400)
    }
    fechaProgramadaIso = parsed.toISOString()
  }

  const plantillaIdsArr =
    estado_nuevo === 'PROGRAMADA' && Array.isArray(plantilla_ids)
      ? Array.from(new Set(plantilla_ids.map(Number).filter((n) => Number.isFinite(n) && n > 0)))
      : undefined

  if (plantillaIdsArr !== undefined && plantillaIdsArr.length > 0) {
    const refErr = await validarRefsOT(supabase, Number(ot.empresa_id), {
      plantilla_ids: plantillaIdsArr,
    })
    if (refErr) return errorResponse(refErr, 400)
  }

  if (user!.rol === 'tecnico') {
    const allowedForTech = TECNICO_ALLOWED[ot.estado] ?? []
    if (!allowedForTech.includes(estado_nuevo)) {
      return errorResponse(
        estado_nuevo === 'COMPLETADA'
          ? 'Para finalizar la orden debe completar el flujo de cierre con firma del cliente'
          : 'El técnico no puede ejecutar esta transición',
        403
      )
    }

    // Si la orden está cerrada/completada y el técnico solicita reabrirla a EN_EJECUCION:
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

  const eventoComentario = comentarioLimpio || `Transición de estado: ${ot.estado} → ${estado_nuevo}`

  // Intento atómico vía RPC PostgreSQL
  const { error: rpcError } = await supabase.rpc('transicionar_ot', {
    p_ot_id: Number(id),
    p_estado_nuevo: estado_nuevo,
    p_usuario_id: user!.id,
    p_comentario: eventoComentario,
    p_origen: 'manual',
  })

  if (rpcError && !esFuncionInexistente(rpcError)) {
    return errorResponse(rpcError.message, 400)
  }

  if (rpcError && esFuncionInexistente(rpcError)) {
    // Fallback compatible si la migración RPC aún no fue aplicada
    const updateData: Record<string, unknown> = { estado: estado_nuevo }
    if (['COMPLETADA', 'CERRADA'].includes(estado_nuevo) && !ot.fecha_cierre) {
      updateData.fecha_cierre = new Date().toISOString()
    } else if (estado_nuevo === 'EN_EJECUCION' && ['COMPLETADA', 'CERRADA'].includes(ot.estado)) {
      updateData.fecha_cierre = null
    }

    const { error: updErr } = await supabase
      .from('ordenes_trabajo')
      .update(updateData)
      .eq('id', id)

    if (updErr) return errorResponse(updErr.message)

    await supabase.from('ot_eventos').insert({
      ot_id: parseInt(id, 10),
      estado_anterior: ot.estado,
      estado_nuevo,
      usuario_id: user!.id,
      comentario: eventoComentario,
      origen: 'manual',
    })
  }

  if (estado_nuevo === 'PROGRAMADA' && (fechaProgramadaIso || plantillaIdsArr !== undefined)) {
    const extraUpdate: Record<string, unknown> = {}
    if (fechaProgramadaIso) extraUpdate.fecha_programada = fechaProgramadaIso
    if (plantillaIdsArr !== undefined) {
      extraUpdate.plantilla_id = plantillaIdsArr.length > 0 ? plantillaIdsArr[0] : null
    }

    let extraQuery = supabase.from('ordenes_trabajo').update(extraUpdate).eq('id', id)
    if (user!.rol !== 'superadmin') extraQuery = extraQuery.eq('empresa_id', user!.empresa_id)
    const { error: extraErr } = await extraQuery
    if (extraErr) return errorResponse(extraErr.message)

    if (plantillaIdsArr !== undefined) {
      await supabase.from('ot_plantillas_association').delete().eq('ot_id', id)
      if (plantillaIdsArr.length > 0) {
        await supabase.from('ot_plantillas_association').insert(
          plantillaIdsArr.map((pid) => ({ ot_id: Number(id), plantilla_id: pid }))
        )
      }
    }
  }

  const { data, error } = await supabase
    .from('ordenes_trabajo')
    .select('*, cliente:clientes(id,nombre), canal:canal_ingreso(id,nombre), tecnico_asignado:usuarios!tecnico_asignado_id(id,nombre)')
    .eq('id', id)
    .single()

  if (error) return errorResponse(error.message)

  if (estado_nuevo === 'RECHAZADA' && user!.rol === 'tecnico') {
    void notificarOtRechazada(supabase, {
      empresaId: Number(ot.empresa_id),
      otId: Number(id),
      codigo: String(data.codigo || `OT-${id}`),
      titulo: String(data.titulo || ''),
      tecnicoNombre: user!.nombre || 'Técnico',
      motivo: comentarioLimpio,
    })
  }

  return Response.json(data)
}
