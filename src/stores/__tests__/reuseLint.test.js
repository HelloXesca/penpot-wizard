// SRS-26: how often the libraries are read, when the index starts a lint, and the Reuse limit.
import '@/stores/__tests__/beautyMemoryStorage'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { lintDesign } from '@/plugin/beautyLint'
import { page, rect, solid } from '@/plugin/__tests__/beautyFixtures'
import { diffForLog } from '@/stores/beautyLog'
import { INDEX_LINT_MS, watchReuseIndex } from '@/stores/reuseSource'
import { configureMains, readMains } from '@/stores/reuseMainsStore'
import { projectIndex } from '@/stores/projectIndexStore'
import { groupIgnoreKey } from '@/utils/reuseIgnore'

const store = await import('@/stores/beautyLintStore')
const settings = await import('@/stores/settingsStore')
const { setOld } = await import('./guardrailsTestKit')

const asset = { type: 'colour', id: 'b', libraryId: 'acme', libraryName: 'Acme DS', name: 'Red', color: '#d92d20', opacity: 1 }

describe('SRS-26 libraries without the index', () => {
  let asked
  beforeEach(() => {
    store.__resetBeautyLint()
    setOld(settings)
    asked = []
    store.__setBeautyTransport(async (type, p) => {
      asked.push(!!p.libraries)
      return {
        success: true,
        payload: {
          requestId: p.requestId, tree: page([rect('a', 0, 0, 100, 40, { fills: [solid('#d92d20')] })]), scope: { kind: 'page', pageId: 'p', pageName: 'Home', shapeIds: [] },
          scopeLabel: 'On page', shapes: 2, truncated: false, msRead: 1, msWait: 0, layout: 'ok', libraryColours: [],
          ...(p.libraries ? { libraries: [{ id: 'acme', name: 'Acme DS', colours: [{ id: 'b', path: '', name: 'Red', color: '#d92d20', opacity: 1 }] }] } : {}),
        },
      }
    })
  })
  afterEach(() => store.__resetBeautyLint())
  const r1 = () => store.$beautyLint.get().result.findings.filter((f) => f.rule === 'R-1')

  it('NFR-1: they are read once, kept for later checks, and read again on Check again', async () => {
    await store.checkAgain()
    await store.checkAgain()
    expect(r1()).toHaveLength(1)
    expect(asked).toEqual([true, false])
    await store.checkAgain({ freshLibraries: true })
    expect(asked).toEqual([true, false, true])
  })

  it('AC-10 (FR-4.6): Check again reads the lists of connected libraries before it checks, a plain check does not', async () => {
    const order = []
    const spy = vi.spyOn(projectIndex, 'refreshLists').mockImplementation(async () => { order.push(`lists:${asked.length}`) })
    await store.checkAgain()
    expect(order).toEqual([])
    await store.checkAgain({ freshLibraries: true })
    expect(order).toEqual(['lists:1'])
    expect(asked).toHaveLength(2)
    spy.mockRestore()
  })

  it('AC-10 (FR-4.6): Check again reads the components of a library that only the check itself found', async () => {
    const read = []
    configureMains({ send: async (type, p) => { read.push(p.libraryId); return { success: true, payload: { items: [], next: null, total: 0, capped: false } } }, done: () => {}, isTurn: () => false })
    await readMains({ localId: 'this' })
    expect(read).toEqual([null])
    await store.checkAgain({ freshLibraries: true })
    await vi.waitFor(() => expect(read).toContain('acme'))
  })

  it('NFR-1: the baseline of a turn does not read them', async () => {
    await store.lintNow({ scope: 'page', readLibraries: false })
    expect(asked).toEqual([false])
  })
})

describe('SRS-26 FR-4.6 a change of the index starts a lint', () => {
  afterEach(() => vi.useRealTimers())

  it('AC-10: once for a change, not for progress alone, and at most every few seconds', () => {
    vi.useFakeTimers()
    let listener
    let index = null
    const seen = vi.fn()
    watchReuseIndex(seen, { read: () => index, store: { listen: (f) => { listener = f; return () => {} } } })
    listener()
    expect(seen).not.toHaveBeenCalled()
    index = { sources: ['a'] }
    listener()
    listener()
    expect(seen).toHaveBeenCalledTimes(1)
    index = { sources: ['a', 'b'] }
    listener()
    index = { sources: ['a', 'b', 'c'] }
    listener()
    expect(seen).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(INDEX_LINT_MS)
    expect(seen).toHaveBeenCalledTimes(2)
  })
})

describe('SRS-26 FR-1.6 the Reuse limit', () => {
  const nodes = Array.from({ length: 5 }, (_, i) => rect(`r${i}`, i * 110, 0, 100, 40, { fills: [solid(i < 3 ? '#d92d20' : '#0000ff')] }))
  const blue = { ...asset, id: 'blue', color: '#0000ff' }

  it('AC-10 (FR-4.5): what a group entry hides does not use up the limit', () => {
    const run = (ignored) => lintDesign(page(nodes), {
      rules: ['R-1'], maxReuse: 2, reuse: { colours: [asset, blue], tokens: [] },
      freeReuse: (f) => !!ignored[groupIgnoreKey({ rule: f.rule, level: f.level, asset: f.asset, pageId: 'p' })],
    })
    const listed = (res) => res.findings.map((f) => f.shapes[0].id).sort()
    expect(listed(run({}))).toHaveLength(2)
    const key = groupIgnoreKey({ rule: 'R-1', level: 'warning', asset, pageId: 'p' })
    expect(listed(run({ [key]: {} }))).toEqual(['r0', 'r1', 'r2', 'r3', 'r4'])
  })

  it('SRS-15 FR-8.1: a finding that a limit cut is not counted as fixed', () => {
    const f = { key: 'k', rule: 'R-1', shapes: [{ id: 'a' }], owner: { id: 'u' } }
    const scope = { kind: 'page', pageId: 'p' }
    const next = { scope, findings: [], rules: ['R-1'], present: ['a'] }
    expect(diffForLog({ prev: { scope, findings: [f] }, next }).fixed).toHaveLength(1)
    expect(diffForLog({ prev: { scope, findings: [f] }, next: { ...next, cut: [{ key: 'k' }] } }).fixed).toEqual([])
  })
})

describe('SRS-26 FR-4.5 the log', () => {
  beforeEach(() => { store.__resetBeautyLint(); setOld(settings) })
  afterEach(() => store.__resetBeautyLint())

  it('SRS-15 FR-8.1: a place that left while its group was ignored is not counted as fixed', async () => {
    const f = { key: 'k1', rule: 'R-1', level: 'warning', asset, shapes: [{ id: 'a' }], owner: { id: 'u' }, measured: {} }
    let findings = [f]
    store.setLintRunner(async (req) => ({ requestId: req.requestId, scope: { kind: 'page', pageId: 'p', pageName: 'Home' }, checked: 1, skipped: {}, findings, units: [], truncated: false, dropped: 0, present: ['a'], rules: ['R-1'] }))
    await store.checkAgain()
    store.ignoreGroupOnPage({ findings: [f] }, 'hide')
    findings = []
    await store.checkAgain()
    expect(store.$beautyLogView.get().file['R-1'].warning.fixed).toBe(0)
  })
})

describe('SRS-26 libraries of another file', () => {
  it('NFR-1: a read that was under way when the file changed is not kept', async () => {
    const { forgetLibraries, reuseDeps } = await import('@/stores/reuseSource')
    forgetLibraries()
    const under = reuseDeps()
    forgetLibraries()
    under.keep([{ id: 'old', name: 'Old file library', colours: [] }])
    expect(reuseDeps()).toMatchObject({ needsLibraries: true, libraries: null })
    reuseDeps().keep([])
    expect(reuseDeps().needsLibraries).toBe(false)
    forgetLibraries()
  })
})

describe('SRS-26 FR-4.6 Check again with project search on', () => {
  beforeEach(() => { store.__resetBeautyLint(); setOld(settings) })
  afterEach(() => { store.__resetBeautyLint(); vi.restoreAllMocks() })

  it('AC-10: reads the lists, then the libraries of the index, then checks', async () => {
    const order = []
    vi.spyOn(projectIndex, 'refreshLists').mockImplementation(async () => { order.push('lists') })
    vi.spyOn(projectIndex, 'recheckLibraries').mockImplementation(async () => { order.push('libraries') })
    store.__setBeautyTransport(async () => { order.push('lint'); return { success: false, payload: {} } })
    await store.checkAgain({ freshLibraries: true })
    expect(order).toEqual(['lists', 'libraries', 'lint'])
  })
})
