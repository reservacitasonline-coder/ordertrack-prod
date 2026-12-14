import type { SupabaseClient } from '@supabase/supabase-js'

export interface EmailSendResult {
  sent: boolean
  provider: 'resend'
  id?: string
  reason?: string
}

export interface EmailMessage {
  to: string[]
  subject: string
  html: string
  text: string
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getAppBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim()
  if (!raw) return ''
  return raw.replace(/\/+$/, '')
}

function normalizeRecipients(emails: Array<string | null | undefined>): string[] {
  const unique = new Set<string>()
  for (const raw of emails) {
    const email = String(raw ?? '').trim().toLowerCase()
    if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      unique.add(email)
    }
  }
  return Array.from(unique)
}

function buildEmailHtml(title: string, intro: string, details: Array<[string, string]>, ctaUrl?: string, ctaLabel?: string): string {
  const rows = details
    .filter(([, val]) => val.trim().length > 0)
    .map(
      ([label, val]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#64748b;font-size:13px;vertical-align:top;white-space:nowrap;">${escapeHtml(label)}</td><td style="padding:6px 0;color:#0f172a;font-size:13px;font-weight:500;">${escapeHtml(val)}</td></tr>`
    )
    .join('')

  const safeCta =
    ctaUrl && ctaLabel && /^https?:\/\//i.test(ctaUrl)
      ? `<p style="margin:20px 0 0;"><a href="${escapeHtml(ctaUrl)}" style="display:inline-block;background:#0f172a;color:#ffffff;text-decoration:none;padding:10px 16px;border-radius:6px;font-size:13px;font-weight:600;">${escapeHtml(ctaLabel)}</a></p>`
      : ''

  return `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;">
      <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;font-weight:600;">OrderTrack · Notificación interna</p>
      <h1 style="margin:0 0 12px;font-size:18px;line-height:1.3;color:#0f172a;">${escapeHtml(title)}</h1>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#334155;">${escapeHtml(intro)}</p>
      <table style="border-collapse:collapse;width:100%;border-top:1px solid #f1f5f9;border-bottom:1px solid #f1f5f9;padding:8px 0;">
        <tbody>${rows}</tbody>
      </table>
      ${safeCta}
    </div>
  </body>
</html>`
}

/**
 * Envía un correo mediante la API REST de Resend.
 * Si RESEND_API_KEY no está configurada, opera en modo seguro (no-op) sin lanzar error.
 */
export async function sendEmailWithResend(message: EmailMessage): Promise<EmailSendResult> {
  const apiKey = process.env.RESEND_API_KEY?.trim()
  const from = process.env.RESEND_FROM_EMAIL?.trim() || 'OrderTrack <notificaciones@ordertrack.app>'
  const to = normalizeRecipients(message.to)

  if (to.length === 0) {
    return { sent: false, provider: 'resend', reason: 'no_recipients' }
  }

  if (!apiKey) {
    return { sent: false, provider: 'resend', reason: 'missing_api_key' }
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to,
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
    })

    if (!res.ok) {
      const errText = await res.text().catch(() => '')
      console.error(`[notifications] Resend HTTP ${res.status}: ${errText.slice(0, 200)}`)
      return { sent: false, provider: 'resend', reason: `http_${res.status}` }
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string }
    return { sent: true, provider: 'resend', id: data.id }
  } catch (err) {
    console.error('[notifications] Error enviando correo vía Resend:', err instanceof Error ? err.message : 'unknown')
    return { sent: false, provider: 'resend', reason: 'network_error' }
  }
}

async function isEmailNotifEnabled(supabase: SupabaseClient, empresaId: number): Promise<boolean> {
  try {
    const { data } = await supabase
      .from('empresa_notif_configs')
      .select('activar_notificaciones,notificar_via')
      .eq('empresa_id', empresaId)
      .maybeSingle()

    if (!data) return true // Por defecto habilitado según esquema (DEFAULT TRUE, 'email')
    if (data.activar_notificaciones === false) return false
    const canal = String(data.notificar_via ?? 'email').toLowerCase()
    return canal === 'email' || canal === 'todos' || canal === 'all'
  } catch {
    return true
  }
}

async function getCoordinadoresEmails(supabase: SupabaseClient, empresaId: number): Promise<string[]> {
  const { data } = await supabase
    .from('usuarios')
    .select('email')
    .eq('empresa_id', empresaId)
    .eq('activo', true)
    .in('rol', ['admin', 'operador'])

  return normalizeRecipients((data ?? []).map((u: { email?: string | null }) => u.email))
}

export async function notificarOtAsignada(
  supabase: SupabaseClient,
  params: {
    empresaId: number
    otId: number
    codigo: string
    titulo: string
    tecnicoId: number
    fechaProgramada?: string | null
    asignadoPorNombre?: string | null
  }
): Promise<EmailSendResult> {
  try {
    if (!(await isEmailNotifEnabled(supabase, params.empresaId))) {
      return { sent: false, provider: 'resend', reason: 'disabled_by_config' }
    }

    const { data: tecnico } = await supabase
      .from('usuarios')
      .select('nombre,email,activo')
      .eq('id', params.tecnicoId)
      .eq('activo', true)
      .maybeSingle()

    const to = normalizeRecipients([tecnico?.email])
    if (to.length === 0) {
      return { sent: false, provider: 'resend', reason: 'no_recipients' }
    }

    const baseUrl = getAppBaseUrl()
    const ctaUrl = baseUrl ? `${baseUrl}/tecnico/ordenes/${params.otId}` : undefined
    const fechaTxt = params.fechaProgramada
      ? new Date(params.fechaProgramada).toLocaleString('es-PE', { dateStyle: 'medium', timeStyle: 'short' })
      : 'Por confirmar'

    const subject = `[OrderTrack] Nueva orden asignada: ${params.codigo}`
    const intro = `Hola ${tecnico?.nombre || 'técnico'}, se te ha asignado una nueva orden de trabajo.`
    const details: Array<[string, string]> = [
      ['Orden', params.codigo],
      ['Trabajo', params.titulo],
      ['Fecha programada', fechaTxt],
      ['Asignado por', params.asignadoPorNombre || 'Coordinación'],
    ]

    return await sendEmailWithResend({
      to,
      subject,
      html: buildEmailHtml('Nueva orden asignada', intro, details, ctaUrl, 'Abrir orden'),
      text: `${intro}\nOrden: ${params.codigo}\nTrabajo: ${params.titulo}\nFecha: ${fechaTxt}${ctaUrl ? `\nVer orden: ${ctaUrl}` : ''}`,
    })
  } catch (err) {
    console.error('[notifications] notificarOtAsignada error:', err instanceof Error ? err.message : 'unknown')
    return { sent: false, provider: 'resend', reason: 'unexpected_error' }
  }
}

export async function notificarOtRechazada(
  supabase: SupabaseClient,
  params: {
    empresaId: number
    otId: number
    codigo: string
    titulo: string
    tecnicoNombre: string
    motivo: string
  }
): Promise<EmailSendResult> {
  try {
    if (!(await isEmailNotifEnabled(supabase, params.empresaId))) {
      return { sent: false, provider: 'resend', reason: 'disabled_by_config' }
    }

    const to = await getCoordinadoresEmails(supabase, params.empresaId)
    if (to.length === 0) {
      return { sent: false, provider: 'resend', reason: 'no_recipients' }
    }

    const baseUrl = getAppBaseUrl()
    const ctaUrl = baseUrl ? `${baseUrl}/ordenes?ot=${params.otId}` : undefined
    const subject = `[OrderTrack] Orden rechazada por técnico: ${params.codigo}`
    const intro = `${params.tecnicoNombre} rechazó la orden ${params.codigo} y requiere reasignación o revisión.`
    const details: Array<[string, string]> = [
      ['Orden', params.codigo],
      ['Trabajo', params.titulo],
      ['Técnico', params.tecnicoNombre],
      ['Motivo', params.motivo],
    ]

    return await sendEmailWithResend({
      to,
      subject,
      html: buildEmailHtml('Orden rechazada por técnico', intro, details, ctaUrl, 'Revisar orden'),
      text: `${intro}\nTrabajo: ${params.titulo}\nMotivo: ${params.motivo}${ctaUrl ? `\nRevisar: ${ctaUrl}` : ''}`,
    })
  } catch (err) {
    console.error('[notifications] notificarOtRechazada error:', err instanceof Error ? err.message : 'unknown')
    return { sent: false, provider: 'resend', reason: 'unexpected_error' }
  }
}

export async function notificarOtCompletada(
  supabase: SupabaseClient,
  params: {
    empresaId: number
    otId: number
    codigo: string
    titulo: string
    tecnicoNombre: string
    firmaNombreCliente: string
  }
): Promise<EmailSendResult> {
  try {
    if (!(await isEmailNotifEnabled(supabase, params.empresaId))) {
      return { sent: false, provider: 'resend', reason: 'disabled_by_config' }
    }

    const to = await getCoordinadoresEmails(supabase, params.empresaId)
    if (to.length === 0) {
      return { sent: false, provider: 'resend', reason: 'no_recipients' }
    }

    const baseUrl = getAppBaseUrl()
    const ctaUrl = baseUrl ? `${baseUrl}/ordenes?ot=${params.otId}` : undefined
    const subject = `[OrderTrack] Orden completada en campo: ${params.codigo}`
    const intro = `${params.tecnicoNombre} completó el trabajo de la orden ${params.codigo} con conformidad firmada.`
    const details: Array<[string, string]> = [
      ['Orden', params.codigo],
      ['Trabajo', params.titulo],
      ['Técnico', params.tecnicoNombre],
      ['Conformidad de', params.firmaNombreCliente],
    ]

    return await sendEmailWithResend({
      to,
      subject,
      html: buildEmailHtml('Orden completada en campo', intro, details, ctaUrl, 'Validar y cerrar'),
      text: `${intro}\nTrabajo: ${params.titulo}\nConformidad de: ${params.firmaNombreCliente}${ctaUrl ? `\nRevisar: ${ctaUrl}` : ''}`,
    })
  } catch (err) {
    console.error('[notifications] notificarOtCompletada error:', err instanceof Error ? err.message : 'unknown')
    return { sent: false, provider: 'resend', reason: 'unexpected_error' }
  }
}
