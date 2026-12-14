import { createServiceClient, errorResponse } from '../../../../_lib/supabase-server'
import { esFuncionInexistente } from '../../../../_lib/ordenes'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { notificarOtCompletada } from '@/lib/notifications'

const FIRMA_MIN_BYTES = 150
const FIRMA_MAX_BYTES = 1024 * 1024

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['tecnico'])
  if (roleErr) return roleErr
  if (!user!.empresa_id) return errorResponse('Usuario sin empresa asignada', 403)

  const supabase = createServiceClient()
  const body = await request.json()
  const { firma_base64, firma_nombre_cliente, firma_documento_cliente, firma_foto_evidencia, comentario } = body

  const { data: ot } = await supabase
    .from('ordenes_trabajo')
    .select('*')
    .eq('id', id)
    .eq('empresa_id', user!.empresa_id)
    .maybeSingle()
  if (!ot) return errorResponse('Orden no encontrada', 404)
  if (ot.tecnico_asignado_id !== user!.id) return errorResponse('No tiene asignada esta orden', 403)

  if (!['EN_EJECUCION', 'PRECIERRE', 'PAUSADA'].includes(ot.estado)) {
    return errorResponse('La orden debe estar EN_EJECUCION o PRECIERRE para cerrarse', 400)
  }

  // Validate no pending parts
  const { data: pendientes } = await supabase
    .from('ot_repuestos_pendientes')
    .select('id')
    .eq('ot_id', id)
    .in('estado', ['SOLICITADO', 'EN_CAMINO'])
  if (pendientes?.length) return errorResponse('Existen repuestos pendientes sin entregar', 400)

  // Validate security checklist (validates linked safety templates if present, otherwise company general)
  let segItemsToValidate: { id: number; pregunta: string; requerido: boolean; es_critico?: boolean }[] = []
  try {
    const { data: linkedTemplates } = await supabase
      .from('ot_seguridad_plantillas')
      .select('plantilla_id')
      .eq('ot_id', id)

    if (linkedTemplates && linkedTemplates.length > 0) {
      const pids = linkedTemplates.map((r: { plantilla_id: number }) => r.plantilla_id)
      const { data: items } = await supabase
        .from('seguridad_items')
        .select('id,pregunta,requerido,es_critico')
        .in('plantilla_id', pids)
      if (items && items.length > 0) {
        segItemsToValidate = items
      }
    }
  } catch {
    // Fallback if table does not exist
  }

  if (segItemsToValidate.length === 0) {
    const { data: segItems } = await supabase
      .from('seguridad_items')
      .select('id,pregunta,requerido,es_critico')
      .eq('empresa_id', ot.empresa_id)
    segItemsToValidate = segItems ?? []
  }

  if (segItemsToValidate.length) {
    const { data: segResp } = await supabase
      .from('ot_seguridad_respuestas')
      .select('seguridad_item_id,cumple,motivo_no_cumplimiento')
      .eq('ot_id', id)
    const respMap = new Map<number, { cumple: boolean | null; motivo_no_cumplimiento: string | null }>()
    for (const r of (segResp ?? []) as {
      seguridad_item_id: number
      cumple: boolean | null
      motivo_no_cumplimiento: string | null
    }[]) {
      respMap.set(r.seguridad_item_id, {
        cumple: r.cumple,
        motivo_no_cumplimiento: r.motivo_no_cumplimiento,
      })
    }

    for (const item of segItemsToValidate) {
      const resp = respMap.get(item.id)
      if (item.requerido && !resp) {
        return errorResponse(`Falta checklist de seguridad obligatorio: "${item.pregunta}"`, 400)
      }
      if (resp && resp.cumple === false && !String(resp.motivo_no_cumplimiento ?? '').trim()) {
        return errorResponse(
          `El ítem de seguridad "${item.pregunta}" requiere justificación al no cumplirse`,
          400
        )
      }
    }
  }

  // Validate checklist if template(s) linked
  const { data: assocPlans } = await supabase
    .from('ot_plantillas_association')
    .select('plantilla_id')
    .eq('ot_id', id)
  const plantillaIds = Array.from(
    new Set([
      ...(ot.plantilla_id ? [ot.plantilla_id] : []),
      ...(assocPlans ?? []).map((a: { plantilla_id: number }) => a.plantilla_id),
    ])
  )
  if (plantillaIds.length > 0) {
    const { data: items } = await supabase
      .from('plantilla_items')
      .select('*')
      .in('plantilla_id', plantillaIds)
      .eq('requerido', true)
    if (items?.length) {
      const { data: resps } = await supabase
        .from('ot_checklist_respuestas')
        .select('plantilla_item_id')
        .eq('ot_id', id)
      const respondedIds = new Set((resps ?? []).map((r: { plantilla_item_id: number }) => r.plantilla_item_id))
      for (const item of items) {
        if (!respondedIds.has(item.id)) {
          return errorResponse(`Falta ítem obligatorio del checklist: "${item.pregunta}"`, 400)
        }
      }
    }
  }

  // Firma real obligatoria: sin firma del cliente la orden no cierra
  if (typeof firma_base64 !== 'string' || !firma_base64.trim()) {
    return errorResponse('Falta la firma del cliente', 400)
  }
  const nombreLimpio = String(firma_nombre_cliente ?? '').trim()
  const documentoLimpio = String(firma_documento_cliente ?? '').trim()
  if (!nombreLimpio || !documentoLimpio) {
    return errorResponse('Faltan el nombre y el documento de quien firma', 400)
  }

  const base64Data = firma_base64.includes(',') ? firma_base64.split(',')[1] : firma_base64
  const buffer = Buffer.from(base64Data, 'base64')
  const esPng =
    buffer.length > 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  if (!esPng || buffer.length < FIRMA_MIN_BYTES) {
    return errorResponse('La firma no es válida. Pida al cliente que firme de nuevo.', 400)
  }
  if (buffer.length > FIRMA_MAX_BYTES) return errorResponse('La firma excede el tamaño permitido', 400)

  const firma_ruta = `firmas/${id}/${crypto.randomUUID()}.png`
  const { error: firmaErr } = await supabase.storage
    .from('adjuntos')
    .upload(firma_ruta, buffer, { contentType: 'image/png' })
  if (firmaErr) return errorResponse(`No se pudo guardar la firma: ${firmaErr.message}`)

  const cleanupFirma = async () => {
    await supabase.storage.from('adjuntos').remove([firma_ruta]).catch(() => {})
  }

  // Intento atómico vía RPC PostgreSQL
  const { error: rpcError } = await supabase.rpc('cerrar_ot_tecnico', {
    p_ot_id: Number(id),
    p_usuario_id: user!.id,
    p_firma_cliente: firma_ruta,
    p_firma_nombre: nombreLimpio,
    p_firma_documento: documentoLimpio,
    p_firma_foto: firma_foto_evidencia || null,
  })

  if (rpcError && !esFuncionInexistente(rpcError)) {
    await cleanupFirma()
    return errorResponse(rpcError.message, 400)
  }

  if (rpcError && esFuncionInexistente(rpcError)) {
    // Fallback si la migración RPC aún no fue aplicada
    const { error: updErr } = await supabase
      .from('ordenes_trabajo')
      .update({
        estado: 'COMPLETADA',
        fecha_cierre: new Date().toISOString(),
        firma_cliente: firma_ruta,
        firma_nombre_cliente: nombreLimpio,
        firma_documento_cliente: documentoLimpio,
        firma_foto_evidencia: firma_foto_evidencia || null,
      })
      .eq('id', id)

    if (updErr) {
      await cleanupFirma()
      return errorResponse(updErr.message)
    }

    await supabase.from('ot_eventos').insert({
      ot_id: parseInt(id, 10),
      estado_anterior: ot.estado,
      estado_nuevo: 'COMPLETADA',
      usuario_id: user!.id,
      comentario: `Cierre completado. ${comentario || ''}`.trim(),
      origen: 'manual',
    })
  }

  const { data, error } = await supabase
    .from('ordenes_trabajo')
    .select('*, cliente:clientes(id,nombre), canal:canal_ingreso(id,nombre)')
    .eq('id', id)
    .single()

  if (error) return errorResponse(error.message)

  // Limpiar borrador de progreso del técnico del bucket privado
  await supabase.storage.from('borradores').remove([`${id}/progreso.json`]).catch(() => {})

  void notificarOtCompletada(supabase, {
    empresaId: Number(ot.empresa_id),
    otId: Number(id),
    codigo: String(data.codigo || `OT-${id}`),
    titulo: String(data.titulo || ''),
    tecnicoNombre: user!.nombre || 'Técnico',
    firmaNombreCliente: nombreLimpio,
  })

  return Response.json(data)
}
