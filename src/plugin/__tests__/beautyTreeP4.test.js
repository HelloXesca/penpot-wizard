import { describe, it, expect } from 'vitest'
import { lintDesign, neededFields } from '../beautyLint'
import { buildLintTree } from '../beautyTree'
import { handleLintDesign } from '../lintHandlers'
import { board, button, fakePenpot, page, rect, text } from './beautyFixtures'

const world = () =>
  page([
    board('S', 0, 0, 400, 300, [
      rect('r', 10, 10, 100, 60, { raw: { strokes: [{ strokeColor: '#abc', strokeOpacity: 0.5, strokeWidth: 2 }, { strokeColor: '#000000', strokeWidth: 0 }], tokens: { fill: 'primary', fontSize: '', borderRadius: 'r1' }, borderRadius: 6 }, borderRadius: 6 }),
      board('btn', 10, 100, 120, 40, [text('t', 20, 110, 40, 20)], { component: 'copy', componentRoot: true, componentId: 'cmp-1' }),
      board('inner', 10, 160, 120, 40, [], { component: 'copy', componentRoot: false, componentId: 'ignored' }),
      board('legacy', 10, 220, 120, 40, [], { component: 'copy', componentRoot: true }),
    ]),
  ])
const read = (need, extra = {}) => {
  const fake = fakePenpot(world(), extra)
  return { fake, build: buildLintTree(fake.penpot, { need, scope: 'page' }) }
}
const byId = (n, id) => (n.id === id ? n : n.children.map((c) => byId(c, id)).find(Boolean))

describe('SRS-15 AC-16 tree fields for B-5 to B-11', () => {
  it('reads each group only when asked for', () => {
    const none = read(['text'])
    expect(none.fake.log.reads.strokes).toBeUndefined()
    expect(none.fake.log.reads.tokens).toBeUndefined()
    expect(none.fake.log.calls.filter((c) => c.endsWith('.component')).length).toBe(1)
    expect(byId(none.build.root, 'btn').componentId).toBe('cmp-1')
    const some = read(['text', 'strokes', 'tokens', 'componentIds'])
    expect(some.fake.log.reads.strokes).toBeGreaterThan(0)
    expect(some.fake.log.reads.tokens).toBeGreaterThan(0)
  })
  it('reads strokes with a 3 digit hex, only with a width above zero', () => {
    const r = byId(read(['strokes']).build.root, 'r')
    expect(r.strokes).toEqual([{ color: '#aabbcc', opacity: 0.5, width: 2 }])
  })
  it('keeps token names with a value only', () => {
    expect(byId(read(['tokens']).build.root, 'r').tokens).toEqual(['fill', 'borderRadius'])
    expect(byId(read(['tokens']).build.root, 'btn').tokens).toBeUndefined()
  })
  it('reads the component id on component roots only, and survives a shape without component()', () => {
    const { root } = read(['componentIds']).build
    expect(byId(root, 'btn').componentId).toBe('cmp-1')
    expect(byId(root, 'inner').componentId).toBeUndefined()
    expect(byId(root, 'legacy').componentId).toBeUndefined()
    expect(byId(root, 'r').componentId).toBeUndefined()
  })
  it('reads the sizes of the library typographies as numbers', () => {
    const { build } = read(['library'], { library: { typographies: [{ fontSize: '16' }, { fontSize: '24.5' }, { fontSize: 'x' }, {}] } })
    expect(build.root.typographySizes).toEqual([16, 24.5])
    expect(read(['text']).build.root.typographySizes).toBeUndefined()
  })
  it('the LINT_DESIGN handler passes the new groups through to the tree', async () => {
    const fake = fakePenpot(world())
    globalThis.penpot = fake.penpot
    try {
      const res = await handleLintDesign({ need: ['strokes', 'tokens', 'componentIds'], scope: 'page' })
      expect(byId(res.payload.tree, 'r').strokes).toHaveLength(1)
      expect(byId(res.payload.tree, 'btn').componentId).toBe('cmp-1')
    } finally {
      delete globalThis.penpot
    }
  })
  it('AC-10: writes nothing with every group on', () => {
    const { fake } = read(['text', 'textBounds', 'layout', 'component', 'radius', 'library', 'strokes', 'tokens', 'componentIds'])
    expect(fake.log.writes).toEqual([])
    expect(fake.log.flagWrites.at(-1)).toBe(false)
  })
})

describe('SRS-15 AC-16 fix round: component ids, waitMs, key stability', () => {
  it('copies merge through the real tree builder without B-11 in the request', () => {
    const mk = (n, x) => button(`b${n}`, { x, y: 50, tx: 40, extra: { component: 'copy', componentRoot: true, componentId: 'btn', name: 'Buy button' } })
    const tree = page([board('S', 0, 0, 1000, 400, [mk(0, 20), mk(1, 220), mk(2, 420)])])
    const need = neededFields(['B-1'])
    expect(need).not.toContain('componentIds')
    const fake = fakePenpot(tree)
    const built = buildLintTree(fake.penpot, { need, scope: 'page' })
    const r = lintDesign(built.root, { rules: ['B-1'] })
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].copies).toBe(3)
  })
  it('the handler waits waitMs, clamped to 0..2000, default 500', async () => {
    const seen = []
    const fake = fakePenpot(world(), { waitForLayoutUpdate: (ms) => { seen.push(ms); return Promise.resolve() } })
    globalThis.penpot = fake.penpot
    try {
      await handleLintDesign({ scope: 'page' })
      await handleLintDesign({ scope: 'page', waitMs: 300 })
      await handleLintDesign({ scope: 'page', waitMs: 99999 })
      await handleLintDesign({ scope: 'page', waitMs: -5 })
    } finally {
      delete globalThis.penpot
    }
    expect(seen).toEqual([500, 300, 2000, 0])
  })
  it('a finding has the same key in page scope and in a selection scope (FR-21.2)', () => {
    const tree = page([board('S', 0, 0, 800, 400, [button('btn', { tx: 40 }), text('low', 400, 300, 100, 20, { fills: [{ kind: 'solid', color: '#bbbbbb', opacity: 1 }], characters: 'Faint' })])])
    const need = neededFields(['B-1', 'B-4'])
    const keys = (opts, sel) => {
      const fake = fakePenpot(tree, { selection: sel })
      const b = buildLintTree(fake.penpot, { need, ...opts })
      return lintDesign(b.root, { rules: ['B-1', 'B-4'], pageBackground: b.pageBackground }).findings.map((f) => `${f.rule}:${f.key}`).sort()
    }
    const page_ = keys({ scope: 'page' }, [])
    expect(page_).toHaveLength(2)
    expect(keys({ scope: 'auto' }, ['btn', 'low'])).toEqual(page_)
    expect(keys({ scope: 'auto' }, ['btn'])).toEqual(page_.filter((k) => k.startsWith('B-1')))
  })
})
