import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument } from 'pdf-lib'
import { validarPdfSeguro } from '../lib/pdf-security.ts'

describe('Validación estructural y de seguridad de PDFs', () => {
  it('acepta un PDF limpio generado con pdf-lib', async () => {
    const doc = await PDFDocument.create()
    doc.addPage([595, 842])
    const bytes = await doc.save()

    const res = await validarPdfSeguro(bytes)
    assert.equal(res.valid, true)
    assert.equal(res.pageCount, 1)
  })

  it('rechaza archivos que no tienen cabecera %PDF-', async () => {
    const fake = new TextEncoder().encode('<html>not a pdf</html>')
    const res = await validarPdfSeguro(fake)
    assert.equal(res.valid, false)
  })

  it('rechaza PDFs con JavaScript embebido', async () => {
    const malicious = new TextEncoder().encode('%PDF-1.7\n1 0 obj << /JavaScript (app.alert(1)) >> endobj\n%%EOF')
    const res = await validarPdfSeguro(malicious)
    assert.equal(res.valid, false)
    assert.match(res.reason ?? '', /JavaScript/i)
  })
})
