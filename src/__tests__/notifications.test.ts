import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { escapeHtml, sendEmailWithResend } from '../lib/notifications.ts'

describe('Notificaciones Resend', () => {
  it('escapa caracteres HTML peligrosos para prevenir XSS en correos', () => {
    const escaped = escapeHtml('<script>alert("xss")</script> & \'test\'')
    assert.equal(escaped, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;')
  })

  it('opera en modo seguro (no-op) cuando falta RESEND_API_KEY', async () => {
    const prevKey = process.env.RESEND_API_KEY
    delete process.env.RESEND_API_KEY
    try {
      const res = await sendEmailWithResend({
        to: ['tecnico@empresa.pe'],
        subject: 'Prueba',
        html: '<p>Hola</p>',
        text: 'Hola',
      })
      assert.equal(res.sent, false)
      assert.equal(res.provider, 'resend')
      assert.equal(res.reason, 'missing_api_key')
    } finally {
      if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey
    }
  })

  it('descarta destinatarios vacíos o inválidos antes de intentar enviar', async () => {
    const res = await sendEmailWithResend({
      to: ['', 'no-es-email'],
      subject: 'Prueba',
      html: '<p>Hola</p>',
      text: 'Hola',
    })
    assert.equal(res.sent, false)
    assert.equal(res.reason, 'no_recipients')
  })
})
