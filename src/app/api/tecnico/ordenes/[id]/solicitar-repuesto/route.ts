import { createServiceClient, errorResponse } from '../../../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['tecnico'])
  if (roleErr) return roleErr
  if (!user!.empresa_id) return errorResponse('Usuario sin empresa asignada', 403)

  const supabase = createServiceClient()
  const { material_id, nombre_otro, cantidad } = await request.json()

  const { data: ot } = await supabase
    .from('ordenes_trabajo')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', user!.empresa_id)
    .maybeSingle()
  if (!ot) return errorResponse('Orden no encontrada', 404)
  if (ot.tecnico_asignado_id !== user!.id) return errorResponse('No tiene asignada esta orden', 403)
  if (!['EN_EJECUCION', 'ESPERANDO_REPUESTO'].includes(ot.estado)) {
    return errorResponse('La orden debe estar EN_EJECUCION o ESPERANDO_REPUESTO', 400)
  }

  const cantidadNum = Number(cantidad)
  if (!Number.isFinite(cantidadNum) || cantidadNum <= 0) {
    return errorResponse('La cantidad debe ser mayor a 0', 400)
  }
  const nombreOtroLimpio = typeof nombre_otro === 'string' ? nombre_otro.trim() : ''
  if (!material_id && !nombreOtroLimpio) {
    return errorResponse('Indique el material o el nombre del repuesto', 400)
  }

  if (material_id) {
    const { data: mat } = await supabase
      .from('repuestos_materiales')
      .select('id')
      .eq('id', material_id)
      .eq('empresa_id', ot.empresa_id)
      .maybeSingle()
    if (!mat) return errorResponse('Material no encontrado en su empresa', 400)
  }

  // Insertar primero el pendiente para evitar dejar la OT en ESPERANDO_REPUESTO sin registros
  const { data: pendiente, error } = await supabase
    .from('ot_repuestos_pendientes')
    .insert({
      ot_id: parseInt(id, 10),
      material_id: material_id ?? null,
      nombre_otro: nombreOtroLimpio || null,
      cantidad: cantidadNum,
      estado: 'SOLICITADO',
    })
    .select()
    .single()

  if (error) return errorResponse(error.message)

  if (ot.estado !== 'ESPERANDO_REPUESTO') {
    await supabase.from('ordenes_trabajo').update({ estado: 'ESPERANDO_REPUESTO' }).eq('id', id)
  }

  await supabase.from('ot_eventos').insert({
    ot_id: parseInt(id, 10),
    estado_anterior: ot.estado,
    estado_nuevo: 'ESPERANDO_REPUESTO',
    usuario_id: user!.id,
    comentario: `Repuesto solicitado: ${nombreOtroLimpio || `Material ID ${material_id}`} (Cant: ${cantidadNum})`,
    origen: 'manual',
  })

  return Response.json(pendiente, { status: 201 })
}
