import { createServiceClient, errorResponse } from '../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'

const EQUIPO_SELECT = '*, tipo:equipo_tipos(id,nombre,categoria:equipo_categorias(id,nombre)), cliente:clientes(id,nombre)'
const ESTADOS_VALIDOS = new Set(['OPERATIVO', 'INOPERATIVO', 'EN_MANTENIMIENTO', 'DE_BAJA'])

function normalizeEstadoOperativo(raw: unknown): string {
  const val = String(raw ?? 'OPERATIVO').trim().toUpperCase()
  if (val === 'FUERA_DE_SERVICIO') return 'INOPERATIVO'
  return ESTADOS_VALIDOS.has(val) ? val : 'OPERATIVO'
}

function mapEquipoRow(row: Record<string, unknown>) {
  const attrs = (row.atributos as Record<string, unknown> | null) ?? {}
  return {
    ...row,
    numero_serie: (attrs.numero_serie as string | null) ?? (row.codigo_inventario as string | null) ?? null,
    modelo: (attrs.modelo as string | null) ?? null,
    marca: (attrs.marca as string | null) ?? null,
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const supabase = createServiceClient()
  let query = supabase.from('equipos').select(EQUIPO_SELECT).eq('id', id)
  if (user!.rol !== 'superadmin') {
    query = query.eq('empresa_id', user!.empresa_id)
  }
  const { data, error } = await query.single()
  if (error || !data) return errorResponse('Equipo no encontrado', 404)
  return Response.json(mapEquipoRow(data as Record<string, unknown>))
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const supabase = createServiceClient()
  let existingQuery = supabase.from('equipos').select('id, empresa_id').eq('id', id)
  if (user!.rol !== 'superadmin') existingQuery = existingQuery.eq('empresa_id', user!.empresa_id)
  const { data: existing } = await existingQuery.maybeSingle()
  if (!existing) return errorResponse('Equipo no encontrado', 404)

  const body = await request.json()
  const empresaId = existing.empresa_id

  if (body.cliente_id !== undefined) {
    const { data: cli } = await supabase
      .from('clientes')
      .select('id')
      .eq('id', Number(body.cliente_id))
      .eq('empresa_id', empresaId)
      .maybeSingle()
    if (!cli) return errorResponse('El cliente no pertenece a su empresa', 400)
  }

  if (body.tipo_id !== undefined) {
    const { data: tipo } = await supabase
      .from('equipo_tipos')
      .select('id')
      .eq('id', Number(body.tipo_id))
      .eq('empresa_id', empresaId)
      .maybeSingle()
    if (!tipo) return errorResponse('El tipo de equipo no pertenece a su empresa', 400)
  }

  const numeroSerie = body.numero_serie !== undefined ? (body.numero_serie ? String(body.numero_serie).trim() : null) : undefined
  const updateData: Record<string, unknown> = {}
  if (body.nombre !== undefined) updateData.nombre = String(body.nombre).trim()
  if (body.cliente_id !== undefined) updateData.cliente_id = Number(body.cliente_id)
  if (body.tipo_id !== undefined) updateData.tipo_id = Number(body.tipo_id)
  if (body.codigo_inventario !== undefined || numeroSerie !== undefined) {
    updateData.codigo_inventario = (body.codigo_inventario ? String(body.codigo_inventario).trim() : numeroSerie) || null
  }
  if (body.area !== undefined) updateData.area = body.area
  if (body.ubicacion_detalle !== undefined) updateData.ubicacion_detalle = body.ubicacion_detalle
  if (body.estado_operativo !== undefined) updateData.estado_operativo = normalizeEstadoOperativo(body.estado_operativo)
  if (body.activo !== undefined) updateData.activo = body.activo
  if (body.numero_serie !== undefined || body.modelo !== undefined || body.marca !== undefined || body.atributos !== undefined) {
    updateData.atributos = {
      ...(body.atributos ?? {}),
      numero_serie: numeroSerie ?? null,
      modelo: body.modelo ? String(body.modelo).trim() : null,
      marca: body.marca ? String(body.marca).trim() : null,
    }
  }

  const { data, error } = await supabase
    .from('equipos')
    .update(updateData)
    .eq('id', id)
    .eq('empresa_id', empresaId)
    .select(EQUIPO_SELECT)
    .single()
  if (error || !data) return errorResponse(error?.message || 'Equipo no encontrado', 404)
  return Response.json(mapEquipoRow(data as Record<string, unknown>))
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const supabase = createServiceClient()
  let query = supabase.from('equipos').update({ activo: false }).eq('id', id)
  if (user!.rol !== 'superadmin') {
    query = query.eq('empresa_id', user!.empresa_id)
  }
  const { error } = await query
  if (error) return errorResponse(error.message)
  return new Response(null, { status: 204 })
}
