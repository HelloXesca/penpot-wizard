import { describe, it, expect, afterEach } from 'vitest'
import { runLint } from '../beautyLintClient'
import { ClientQueryType } from '../../types/types'
import { dispatchClientQuery } from '../../plugin/dispatch'
import { noteRollback, takeRollbackNotice, resetTurnState } from '../../plugin/api10/turnState'
import { DEFAULT_RULE_IDS } from '../../plugin/beautyLint'
import { handleLintDesign } from '../../plugin/lintHandlers'
import { board, button, fakePenpot, page, rect, solid, text } from '../../plugin/__tests__/beautyFixtures'

afterEach(() => { delete globalThis.penpot })

const sent = []
const send = async (type, payload) => { sent.push({ type, payload }); return handleLintDesign(payload) }
const world = () => page([
  board('S', 0, 0, 1000, 1000, [
    button('btn', { tx: 40 }),
    text('low', 500, 300, 100, 20, { fills: [solid('#bbbbbb')], characters: 'Faint' }),
  ]),
])

describe('SRS-15 AC-1 runLint (plugin reads, panel lints)', () => {
  it('returns the full FR-1.2 payload end to end', async () => {
    const fake = fakePenpot(world())
    globalThis.penpot = fake.penpot
    const r = await runLint({ requestId: 'r1' }, { send })
    expect(Object.keys(r).sort()).toEqual([
      'checked', 'dropped', 'findings', 'layout', 'message', 'ms', 'msRead', 'msRules', 'msWait', 'requestId', 'reuse', 'rules', 'scope', 'scopeLabel', 'skipped', 'truncated', 'truncatedReason', 'units',
    ])
    expect(r).toMatchObject({ requestId: 'r1', scopeLabel: 'On page "Page"', layout: 'ok', rules: DEFAULT_RULE_IDS })
    expect(r.message).toMatch(/^\d+ warnings? and \d+ hints? on page "Page" \(\d+ shapes checked\)\.$/)
    const f = r.findings.find((x) => x.rule === 'B-1')
    expect(f).toMatchObject({ message: '"Buy" is 4 px right of centre in "Button"', fix: { dx: -4 } })
    expect(r.findings.some((x) => x.rule === 'B-4')).toBe(true)
    expect(r.ms).toBeCloseTo(r.msRead + r.msRules, 5)
    expect(fake.log.writes).toEqual([])
  })
  it('asks the plugin only for the field groups of the rules, and limits the run', async () => {
    sent.length = 0
    globalThis.penpot = fakePenpot(world()).penpot
    const r = await runLint({ rules: ['B-4', 'B-99'] }, { send })
    expect(sent[0].payload.need).toEqual(['text'])
    expect(r.rules).toEqual(['B-4'])
    expect(new Set(r.findings.map((f) => f.rule))).toEqual(new Set(['B-4']))
  })
  it('marks text geometry findings stale when the layout did not settle, and passes present through', async () => {
    const fake = fakePenpot(world(), { waitForLayoutUpdate: () => Promise.reject(new Error('timeout')) })
    globalThis.penpot = fake.penpot
    const r = await runLint({ rules: ['B-1'], present: ['btn', 'gone'] }, { send })
    expect(r.layout).toBe('timeout')
    expect(r.findings.length).toBeGreaterThan(0)
    expect(r.findings.every((f) => f.stale === true)).toBe(true)
    expect(r.present).toEqual(['btn'])
  })
  it('throws the plugin error', async () => {
    globalThis.penpot = { flags: {}, currentPage: null }
    await expect(runLint({}, { send })).rejects.toThrow('No current page')
  })
  it('gives the same units whichever rules run', async () => {
    globalThis.penpot = fakePenpot(world()).penpot
    const all = await runLint({}, { send })
    const none = await runLint({ rules: ['B-4'] }, { send })
    expect(none.units.map((u) => [u.id, u.role])).toEqual(all.units.map((u) => [u.id, u.role]))
    expect(rect).toBeTypeOf('function')
  })
})

describe('SRS-15 AC-6 runLint for the panel', () => {
  it('SRS-15 AC-6 R-1: every LINT_DESIGN is marked fromPanel so it does not take the rollback notice', async () => {
    sent.length = 0
    globalThis.penpot = fakePenpot(world()).penpot
    await runLint({}, { send })
    expect(sent[0].payload.fromPanel).toBe(true)
  })
  it('SRS-15 AC-6 R-1: through the real dispatch and gate, a panel lint leaves the rollback notice for the next tool', async () => {
    resetTurnState()
    globalThis.penpot = fakePenpot(world()).penpot
    noteRollback()
    await runLint({}, { send: (type, payload) => dispatchClientQuery(type, payload) })
    expect(takeRollbackNotice()).toMatch(/Penpot undid recent changes/)
    resetTurnState()
  })
  it('SRS-15 AC-6: no plugin or no tree gives a clear error, not a TypeError', async () => {
    await expect(runLint({}, { send: async () => ({ success: true, payload: { pluginUnavailable: true } }) })).rejects.toThrow('The plugin is not connected')
    await expect(runLint({}, { send: async () => ({ success: true, payload: {} }) })).rejects.toThrow('The plugin sent no design tree')
  })
})

describe('SRS-16 AC-9 FR-9.5 withTree (the fingerprint and the screen of a shape)', () => {
  it('SRS-16 AC-9 FR-9.5: the reply holds the tree only when asked, and the plugin never gets the flag', async () => {
    sent.length = 0
    globalThis.penpot = fakePenpot(world()).penpot
    const plain = await runLint({ requestId: 'r1' }, { send })
    expect('tree' in plain).toBe(false)
    const asked = await runLint({ requestId: 'r2', withTree: true }, { send })
    expect(asked.tree).toMatchObject({ id: 'page', type: 'board' })
    expect(asked.tree.children[0].id).toBe('S')
    expect(sent).toHaveLength(2)
    for (const s of sent) expect('withTree' in s.payload).toBe(false)
    expect(Object.keys(asked).filter((k) => !(k in plain))).toEqual(['tree'])
  })
})

describe('SRS-15 FR-5.1: runLint passes on what was cut', () => {
  it('SRS-15 FR-5.1: the cut findings come with the reply', async () => {
    globalThis.penpot = fakePenpot(world()).penpot
    const r = await runLint({}, { send, options: { maxFindings: 1 } })
    expect(r.dropped).toBeGreaterThan(0)
    expect(r.cut).toHaveLength(r.dropped)
    expect(r.cut[0]).toEqual({ rule: expect.any(String), level: expect.any(String), key: expect.any(String) })
  })
})

describe('SRS-26 FR-5.3 a part something points at', () => {
  it('AC-12: the check asks once who points at the candidates, and that finding has the reason', async () => {
    const asked = []
    const note = (id) => ({ id, componentId: 'k', libraryId: 'l', libraryName: 'Acme DS', name: 'Card' })
    const node = (id, x) => ({ id, name: id, type: 'board', x, y: 0, width: 10, height: 10, fills: [], children: [] })
    const reply = {
      tree: { id: 'root', name: 'Page', type: 'board', isPage: true, x: 0, y: 0, width: 100, height: 100, fills: [], children: [node('a', 0), node('b', 20)] },
      scope: { pageId: 'p' }, scopeLabel: 'Page', msRead: 0, detached: [note('a'), note('b')],
    }
    const send = async (type, payload) => {
      if (type !== ClientQueryType.READ_POINTED) return { success: true, payload: reply }
      asked.push(payload.ids)
      return { success: true, payload: { ids: ['b'] } }
    }
    const { findings } = await runLint({ rules: ['R-5'] }, { send })
    expect(asked).toEqual([['a', 'b']])
    expect(findings.map((f) => [f.shapes[0].id, f.action.unavailable])).toEqual([['a', null], ['b', 'An interaction elsewhere on the page points at this part.']])
  })
})

describe('SRS-15 NFR-2 a read in slices', () => {
  it('passes "sliced" on to the plugin, and nothing when it is not asked for', async () => {
    const sent = []
    const send = async (type, payload) => { sent.push(payload); return { success: false, payload: { error: 'x' } } }
    await expect(runLint({ sliced: true }, { send })).rejects.toThrow()
    await expect(runLint({}, { send })).rejects.toThrow()
    expect(sent[0].sliced).toBe(true)
    expect(sent[1]).not.toHaveProperty('sliced')
  })
})
