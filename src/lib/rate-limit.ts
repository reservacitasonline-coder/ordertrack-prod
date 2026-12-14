/**
 * Sliding-window in-memory rate limiter.
 * Nota de escalado: funciona por instancia serverless caliente en Vercel;
 * si se requiere límite distribuido global, reemplazar el Map por Upstash Redis.
 */

export interface RateLimitOptions {
  limit: number
  windowMs: number
}

export interface RateLimitResult {
  allowed: boolean
  limit: number
  remaining: number
  retryAfterSeconds: number
}

const buckets = new Map<string, number[]>()
let lastCleanup = Date.now()
const CLEANUP_INTERVAL_MS = 60_000

function cleanupStaleBuckets(now: number, maxWindowMs: number): void {
  if (now - lastCleanup < CLEANUP_INTERVAL_MS) return
  lastCleanup = now
  const cutoff = now - Math.max(maxWindowMs, 15 * 60_000)
  for (const [key, timestamps] of buckets.entries()) {
    const valid = timestamps.filter((ts) => ts > cutoff)
    if (valid.length === 0) {
      buckets.delete(key)
    } else {
      buckets.set(key, valid)
    }
  }
}

export function checkRateLimit(key: string, options: RateLimitOptions, now = Date.now()): RateLimitResult {
  cleanupStaleBuckets(now, options.windowMs)

  const windowStart = now - options.windowMs
  const existing = buckets.get(key) ?? []
  const recent = existing.filter((ts) => ts > windowStart)

  if (recent.length >= options.limit) {
    const oldest = recent[0] ?? now
    const retryAfterMs = Math.max(1000, oldest + options.windowMs - now)
    buckets.set(key, recent)
    return {
      allowed: false,
      limit: options.limit,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    }
  }

  recent.push(now)
  buckets.set(key, recent)
  return {
    allowed: true,
    limit: options.limit,
    remaining: Math.max(0, options.limit - recent.length),
    retryAfterSeconds: 0,
  }
}

export function resetRateLimitStore(): void {
  buckets.clear()
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const realIp = request.headers.get('x-real-ip')?.trim()
  if (realIp) return realIp
  return 'unknown'
}

export function enforceRateLimit(
  request: Request,
  scope: string,
  identifier: string | number | null | undefined,
  options: RateLimitOptions
): Response | null {
  const actor = identifier !== undefined && identifier !== null ? `u:${identifier}` : `ip:${getClientIp(request)}`
  const result = checkRateLimit(`${scope}:${actor}`, options)
  if (result.allowed) return null

  return Response.json(
    { detail: 'Demasiadas solicitudes. Intente nuevamente en unos segundos.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': '0',
      },
    }
  )
}
