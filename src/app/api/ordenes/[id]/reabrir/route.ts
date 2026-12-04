import { createServiceClient, errorResponse, verifyOtAccess } from '../../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { esConflictoDeCodigo } from '../../../_lib/ordenes'

interface OtOriginal {
  id: number
  empresa_id: number
  codigo_interno: string
  codigo_externo: string | null
  cliente_id: number
  canal_id: number
  titulo: string
  descripcion: string | null
  estado: string
  tecnico_asignado_id: number | null
  plantilla_id: number | null
  equipo_principal_id: number | null
}

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const supabase = createServiceClient()
  const { ot: original, error: accessErr } = await verifyOtAccess<OtOriginal>(supabase, id, user!, { columns: '*' })
  if (accessErr || !original) return accessErr!

  if (!['COMPLETADA', 'CERRADA'].includes(original.estado)) {
    return errorResponse('Solo se pueden reabrir órdenes COMPLETADA o CERRADA', 400)
  }

  // Sufijo correlativo por orden original (-R1, -R2, ...) con reintento ante colisión.
  const { count } = await supabase
    .from('ordenes_trabajo')
    .select('id', { count: 'exact', head: true })
    .eq('ot_original_id', original.id)

  let data: { id: number; codigo_interno?: string } | null = null
  let error: { message: string; code?: string } | null = null

  for (let attempt = 0; attempt < 5; attempt++) {
    const new_code = `${original.codigo_interno}-R${(count ?? 0) + 1 + attempt}`
    const res = await supabase
      .from('ordenes_trabajo')
      .insert({
        empresa_id: original.empresa_id,
        codigo_interno: new_code,
        codigo_externo: original.codigo_externo,
        cliente_id: original.cliente_id,
        canal_id: original.canal_id,
        titulo: `[GARANTÍA] ${original.titulo}`,
        descripcion: `Reapertura por garantía de OT ${original.codigo_interno}. ${original.descripcion ?? ''}`.trim(),
        prioridad: 'alta',
        estado: 'RECIBIDA',
        tecnico_asignado_id: original.tecnico_asignado_id,
        plantilla_id: original.plantilla_id,
        equipo_principal_id: original.equipo_principal_id,
        es_reapertura: true,
        ot_original_id: original.id,
      })
      .select('*, cliente:clientes(id,nombre), canal:canal_ingreso(id,nombre), tecnico_asignado:usuarios!tecnico_asignado_id(id,nombre)')
      .single()

    if (!res.error && res.data) {
      data = res.data as unknown as { id: number; codigo_interno?: string }
      error = null
      break
    }
    error = res.error
    if (!esConflictoDeCodigo(res.error)) break
  }

  if (error || !data) return errorResponse(error?.message || 'Error al reabrir la orden')

  // Copiar plantillas técnicas y de seguridad vinculadas
  const [assocRes, segRes] = await Promise.all([
    supabase.from('ot_plantillas_association').select('plantilla_id').eq('ot_id', original.id),
    supabase.from('ot_seguridad_plantillas').select('plantilla_id').eq('ot_id', original.id),
  ])

  const plantillaIds = (assocRes.data ?? []).map((r: { plantilla_id: number }) => r.plantilla_id)
  if (plantillaIds.length > 0) {
    await supabase.from('ot_plantillas_association').insert(
      Array.from(new Set(plantillaIds)).map((pid) => ({ ot_id: data!.id, plantilla_id: pid }))
    )
  }

  const segIds = (segRes.data ?? []).map((r: { plantilla_id: number }) => r.plantilla_id)
  if (segIds.length > 0) {
    await supabase
      .from('ot_seguridad_plantillas')
      .insert(Array.from(new Set(segIds)).map((psid) => ({ ot_id: data!.id, plantilla_id: psid })))
      .then(() => {}, () => {})
  }

  // Registrar evento en la nueva OT y trazabilidad en la OT original
  await supabase.from('ot_eventos').insert([
    {
      ot_id: data.id,
      estado_anterior: null,
      estado_nuevo: 'RECIBIDA',
      usuario_id: user!.id,
      comentario: `Reapertura por garantía vinculada a OT ${original.codigo_interno}`,
      origen: 'manual',
    },
    {
      ot_id: original.id,
      estado_anterior: original.estado,
      estado_nuevo: original.estado,
      usuario_id: user!.id,
      comentario: `Se generó orden de garantía ${data.codigo_interno || `#${data.id}`}`,
      origen: 'manual',
    },
  ])

  return Response.json(data, { status: 201 })
}
