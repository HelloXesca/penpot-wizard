import { describe, it, expect, afterEach, vi } from 'vitest'
import { handleCheckLayout, handleRenderPreview, previewScale } from '../reviewHandlers.js'
import { beginTouched, noteScriptCreated } from '../api10/touched.js'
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
    kids.forEach((k) => { k.parent = shape })
    byId.set(node.id, shape)
    return shape
  }
  const root = wrap(tree)
  const findShapes = ({ type }) => [...byId.values()].filter((shape) => shape.type === type && shape.id !== root.id)
  return { flags, currentPage: { root, getShapeById: (id) => byId.get(id) || null, findShapes } }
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

describe('SRS-41 check-layout with a cut-off mark', () => {
  const path = (id, x) => ({ id, name: id, type: 'path', x, y: 100, width: 24, height: 24, fills: solid })
  const icon = { id: 'icon', name: 'icon', type: 'group', x: 388, y: 100, width: 24, height: 24, children: [path('p', 388)] }
  const label = (id, x, y) => ({ id, name: id, type: 'text', x, y, width: 40, height: 10, fills: [{ fillColor: '#000' }] })
  const check = async (kids) => {
    globalThis.penpot = fakePenpot(page([view(kids)]))
    return handleCheckLayout({ shapeId: 'view' })
  }
  const LOOK = ' Repair each mark-clipped unless meant.'
  const NOTE = ' In this Penpot version, whether the layout was finished is unknown.'

  it('SRS-41 FR-3.1, FR-3.4: a warning, and the message says to look at it, with and without errors', async () => {
    const r = await check([label('t', 10, 10), icon])
    expect(r.payload.counts).toEqual({ errors: 0, warnings: 1 })
    expect(r.payload.issues).toEqual([expect.objectContaining({ type: 'mark-clipped', severity: 'warning', side: 'right', missing: 12 })])
    expect(r.message).toBe(`0 error(s) and 1 warning(s) in "View". Fix the errors, then check again.${LOOK}${NOTE}`)
    const bad = await check([label('t', 10, 10), bg, icon])
    expect(bad.message).toBe(`1 error(s) and 1 warning(s) in "View". Fix the errors, then check again.${LOOK}${NOTE}`)
  })

  it('SRS-41 FR-3.3: the issues of SRS-5 stay first with their 40 places', async () => {
    const texts = Array.from({ length: 45 }, (_, i) => label(`t${i}`, (i % 5) * 50, Math.floor(i / 5) * 12))
    const cover = { ...bg, width: 300, height: 200 }
    const without = await check([...texts, cover])
    const with_ = await check([...texts, cover, icon])
    expect(with_.payload.issues.slice(0, 40)).toEqual(without.payload.issues)
    expect(with_.payload.issues.slice(40).map((i) => i.type)).toEqual(['mark-clipped'])
    expect(with_.payload.counts).toEqual({ errors: 45, warnings: 1 })
  })

  it('SRS-41 FR-3.5: without a mark, the result and the message of before', async () => {
    const r = await check([bg, label('t', 10, 10)])
    expect(r).toEqual({
      success: true,
      message: `No layout issues found in "View" (3 shapes checked). Missing parts are not checked.${NOTE}`,
      payload: { shapeId: 'view', name: 'View', checked: 3, counts: { errors: 0, warnings: 0 }, issues: [], truncated: false, layoutSettled: 'unknown' },
    })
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

// SRS-42 AC-3: check-layout names loose parts only when it is asked to
describe('SRS-42 check-layout and loose parts', () => {
  const home = { id: 'view', name: 'View', type: 'board', x: 0, y: 0, width: 400, height: 500, fills: solid, children: [{ id: 'inner', name: 'Inner', type: 'board', x: 0, y: 0, width: 100, height: 100, children: [] }] }
  const parts = (count) => Array.from({ length: count }, (_, i) => ({ id: `p${i}`, name: `p${i}`, type: 'rectangle', x: 10, y: 120 + i * 20, width: 10, height: 10, fills: solid }))
  const check = async (count, payload, screen = home) => {
    const kids = parts(count)
    globalThis.penpot = fakePenpot(page([screen, ...kids]))
    // what the panel's own gate records for what a turn made
    const root = globalThis.penpot.currentPage.root
    root.children.forEach((c) => { c.parent = root })
    beginTouched({ turnId: count })
    noteScriptCreated(kids.map((k) => k.id))
    return handleCheckLayout(payload)
  }
  const loose = (r) => r.payload.issues.filter((i) => i.type === 'loose-part')

  it('SRS-42 FR-1.6: for a screen and the page, a warning with the message; not without the flag, nor for a board inside', async () => {
    for (const shapeId of ['view', undefined]) {
      const r = await check(1, { shapeId, loose: true })
      expect(loose(r)).toEqual([expect.objectContaining({ severity: 'warning', shape: { id: 'p0', name: 'p0' }, screens: [{ id: 'view', name: 'View' }] })])
      expect(r.payload.counts).toEqual({ errors: 0, warnings: 1 })
      expect(r.message).toContain('0 error(s) and 1 warning(s)')
      expect(r.message).toContain(' Repair each loose-part unless meant.')
    }
    expect(loose(await check(1, { shapeId: 'view' }))).toEqual([])
    expect(loose(await check(1, { shapeId: 'inner', loose: true }))).toEqual([])
  })

  it("SRS-42 FR-1.6: a checked screen with two large panels in it is still a screen, as for a Drawer's board", async () => {
    const panel = (id, x) => ({ id, name: id, type: 'board', x, y: 20, width: 400, height: 600, fills: solid, children: [] })
    const wide = { ...home, width: 1440, height: 900, children: [panel('left', 20), panel('right', 500)] }
    for (const [shapeId, n] of [['view', 1], [undefined, 0]]) expect(loose(await check(1, { shapeId, loose: true }, wide))).toHaveLength(n)
  })

  it('SRS-42 NFR-1: 7 parts: 5 listed, 7 counted, after the other issues', async () => {
    const without = await check(7, { shapeId: 'view' })
    const r = await check(7, { shapeId: 'view', loose: true })
    expect(r.payload.issues.slice(0, without.payload.issues.length)).toEqual(without.payload.issues)
    expect(loose(r)).toHaveLength(5)
    expect(r.payload).toMatchObject({ truncated: true, looseMore: 2, counts: { warnings: without.payload.counts.warnings + 7 } })
  })
})
