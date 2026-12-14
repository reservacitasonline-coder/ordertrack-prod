import { PDFDocument } from 'pdf-lib'

export interface PdfValidationResult {
  valid: boolean
  reason?: string
  pageCount?: number
}

// Patrones de contenido activo o acciones ejecutables en PDFs (riesgo de XSS / ejecución local)
const DANGEROUS_PDF_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'JavaScript embebido', regex: /\/JavaScript\b/i },
  { label: 'Acción JS embebida', regex: /\/JS\b/ },
  { label: 'Acción Launch', regex: /\/Launch\b/i },
  { label: 'Acción automática OpenAction', regex: /\/OpenAction\b/i },
  { label: 'Acciones adicionales (AA)', regex: /\/AA\b/ },
  { label: 'Contenido RichMedia', regex: /\/RichMedia\b/i },
  { label: 'Archivos incrustados (EmbeddedFile)', regex: /\/EmbeddedFile\b/i },
]

export async function validarPdfSeguro(bytes: Uint8Array): Promise<PdfValidationResult> {
  if (bytes.length < 8) {
    return { valid: false, reason: 'El archivo PDF está vacío o incompleto.' }
  }

  // Magic bytes %PDF-
  const isPdfHeader =
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46 &&
    bytes[4] === 0x2d
  if (!isPdfHeader) {
    return { valid: false, reason: 'La cabecera del archivo no corresponde a un PDF válido.' }
  }

  // Inspección de tokens peligrosos en el flujo binario (latin1 preserva bytes 1:1)
  const rawAscii = Buffer.from(bytes).toString('latin1')
  for (const check of DANGEROUS_PDF_PATTERNS) {
    if (check.regex.test(rawAscii)) {
      return {
        valid: false,
        reason: `El PDF contiene elementos activos no permitidos (${check.label}).`,
      }
    }
  }

  // Validación estructural con pdf-lib (rechaza PDFs corruptos o cifrados)
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: false })
    const pageCount = doc.getPageCount()
    if (pageCount < 1) {
      return { valid: false, reason: 'El archivo PDF no contiene páginas.' }
    }
    return { valid: true, pageCount }
  } catch {
    return {
      valid: false,
      reason: 'El archivo PDF está dañado o protegido con contraseña.',
    }
  }
}
