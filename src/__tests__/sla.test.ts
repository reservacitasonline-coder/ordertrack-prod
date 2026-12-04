import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  evaluarSlaOT,
  normalizarSlaConfig,
  resolverObjetivoSlaHoras,
  calcularMinutosPausados,
  formatearDuracionSla,
} from '../lib/sla.ts'

describe('Motor de SLA real', () => {
  it('normaliza configuración SLA con límites 1..720 y valores por defecto', () => {
    const cfg = normalizarSlaConfig({ critica: 2, alta: 0, media: 'abc', baja: 900 })
    assert.deepEqual(cfg, { critica: 2, alta: 12, media: 24, baja: 72 })
  })

  it('prioriza sla_horas_comprometido del contrato del cliente sobre la empresa y defaults', () => {
    const res = resolverObjetivoSlaHoras(
      { estado: 'EN_EJECUCION', prioridad: 'baja', cliente: { contrato: { sla_horas_comprometido: 8 } } },
      { critica: 2, alta: 6, media: 16, baja: 48 }
    )
    assert.deepEqual(res, { horas: 8, origen: 'contrato' })
  })

  it('usa configuración de empresa cuando el cliente no define SLA en contrato', () => {
    const res = resolverObjetivoSlaHoras(
      { estado: 'EN_EJECUCION', prioridad: 'alta', cliente: { contrato: null } },
      { critica: 2, alta: 10, media: 20, baja: 60 }
    )
    assert.deepEqual(res, { horas: 10, origen: 'empresa' })
  })

  it('descuenta tiempo pausado en PAUSADA y ESPERANDO_REPUESTO', () => {
    const start = '2026-12-01T08:00:00Z'
    const eventos = [
      { estado_nuevo: 'EN_EJECUCION', created_at: '2026-12-01T09:00:00Z' },
      { estado_nuevo: 'ESPERANDO_REPUESTO', created_at: '2026-12-01T10:00:00Z' },
      { estado_nuevo: 'EN_EJECUCION', created_at: '2026-12-01T13:00:00Z' }, // 3h pausado
      { estado_nuevo: 'COMPLETADA', created_at: '2026-12-01T14:00:00Z' },
    ]
    const paused = calcularMinutosPausados(eventos, new Date('2026-12-01T14:00:00Z').getTime())
    assert.equal(paused, 180)

    // Total 6h - 3h pausa = 3h efectivas vs 4h SLA crítica -> CUMPLIDO!
    const evalRes = evaluarSlaOT(
      { estado: 'COMPLETADA', prioridad: 'critica', fecha_recepcion: start, fecha_cierre: '2026-12-01T14:00:00Z' },
      { eventos }
    )
    assert.ok(evalRes)
    assert.equal(evalRes.minutos_efectivos, 180)
    assert.equal(evalRes.cumplido, true)
    assert.equal(evalRes.vencida, false)
    assert.equal(evalRes.estado, 'warning') // 3h/4h = 75%
  })

  it('marca SLA incumplido cuando supera el 100% del objetivo', () => {
    const evalRes = evaluarSlaOT(
      {
        estado: 'EN_EJECUCION',
        prioridad: 'critica',
        fecha_recepcion: '2026-12-01T08:00:00Z',
      },
      { now: new Date('2026-12-01T13:30:00Z') }
    )
    assert.ok(evalRes)
    assert.equal(evalRes.vencida, true)
    assert.equal(evalRes.estado, 'critical')
    assert.equal(evalRes.cumplido, null)
    assert.equal(evalRes.minutos_restantes, -90)
  })

  it('devuelve null para órdenes ANULADA o RECHAZADA', () => {
    assert.equal(evaluarSlaOT({ estado: 'ANULADA', prioridad: 'alta', fecha_recepcion: '2026-12-01T08:00:00Z' }), null)
    assert.equal(evaluarSlaOT({ estado: 'RECHAZADA', prioridad: 'alta', fecha_recepcion: '2026-12-01T08:00:00Z' }), null)
  })

  it('formatea duraciones SLA legiblemente', () => {
    assert.equal(formatearDuracionSla(45), '45m')
    assert.equal(formatearDuracionSla(150), '2h 30m')
    assert.equal(formatearDuracionSla(1560), '1d 2h')
  })
})
