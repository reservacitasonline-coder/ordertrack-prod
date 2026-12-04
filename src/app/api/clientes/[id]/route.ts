import { createServiceClient, errorResponse } from '../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'

const BUCKET_CONTRATOS = 'contratos'
const CLIENTE_CAMPOS_EDITAR = ['nombre', 'ruc', 'email', 'telefono', 'activo'] as const

async function getContratoData(
  supabase: ReturnType<typeof createServiceClient>,
  id: string,
  dbContrato?: unknown
) {
  if (dbContrato && typeof dbContrato === 'object') {
    return dbContrato
  }
  try {
    const { data: fileData, error: fileErr } = await supabase.storage
      .from(BUCKET_CONTRATOS)
      .download(`${id}/metadata.json`)

    if (!fileErr && fileData) {
      const text = await fileData.text()
      return JSON.parse(text)
    }
  } catch (err) {
    console.warn(`No se pudo leer contrato para cliente ${id}:`, err)
  }
  return null
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (rolesErr) return rolesErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const { id } = await params
  const supabase = createServiceClient()

  let query = supabase.from('clientes').select('*').eq('id', id)
  if (user!.rol !== 'superadmin') {
    query = query.eq('empresa_id', user!.empresa_id)
  }
  const { data: cliente, error } = await query.single()
  if (error || !cliente) return errorResponse('Cliente no encontrado', 404)

  const [contrato, ordenesRes, equiposRes] = await Promise.all([
    getContratoData(supabase, id, (cliente as Record<string, unknown>).contrato),
    supabase
      .from('ordenes_trabajo')
      .select('id, codigo_interno, titulo, estado, prioridad, created_at, fecha_programada')
      .eq('cliente_id', id)
      .order('id', { ascending: false }),
    supabase
      .from('equipos')
      .select('id, nombre, codigo_inventario, tipo:equipo_tipos(id,nombre,categoria:equipo_categorias(id,nombre))')
      .eq('cliente_id', id)
      .eq('activo', true)
      .order('nombre'),
  ])

  const allOrdenes = ordenesRes.data ?? []
  const total_ordenes = allOrdenes.length
  const ordenes_activas = allOrdenes.filter(
    (o) => !['COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA'].includes(o.estado)
  ).length
  const ordenes_completadas = allOrdenes.filter((o) =>
    ['COMPLETADA', 'CERRADA'].includes(o.estado)
  ).length
  const total_equipos = equiposRes.data?.length ?? 0

  return Response.json({
    ...cliente,
    contrato,
    stats: {
      total_ordenes,
      ordenes_activas,
      ordenes_completadas,
      total_equipos,
    },
    ultimas_ordenes: allOrdenes.slice(0, 8),
    equipos: equiposRes.data ?? [],
  })
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['superadmin', 'admin'])
  if (rolesErr) return rolesErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const { id } = await params
  const supabase = createServiceClient()
  const body = (await request.json()) as Record<string, unknown>

  const clienteFields: Record<string, unknown> = {}
  for (const key of CLIENTE_CAMPOS_EDITAR) {
    if (body[key] !== undefined) clienteFields[key] = body[key]
  }

  let updatedCliente: Record<string, unknown> | null = null
  if (Object.keys(clienteFields).length > 0) {
    let query = supabase.from('clientes').update(clienteFields).eq('id', id)
    if (user!.rol !== 'superadmin') {
      query = query.eq('empresa_id', user!.empresa_id)
    }
    const { data, error } = await query.select().single()
    if (error || !data) return errorResponse(error?.message || 'Error al actualizar cliente', 400)
    updatedCliente = data as Record<string, unknown>
  } else {
    let query = supabase.from('clientes').select('*').eq('id', id)
    if (user!.rol !== 'superadmin') {
      query = query.eq('empresa_id', user!.empresa_id)
    }
    const { data } = await query.single()
    if (!data) return errorResponse('Cliente no encontrado', 404)
    updatedCliente = data as Record<string, unknown>
  }

  let savedContrato: unknown = null
  if (body.contrato !== undefined) {
    const buffer = Buffer.from(JSON.stringify(body.contrato))
    const { error: uploadErr } = await supabase.storage
      .from(BUCKET_CONTRATOS)
      .upload(`${id}/metadata.json`, buffer, {
        contentType: 'application/json',
        upsert: true,
      })

    if (!uploadErr) {
      savedContrato = body.contrato
    } else {
      console.error('Error al guardar metadatos de contrato en Storage:', uploadErr)
    }

    // Espejo opcional en columna DB `clientes.contrato` si la migración ya está aplicada
    await supabase
      .from('clientes')
      .update({ contrato: body.contrato })
      .eq('id', id)
      .then(() => {
        if (!savedContrato) savedContrato = body.contrato
      }, () => {})
  } else {
    savedContrato = await getContratoData(supabase, id, updatedCliente.contrato)
  }

  return Response.json({
    ...updatedCliente,
    contrato: savedContrato,
  })
}

export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  return PUT(request, ctx)
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['superadmin', 'admin'])
  if (rolesErr) return rolesErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const { id } = await params
  const supabase = createServiceClient()
  let query = supabase.from('clientes').delete().eq('id', id)
  if (user!.rol !== 'superadmin') {
    query = query.eq('empresa_id', user!.empresa_id)
  }
  const { error } = await query
  if (error) return errorResponse(error.message)

  await supabase.storage.from(BUCKET_CONTRATOS).remove([`${id}/metadata.json`]).catch(() => {})
  return new Response(null, { status: 204 })
}
