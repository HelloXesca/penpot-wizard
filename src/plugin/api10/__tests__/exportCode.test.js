import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState } from '../turnState'
import { exportHandlers, safeFileName, MAX_EXPORT_BYTES } from '../exportCode'
import { API10_QUERY_TYPES as Q } from '../queryTypes'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => {
  delete globalThis.penpot
})

const call = (type, payload) => runGated(type, payload, exportHandlers[type].run, exportHandlers[type].gate)
const board = (name, extra = {}) => {
  const b = fake.penpot.createBoard()
  b.name = name
  for (const [k, v] of Object.entries(extra)) b[k] = v
  return b
}

describe('export-shapes (FR-8.1)', () => {
  it('exports each shape in the given format with names and sizes, bytes for the UI', async () => {
    const a = board('Home')
    const b = board('Card')
    const r = await call(Q.EXPORT_SHAPES, { shapeIds: [a.id, b.id], format: 'jpeg', scale: 2, suffix: '@2x' })
    expect(r.success).toBe(true)
    expect(r.payload.files.map((f) => [f.name, f.type, f.size, f.mediaType, f.scale])).toEqual([
      ['Home@2x.jpg', 'jpeg', 1500, 'image/jpeg', 2],
      ['Card@2x.jpg', 'jpeg', 1500, 'image/jpeg', 2],
    ])
    expect(r.payload.files[0].data).toBeInstanceOf(Uint8Array)
    expect(r.payload.totalBytes).toBe(3000)
    // one after another, never in parallel: two export calls in order
    expect(fake.calls.filter((c) => c === 'shape.export')).toHaveLength(2)
    expect(fake.history.begun).toBe(0) // read-only: no undo block
  })

  it('without format uses the shape export presets, and PNG 1x when it has none', async () => {
    const a = board('Icon', { exports: [{ type: 'svg', scale: 1 }, { type: 'png', scale: 2, suffix: '@2x' }] })
    const b = board('Plain')
    const r = await call(Q.EXPORT_SHAPES, { shapeIds: [a.id, b.id] })
    expect(r.payload.files.map((f) => f.name)).toEqual(['Icon.svg', 'Icon@2x.png', 'Plain.png'])
    expect(r.payload.files[2].defaulted).toBe(true)
  })

  it('makes file names safe and unique', async () => {
    const a = board('Nav / Top bar')
    const b = board('Nav / Top bar')
    const r = await call(Q.EXPORT_SHAPES, { shapeIds: [a.id, b.id], format: 'png' })
    expect(r.payload.files.map((f) => f.name)).toEqual(['Nav - Top bar.png', 'Nav - Top bar (2).png'])
    expect(safeFileName('')).toBe('export')
    expect(safeFileName('a\u0001b')).toBe('a-b')
  })

  it('reads shapes on other pages (export is a read)', async () => {
    const id = fake.shapeOn(fake.pages()[1].id, 'board', { name: 'Far' })
    const r = await call(Q.EXPORT_SHAPES, { shapeIds: [id], format: 'pdf' })
    expect(r.payload.files[0]).toMatchObject({ name: 'Far.pdf', size: 3000 })
  })

  it('refuses bad input and unknown shapes, exporting nothing', async () => {
    const a = board('A')
    expect((await call(Q.EXPORT_SHAPES, { shapeIds: [] })).success).toBe(false)
    expect((await call(Q.EXPORT_SHAPES, { shapeIds: Array.from({ length: 21 }, () => a.id) })).message).toMatch(/at most 20/)
    expect((await call(Q.EXPORT_SHAPES, { shapeIds: [a.id], format: 'gif' })).message).toMatch(/not supported/)
    expect((await call(Q.EXPORT_SHAPES, { shapeIds: [a.id], scale: 8 })).message).toMatch(/between 0.5 and 4/)
    const r = await call(Q.EXPORT_SHAPES, { shapeIds: [a.id, 'nope'] })
    expect(r.message).toMatch(/Shapes not found: nope/)
    expect(fake.calls).not.toContain('shape.export')
  })

  it('stops adding files past 25 MB and reports what it skipped', async () => {
    const a = board('Big')
    const b = board('Small')
    // fake gap: shape.export sizes are fixed; patch one shape to return a huge file
    const realA = fake.penpot.currentPage.getShapeById(a.id)
    const page = fake.penpot.currentPage
    const orig = page.getShapeById
    Object.defineProperty(fake.penpot, 'currentPage', {
      get: () => ({ ...page, getShapeById: (id) => (id === a.id ? { ...realA, id: a.id, name: 'Big', exports: [], export: () => Promise.resolve(new Uint8Array(MAX_EXPORT_BYTES)) } : orig.call(page, id)) }),
      configurable: true,
    })
    const r = await call(Q.EXPORT_SHAPES, { shapeIds: [a.id, b.id], format: 'png' })
    expect(r.payload.files.map((f) => f.name)).toEqual(['Big.png'])
    expect(r.payload.skipped).toEqual([{ shapeId: b.id, name: 'Small', type: 'png', reason: 'over the 25 MB limit per call' }])
  })

  it('names the shape and passes on a permission hint when Penpot refuses the export', async () => {
    const a = board('Locked')
    const page = fake.penpot.currentPage
    Object.defineProperty(fake.penpot, 'currentPage', {
      get: () => ({ ...page, getShapeById: () => ({ id: a.id, name: 'Locked', exports: [], export: () => Promise.reject(new Error("Plugin doesn't have 'content:read' permission")) }) }),
      configurable: true,
    })
    const r = await call(Q.EXPORT_SHAPES, { shapeIds: [a.id], format: 'png' })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/^Penpot could not export "Locked" as PNG/)
    expect(r.message).toMatch(/Reopen the plugin and allow the new permissions/)
  })
})

describe('export-file (FR-8.2, blocked on Penpot 2.20.1)', () => {
  it('reports the Penpot failure (S-5: No matching clause)', async () => {
    const r = await call(Q.EXPORT_FILE, { format: 'zip', libraries: 'merge' })
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/No matching clause/)
  })
  it('maps the library modes to the API values and returns the bytes', async () => {
    const seen = []
    const file = fake.penpot.currentFile
    Object.defineProperty(fake.penpot, 'currentFile', {
      get: () => ({ ...file, name: 'Shop', export: (t, m) => { seen.push([t, m]); return Promise.resolve(new Uint8Array(10)) } }),
      configurable: true,
    })
    for (const libraries of ['include', 'merge', 'detach', 'link-later']) await call(Q.EXPORT_FILE, { format: 'penpot', libraries })
    expect(seen.map((s) => s[1])).toEqual(['include-libraries', 'merge-libraries', 'detach-libraries', 'link-later'])
    const r = await call(Q.EXPORT_FILE, {})
    expect(r.payload.files[0]).toMatchObject({ name: 'Shop.penpot', size: 10, mediaType: 'application/octet-stream' })
    expect((await call(Q.EXPORT_FILE, { libraries: 'all' })).success).toBe(false)
  })
})

describe('generate-code (FR-8.3)', () => {
  it('returns the full markup, CSS and font faces', async () => {
    const a = board('Hero')
    const r = await call(Q.GENERATE_CODE, { shapeIds: [a.id] })
    expect(r.success).toBe(true)
    expect(r.payload).toMatchObject({ markupType: 'html', markup: '<div class="Hero"></div>', css: '.x { color: red; }', fontFaces: '@font-face { font-family: Inter; }' })
    expect(fake.calls).toEqual(expect.arrayContaining(['generateMarkup', 'generateStyle', 'generateFontFaces']))
  })
  it('svg markup, no font faces', async () => {
    const a = board('Logo')
    const r = await call(Q.GENERATE_CODE, { shapeIds: [a.id], markup: 'svg', fontFaces: false })
    expect(r.payload.markup).toBe('<svg></svg>')
    expect('fontFaces' in r.payload).toBe(false)
  })
  it('caps at 10 shapes and refuses unknown ids', async () => {
    const a = board('A')
    expect((await call(Q.GENERATE_CODE, { shapeIds: Array.from({ length: 11 }, () => a.id) })).message).toMatch(/at most 10/)
    expect((await call(Q.GENERATE_CODE, { shapeIds: ['x'] })).message).toMatch(/not found/)
  })
})
