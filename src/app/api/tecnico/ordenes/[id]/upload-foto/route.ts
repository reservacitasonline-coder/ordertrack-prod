import { createServiceClient, errorResponse, verifyOtAccess } from '../../../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { urlDeArchivo } from '@/lib/files'
import { enforceRateLimit } from '@/lib/rate-limit'

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
const MAX_SIZE = 10 * 1024 * 1024 // 10MB
const EXT_POR_TIPO: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['tecnico', 'admin', 'operador', 'superadmin'])
  if (rolesErr) return rolesErr

  const rateErr = enforceRateLimit(request, 'upload-foto-tecnico', user!.id, {
    limit: 30,
    windowMs: 60_000,
  })
  if (rateErr) return rateErr

  const supabase = createServiceClient()
  const { error: accessErr } = await verifyOtAccess(supabase, id, user!, { requireAssignedTech: true })
  if (accessErr) return accessErr

  const formData = await request.formData()
  const file = formData.get('file') as File | null
  if (!file) return errorResponse('No se recibió archivo', 400)
  if (file.size > MAX_SIZE) return errorResponse('La imagen excede el máximo de 10MB', 400)
  if (!ALLOWED_TYPES.includes(file.type)) return errorResponse(`Tipo ${file.type} no permitido`, 400)

  // La extensión sale del tipo MIME validado, no del nombre que envía el cliente
  const ext = EXT_POR_TIPO[file.type] ?? 'jpg'
  const storagePath = `checklist/${id}/${crypto.randomUUID()}.${ext}`

  const arrayBuffer = await file.arrayBuffer()

  const { error: uploadErr } = await supabase.storage
    .from('adjuntos')
    .upload(storagePath, arrayBuffer, { contentType: file.type, upsert: false })

  if (uploadErr) return errorResponse(uploadErr.message)

  return Response.json({ ruta: storagePath, url: urlDeArchivo(storagePath) }, { status: 201 })
}
