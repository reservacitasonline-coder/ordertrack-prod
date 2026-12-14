import { describe, it, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { checkRateLimit, resetRateLimitStore } from '../lib/rate-limit.ts'

describe('Rate Limiter (sliding window)', () => {
  beforeEach(() => {
    resetRateLimitStore()
  })

  it('permite solicitudes dentro del límite y bloquea al superarlo', () => {
    const t0 = 1_000_000
    const r1 = checkRateLimit('upload:u:1', { limit: 2, windowMs: 10_000 }, t0)
    const r2 = checkRateLimit('upload:u:1', { limit: 2, windowMs: 10_000 }, t0 + 1000)
    const r3 = checkRateLimit('upload:u:1', { limit: 2, windowMs: 10_000 }, t0 + 2000)

    assert.equal(r1.allowed, true)
    assert.equal(r1.remaining, 1)
    assert.equal(r2.allowed, true)
    assert.equal(r2.remaining, 0)
    assert.equal(r3.allowed, false)
    assert.ok(r3.retryAfterSeconds >= 8)
  })

  it('libera la ventana una vez transcurrido windowMs', () => {
    const t0 = 2_000_000
    checkRateLimit('pdf:u:7', { limit: 1, windowMs: 5_000 }, t0)
    const blocked = checkRateLimit('pdf:u:7', { limit: 1, windowMs: 5_000 }, t0 + 3_000)
    const allowed = checkRateLimit('pdf:u:7', { limit: 1, windowMs: 5_000 }, t0 + 5_001)

    assert.equal(blocked.allowed, false)
    assert.equal(allowed.allowed, true)
  })
})
