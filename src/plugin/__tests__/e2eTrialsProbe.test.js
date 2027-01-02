import { describe, it, expect, afterEach } from 'vitest'
import { handleTrialsProbe, allComponents, TRY_SHAPES } from '../e2eTrialsProbe'
import { createFakePenpot10 } from '../api10/testing/fakePenpot10'

const timers = { setTimeout: (f, ms) => setTimeout(f, ms) }

const fakePenpot = () => ({
  library: { local: { components: [] }, connected: [] },
  currentPage: { name: 'Home', getShapeById: () => null },
  currentFile: { id: 'f1', validate: () => [{ code: 'x' }, { code: 'x' }] },
})
const call = (payload, pp) => handleTrialsProbe(payload, pp, Date.now, timers)

describe('SRS-25 and SRS-26 trials probe', () => {
  it('SRS-26 U-1: allComponents counts every variant once', async () => {
    const pp = fakePenpot()
    const b = { id: 'v2' }
    const a = { id: 'v1', isVariant: () => true }
    a.variants = { variantComponents: () => [a, b] }
    pp.library.connected = [{ id: 'lib', components: [a] }]
    expect(allComponents(pp.library.connected[0]).map((c) => c.id)).toEqual(['v1', 'v2'])
  })

  it('SRS-25 T-5: validate gives counts per code; bad calls answer, never throw', async () => {
    const pp = fakePenpot()
    expect((await call({ op: 'validate' }, pp)).payload).toMatchObject({ errors: 2, codes: { x: 2 } })
    expect((await call({ op: 'nope' }, pp)).success).toBe(false)
    expect((await call({ op: 'text-style', shapeIds: ['gone'] }, pp)).success).toBe(false)
  })
})

describe('SRS-26 trial step for text styles', () => {
  const file = (pageName) => {
    const fake = createFakePenpot10()
    fake.penpot.currentPage.name = pageName
    return fake
  }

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
