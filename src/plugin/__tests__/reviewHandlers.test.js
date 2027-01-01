import { describe, it, expect, afterEach, vi } from 'vitest'
import { handleCheckLayout, handleRenderPreview, previewScale } from '../reviewHandlers.js'
import { dispatchClientQuery } from '../dispatch.js'
import { ClientQueryType } from '../../types/types.js'
import { functionTools } from '../../assets/tools/functionTools.js'
import { beautyTools } from '../../assets/tools/beautyTools.js'

afterEach(() => { delete globalThis.penpot })

// Fake Penpot whose `children` honours flags.naturalChildOrdering like the real API:
// true -> z-order bottom first; false -> top-most first (the legacy order).
function fakePenpot(tree) {
  const flags = { naturalChildOrdering: false }
  const byId = new Map()
  const wrap = (node) => {
    const kids = (node.children || []).map(wrap)
    const shape = { ...node, clipContent: node.clipContent, export: node.export }
    if (node.children) {
      Object.defineProperty(shape, 'children', { get: () => (flags.naturalChildOrdering ? kids : [...kids].reverse()) })
    }
    byId.set(node.id, shape)
    return shape
  }
  const root = wrap(tree)
  return { flags, currentPage: { root, getShapeById: (id) => byId.get(id) || null } }
}

const solid = [{ fillColor: '#ffffff' }]
const page = (children) => ({ id: 'root', name: 'Root', type: 'board', x: 0, y: 0, width: 2000, height: 2000, fills: [], clipContent: false, children })
const view = (children) => ({ id: 'view', name: 'View', type: 'board', x: 0, y: 0, width: 400, height: 300, fills: solid, children })
const label = { id: 'label', name: 'Label', type: 'text', x: 20, y: 20, width: 100, height: 24, fills: [{ fillColor: '#000' }] }
const bg = { id: 'bg', name: 'Card bg', type: 'rectangle', x: 0, y: 0, width: 200, height: 100, fills: solid }

describe('handleCheckLayout (CHECK_LAYOUT)', () => {
  it('reads children in real z-order: background above label is an error', async () => {
    globalThis.penpot = fakePenpot(page([view([label, bg])])) // listed bottom -> top
    const r = await handleCheckLayout({ shapeId: 'view' })
    expect(r.success).toBe(true)
    expect(r.payload.issues).toEqual([expect.objectContaining({ type: 'covered', shape: { id: 'label', name: 'Label' } })])
    expect(r.message).toMatch(/1 error/)
  })

  it('label above background is clean, and the flag is restored afterwards', async () => {
    globalThis.penpot = fakePenpot(page([view([bg, label])]))
    const r = await handleCheckLayout({ shapeId: 'view' })
    expect(r.payload.issues).toEqual([])
    expect(r.message).toMatch(/No layout issues/)
    expect(globalThis.penpot.flags.naturalChildOrdering).toBe(false)
  })

  it('checks the whole page when shapeId is omitted, and fails cleanly on an unknown id', async () => {
    globalThis.penpot = fakePenpot(page([view([label, bg])]))
    expect((await handleCheckLayout({})).payload.shapeId).toBe('root')
    const bad = await handleCheckLayout({ shapeId: 'nope' })
    expect(bad).toMatchObject({ success: false })
    expect(bad.message).toMatch(/not found/)
  })

  it('is reachable through dispatch', async () => {
    globalThis.penpot = fakePenpot(page([view([bg, label])]))
    const r = await dispatchClientQuery(ClientQueryType.CHECK_LAYOUT, { shapeId: 'view' })
    expect(r.success).toBe(true)
  })
})

describe('handleRenderPreview (RENDER_PREVIEW)', () => {
  it('previewScale keeps the longest side near maxSize, between 0.05x and 2x', () => {
    expect(previewScale(1440, 1770, 1024)).toBeCloseTo(1024 / 1770)
    expect(previewScale(200, 100, 1024)).toBe(2)
    expect(previewScale(100000, 10, 1024)).toBe(0.05)
    expect(previewScale(0, 0)).toBe(1)
  })

  it('exports a PNG at the computed scale and returns bytes plus size', async () => {
    const exportFn = vi.fn(async () => new Uint8Array([137, 80, 78, 71]))
    globalThis.penpot = fakePenpot(page([{ ...view([]), width: 2048, height: 1024, export: exportFn }]))
    const r = await dispatchClientQuery(ClientQueryType.RENDER_PREVIEW, { shapeId: 'view', maxSize: 1024 })
    expect(exportFn).toHaveBeenCalledWith({ type: 'png', scale: 0.5 })
    expect(r.success).toBe(true)
    expect(r.payload).toMatchObject({ shapeId: 'view', width: 1024, height: 512, mediaType: 'image/png' })
    expect(Array.from(r.payload.data)).toEqual([137, 80, 78, 71])
  })

  it('requires a shapeId and reports export failures', async () => {
    globalThis.penpot = fakePenpot(page([{ ...view([]), export: async () => { throw new Error('exporter down') } }]))
    expect((await handleRenderPreview({})).message).toMatch(/shapeId is required/)
    const r = await handleRenderPreview({ shapeId: 'view' })
    expect(r).toMatchObject({ success: false, payload: { error: 'exporter down' } })
  })
})

describe('SRS-15 FR-1.6: check-layout waits for the layout', () => {
  // Text drawn in the same script is 1 x 1 until Penpot has laid it out.
  const late = (waitForLayoutUpdate) => {
    const fake = fakePenpot(page([view([label, bg])]))
    const text = fake.currentPage.getShapeById('label')
    Object.assign(text, { width: 1, height: 1 })
    return { ...fake, waitForLayoutUpdate: waitForLayoutUpdate(() => Object.assign(text, { width: 100, height: 24 })) }
  }

  it('SRS-15 FR-1.6: finds covered text that was not laid out yet', async () => {
    globalThis.penpot = late((settle) => async () => { settle() })
    const r = await handleCheckLayout({ shapeId: 'view' })
    expect(r.payload.issues).toEqual([expect.objectContaining({ type: 'covered' })])
    expect(r.payload.layoutSettled).toBeUndefined()
    expect(r.message).not.toMatch(/had not finished/)
  })
  it('SRS-15 FR-1.6: says so when the layout did not settle in time', async () => {
    globalThis.penpot = late(() => () => Promise.reject(new Error('timeout')))
    const r = await handleCheckLayout({ shapeId: 'view' })
    expect(r.success).toBe(true)
    expect(r.payload.layoutSettled).toBe(false)
    expect(r.message).toMatch(/Penpot had not finished the layout/)
  })
})

describe('SRS-15 FR-1.6: Penpot without waitForLayoutUpdate (before 2.18)', () => {
  it('SRS-15 FR-1.6: says the layout state is unknown and does not ask to check again', async () => {
    globalThis.penpot = fakePenpot(page([view([bg, label])]))
    const r = await handleCheckLayout({ shapeId: 'view' })
    expect(r.message).toMatch(/whether the layout was finished is unknown/)
    expect(r.message).not.toMatch(/check again/i)
    expect(r.payload.layoutSettled).toBe('unknown')
  })
})

// SRS-37 U-7, the spike: the page check gets the layers and never the request
describe('SRS-37 FR-9: a screen with an asked part missing', () => {
  it('AC-10: the layout check finds nothing and says that missing parts are not checked', async () => {
    // the user asked for a title and a chart; only the title was drawn
    globalThis.penpot = fakePenpot(page([view([label])]))
    const r = await handleCheckLayout({ shapeId: 'view' })
    expect(r.message).toMatch(/^No layout issues found in "View" \(2 shapes checked\)\. Missing parts are not checked\./)
    expect(r.payload.counts).toEqual({ errors: 0, warnings: 0 })
  })

  it('neither check has an input that could carry what the user asked for', () => {
    const keys = [...functionTools, ...beautyTools].filter((t) => ['check-layout', 'beauty-check'].includes(t.id))
      .map((t) => [t.id, Object.keys(t.inputSchema.shape)])
    expect(keys).toEqual([['check-layout', ['shapeId']], ['beauty-check', ['shapeId']]])
  })
})
