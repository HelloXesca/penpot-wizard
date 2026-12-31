import { describe, it, expect, afterEach, vi } from 'vitest'
import { dispatchClientQuery } from '../dispatch'
import { handleLintDesign, waitForLayout } from '../lintHandlers'
import { configureLintPause } from '../lintPause'
import { ClientQueryType } from '../../types/types'
import { board, button, fakePenpot, group, page, rect, solid, text } from './beautyFixtures'

afterEach(() => {
  delete globalThis.penpot
  vi.useRealTimers()
})

// every kind of shape, texts with mixed values, flex boards, components, a masked group
const everything = () => page([
  board('S', 0, 0, 1000, 1000, [
    button('btn', { tx: 40 }),
    text('mx', 20, 300, 60, 20, { raw: { fontSize: 'mixed' }, range: { fontSize: 14 }, characters: 'Mixed' }),
    text('em', 20, 340, 60, 20, { raw: { fontSize: 'mixed' }, range: { fontSize: 'mixed' } }),
    board('flex', 300, 300, 200, 60, [rect('fa', 310, 310, 20, 20), rect('fb', 340, 310, 20, 20, { absolute: true })], { layout: 'flex', dir: 'row', justifyContent: 'center', alignItems: 'center' }),
    board('cp', 600, 300, 100, 40, [text('cpt', 620, 310, 30, 20)], { component: 'copy', componentRoot: true }),
    group('g', [rect('m1', 700, 500, 40, 40), rect('m2', 750, 500, 40, 40)], { masked: true }),
    rect('gr', 100, 600, 40, 40, { fills: [{ kind: 'gradient' }] }),
    text('low', 500, 600, 100, 20, { fills: [solid('#bbbbbb')], characters: 'Faint' }),
  ]),
])

describe('SRS-15 AC-10 the lint never writes', () => {
  for (const [label, selection] of [['no selection', []], ['a selection', ['btn']], ['a label selected', ['btn-t']]]) {
    it(`writes nothing with ${label}, and restores the flag`, async () => {
      const fake = fakePenpot(everything(), { selection })
      globalThis.penpot = fake.penpot
      const r = await handleLintDesign({ requestId: 'r1' })
      expect(r.success).toBe(true)
      expect(fake.log.writes).toEqual([])
      expect(fake.log.flagWrites).toEqual([true, false])
      expect(fake.flags.naturalChildOrdering).toBe(false)
    })
  }
  it('goes through the dispatcher without an undo block', async () => {
    const fake = fakePenpot(everything())
    globalThis.penpot = fake.penpot
    const r = await dispatchClientQuery(ClientQueryType.LINT_DESIGN, { requestId: 'r2' })
    expect(r.success).toBe(true)
    expect(r.payload.requestId).toBe('r2')
    expect(fake.log.calls).not.toContain('history.undoBlockBegin')
    expect(fake.log.writes).toEqual([])
  })
})

describe('SRS-15 AC-1 LINT_DESIGN (the plugin reads the tree, the panel lints it)', () => {
  it('returns the tree and its read facts, and echoes the request id', async () => {
    globalThis.penpot = fakePenpot(everything()).penpot
    const r = await handleLintDesign({ requestId: 'abc' })
    expect(Object.keys(r.payload).sort()).toEqual([
      'layout', 'libraryColours', 'msRead', 'msWait', 'pageBackground', 'requestId', 'scope', 'scopeLabel', 'shapes', 'tree', 'truncated', 'truncatedReason',
    ])
    expect(r.payload).toMatchObject({ requestId: 'abc', scopeLabel: 'On page "Page"', layout: 'ok', truncated: false, pageBackground: '#e8e9ea' })
    expect(r.payload.tree).toMatchObject({ isPage: true, id: 'page' })
    expect(JSON.parse(JSON.stringify(r.payload.tree))).toEqual(r.payload.tree)
  })
  it('reads the text fields only when the field groups ask for textBounds', async () => {
    const fake = fakePenpot(everything())
    globalThis.penpot = fake.penpot
    await handleLintDesign({})
    expect(fake.log.reads.textBounds).toBeUndefined()
    await handleLintDesign({ need: ['textBounds'] })
    expect(fake.log.reads.textBounds).toBeGreaterThan(0)
  })
  it('SRS-28 AC-8 FR-1.4: reads shadows when the field groups ask for them; an unknown group name is dropped', async () => {
    const fake = fakePenpot(everything())
    globalThis.penpot = fake.penpot
    await handleLintDesign({ need: ['nonsense'] })
    expect(fake.log.reads.shadows).toBeUndefined()
    await handleLintDesign({ need: ['shadows', 'nonsense'] })
    expect(fake.log.reads.shadows).toBeGreaterThan(0)
  })
  it('labels the scope of a selection and of shape ids', async () => {
    globalThis.penpot = fakePenpot(everything(), { selection: ['btn'] }).penpot
    expect((await handleLintDesign({})).payload.scopeLabel).toBe('In the selection')
    expect((await handleLintDesign({ shapeIds: ['btn', 'flex'] })).payload.scopeLabel).toBe('In 2 shapes')
    expect((await handleLintDesign({ scope: 'page' })).payload.scopeLabel).toBe('On page "Page"')
  })
  it('F-1: says which remembered ids still exist, at most 500', async () => {
    const fake = fakePenpot(everything())
    globalThis.penpot = fake.penpot
    const r = await handleLintDesign({ present: ['btn', 'gone', 'g', 7] })
    expect(r.payload.present).toEqual(['btn', 'g'])
    expect((await handleLintDesign({})).payload.present).toBeUndefined()
    const many = Array.from({ length: 600 }, () => 'btn')
    expect((await handleLintDesign({ present: many })).payload.present).toHaveLength(500)
    expect(fake.log.writes).toEqual([])
  })
  it('refuses bad input and reports an error with the request id', async () => {
    globalThis.penpot = fakePenpot(everything()).penpot
    const bad = await handleLintDesign({ requestId: 'q', shapeIds: 'nope' })
    expect(bad).toMatchObject({ success: false, payload: { requestId: 'q' } })
    expect(bad.message).toMatch(/^Error linting design: /)
    globalThis.penpot = { flags: {}, currentPage: null }
    const none = await handleLintDesign({ requestId: 'z' })
    expect(none).toMatchObject({ success: false, message: 'Error linting design: No current page', payload: { requestId: 'z', error: 'No current page' } })
  })
  it('does not walk below a hidden shape, and the write guard sees nested writes', async () => {
    const tree = page([board('S', 0, 0, 100, 100, [board('h', 0, 0, 50, 50, [rect('under', 0, 0, 5, 5)], { hidden: true })])])
    const fake = fakePenpot(tree)
    globalThis.penpot = fake.penpot
    const r = await handleLintDesign({})
    expect(JSON.stringify(r.payload.tree)).not.toContain('"under"')
    fake.byId.get('S').fills[0].fillColor = '#000000'
    expect(fake.log.writes.length).toBe(1)
  })
})

describe('SRS-15 AC-1 waitForLayout', () => {
  it('is missing without the function, ok when it resolves, timeout when it rejects', async () => {
    expect(await waitForLayout(500, {})).toBe('missing')
    expect(await waitForLayout(500, undefined)).toBe('missing')
    expect(await waitForLayout(500, { waitForLayoutUpdate: () => Promise.resolve() })).toBe('ok')
    expect(await waitForLayout(500, { waitForLayoutUpdate: () => Promise.reject(new Error('timeout')) })).toBe('timeout')
    expect(await waitForLayout(500, { waitForLayoutUpdate: () => { throw new Error('sync') } })).toBe('timeout')
  })
  it('gives timeout when it never settles', async () => {
    vi.useFakeTimers()
    const p = waitForLayout(500, { waitForLayoutUpdate: () => new Promise(() => {}) })
    await vi.advanceTimersByTimeAsync(600)
    expect(await p).toBe('timeout')
  })
  it('reports the layout status in the payload', async () => {
    globalThis.penpot = fakePenpot(everything(), { waitForLayoutUpdate: () => Promise.reject(new Error('timeout')) }).penpot
    expect((await handleLintDesign({})).payload.layout).toBe('timeout')
    globalThis.penpot = fakePenpot(everything()).penpot
    expect((await handleLintDesign({})).payload.layout).toBe('ok')
  })

})

describe('SRS-15 NFR-2 LINT_DESIGN reads large pages in steps', () => {
  const many = (n) => page([board('S', 0, 0, 40000, 100, Array.from({ length: n }, (_, i) => rect(`r${i}`, i * 6, 0, 5, 5)))])
  // each look at the clock costs `ms`, so every slice ends soon
  const slowClock = (ms) => {
    let t = 0
    return vi.spyOn(Date, 'now').mockImplementation(() => (t += ms))
  }

  it('SRS-15 NFR-2: a newer row request stops the older read', async () => {
    const clock = slowClock(50)
    globalThis.penpot = fakePenpot(many(100)).penpot
    const [older, newer] = await Promise.all([
      handleLintDesign({ requestId: 'a', row: true, readBudgetMs: 1600 }),
      handleLintDesign({ requestId: 'b', row: true, readBudgetMs: 1600 }),
    ])
    clock.mockRestore()
    expect(older.success).toBe(false)
    expect(older.payload.error).toMatch(/newer check/)
    expect(newer.success).toBe(true)
  })

  it('SRS-15 NFR-2: a read "in slices" pauses, and a row request does not stop it', async () => {
    const set = vi.fn((f) => setTimeout(f, 0))
    configureLintPause({ refs: { setTimeout: set } })
    const clock = slowClock(50)
    globalThis.penpot = fakePenpot(many(100)).penpot
    const [sliced, row] = await Promise.all([
      handleLintDesign({ requestId: 's', sliced: true, readBudgetMs: 1600 }),
      handleLintDesign({ requestId: 'r', row: true, readBudgetMs: 1600 }),
    ])
    expect(sliced.success).toBe(true)
    expect(row.success).toBe(true)
    set.mockClear()
    await handleLintDesign({ requestId: 's2', sliced: true, readBudgetMs: 1600 })
    expect(set).toHaveBeenCalled()
    clock.mockRestore()
    configureLintPause({ refs: {} })
  })

  it('SRS-15 NFR-2: 5,200 shapes with a slow clock: more than 0 read, truncated time', async () => {
    const clock = slowClock(10)
    globalThis.penpot = fakePenpot(many(5200)).penpot
    const r = await handleLintDesign({ requestId: 'big' })
    clock.mockRestore()
    expect(r.payload.shapes).toBeGreaterThanOrEqual(200)
    expect(r.payload.truncated).toBe(true)
    expect(r.payload.truncatedReason).toBe('time')
  })

  it('SRS-15 NFR-2: a request that is not the row\'s never pauses', async () => {
    const set = vi.fn((f) => setTimeout(f, 0))
    configureLintPause({ refs: { setTimeout: set } })
    const clock = slowClock(50)
    globalThis.penpot = fakePenpot(many(100)).penpot
    const tool = await handleLintDesign({ requestId: 't', readBudgetMs: 2000 })
    expect(tool.success).toBe(true)
    expect(set).not.toHaveBeenCalled()
    await handleLintDesign({ requestId: 'r', row: true })
    expect(set).toHaveBeenCalled()
    clock.mockRestore()
    configureLintPause({ refs: {} })
  })
})
