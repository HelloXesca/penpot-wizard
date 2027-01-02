// SRS-10 FR-8, NFR-5, NFR-6: exported files and generated code stay in the browser; the model
// gets names, sizes and capped code; the chat shows cards and code blocks with labelled buttons.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import ExportFileCards from '../ExportFileCards.jsx'
import GeneratedCodeBlocks from '../GeneratedCodeBlocks.jsx'
import { codeParts, DOWNLOAD_HELP } from '../exportCardHelpers'
import {
  $exportFiles, $generatedCode, addExportFiles, addGeneratedCode, clearExports, formatBytes, toBytes, MAX_CHAT_EXPORTS,
} from '@/stores/exportFilesStore'

const sendMock = vi.fn()
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: (...a) => sendMock(...a) }))

const { toolsExport, blockedExportTools, capForModel, codeToStoredOutput, MODEL_CODE_LIMIT } = await import('@/assets/tools/toolsExport')
const tool = (id) => [...toolsExport, ...blockedExportTools].find((t) => t.id === id)

beforeEach(() => {
  clearExports()
  sendMock.mockReset()
})

globalThis.IS_REACT_ACT_ENVIRONMENT = true
async function mount(el) {
  const div = document.createElement('div')
  document.body.appendChild(div)
  const root = createRoot(div)
  await act(async () => root.render(el))
  return { div, unmount: () => act(() => root.unmount()) }
}

describe('export tools (UI side)', () => {
  it('export-shapes keeps the bytes in the browser and gives the model names and sizes only', async () => {
    sendMock.mockResolvedValue({
      success: true,
      message: 'Exported 1 file(s)',
      payload: { files: [{ name: 'Home.png', size: 3, type: 'png', mediaType: 'image/png', scale: 1, data: new Uint8Array([1, 2, 3]) }], totalBytes: 3 },
    })
    const r = await tool('export-shapes').function({ shapeIds: ['b1'] }, { toolCallId: 'c1' })
    expect(sendMock).toHaveBeenCalledWith('EXPORT_SHAPES', { shapeIds: ['b1'], keepNotice: true }, { timeoutMs: 120000 })
    expect(r.success).toBe(true)
    expect(r.payload.files).toEqual([{ name: 'Home.png', size: 3, type: 'png', scale: 1 }])
    expect(JSON.stringify(r)).not.toMatch(/data|base64/)
    expect(r.message).toMatch(/ready to download: Home.png/)
    const kept = $exportFiles.get().c1.files[0]
    expect(kept).toMatchObject({ name: 'Home.png', size: 3, mediaType: 'image/png' })
    expect(kept.blob.size).toBe(3)
  })

  it('export-shapes passes a plugin failure on without bytes', async () => {
    sendMock.mockResolvedValue({ success: false, message: 'Penpot could not export "A" as PNG', payload: { error: 'x', files: [{ name: 'B.png', size: 2, type: 'png', data: new Uint8Array(2) }] } })
    const r = await tool('export-shapes').function({ shapeIds: ['a'] }, { toolCallId: 'c2' })
    expect(r.success).toBe(false)
    expect(r.payload.files).toEqual([{ name: 'B.png', size: 2, type: 'png' }])
    expect($exportFiles.get().c2).toBeUndefined()
  })

  it('a plugin timeout becomes a failure', async () => {
    sendMock.mockRejectedValue(new Error('Plugin did not respond to EXPORT_SHAPES within 120000 ms'))
    const r = await tool('export-shapes').function({ shapeIds: ['a'] }, { toolCallId: 'c3' })
    expect(r).toMatchObject({ success: false })
    expect(r.message).toMatch(/within 120000 ms/)
  })

  it('generate-code gives the model each part up to 32 KB, marked when cut, and keeps the full code', async () => {
    const css = 'a'.repeat(MODEL_CODE_LIMIT + 10)
    sendMock.mockResolvedValue({ success: true, payload: { shapes: [{ id: 's', name: 'Hero' }], markupType: 'html', markup: '<div></div>', css, fontFaces: '@font-face{}' } })
    const r = await tool('generate-code').function({ shapeIds: ['s'] }, { toolCallId: 'g1' })
    expect(r.payload.css).toEqual({ text: css.slice(0, MODEL_CODE_LIMIT), truncated: true, length: css.length })
    expect(r.payload.markup).toEqual({ text: '<div></div>', truncated: false, length: 11 })
    expect(r.message).toMatch(/Cut at 32 KB for you: css/)
    expect($generatedCode.get().g1).toMatchObject({ markupType: 'html', css, baseName: 'Hero' })
    const stored = codeToStoredOutput(r)
    expect(stored.payload.css).toEqual({ length: css.length, truncated: true })
    expect(JSON.stringify(stored)).not.toContain('<div>')
  })

  it('capForModel leaves short text alone', () => {
    expect(capForModel('abc', 5)).toEqual({ text: 'abc', truncated: false, length: 3 })
  })

  it('export-file is kept apart (blocked until S-7) and descriptions are short', () => {
    expect(toolsExport.map((t) => t.id)).toEqual(['export-shapes', 'generate-code'])
    expect(blockedExportTools.map((t) => t.id)).toEqual(['export-file'])
    for (const t of [...toolsExport, ...blockedExportTools]) expect(t.description.replace(/\s+/g, ' ').length).toBeLessThan(600)
  })
})

describe('store', () => {
  it(`keeps the newest ${MAX_CHAT_EXPORTS} exports`, () => {
    for (let i = 0; i < MAX_CHAT_EXPORTS + 3; i += 1) addExportFiles(`k${i}`, [{ name: 'a', size: 1, data: [1] }])
    const keys = Object.keys($exportFiles.get())
    expect(keys).toHaveLength(MAX_CHAT_EXPORTS)
    expect(keys[0]).toBe('k3')
  })
  it('formats sizes and accepts bytes in any form postMessage gives', () => {
    expect(formatBytes(512)).toBe('512 bytes')
    expect(formatBytes(2048)).toBe('2 KB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
    expect(toBytes({ 0: 1, 1: 2 })).toEqual(new Uint8Array([1, 2]))
  })
})

describe('file cards (NFR-6)', () => {
  it('one card per file with a labelled Download button', () => {
    addExportFiles('c1', [{ name: 'Home.png', size: 2048, mediaType: 'image/png', data: [1] }, { name: 'Home.pdf', size: 10, data: [1] }])
    const html = renderToStaticMarkup(<ExportFileCards toolCallId="c1" />)
    expect(html).toContain('aria-label="Download Home.png"')
    expect(html).toContain('aria-label="Download Home.pdf"')
    expect(html).toContain('2 KB')
    expect(html.match(/<button/g)).toHaveLength(2)
  })

  it('after a reload shows a note instead of cards', () => {
    expect(renderToStaticMarkup(<ExportFileCards toolCallId="gone" />)).toContain('not kept after a reload')
  })

  it('Download starts the download and then explains what to do if no file appears (FR-15.2)', async () => {
    addExportFiles('c1', [{ name: 'Home.png', size: 1, data: [1] }])
    const download = vi.fn(() => true)
    const { div, unmount } = await mount(<ExportFileCards toolCallId="c1" download={download} />)
    await act(async () => div.querySelector('button').click())
    expect(download).toHaveBeenCalledWith(expect.any(Blob), 'Home.png')
    expect(div.textContent).toContain(DOWNLOAD_HELP)
    await unmount()
  })

  it('a refused download says so', async () => {
    addExportFiles('c1', [{ name: 'Home.png', size: 1, data: [1] }])
    const { div, unmount } = await mount(<ExportFileCards toolCallId="c1" download={() => false} />)
    await act(async () => div.querySelector('button').click())
    expect(div.querySelector('[role="alert"]').textContent).toMatch(/^The download could not start/)
    await unmount()
  })
})

describe('code blocks (NFR-6)', () => {
  const code = { markupType: 'html', markup: '<div class="a"></div>', css: '.a{}', fontFaces: '@font-face{}', baseName: 'Hero / Big' }

  it('shows each part with Copy and Download buttons', () => {
    addGeneratedCode('g1', code)
    const html = renderToStaticMarkup(<GeneratedCodeBlocks toolCallId="g1" />)
    for (const label of ['Copy HTML', 'Copy CSS', 'Copy font faces', 'Download Hero - Big.html', 'Download Hero - Big.css', 'Download Hero - Big-fonts.css']) {
      expect(html).toContain(`aria-label="${label}"`)
    }
    expect(html).toContain('&lt;div class=&quot;a&quot;&gt;&lt;/div&gt;')
    expect(html).toContain('tabindex="0"')
  })

  it('svg markup without font faces', () => {
    expect(codeParts({ markupType: 'svg', markup: '<svg/>', css: '', baseName: 'Logo' }).map((p) => [p.label, p.fileName])).toEqual([
      ['SVG', 'Logo.svg'], ['CSS', 'Logo.css'],
    ])
  })

  it('Copy copies the full text and confirms', async () => {
    addGeneratedCode('g1', code)
    const copy = vi.fn(async () => true)
    const { div, unmount } = await mount(<GeneratedCodeBlocks toolCallId="g1" copy={copy} />)
    await act(async () => div.querySelector('[aria-label="Copy CSS"]').click())
    expect(copy).toHaveBeenCalledWith('.a{}')
    expect(div.querySelector('[role="status"]').textContent).toBe('CSS copied.')
    await unmount()
  })

  it('after a reload shows a note', () => {
    expect(renderToStaticMarkup(<GeneratedCodeBlocks toolCallId="gone" />)).toContain('not kept after a reload')
  })
})
