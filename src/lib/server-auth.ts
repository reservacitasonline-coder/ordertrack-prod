import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { createServiceClient } from '@/app/api/_lib/supabase-server'
import type { CurrentUser, RolUsuario } from '@/types'

export type { CurrentUser }

const USER_CACHE_TTL_MS = 30_000
const userCache = new Map<string, { user: CurrentUser; expiresAt: number }>()

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const cookieStore = await cookies()
  const allCookies = cookieStore.getAll()

  const anonClient = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return allCookies },
        setAll() {},
      },
    }
  )

  const { data: { user } } = await anonClient.auth.getUser()
  if (!user) return null

  const now = Date.now()
  const cached = userCache.get(user.id)
  if (cached && cached.expiresAt > now) {
    return cached.user
  }

  const serviceClient = createServiceClient()

  const { data, error } = await serviceClient
    .from('usuarios')
    .select('id, nombre, email, rol, empresa_id, activo, supabase_uid')
    .eq('supabase_uid', user.id)
    .eq('activo', true)
    .single()

  if (error || !data) return null
  const currentUser = data as CurrentUser
  if (userCache.size > 200) userCache.clear()
  userCache.set(user.id, { user: currentUser, expiresAt: now + USER_CACHE_TTL_MS })
  return currentUser
}

export function requireAuth(user: CurrentUser | null): Response | null {
  if (!user) return Response.json({ detail: 'No autenticado' }, { status: 401 })
  return null
}

export function requireRoles(user: CurrentUser, roles: RolUsuario[]): Response | null {
  if (!roles.includes(user.rol)) {
    return Response.json({ detail: 'Sin permisos para esta acción' }, { status: 403 })
  }
  return null
}
