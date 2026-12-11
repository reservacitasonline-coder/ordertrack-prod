import { createServiceClient, errorResponse } from '../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'

export async function GET() {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr

  const supabase = createServiceClient()
  const empresaId = user!.rol !== 'superadmin' ? user!.empresa_id : null

  let query = supabase
    .from('plantillas_seguridad')
    .select('*, items:seguridad_items(*)')
    .order('id', { ascending: true })

  if (empresaId) {
    query = query.eq('empresa_id', empresaId)
  }

  const { data, error } = await query
  if (error) return errorResponse(error.message)

  const normalized = (data ?? []).map((p) => ({
    ...p,
    items: Array.isArray(p.items)
      ? [...p.items].sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))
      : [],
  }))
  return Response.json(normalized)
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const supabase = createServiceClient()
  const body = await request.json()
  const empresa_id = user!.rol !== 'superadmin' ? user!.empresa_id : (body.empresa_id ?? user!.empresa_id)
  if (!empresa_id) return errorResponse('empresa_id es requerido', 400)

  const { titulo, descripcion, categoria = 'ELECTRICO', es_default = false, items = [] } = body

  if (!titulo || !titulo.trim()) {
    return errorResponse('titulo es requerido', 400)
  }

  // 1. Insertar plantilla_seguridad
  const { data: plantilla, error: plErr } = await supabase
    .from('plantillas_seguridad')
    .insert({
      empresa_id,
      titulo: titulo.trim(),
      descripcion: descripcion?.trim() || null,
      categoria,
      es_default: Boolean(es_default),
    })
    .select()
    .single()

  if (plErr) {
    return errorResponse(`Error al crear plantilla de seguridad: ${plErr.message}`)
  }

  // 2. Insertar items vinculados
  if (Array.isArray(items) && items.length > 0) {
    const itemsToInsert = items.map((it: { pregunta: string; requerido?: boolean; es_critico?: boolean; orden?: number }, idx: number) => ({
      empresa_id,
      plantilla_id: plantilla.id,
      pregunta: it.pregunta.trim(),
      requerido: it.requerido ?? true,
      es_critico: it.es_critico ?? false,
      orden: it.orden ?? idx + 1,
    }))

    const { error: itErr } = await supabase.from('seguridad_items').insert(itemsToInsert)
    if (itErr) {
      console.error('Error insertando items de seguridad:', itErr)
    }
  }

  // 3. Devolver plantilla completa
  const { data: result } = await supabase
    .from('plantillas_seguridad')
    .select('*, items:seguridad_items(*)')
    .eq('id', plantilla.id)
    .single()

  return Response.json(result || plantilla, { status: 201 })
}
