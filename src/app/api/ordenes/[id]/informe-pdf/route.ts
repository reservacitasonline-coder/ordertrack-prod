import { PDFDocument, PDFEmbeddedPage, PDFImage, PDFFont, PDFPage, StandardFonts, rgb } from 'pdf-lib'
import { createServiceClient, errorResponse } from '../../../_lib/supabase-server'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { enforceRateLimit } from '@/lib/rate-limit'
import { ESTADO_LABELS, PRIORIDAD_LABELS } from '@/lib/constants'
import type { EstadoOT, PrioridadOT } from '@/types'

const BUCKET = 'adjuntos'
const PAGE_W = 595.28 // A4 width in pt
const PAGE_H = 841.89 // A4 height in pt
const MARGIN_X = 44

// Palette matching OrderTrack editorial design
const COLOR_TEAL = rgb(11 / 255, 79 / 255, 76 / 255)      // #0B4F4C
const COLOR_TEAL_LIGHT = rgb(224 / 255, 239 / 255, 236 / 255) // #E0EFEC
const COLOR_INK = rgb(18 / 255, 26 / 255, 25 / 255)       // #121A19
const COLOR_MUTED = rgb(107 / 255, 116 / 255, 114 / 255)  // #6B7472
const COLOR_BORDER = rgb(233 / 255, 230 / 255, 224 / 255) // #E9E6E0
const COLOR_BG_SOFT = rgb(250 / 255, 249 / 255, 246 / 255)// #FAF9F6
const COLOR_DANGER = rgb(179 / 255, 65 / 255, 47 / 255)   // #B3412F

// WinAnsi safe sanitizer (preserves Spanish accents, strips unsupported symbols/emojis)
function safeText(input: unknown): string {
  if (input === null || input === undefined) return ''
  return String(input)
    .replace(/[\r\t]+/g, ' ')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•|·/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF\n]/g, '')
}

function formatDate(iso?: string | null): string {
  if (!iso) return '-'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '-'
  return safeText(
    d.toLocaleDateString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  )
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const clean = safeText(text)
  if (!clean.trim()) return []
  const paragraphs = clean.split('\n')
  const lines: string[] = []

  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let current = ''
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate
      } else {
        if (current) lines.push(current)
        // If single word exceeds maxWidth, hard-break it
        if (font.widthOfTextAtSize(word, size) > maxWidth) {
          let chunk = ''
          for (const ch of word) {
            if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth) {
              if (chunk) lines.push(chunk)
              chunk = ch
            } else {
              chunk += ch
            }
          }
          current = chunk
        } else {
          current = word
        }
      }
    }
    if (current) lines.push(current)
  }
  return lines
}

async function embedImageSafe(
  pdfDoc: PDFDocument,
  bytes: Uint8Array,
  mime?: string | null
): Promise<PDFImage | null> {
  try {
    const isPng =
      mime === 'image/png' ||
      (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    if (isPng) return await pdfDoc.embedPng(bytes)
    const isJpg =
      mime === 'image/jpeg' ||
      mime === 'image/jpg' ||
      (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    if (isJpg) return await pdfDoc.embedJpg(bytes)
    // Fallback try PNG then JPG
    try {
      return await pdfDoc.embedPng(bytes)
    } catch {
      return await pdfDoc.embedJpg(bytes)
    }
  } catch {
    return null
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const roleErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (roleErr) return roleErr

  const rateErr = enforceRateLimit(request, 'generar-informe-pdf', user!.id, {
    limit: 20,
    windowMs: 60_000,
  })
  if (rateErr) return rateErr

  const supabase = createServiceClient()

  // 1. Load OT with relations
  const OT_SELECT =
    '*, empresa:empresas(id,nombre,ruc), cliente:clientes(id,nombre,ruc,telefono,email), tecnico_asignado:usuarios!tecnico_asignado_id(id,nombre,email), plantilla:plantillas_trabajo!plantilla_id(id,titulo,tiempo_estimado_minutos,items:plantilla_items(*)), ot_plantillas:ot_plantillas_association(plantilla:plantillas_trabajo(id,titulo,tiempo_estimado_minutos,items:plantilla_items(*)))'

  let otQuery = supabase.from('ordenes_trabajo').select(OT_SELECT).eq('id', id)
  if (user!.rol !== 'superadmin') {
    if (!user!.empresa_id) return errorResponse('Orden no encontrada', 404)
    otQuery = otQuery.eq('empresa_id', user!.empresa_id)
  }

  const { data: otRaw, error: otErr } = await otQuery.single()
  if (otErr || !otRaw) return errorResponse('Orden no encontrada', 404)

  const ot = otRaw as Record<string, unknown>
  const empresaId = ot.empresa_id as number
  const isOperador = user!.rol === 'operador'

  // 2. Resolve optional report template
  const { searchParams } = new URL(request.url)
  const templateParam = searchParams.get('plantilla_informe_id')

  let templateRow: Record<string, unknown> | null = null
  if (templateParam && templateParam !== 'standard') {
    const tplId = Number(templateParam)
    if (!Number.isInteger(tplId) || tplId <= 0) {
      return errorResponse('Plantilla de informe inválida', 400)
    }
    const { data: tpl, error: tplErr } = await supabase
      .from('plantillas_informe')
      .select('*')
      .eq('id', tplId)
      .eq('empresa_id', empresaId)
      .single()
    if (tplErr || !tpl) return errorResponse('Plantilla de informe no encontrada', 404)
    templateRow = tpl as Record<string, unknown>
  } else if (!templateParam) {
    // Auto-pick default report template if configured
    const { data: defTpl } = await supabase
      .from('plantillas_informe')
      .select('*')
      .eq('empresa_id', empresaId)
      .eq('es_default', true)
      .limit(1)
      .maybeSingle()
    if (defTpl) templateRow = defTpl as Record<string, unknown>
  }

  // 3. Load related OT data in parallel
  const [chkRes, segPlansRes, segRespRes, notasRes, adjRes, repRes] = await Promise.all([
    supabase
      .from('ot_checklist_respuestas')
      .select('plantilla_item_id, valor_booleano, valor_texto')
      .eq('ot_id', id),
    supabase
      .from('ot_seguridad_plantillas')
      .select('plantilla:plantillas_seguridad(id, titulo, items:seguridad_items(id, pregunta, orden))')
      .eq('ot_id', id),
    supabase
      .from('ot_seguridad_respuestas')
      .select('seguridad_item_id, cumplido, observacion')
      .eq('ot_id', id),
    supabase
      .from('ot_notas')
      .select('id, contenido, es_interna, created_at, usuario:usuarios(nombre)')
      .eq('ot_id', id)
      .order('id', { ascending: true }),
    supabase
      .from('ot_adjuntos')
      .select('id, nombre_archivo, ruta, tipo_mime, created_at')
      .eq('ot_id', id)
      .order('id', { ascending: true }),
    supabase
      .from('ot_repuestos_usados')
      .select('id, cantidad, material:repuestos_materiales(nombre, unidad_medida)')
      .eq('ot_id', id),
  ])

  // Normalize work templates
  const assoc = Array.isArray(ot.ot_plantillas) ? ot.ot_plantillas : []
  const fromAssoc = assoc
    .map((a: { plantilla?: unknown }) => a?.plantilla)
    .filter(Boolean) as Record<string, unknown>[]
  const singlePlan = ot.plantilla as Record<string, unknown> | null
  const workTemplates = fromAssoc.length > 0 ? fromAssoc : singlePlan ? [singlePlan] : []

  const chkMap = new Map<number, { valor_booleano?: boolean | null; valor_texto?: string | null }>()
  for (const r of (chkRes.data ?? []) as { plantilla_item_id: number; valor_booleano?: boolean | null; valor_texto?: string | null }[]) {
    chkMap.set(r.plantilla_item_id, r)
  }

  const segRespMap = new Map<number, { cumplido?: boolean | null; observacion?: string | null }>()
  for (const r of (segRespRes.data ?? []) as { seguridad_item_id: number; cumplido?: boolean | null; observacion?: string | null }[]) {
    segRespMap.set(r.seguridad_item_id, r)
  }

  // 4. Initialize PDFDocument and optional template assets
  const pdfDoc = await PDFDocument.create()
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica)
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold)

  let bgPdfPage: PDFEmbeddedPage | null = null
  let bgImage: PDFImage | null = null
  let bgImageIsBanner = false

  const marginTop = templateRow ? Number(templateRow.margen_superior ?? 110) : 95
  const marginBottom = templateRow ? Number(templateRow.margen_inferior ?? 60) : 52

  if (templateRow && typeof templateRow.ruta === 'string') {
    const { data: tplBlob } = await supabase.storage.from(BUCKET).download(templateRow.ruta)
    if (tplBlob) {
      const tplBytes = new Uint8Array(await tplBlob.arrayBuffer())
      if (templateRow.tipo_mime === 'application/pdf') {
        try {
          const embeddedPages = await pdfDoc.embedPdf(tplBytes, [0])
          if (embeddedPages.length > 0) {
            bgPdfPage = embeddedPages[0]
          }
        } catch {
          // If uploaded PDF is unreadable, continue cleanly with standard layout
        }
      } else {
        const img = await embedImageSafe(pdfDoc, tplBytes, String(templateRow.tipo_mime ?? ''))
        if (img) {
          bgImage = img
          bgImageIsBanner = img.width > img.height * 1.4
        }
      }
    }
  }

  const hasCustomTemplate = Boolean(bgPdfPage || bgImage)
  const contentWidth = PAGE_W - MARGIN_X * 2
  const pages: PDFPage[] = []

  const empresa = ot.empresa as { nombre?: string; ruc?: string } | null
  const cliente = ot.cliente as { nombre?: string; ruc?: string; telefono?: string; email?: string } | null
  const tecnico = ot.tecnico_asignado as { nombre?: string; email?: string } | null
  const codigoInterno = safeText(ot.codigo_interno || `OT-${ot.id}`)

  const applyPageTemplate = (page: PDFPage, isFirstPage: boolean) => {
    if (bgPdfPage) {
      page.drawPage(bgPdfPage, { x: 0, y: 0, width: PAGE_W, height: PAGE_H })
    } else if (bgImage) {
      if (bgImageIsBanner) {
        const maxBannerW = contentWidth
        const maxBannerH = Math.max(40, marginTop - 24)
        const scale = Math.min(maxBannerW / bgImage.width, maxBannerH / bgImage.height)
        const drawW = bgImage.width * scale
        const drawH = bgImage.height * scale
        page.drawImage(bgImage, {
          x: MARGIN_X,
          y: PAGE_H - 16 - drawH,
          width: drawW,
          height: drawH,
        })
      } else {
        page.drawImage(bgImage, { x: 0, y: 0, width: PAGE_W, height: PAGE_H })
      }
    } else {
      // Clean standard OrderTrack corporate header
      page.drawRectangle({ x: 0, y: PAGE_H - 10, width: PAGE_W, height: 10, color: COLOR_TEAL })
      page.drawText(safeText(empresa?.nombre || 'OrderTrack'), {
        x: MARGIN_X,
        y: PAGE_H - 36,
        size: 13,
        font: fontBold,
        color: COLOR_TEAL,
      })
      page.drawText('INFORME DE ORDEN DE TRABAJO', {
        x: MARGIN_X,
        y: PAGE_H - 52,
        size: 9,
        font: fontBold,
        color: COLOR_MUTED,
      })

      // OT code badge on top right
      const badgeW = Math.max(88, fontBold.widthOfTextAtSize(codigoInterno, 11) + 20)
      page.drawRectangle({
        x: PAGE_W - MARGIN_X - badgeW,
        y: PAGE_H - 54,
        width: badgeW,
        height: 24,
        color: COLOR_TEAL_LIGHT,
        borderColor: COLOR_TEAL,
        borderWidth: 0.75,
      })
      page.drawText(codigoInterno, {
        x: PAGE_W - MARGIN_X - badgeW + 10,
        y: PAGE_H - 46,
        size: 11,
        font: fontBold,
        color: COLOR_TEAL,
      })

      page.drawLine({
        start: { x: MARGIN_X, y: PAGE_H - 68 },
        end: { x: PAGE_W - MARGIN_X, y: PAGE_H - 68 },
        thickness: 0.75,
        color: COLOR_BORDER,
      })
    }

    if (hasCustomTemplate && isFirstPage) {
      // Compact document title line right below custom template top margin
      page.drawText(`INFORME DE ORDEN DE TRABAJO - ${codigoInterno}`, {
        x: MARGIN_X,
        y: PAGE_H - marginTop + 10,
        size: 10,
        font: fontBold,
        color: COLOR_TEAL,
      })
    }
  }

  let page = pdfDoc.addPage([PAGE_W, PAGE_H])
  pages.push(page)
  applyPageTemplate(page, true)
  let y = PAGE_H - marginTop

  const ensureSpace = (needed: number) => {
    if (y - needed < marginBottom) {
      page = pdfDoc.addPage([PAGE_W, PAGE_H])
      pages.push(page)
      applyPageTemplate(page, false)
      y = PAGE_H - marginTop
    }
  }

  const drawSectionTitle = (title: string) => {
    ensureSpace(32)
    y -= 8
    page.drawRectangle({
      x: MARGIN_X,
      y: y - 16,
      width: contentWidth,
      height: 18,
      color: COLOR_BG_SOFT,
      borderColor: COLOR_BORDER,
      borderWidth: 0.5,
    })
    page.drawText(safeText(title).toUpperCase(), {
      x: MARGIN_X + 8,
      y: y - 11,
      size: 8.5,
      font: fontBold,
      color: COLOR_TEAL,
    })
    y -= 26
  }

  const drawParagraph = (text: string, size = 9.5, font = fontRegular, color = COLOR_INK, indent = 0) => {
    const lines = wrapText(text, font, size, contentWidth - indent)
    const lineH = size + 4
    for (const line of lines) {
      ensureSpace(lineH + 2)
      page.drawText(line, { x: MARGIN_X + indent, y, size, font, color })
      y -= lineH
    }
  }

  // ── SECTION 1: GENERAL DATA ──
  drawSectionTitle('1. Datos generales de la orden')

  const estadoLabel = ESTADO_LABELS[ot.estado as EstadoOT] || String(ot.estado || '-')
  const prioridadLabel = PRIORIDAD_LABELS[ot.prioridad as PrioridadOT] || String(ot.prioridad || '-')

  const metaRows: [string, string, string, string][] = [
    ['Código interno:', codigoInterno, 'Estado:', estadoLabel],
    [
      'OT del cliente:',
      safeText(ot.codigo_externo || '-'),
      'Prioridad:',
      prioridadLabel,
    ],
    ['Recepción:', formatDate(ot.fecha_recepcion as string | null), 'Programada:', formatDate(ot.fecha_programada as string | null)],
    ['Fecha de cierre:', formatDate(ot.fecha_cierre as string | null), 'Técnico:', safeText(tecnico?.nombre || 'Sin asignar')],
    [
      'Cliente:',
      safeText(cliente?.nombre || 'Sin cliente'),
      isOperador ? 'Teléfono:' : 'RUC Cliente:',
      isOperador ? safeText(cliente?.telefono || '-') : safeText(cliente?.ruc || '-'),
    ],
  ]

  const colW = contentWidth / 2
  for (const [k1, v1, k2, v2] of metaRows) {
    ensureSpace(18)
    page.drawText(safeText(k1), { x: MARGIN_X, y, size: 8.5, font: fontBold, color: COLOR_MUTED })
    page.drawText(safeText(v1).slice(0, 42), { x: MARGIN_X + 86, y, size: 9, font: fontRegular, color: COLOR_INK })

    page.drawText(safeText(k2), { x: MARGIN_X + colW, y, size: 8.5, font: fontBold, color: COLOR_MUTED })
    page.drawText(safeText(v2).slice(0, 42), { x: MARGIN_X + colW + 80, y, size: 9, font: fontRegular, color: COLOR_INK })
    y -= 15
  }
  y -= 4

  // ── SECTION 2: SERVICE / WORK DESCRIPTION ──
  drawSectionTitle('2. Servicio solicitado y alcance')
  drawParagraph(safeText(ot.titulo || 'Sin título'), 10.5, fontBold, COLOR_INK)
  y -= 3
  drawParagraph(
    safeText(ot.descripcion || 'Sin descripción adicional registrada.'),
    9.5,
    fontRegular,
    COLOR_INK
  )
  y -= 4

  // ── SECTION 3: WORK CHECKLIST ──
  if (workTemplates.length > 0) {
    drawSectionTitle('3. Checklist de trabajo ejecutado')
    for (const pl of workTemplates) {
      ensureSpace(20)
      drawParagraph(safeText(pl.titulo || 'Plantilla de trabajo'), 9.5, fontBold, COLOR_TEAL)
      const plItems = (Array.isArray(pl.items) ? pl.items : []) as {
        id: number
        pregunta: string
        orden?: number
      }[]
      plItems.sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))

      for (const it of plItems) {
        const resp = chkMap.get(it.id)
        const statusTag =
          resp?.valor_booleano === true
            ? '[SI]'
            : resp?.valor_booleano === false
              ? '[NO]'
              : '[PEND]'
        const statusColor =
          resp?.valor_booleano === true
            ? COLOR_TEAL
            : resp?.valor_booleano === false
              ? COLOR_DANGER
              : COLOR_MUTED

        const qLines = wrapText(it.pregunta, fontRegular, 9, contentWidth - 52)
        const blockH = Math.max(14, qLines.length * 13)
        ensureSpace(blockH + 4)

        page.drawText(statusTag, { x: MARGIN_X + 6, y, size: 8.5, font: fontBold, color: statusColor })
        for (let i = 0; i < qLines.length; i++) {
          page.drawText(qLines[i], { x: MARGIN_X + 48, y: y - i * 13, size: 9, font: fontRegular, color: COLOR_INK })
        }
        y -= blockH

        if (resp?.valor_texto && resp.valor_texto.trim()) {
          drawParagraph(`Nota: ${resp.valor_texto.trim()}`, 8.5, fontRegular, COLOR_MUTED, 48)
        }
      }
      y -= 4
    }
  }

  // ── SECTION 4: SECURITY PROTOCOLS ──
  const segTemplates = ((segPlansRes.data ?? []) as { plantilla?: unknown }[])
    .map((sp) => sp.plantilla as Record<string, unknown> | null)
    .filter(Boolean) as Record<string, unknown>[]

  if (segTemplates.length > 0) {
    drawSectionTitle('4. Protocolos de seguridad en campo')
    for (const sp of segTemplates) {
      ensureSpace(20)
      drawParagraph(safeText(sp.titulo || 'Protocolo de seguridad'), 9.5, fontBold, COLOR_TEAL)
      const spItems = (Array.isArray(sp.items) ? sp.items : []) as {
        id: number
        pregunta: string
        orden?: number
      }[]
      spItems.sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0))

      for (const it of spItems) {
        const resp = segRespMap.get(it.id)
        const statusTag =
          resp?.cumplido === true ? '[OK]' : resp?.cumplido === false ? '[NO]' : '[PEND]'
        const statusColor =
          resp?.cumplido === true ? COLOR_TEAL : resp?.cumplido === false ? COLOR_DANGER : COLOR_MUTED

        const qLines = wrapText(it.pregunta, fontRegular, 9, contentWidth - 52)
        const blockH = Math.max(14, qLines.length * 13)
        ensureSpace(blockH + 4)

        page.drawText(statusTag, { x: MARGIN_X + 6, y, size: 8.5, font: fontBold, color: statusColor })
        for (let i = 0; i < qLines.length; i++) {
          page.drawText(qLines[i], { x: MARGIN_X + 48, y: y - i * 13, size: 9, font: fontRegular, color: COLOR_INK })
        }
        y -= blockH

        if (resp?.observacion && resp.observacion.trim()) {
          drawParagraph(`Obs.: ${resp.observacion.trim()}`, 8.5, fontRegular, COLOR_MUTED, 48)
        }
      }
      y -= 4
    }
  }

  // ── SECTION 5: SPARE PARTS USED (never showing monetary amounts) ──
  const repuestosUsados = (repRes.data ?? []) as {
    id: number
    cantidad: number
    material?: { nombre?: string; unidad_medida?: string } | { nombre?: string; unidad_medida?: string }[] | null
  }[]
  if (repuestosUsados.length > 0) {
    drawSectionTitle('5. Repuestos y materiales utilizados')
    for (const r of repuestosUsados) {
      const mat = Array.isArray(r.material) ? r.material[0] : r.material
      const nombre = safeText(mat?.nombre || 'Repuesto')
      const unidad = safeText(mat?.unidad_medida || 'und')
      drawParagraph(`- ${nombre}: ${r.cantidad} ${unidad}`, 9, fontRegular, COLOR_INK, 6)
    }
    y -= 4
  }

  // ── SECTION 6: FOLLOW-UP NOTES ──
  const notas = ((notasRes.data ?? []) as {
    contenido: string
    es_interna?: boolean
    created_at?: string
    usuario?: { nombre?: string } | { nombre?: string }[] | null
  }[]).filter((n) => !n.es_interna)

  if (notas.length > 0) {
    drawSectionTitle('6. Bitácora y notas de seguimiento')
    for (const n of notas) {
      const u = Array.isArray(n.usuario) ? n.usuario[0] : n.usuario
      const headerLine = `${safeText(u?.nombre || 'Usuario')} - ${formatDate(n.created_at)}`
      drawParagraph(headerLine, 8.5, fontBold, COLOR_MUTED, 4)
      drawParagraph(safeText(n.contenido), 9, fontRegular, COLOR_INK, 4)
      y -= 4
    }
  }

  // ── SECTION 7: PHOTOGRAPHIC EVIDENCE (up to 6 images) ──
  const adjuntos = (adjRes.data ?? []) as {
    id: number
    nombre_archivo: string
    ruta: string
    tipo_mime?: string | null
  }[]
  const photoItems: { ruta: string; label: string; mime?: string | null }[] = adjuntos
    .filter((a) => a.tipo_mime?.startsWith('image/') || /\.(png|jpe?g)$/i.test(a.nombre_archivo))
    .slice(0, 6)
    .map((a) => ({ ruta: a.ruta, label: a.nombre_archivo, mime: a.tipo_mime }))

  if (typeof ot.firma_foto_evidencia === 'string' && ot.firma_foto_evidencia.trim()) {
    photoItems.push({ ruta: ot.firma_foto_evidencia, label: 'Evidencia de cierre' })
  }

  if (photoItems.length > 0) {
    const embeddedPhotos: { img: PDFImage; label: string }[] = []
    for (const item of photoItems.slice(0, 6)) {
      const { data: blob } = await supabase.storage.from(BUCKET).download(item.ruta)
      if (!blob) continue
      const img = await embedImageSafe(pdfDoc, new Uint8Array(await blob.arrayBuffer()), item.mime)
      if (img) embeddedPhotos.push({ img, label: item.label })
    }

    if (embeddedPhotos.length > 0) {
      drawSectionTitle(`7. Evidencias fotográficas (${embeddedPhotos.length})`)
      const boxW = (contentWidth - 14) / 2
      const boxH = 130

      for (let i = 0; i < embeddedPhotos.length; i += 2) {
        ensureSpace(boxH + 26)
        const pair = embeddedPhotos.slice(i, i + 2)
        for (let col = 0; col < pair.length; col++) {
          const { img, label } = pair[col]
          const x = MARGIN_X + col * (boxW + 14)
          page.drawRectangle({
            x,
            y: y - boxH,
            width: boxW,
            height: boxH,
            color: COLOR_BG_SOFT,
            borderColor: COLOR_BORDER,
            borderWidth: 0.5,
          })
          const scale = Math.min((boxW - 8) / img.width, (boxH - 8) / img.height)
          const drawW = img.width * scale
          const drawH = img.height * scale
          page.drawImage(img, {
            x: x + (boxW - drawW) / 2,
            y: y - boxH + (boxH - drawH) / 2,
            width: drawW,
            height: drawH,
          })
          page.drawText(safeText(label).slice(0, 40), {
            x: x + 2,
            y: y - boxH - 12,
            size: 7.5,
            font: fontRegular,
            color: COLOR_MUTED,
          })
        }
        y -= boxH + 22
      }
    }
  }

  // ── SECTION 8: CLIENT CONFORMITY / SIGNATURE ──
  drawSectionTitle('8. Conformidad del cliente')
  ensureSpace(95)

  let firmaImg: PDFImage | null = null
  if (typeof ot.firma_cliente === 'string' && ot.firma_cliente.trim()) {
    const { data: sigBlob } = await supabase.storage.from(BUCKET).download(ot.firma_cliente)
    if (sigBlob) {
      firmaImg = await embedImageSafe(pdfDoc, new Uint8Array(await sigBlob.arrayBuffer()), 'image/png')
    }
  }

  if (firmaImg) {
    const sigBoxW = 170
    const sigBoxH = 64
    page.drawRectangle({
      x: MARGIN_X,
      y: y - sigBoxH,
      width: sigBoxW,
      height: sigBoxH,
      color: rgb(1, 1, 1),
      borderColor: COLOR_BORDER,
      borderWidth: 0.75,
    })
    const scale = Math.min((sigBoxW - 10) / firmaImg.width, (sigBoxH - 10) / firmaImg.height)
    const drawW = firmaImg.width * scale
    const drawH = firmaImg.height * scale
    page.drawImage(firmaImg, {
      x: MARGIN_X + (sigBoxW - drawW) / 2,
      y: y - sigBoxH + (sigBoxH - drawH) / 2,
      width: drawW,
      height: drawH,
    })

    const infoX = MARGIN_X + sigBoxW + 18
    page.drawText(`Firmado por: ${safeText(ot.firma_nombre_cliente || 'Cliente')}`, {
      x: infoX,
      y: y - 16,
      size: 9.5,
      font: fontBold,
      color: COLOR_INK,
    })
    if (ot.firma_documento_cliente) {
      page.drawText(`Documento: ${safeText(ot.firma_documento_cliente)}`, {
        x: infoX,
        y: y - 32,
        size: 9,
        font: fontRegular,
        color: COLOR_MUTED,
      })
    }
    page.drawText(`Fecha de cierre: ${formatDate(ot.fecha_cierre as string | null)}`, {
      x: infoX,
      y: y - 48,
      size: 9,
      font: fontRegular,
      color: COLOR_MUTED,
    })
    y -= sigBoxH + 12
  } else {
    drawParagraph('Sin firma de conformidad registrada al momento de emitir este informe.', 9, fontRegular, COLOR_MUTED)
  }

  // ── FOOTER: PAGE NUMBERS ON ALL PAGES ──
  const generatedStr = formatDate(new Date().toISOString())
  const totalPages = pages.length
  pages.forEach((p, idx) => {
    const footerY = Math.max(18, marginBottom - 26)
    p.drawText(`Orden ${codigoInterno} - Emitido el ${generatedStr}`, {
      x: MARGIN_X,
      y: footerY,
      size: 7.5,
      font: fontRegular,
      color: COLOR_MUTED,
    })
    const pageLabel = `Página ${idx + 1} de ${totalPages}`
    const labelW = fontRegular.widthOfTextAtSize(pageLabel, 7.5)
    p.drawText(pageLabel, {
      x: PAGE_W - MARGIN_X - labelW,
      y: footerY,
      size: 7.5,
      font: fontRegular,
      color: COLOR_MUTED,
    })
  })

  const pdfBytes = await pdfDoc.save()
  const safeFileCode = codigoInterno.replace(/[^a-zA-Z0-9_-]/g, '_')

  return new Response(Buffer.from(pdfBytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="Informe_${safeFileCode}.pdf"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  })
}
