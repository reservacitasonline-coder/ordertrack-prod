import { createServiceClient, errorResponse } from '../../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { validarMagicBytes } from '../route'

const BUCKET = 'adjuntos'
const MAX_SIZE = 10 * 1024 * 1024

const ALLOWED_TYPES: Record<string, { ext: string; canonicalMime: string }> = {
  'application/pdf': { ext: 'pdf', canonicalMime: 'application/pdf' },
  'image/png': { ext: 'png', canonicalMime: 'image/png' },
  'image/jpeg': { ext: 'jpg', canonicalMime: 'image/jpeg' },
  'image/jpg': { ext: 'jpg', canonicalMime: 'image/jpeg' },
}

function clampMargin(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

async function getOwnedTemplate(id: string, user: { rol: string; empresa_id: number | null }) {
  const numId = Number(id)
  if (!Number.isInteger(numId) || numId <= 0) {
    return { plantilla: null, error: errorResponse('Plantilla inválida', 400) }
  }
  const supabase = createServiceClient()
  const { data, error } = await supabase
    .from('plantillas_informe')
    .select('*')
    .eq('id', numId)
    .single()

  if (error || !data) {
    return { plantilla: null, error: errorResponse('Plantilla de informe no encontrada', 404) }
  }
  if (user.rol !== 'superadmin' && data.empresa_id !== user.empresa_id) {
    return { plantilla: null, error: errorResponse('Sin permisos sobre esta plantilla', 403) }
  }
  return { plantilla: data, error: null }
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const { plantilla, error: ownErr } = await getOwnedTemplate(id, user!)
  if (ownErr || !plantilla) return ownErr!

  const supabase = createServiceClient()
  const { data: blob, error: dlErr } = await supabase.storage.from(BUCKET).download(plantilla.ruta)
  if (dlErr || !blob) {
    return errorResponse('No se pudo descargar el archivo de la plantilla', 404)
  }

  const buffer = await blob.arrayBuffer()
  const safeName = String(plantilla.nombre_archivo || 'plantilla').replace(/[^a-zA-Z0-9._-]/g, '_')

  return new Response(buffer, {
    status: 200,
    headers: {
      'Content-Type': plantilla.tipo_mime || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  })
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const { plantilla, error: ownErr } = await getOwnedTemplate(id, user!)
  if (ownErr || !plantilla) return ownErr!

  const supabase = createServiceClient()
  const contentType = request.headers.get('content-type') || ''

  let titulo = plantilla.titulo as string
  let descripcion = plantilla.descripcion as string | null
  let margenSuperior = plantilla.margen_superior as number
  let margenInferior = plantilla.margen_inferior as number
  let esDefault = Boolean(plantilla.es_default)
  let newFile: File | null = null

  if (contentType.includes('multipart/form-data')) {
    const fd = await request.formData()
    if (fd.has('titulo')) titulo = String(fd.get('titulo') ?? '').trim()
    if (fd.has('descripcion')) descripcion = String(fd.get('descripcion') ?? '').trim() || null
    if (fd.has('margen_superior')) margenSuperior = clampMargin(fd.get('margen_superior'), margenSuperior, 20, 350)
    if (fd.has('margen_inferior')) margenInferior = clampMargin(fd.get('margen_inferior'), margenInferior, 20, 250)
    if (fd.has('es_default')) esDefault = String(fd.get('es_default')) === 'true'
    const f = fd.get('file')
    if (f instanceof File && f.size > 0) newFile = f
  } else {
    const body = (await request.json()) as Record<string, unknown>
    if (typeof body.titulo === 'string') titulo = body.titulo.trim()
    if ('descripcion' in body) descripcion = typeof body.descripcion === 'string' ? body.descripcion.trim() || null : null
    if ('margen_superior' in body) margenSuperior = clampMargin(body.margen_superior, margenSuperior, 20, 350)
    if ('margen_inferior' in body) margenInferior = clampMargin(body.margen_inferior, margenInferior, 20, 250)
    if (typeof body.es_default === 'boolean') esDefault = body.es_default
  }

  if (!titulo || titulo.length > 255) {
    return errorResponse('El título es obligatorio (máx. 255 caracteres).', 400)
  }

  const updateData: Record<string, unknown> = {
    titulo,
    descripcion,
    margen_superior: margenSuperior,
    margen_inferior: margenInferior,
    es_default: esDefault,
    updated_at: new Date().toISOString(),
  }

  let oldStoragePathToRemove: string | null = null
  let uploadedNewPath: string | null = null

  if (newFile) {
    if (newFile.size > MAX_SIZE) {
      return errorResponse('El archivo debe pesar menos de 10 MB.', 400)
    }
    const typeInfo = ALLOWED_TYPES[newFile.type]
    if (!typeInfo) {
      return errorResponse('Formato no permitido. Usa únicamente PDF, PNG o JPG.', 400)
    }
    const arrayBuffer = await newFile.arrayBuffer()
    if (!validarMagicBytes(new Uint8Array(arrayBuffer), newFile.type)) {
      return errorResponse('El contenido del archivo no corresponde al formato declarado.', 400)
    }
    const uniqueName = `${crypto.randomUUID()}.${typeInfo.ext}`
    uploadedNewPath = `plantillas-informe/${plantilla.empresa_id}/${uniqueName}`
    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload(uploadedNewPath, arrayBuffer, { contentType: typeInfo.canonicalMime, upsert: false })
    if (upErr) {
      return errorResponse(`No se pudo subir el nuevo archivo: ${upErr.message}`)
    }
    updateData.ruta = uploadedNewPath
    updateData.tipo_mime = typeInfo.canonicalMime
    updateData.tamano_bytes = newFile.size
    updateData.nombre_archivo = newFile.name.replace(/[/\\]/g, '_').slice(0, 255) || `plantilla.${typeInfo.ext}`
    oldStoragePathToRemove = plantilla.ruta as string
  }

  if (esDefault) {
    await supabase
      .from('plantillas_informe')
      .update({ es_default: false })
      .eq('empresa_id', plantilla.empresa_id)
      .neq('id', plantilla.id)
  }

  const { data: updated, error: updErr } = await supabase
    .from('plantillas_informe')
    .update(updateData)
    .eq('id', plantilla.id)
    .select('*')
    .single()

  if (updErr) {
    if (uploadedNewPath) {
      await supabase.storage.from(BUCKET).remove([uploadedNewPath])
    }
    return errorResponse(updErr.message)
  }

  if (oldStoragePathToRemove) {
    await supabase.storage.from(BUCKET).remove([oldStoragePathToRemove])
  }

  return Response.json(updated)
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const { plantilla, error: ownErr } = await getOwnedTemplate(id, user!)
  if (ownErr || !plantilla) return ownErr!

  const supabase = createServiceClient()
  if (plantilla.ruta) {
    await supabase.storage.from(BUCKET).remove([plantilla.ruta])
  }

  const { error } = await supabase.from('plantillas_informe').delete().eq('id', plantilla.id)
  if (error) return errorResponse(error.message)

  return new Response(null, { status: 204 })
}
