// Helpers shared by the export file cards and code blocks (SRS-10 FR-8).
import { safeFileName } from '@/plugin/api10/exportCode'

export const DOWNLOAD_HELP =
  'No file? Close and reopen the plugin, then choose Allow when Penpot asks for the new permissions.'

/** The parts of a generate-code result, in display order. */
export function codeParts(code) {
  if (!code) return []
  const markupLabel = code.markupType === 'svg' ? 'SVG' : 'HTML'
  const base = safeFileName(code.baseName || 'code')
  const parts = [
    { key: 'markup', label: markupLabel, text: code.markup, fileName: `${base}.${code.markupType === 'svg' ? 'svg' : 'html'}`, mediaType: code.markupType === 'svg' ? 'image/svg+xml' : 'text/html' },
    { key: 'css', label: 'CSS', text: code.css, fileName: `${base}.css`, mediaType: 'text/css' },
  ]
  if (typeof code.fontFaces === 'string') {
    parts.push({ key: 'fontFaces', label: 'font faces', text: code.fontFaces, fileName: `${base}-fonts.css`, mediaType: 'text/css' })
  }
  return parts.filter((p) => typeof p.text === 'string')
}

