import { describe, it, expect, vi, afterEach } from 'vitest'
import { handleTrialsProbe, allComponents, RECORD_KEY, TRY_SHAPES } from '../e2eTrialsProbe'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'

const timers = { setTimeout: (f, ms) => setTimeout(f, ms) }

function board(id, children = []) {
  const b = {
    id, children: [], x: 0, y: 0, parent: null, fills: [],
    insertChild(i, s) { s.parent?.drop(s); b.children.splice(i, 0, s); s.parent = b },
    appendChild(s) { b.insertChild(b.children.length, s) },
    drop(s) { b.children = b.children.filter((c) => c !== s) },
  }
  children.forEach((c) => b.appendChild(c))
  return b
}

function fakePenpot() {
  const main = board('main')
  main.x = 30
  const screen = board('screen', [board('before'), main, board('after')])
  const home = board('home')
  const root = board('root', [screen, home])
  const find = (s, id) => (s.id === id ? s : s.children.map((c) => find(c, id)).find(Boolean))
  const data = {}
  const calls = []
  const component = { id: 'c1', name: 'Card', path: '', instance: () => board('copy'), mainInstance: () => main }
  return {
    calls,
    currentPage: { getShapeById: (id) => find(root, id) ?? null },
    history: { undoBlockBegin: () => { calls.push('begin'); return 1 }, undoBlockFinish: () => calls.push('finish') },
    library: { local: { components: [component] }, connected: [] },
    currentFile: { id: 'f1', setPluginData: (k, v) => { data[k] = v }, getPluginData: (k) => data[k] ?? '', validate: () => [{ code: 'x' }, { code: 'x' }] },
    waitForLayoutUpdate: vi.fn(async () => { calls.push('layout') }),
  }
}
const call = (payload, pp) => handleTrialsProbe(payload, pp, Date.now, timers)
const unit = { op: 'move', componentId: 'c1', unitId: 'main', homeId: 'home' }

describe('SRS-25 and SRS-26 trials probe', () => {
  it('SRS-25 T-6: the copy takes the place of the main, in one undo block with the record', async () => {
    const pp = fakePenpot()
    const out = await call({ ...unit, record: true }, pp)
    expect(out.payload).toMatchObject({ from: 'screen', copyId: 'copy', parentAfter: 'home' })
    const screen = pp.currentPage.getShapeById('screen')
    expect(screen.children.map((c) => c.id)).toEqual(['before', 'copy', 'after'])
    expect(screen.children[1].x).toBe(30)
    expect(JSON.parse(pp.currentFile.getPluginData(RECORD_KEY))).toEqual({ component: 'c1', copy: 'copy' })
    expect(pp.calls).toEqual(['begin', 'finish'])
  })

  it('SRS-25 T-6: with hold, the block closes only after the layout', async () => {
    const pp = fakePenpot()
    await call({ ...unit, hold: true }, pp)
    expect(pp.calls).toEqual(['begin', 'layout', 'finish'])
  })

  it('SRS-25 T-6: stopAfterCopy leaves the main where it was', async () => {
    const pp = fakePenpot()
    expect((await call({ ...unit, stopAfterCopy: true }, pp)).payload.parentAfter).toBe('screen')
  })

  it('SRS-26 U-1: counts every variant once and reports mains it cannot read', async () => {
    const pp = fakePenpot()
    const b = { id: 'v2', mainInstance: () => null }
    const a = { id: 'v1', isVariant: () => true, mainInstance: () => board('m', [{ id: 'p', type: 'path', d: 'M0 0', fills: [{}] }]) }
    a.variants = { variantComponents: () => [a, b] }
    pp.library.connected = [{ id: 'lib', components: [a] }]
    expect(allComponents(pp.library.connected[0]).map((c) => c.id)).toEqual(['v1', 'v2'])
    expect((await call({ op: 'read-mains', library: 'lib' }, pp)).payload).toMatchObject({ components: 2, layers: 2, paths: 1, pathChars: 4, noMain: 1, errors: 0 })
  })

  it('SRS-25 T-5: validate gives counts per code; bad calls answer, never throw', async () => {
    const pp = fakePenpot()
    expect((await call({ op: 'validate' }, pp)).payload).toMatchObject({ errors: 2, codes: { x: 2 } })
    expect((await call({ op: 'nope' }, pp)).success).toBe(false)
    expect((await call({ op: 'move', componentId: 'gone' }, pp)).success).toBe(false)
  })
})

describe('SRS-26 trial steps for strokes and token names', () => {
  const file = (pageName) => {
    const fake = createFakePenpot10()
    fake.penpot.currentPage.name = pageName
    return fake
  }

  it('SRS-26 U-3: link-stroke links the strokes in one block and keeps width, alignment and style', async () => {
    const fake = file('E2E strokes')
    const begun = fake.history.begun
    const out = await call({ op: 'link-stroke', count: 3 }, fake.penpot)
    expect(out.payload).toMatchObject({ linked: 3, failed: [], skipped: [] })
    expect(out.payload.fixed).toHaveLength(3)
    expect(out.payload.after[0]).toMatchObject({ width: 4, alignment: 'outer', style: 'dashed', ref: out.payload.colorId })
    expect(out.payload.before[0].ref).toBeNull()
    expect(fake.history.begun - begun).toBe(2) // the test layers, then the links
    expect(fake.history.open).toBe(0)
  })

  it('SRS-26 U-3: nothing is made on a page whose name does not start with "E2E"', async () => {
    const fake = file('Home')
    const out = await call({ op: 'link-stroke', count: 1 }, fake.penpot)
    expect(out.success).toBe(false)
    expect(fake.calls.filter((c) => c.startsWith('set:'))).toEqual([])
  })

  it('SRS-26 TR-1: use-token holds the block over the layout, and a second apply takes the token off', async () => {
    const fake = file('E2E tokens')
    const r = { id: 'r1', tokens: { fill: 'color.danger' } }
    const token = { name: 'radius.md' }
    r.applyToken = (t, props) => {
      for (const p of props) r.tokens = r.tokens[p] === t.name ? { fill: r.tokens.fill } : { ...r.tokens, [p]: t.name }
    }
    const penpot = { ...fake.penpot, history: fake.penpot.history, waitForLayoutUpdate: async () => {}, currentPage: { name: 'E2E tokens', getShapeById: () => r }, library: { local: { tokens: { sets: [{ active: true, tokens: [token] }] } } } }
    const out = await call({ op: 'use-token', shapeIds: [r.id], tokenName: 'radius.md', property: 'borderRadiusTopLeft', again: true }, penpot)
    expect(out.payload).toMatchObject({ layers: 1, readable: 1, again: { readable: 0 } })
    expect(out.payload.after[0].tokens).toEqual({ fill: 'color.danger', borderRadiusTopLeft: 'radius.md' })
    expect(out.payload.again.after[0].tokens).toEqual({ fill: 'color.danger' })
    expect(fake.history.open).toBe(0)
  })

  it('SRS-26 TR-2: text-style applies in one block and reads the six values and what is kept', async () => {
    const fake = file('E2E type')
    const text = fake.penpot.createText('Hello')
    const style = fake.penpot.library.local.createTypography()
    style.fontSize = '16'
    const begun = fake.history.begun
    const out = await call({ op: 'text-style', shapeIds: [text.id], typographyId: style.id, waitMs: 0 }, fake.penpot)
    expect(out.payload.after[0]).toMatchObject({ fontSize: '16', characters: 'Hello' })
    expect(out.payload.before[0].characters).toBe('Hello')
    expect(fake.history.begun - begun).toBe(1)
    expect(fake.history.open).toBe(0)
  })

  it('SRS-26 U-7: tokens-of gives the tokens of one layer', async () => {
    const fake = file('E2E tokens')
    const r = fake.penpot.createRectangle()
    fake.record(r.id).tokens = { fill: 'color.danger' }
    expect((await call({ op: 'tokens-of', shapeId: r.id }, fake.penpot)).payload).toEqual({ tokens: { fill: 'color.danger' } })
  })
})

describe('SRS-25 T-5 the steps for the design system check', () => {
  const fixture = (name) => {
    const f = createFakePenpot10()
    globalThis.penpot = f.penpot
    Object.defineProperty(f.penpot.currentFile, 'name', { value: name, configurable: true })
    return f.penpot
  }
  afterEach(() => { delete globalThis.penpot })

  it('SRS-25 T-5: ds-fixture makes the assets on an E2E file, and only there', async () => {
    expect((await call({ op: 'ds-fixture' }, fixture('My design'))).success).toBe(false)
    const pp = fixture('E2E health')
    const out = await call({ op: 'ds-fixture' }, pp)
    expect(out.payload).toMatchObject({ components: 7, colours: 5, textStyles: 2, tokens: 12, themes: 2, failed: [] })
    expect(pp.library.local.components.map((c) => c.mainInstance().parent.name).filter((n) => n === 'COMPONENTS')).toHaveLength(4)
    expect((await call({ op: 'ds-fixture' }, pp)).success).toBe(false)
  })

  it('SRS-25 T-5: ds-baseline refuses a file that is not an E2E one', async () => {
    expect(await call({ op: 'ds-baseline' }, fixture('My design'))).toMatchObject({ success: false, message: 'only on a file whose name starts with "E2E"' })
  })

  it('SRS-25 T-5: ds-baseline gives the time of each part', async () => {
    const pp = fixture('E2E health')
    await call({ op: 'ds-fixture' }, pp)
    const { payload } = await call({ op: 'ds-baseline' }, pp)
    expect(Object.keys(payload.parts)).toEqual(['names', 'tokens', 'extras', 'validate', 'home', 'places'])
    expect(payload.complete).toBe(true)
    expect(typeof payload.within300).toBe('boolean')
  })
})

describe('SRS-36 T-9: the screens, the reading, the kicks and the save of the lock', () => {
  const file = (name = 'E2E try') => {
    const fake = createFakePenpot10()
    Object.defineProperty(fake.penpot.currentFile, 'name', { get: () => name })
    globalThis.penpot = fake.penpot
    return fake.penpot
  }
  const probe = async (pp, op, args = {}) => {
    const out = await call({ op, ...args }, pp)
    if (!out.success) throw new Error(out.message)
    return out.payload
  }
  afterEach(() => { delete globalThis.penpot })

  it('each shape has its cells, spans and names', async () => {
    const pp = file()
    const shapes = Object.keys(TRY_SHAPES)
    const out = await probe(pp, 'ds-move-fixture', { shapes })
    expect(out.screens.map((s) => s.name)).toEqual(shapes.map((shape, i) => `S0${i + 1} ${shape}`))
    const cells = {}
    for (const [i, shape] of shapes.entries()) {
      const read = await probe(pp, 'ds-move-screen', { name: `S0${i + 1}` })
      cells[shape] = read.children.map((c) => (c.cell ? `${c.name} ${c.cell.row},${c.cell.column}${c.cell.columnSpan > 1 ? ` x${c.cell.columnSpan}` : ''}` : c.name)).sort()
      expect(read.home).toMatchObject({ name: 'COMPONENTS', w: 1200, h: 1200 })
    }
    expect(cells.g22).toEqual(['S01 / a 1,1', 'S01 / b 1,2', 'S01 / c 2,1'])
    expect(cells.g22full).toEqual(['S02 / a 1,1', 'S02 / b 1,2', 'S02 / c 2,1', 'box 2,2'])
    expect(cells.g13).toEqual(['S03 / a 1,1', 'S03 / b 1,2', 'S03 / c 1,3'])
    expect(cells.g33).toEqual(['S04 / a 1,1', 'S04 / b 2,2', 'S04 / c 3,1', 'box 1,3'])
    expect(cells.gspan).toEqual(['S05 / a 1,1 x2', 'S05 / b 1,3', 'S05 / c 2,1', 'box 2,2 x2'])
    expect(cells.flexfill).toEqual(['S06 / a', 'S06 / b', 'S06 / c', 'fill'])
    expect(cells.flextext).toEqual(['S07 / a', 'S07 / b', 'S07 / c'])
    expect(cells.plain).toEqual(['S08 / a', 'S08 / b'])
  })

  it('the new ops refuse a file that is not a test file', async () => {
    const pp = file('Design')
    for (const op of ['ds-move-screen', 'ds-move-kick', 'ds-move-save']) {
      expect((await call({ op, v: {} }, pp)).message).toMatch(/E2E/)
    }
  })

  it('each kick runs on the home and the screen and replies their rows', async () => {
    const pp = file()
    const { homeId, screens } = await probe(pp, 'ds-move-fixture', { shapes: ['g22'] })
    const read = await probe(pp, 'ds-move-screen', { id: screens[0].id })
    const unit = read.children[0]
    for (const kick of ['wait', 'same', 'cells', 'seat', 'place', 'gap']) {
      const out = await probe(pp, 'ds-move-kick', { kick, unitId: unit.id, copyId: unit.id, homeId, screenId: screens[0].id, box: unit })
      // the fake grid has no setRow
      expect(out.errors, kick).toEqual(kick === 'same' ? [expect.stringMatching(/^screen: /)] : [])
      expect(out.children).toHaveLength(3)
    }
  })

  it('ds-move-save times the save and clears its key', async () => {
    const pp = file()
    await probe(pp, 'ds-move-fixture', { shapes: ['plain'] })
    const out = await probe(pp, 'ds-move-save', { n: 2 })
    expect(out.rounds.map((r) => r.result)).toEqual(['ok', 'ok'])
    expect(out).toMatchObject({ idle: { result: 'ok' }, afterLayer: { result: 'ok' }, saved: { result: 'ok' } })
    expect(pp.currentFile.getSharedPluginData('penpot-ai-wizard', 'e2e.save')).toBeFalsy()
  })
})

describe('spikes 6.22 (SRS-37) and 6.27 (SRS-39)', () => {
  const e2ePage = (pp) => {
    const made = []
    pp.currentPage.name = 'E2E page'
    pp.createRectangle = () => { const r = {}; made.push(r); return r }
    return made
  }

  it('SRS-37 AC-6: undo-trial leaves its block open unless `finish`', async () => {
    const pp = fakePenpot()
    const made = e2ePage(pp)
    expect((await call({ op: 'undo-trial' }, pp)).payload).toEqual({ drawn: 3, closed: false })
    expect(made.map((r) => r.name)).toEqual(['E2E-U1', 'E2E-U2', 'E2E-U3'])
    expect(pp.calls).toEqual(['begin'])
    await call({ op: 'undo-trial', draw: 1, finish: true, holdMs: 1 }, pp)
    expect(pp.calls).toEqual(['begin', 'begin', 'finish'])
  })

  it('SRS-37 AC-6: with `listen`, the finish event marks the file and closes the block', async () => {
    const pp = fakePenpot()
    e2ePage(pp)
    let closed
    pp.on = (event, f) => { if (event === 'finish') closed = f }
    await call({ op: 'undo-trial', listen: true }, pp)
    closed()
    expect(pp.calls).toEqual(['begin', 'finish'])
    expect(pp.currentFile.getPluginData(RECORD_KEY)).toMatch(/^finish \d+/)
  })

  it('SRS-37 AC-14: build rests `pauseMs` every `everyMs`, inside one held block with `hold`', async () => {
    const pp = fakePenpot()
    const waits = []
    let t = 0
    const clock = () => (t += 10)
    const noWait = { setTimeout: (f, ms) => { waits.push(ms); f() } }
    expect((await handleTrialsProbe({ op: 'build', count: 0, hold: true }, pp, clock, noWait)).success).toBe(true)
    expect(pp.calls).toEqual(['begin', 'finish'])
    const layer = () => ({ resize() {}, appendChild() {} })
    for (const k of ['createBoard', 'createRectangle', 'createEllipse', 'createPath']) pp[k] = layer
    pp.library.local.createComponent = () => {}
    await handleTrialsProbe({ op: 'build', count: 3, sliceMs: 1, pauseMs: 500, everyMs: 1 }, pp, clock, noWait)
    expect(waits).toContain(500)
  })

  it('SRS-39 AC-2: style-link calls the way that is named, in one undo block', async () => {
    const pp = fakePenpot()
    const ways = []
    const shape = { applyTypography: () => ways.push('shape'), getRange: (a, b) => ({ a, b, applyTypography: () => ways.push(`range ${a}-${b}`) }) }
    const typography = { id: 't', applyToText: () => ways.push('style'), applyToTextRange: (r) => ways.push(`styleRange ${r.a}-${r.b}`) }
    pp.currentPage = { name: 'E2E page', getShapeById: () => shape }
    pp.library.connected = [{ id: 'lib', typographies: [typography] }]
    const link = (how) => call({ op: 'style-link', shapeIds: ['x'], typographyId: 't', libraryId: 'lib', how, start: 0, end: 6 }, pp)
    for (const how of ['shape', 'style', 'range', 'styleRange']) {
      expect((await link(how)).payload).toEqual({ layers: 1, hasApplyToText: true })
    }
    expect(ways).toEqual(['shape', 'style', 'range 0-6', 'styleRange 0-6'])
    expect(pp.calls.filter((c) => c === 'begin')).toHaveLength(4)
    expect((await link('toString')).message).toBe('unknown how')
  })

  it('SRS-39 AC-2: export-file replies the bytes of the plugin export', async () => {
    const pp = fakePenpot()
    pp.currentFile.export = vi.fn(async () => new Uint8Array([80, 75]))
    expect(Array.from((await call({ op: 'export-file' }, pp)).payload.bytes)).toEqual([80, 75])
    expect(pp.currentFile.export).toHaveBeenCalledWith('penpot')
  })
})
