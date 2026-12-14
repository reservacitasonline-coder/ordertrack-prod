import { createServiceClient, errorResponse } from '../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { enforceRateLimit } from '@/lib/rate-limit'
import { validarPdfSeguro } from '@/lib/pdf-security'

const BUCKET = 'adjuntos'
const MAX_SIZE = 10 * 1024 * 1024 // 10 MB

const ALLOWED_TYPES: Record<string, { ext: string; canonicalMime: string }> = {
  'application/pdf': { ext: 'pdf', canonicalMime: 'application/pdf' },
  'image/png': { ext: 'png', canonicalMime: 'image/png' },
  'image/jpeg': { ext: 'jpg', canonicalMime: 'image/jpeg' },
  'image/jpg': { ext: 'jpg', canonicalMime: 'image/jpeg' },
}

export function validarMagicBytes(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 8) return false
  if (mime === 'application/pdf') {
    // %PDF-
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d
  }
  if (mime === 'image/png') {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    )
  }
  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    // FF D8 FF
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  return false
}

function clampMargin(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val)
  if (!Number.isFinite(n)) return fallback
  return Math.max(min, Math.min(max, Math.round(n)))
}

export async function GET() {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const supabase = createServiceClient()
  let query = supabase
    .from('plantillas_informe')
    .select('*')
    .order('es_default', { ascending: false })
    .order('id', { ascending: false })

  if (user!.rol !== 'superadmin' && user!.empresa_id) {
    query = query.eq('empresa_id', user!.empresa_id)
  }

  const { data, error } = await query
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') {
      return Response.json([])
    }
    return errorResponse(error.message)
  }

  return Response.json(data ?? [])
}

export async function POST(request: Request) {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const rateErr = enforceRateLimit(request, 'upload-plantilla-informe', user!.id, {
    limit: 10,
    windowMs: 60_000,
  })
  if (rateErr) return rateErr

  const empresaId = user!.empresa_id
  if (!empresaId) return errorResponse('Usuario sin empresa asignada', 400)

  const formData = await request.formData()
  const file = formData.get('file') as File | null
  const titulo = String(formData.get('titulo') ?? '').trim()
  const descripcion = String(formData.get('descripcion') ?? '').trim() || null
  const esDefault = String(formData.get('es_default') ?? '') === 'true'

  if (!titulo || titulo.length > 255) {
    return errorResponse('El título es obligatorio (máx. 255 caracteres).', 400)
  }
  if (!file) {
    return errorResponse('Debes adjuntar un archivo PDF, PNG o JPG como plantilla.', 400)
  }
  if (file.size <= 0 || file.size > MAX_SIZE) {
    return errorResponse('El archivo debe pesar menos de 10 MB.', 400)
  }

  const typeInfo = ALLOWED_TYPES[file.type]
  if (!typeInfo) {
    return errorResponse('Formato no permitido. Usa únicamente PDF, PNG o JPG.', 400)
  }

  const arrayBuffer = await file.arrayBuffer()
  const bytes = new Uint8Array(arrayBuffer)
  if (!validarMagicBytes(bytes, file.type)) {
    return errorResponse('El contenido del archivo no corresponde al formato declarado.', 400)
  }

  if (typeInfo.canonicalMime === 'application/pdf') {
    const pdfCheck = await validarPdfSeguro(bytes)
    if (!pdfCheck.valid) {
      return errorResponse(pdfCheck.reason || 'El archivo PDF no superó la validación de seguridad.', 400)
    }
  }

  // TODO(security): Integrar escaneo antivirus / CDR para PDFs subidos cuando exista servicio de escaneo.
  const defaultTop = typeInfo.canonicalMime === 'application/pdf' ? 110 : 100
  const margenSuperior = clampMargin(formData.get('margen_superior'), defaultTop, 20, 350)
  const margenInferior = clampMargin(formData.get('margen_inferior'), 60, 20, 250)

  const uniqueName = `${crypto.randomUUID()}.${typeInfo.ext}`
  const storagePath = `plantillas-informe/${empresaId}/${uniqueName}`
  const safeOriginalName = file.name.replace(/[/\\]/g, '_').slice(0, 255) || `plantilla.${typeInfo.ext}`

  const supabase = createServiceClient()
  const { error: uploadErr } = await supabase.storage
    .from(BUCKET)
    .upload(storagePath, arrayBuffer, { contentType: typeInfo.canonicalMime, upsert: false })

  if (uploadErr) {
    return errorResponse(`No se pudo subir el archivo: ${uploadErr.message}`)
  }

  if (esDefault) {
    await supabase
      .from('plantillas_informe')
      .update({ es_default: false })
      .eq('empresa_id', empresaId)
  }

  const { data, error } = await supabase
    .from('plantillas_informe')
    .insert({
      empresa_id: empresaId,
      titulo,
      descripcion,
      nombre_archivo: safeOriginalName,
      ruta: storagePath,
      tipo_mime: typeInfo.canonicalMime,
      tamano_bytes: file.size,
      margen_superior: margenSuperior,
      margen_inferior: margenInferior,
      es_default: esDefault,
      subido_por: user!.id,
    })
    .select('*')
    .single()

  if (error) {
    await supabase.storage.from(BUCKET).remove([storagePath])
    return errorResponse(error.message)
  }

  return Response.json(data, { status: 201 })
}
