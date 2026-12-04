import { createServiceClient, errorResponse } from '../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import type { ContratoCliente } from '@/types'

const BUCKET_CONTRATOS = 'contratos'

export async function GET() {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (rolesErr) return rolesErr

  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  const supabase = createServiceClient()
  let query = supabase.from('clientes').select('*').order('nombre')
  if (user!.rol !== 'superadmin') {
    query = query.eq('empresa_id', user!.empresa_id)
  }
  const { data, error } = await query
  if (error) return errorResponse(error.message)

  const clientes = (data ?? []) as Array<Record<string, unknown> & { id: number; contrato?: ContratoCliente | null }>

  // Adjuntar contrato desde Storage para clientes que no lo tienen aún en columna DB
  const enriched = await Promise.all(
    clientes.map(async (c) => {
      if (c.contrato && typeof c.contrato === 'object') return c
      try {
        const { data: fileData, error: fileErr } = await supabase.storage
          .from(BUCKET_CONTRATOS)
          .download(`${c.id}/metadata.json`)
        if (!fileErr && fileData) {
          const parsed = JSON.parse(await fileData.text()) as ContratoCliente
          return { ...c, contrato: parsed }
        }
      } catch {
        // Sin contrato cargado
      }
      return { ...c, contrato: null }
    })
  )

  return Response.json(enriched)
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (rolesErr) return rolesErr

  const supabase = createServiceClient()
  const body = (await request.json()) as Record<string, unknown>

  const empresa_id =
    user!.rol === 'superadmin'
      ? Number(body.empresa_id ?? user!.empresa_id)
      : user!.empresa_id

  if (!empresa_id) return errorResponse('Usuario sin empresa asignada', 403)

  const nombre = String(body.nombre ?? '').trim()
  const ruc = String(body.ruc ?? '').trim()
  if (!nombre || !ruc) return errorResponse('Nombre y RUC son obligatorios', 400)

  const insertPayload: Record<string, unknown> = {
    empresa_id,
    nombre,
    ruc,
    email: body.email ? String(body.email).trim() : null,
    telefono: body.telefono ? String(body.telefono).trim() : null,
    activo: typeof body.activo === 'boolean' ? body.activo : true,
  }

  const { data, error } = await supabase.from('clientes').insert(insertPayload).select().single()
  if (error) return errorResponse(error.message)
  return Response.json(data, { status: 201 })
}
