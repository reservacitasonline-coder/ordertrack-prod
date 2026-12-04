import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { escapeCsvCell, buildCsv } from '../lib/csv.ts'

describe('Exportador CSV seguro', () => {
  it('neutraliza fórmulas peligrosas (CSV injection)', () => {
    assert.equal(escapeCsvCell('=CMD()'), "'=CMD()")
    assert.equal(escapeCsvCell('+1+1'), "'+1+1")
    assert.equal(escapeCsvCell('-2*3'), "'-2*3")
    assert.equal(escapeCsvCell('@SUM(A1:A2)'), "'@SUM(A1:A2)")
  })

  it('escapa comas, comillas y saltos de línea según RFC 4180', () => {
    assert.equal(escapeCsvCell('Motor "A", fase 1'), '"Motor ""A"", fase 1"')
    assert.equal(escapeCsvCell('Línea 1\nLínea 2'), '"Línea 1\nLínea 2"')
  })

  it('incluye BOM UTF-8 para tildes en Excel', () => {
    const csv = buildCsv(['Código', 'Título'], [['OT-00001', 'Revisión eléctrica']])
    assert.ok(csv.startsWith('\uFEFF'))
    assert.ok(csv.includes('Código,Título\r\nOT-00001,Revisión eléctrica'))
  })
})
