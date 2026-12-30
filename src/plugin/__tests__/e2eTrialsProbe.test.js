import { describe, it, expect, vi } from 'vitest'
import { handleTrialsProbe, allComponents, RECORD_KEY } from '../e2eTrialsProbe'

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
