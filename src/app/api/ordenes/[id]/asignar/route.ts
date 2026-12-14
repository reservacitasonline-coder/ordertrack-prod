import { createServiceClient, errorResponse, verifyOtAccess } from '../../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { notificarOtAsignada } from '@/lib/notifications'

const ESTADOS_NO_ASIGNABLES = new Set(['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA'])

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const supabase = createServiceClient()
  const { ot, error: accessErr } = await verifyOtAccess(supabase, id, user!)
  if (accessErr || !ot) return accessErr!

  if (ESTADOS_NO_ASIGNABLES.has(ot.estado)) {
    return errorResponse(`No se puede asignar técnico a una orden en estado ${ot.estado}`, 400)
  }

  const body = await request.json().catch(() => null)
  const tecnicoId = Number(body?.tecnico_asignado_id)
  if (!Number.isInteger(tecnicoId) || tecnicoId <= 0) {
    return errorResponse('tecnico_asignado_id inválido', 400)
  }

  const { data: tecnico, error: techErr } = await supabase
    .from('usuarios')
    .select('id,nombre,rol,empresa_id,activo')
    .eq('id', tecnicoId)
    .eq('activo', true)
    .maybeSingle()

  if (techErr || !tecnico) return errorResponse('Técnico no encontrado o inactivo', 404)
  if (tecnico.rol !== 'tecnico') return errorResponse('El usuario no es un técnico', 400)
  if (tecnico.empresa_id !== ot.empresa_id) {
    return errorResponse('El técnico no pertenece a la empresa de la orden', 400)
  }

  const { data, error } = await supabase
    .from('ordenes_trabajo')
    .update({ tecnico_asignado_id: tecnicoId })
    .eq('id', id)
    .select('*, cliente:clientes(id,nombre), canal:canal_ingreso(id,nombre), tecnico_asignado:usuarios!tecnico_asignado_id(id,nombre)')
    .single()

  if (error) return errorResponse(error.message)

  await supabase.from('ot_eventos').insert({
    ot_id: parseInt(id, 10),
    estado_anterior: ot.estado,
    estado_nuevo: ot.estado,
    usuario_id: user!.id,
    comentario: `Técnico asignado: ${tecnico.nombre}`,
    origen: 'manual',
  })

  void notificarOtAsignada(supabase, {
    empresaId: Number(ot.empresa_id),
    otId: Number(id),
    codigo: String(data.codigo || `OT-${id}`),
    titulo: String(data.titulo || ''),
    tecnicoId,
    fechaProgramada: data.fecha_programada ?? null,
    asignadoPorNombre: user!.nombre,
  })

  return Response.json(data)
}
