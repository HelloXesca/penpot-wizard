import { describe, it, expect } from 'vitest'
import { analyzeLayout } from '../layoutCheck'
import { buildLintTree, buildLintTreeSteps, readNode, withNaturalOrder } from '../beautyTree'
import { board, button, ellipse, group, page, rect, solid, text } from './beautyFixtures'
import { fakePenpot } from './beautyFixtures'

const NEED = ['text', 'textBounds', 'layout', 'component']
const build = (tree, opts = {}, fakeOpts = {}) => {
  const fake = fakePenpot(tree, fakeOpts)
  return { fake, result: buildLintTree(fake.penpot, { need: NEED, ...opts }) }
}
const ids = (n) => n.children.map((c) => c.id)
const find = (n, id) => (n.id === id ? n : n.children.map((c) => find(c, id)).find(Boolean))

describe('SRS-15 AC-1 lint tree', () => {
  it('reads children in paint order and restores the flag, also when a read throws', () => {
    const tree = page([board('S', 0, 0, 100, 100, [rect('a', 0, 0, 10, 10), rect('b', 20, 0, 10, 10), rect('c', 40, 0, 10, 10)])])
    const { fake, result } = build(tree)
    expect(ids(find(result.root, 'S'))).toEqual(['a', 'b', 'c'])
    expect(fake.flags.naturalChildOrdering).toBe(false)
    expect(fake.log.flagWrites).toEqual([true, false])
    const f2 = fakePenpot(tree)
    expect(() => buildLintTree(f2.penpot, { now: () => { throw new Error('boom') } })).toThrow('boom')
    expect(f2.flags.naturalChildOrdering).toBe(false)
    const flags = { naturalChildOrdering: true }
    expect(() => withNaturalOrder({ flags }, () => { throw new Error('x') })).toThrow('x')
    expect(flags.naturalChildOrdering).toBe(true)
  })

  it('reads every field of a text', () => {
    const t = text('t', 10.5, 20, 48, 20, { characters: 'Hello world', growType: 'auto-width', align: 'center', verticalAlign: 'center', fontSize: 16, fontWeight: 700, lineHeight: 1.5, textBounds: { x: 10.5, y: 20, width: 40, height: 18 }, fills: [solid('#ABCDEF', 0.5)] })
    const { result } = build(page([t]))
    expect(find(result.root, 't')).toMatchObject({
      id: 't', name: 't', type: 'text', x: 10.5, y: 20, width: 48, height: 20, hidden: false, opacity: 1, rotation: 0, blendMode: 'normal',
      growType: 'auto-width', align: 'center', verticalAlign: 'center', fontSize: 16, fontWeight: 700, lineHeight: 1.5,
      characters: 'Hello world', charCount: 11, textBounds: { x: 10.5, y: 20, width: 40, height: 18 },
      fills: [{ kind: 'solid', color: '#abcdef', opacity: 0.5 }], content: true, opaque: false, children: [],
    })
    expect(find(result.root, 't').mixed).toBeUndefined()
  })

  it('reads a flex board, its absolute child, a component copy and a masked group', () => {
    const flex = board('f', 0, 0, 200, 100, [rect('m', 10, 10, 20, 20), rect('abs', 50, 10, 20, 20, { absolute: true })], {
      layout: 'flex', dir: 'column', alignItems: 'center', justifyContent: 'start', rowGap: 8, columnGap: 4, paddingTop: 1, paddingRight: 2, paddingBottom: 3, paddingLeft: 4,
    })
    const copy = board('cp', 300, 0, 100, 50, [], { component: 'copy', componentRoot: true })
    const main = board('mn', 500, 0, 100, 50, [], { component: 'main', componentRoot: true })
    const masked = group('g', [rect('r1', 0, 300, 10, 10)], { masked: true })
    const { result } = build(page([flex, copy, main, masked]))
    expect(find(result.root, 'f')).toMatchObject({ layout: 'flex', dir: 'column', alignItems: 'center', justifyContent: 'start', rowGap: 8, columnGap: 4, paddingTop: 1, paddingRight: 2, paddingBottom: 3, paddingLeft: 4, clip: true })
    expect(find(result.root, 'm').absolute).toBe(false)
    expect(find(result.root, 'abs').absolute).toBe(true)
    expect(find(result.root, 'cp')).toMatchObject({ component: 'copy', componentRoot: true })
    expect(find(result.root, 'mn').component).toBe('main')
    expect(find(result.root, 'g').masked).toBe(true)
    expect(find(result.root, 'r1').component).toBeUndefined()
  })

  it('resolves mixed values with the first range, and flags what it cannot resolve', () => {
    const mixed = text('mx', 0, 0, 50, 20, { raw: { fontSize: 'mixed', fills: 'mixed' }, range: { fontSize: 20, fills: [{ fillColor: '#112233', fillOpacity: 1 }] } })
    const empty = text('em', 0, 30, 50, 20, { raw: { fontSize: 'mixed' }, range: { fontSize: 'mixed' } })
    const strings = text('st', 0, 60, 50, 20, { raw: { fontSize: '24', fontWeight: '700' } })
    const bold = text('bd', 0, 90, 50, 20, { raw: { fontWeight: 'bold' } })
    const { result } = build(page([mixed, empty, strings, bold]))
    expect(find(result.root, 'mx')).toMatchObject({ mixed: true, fontSize: 20, fills: [{ kind: 'solid', color: '#112233', opacity: 1 }] })
    expect(find(result.root, 'mx').mixedUnknown).toBeUndefined()
    expect(find(result.root, 'mx').mixedLines).toBe(true)
    expect(find(result.root, 'em')).toMatchObject({ mixed: true, mixedUnknown: true, fontSize: null })
    expect(find(result.root, 'st')).toMatchObject({ fontSize: 24, fontWeight: 700 })
    expect(find(result.root, 'bd').fontWeight).toBe(700)
  })

  it('turns textBounds with a null field into null, and fills into kinds', () => {
    const t = text('t', 0, 0, 50, 20, { textBounds: { x: 1, y: 2, width: null, height: 5 } })
    const g = rect('g', 0, 100, 10, 10, { fills: [{ kind: 'gradient' }, { kind: 'image' }, solid('#fff', 1)] })
    const { result } = build(page([t, g]))
    expect(find(result.root, 't').textBounds).toBeNull()
    expect(find(result.root, 'g').fills.map((f) => f.kind)).toEqual(['gradient', 'image', 'solid'])
    expect(find(result.root, 'g').fills[2].color).toBe('#ffffff')
    expect(find(result.root, 'g').content).toBe(true)
  })

  it('reads lazily: only what a shape and the rules need', () => {
    const onlyRect = build(page([rect('r', 0, 0, 10, 10), ellipse('e', 20, 0, 10, 10)]))
    for (const k of ['fontSize', 'growType', 'characters', 'textBounds']) expect(onlyRect.fake.log.reads[k], k).toBeUndefined()
    expect(onlyRect.fake.log.reads.flex).toBe(1) // the page root is the only board
    const onlyText = build(page([text('t', 0, 0, 10, 10)]), { need: ['text'] })
    expect(onlyText.fake.log.reads.fontSize).toBeGreaterThan(0)
    expect(onlyText.fake.log.reads.flex).toBe(1) // layouts and components are always read (units), but only on boards
    expect(onlyText.fake.log.reads.textBounds).toBeUndefined()
    const withBounds = build(page([text('t', 0, 0, 10, 10)]), { need: ['text', 'textBounds'] })
    expect(withBounds.fake.log.reads.textBounds).toBeGreaterThan(0)
  })

  it('cuts at depth 30 and at 4,000 shapes, and when the read budget is over', () => {
    let node = rect('leaf', 0, 0, 10, 10)
    for (let i = 0; i < 32; i += 1) node = board(`n${i}`, 0, 0, 100, 100, [node])
    const deep = build(page([node])).result
    let cur = deep.root
    let depth = 0
    while (cur.children.length) { cur = cur.children[0]; depth += 1 }
    expect(cur.cut).toBe('depth')
    expect(depth).toBe(30)
    expect(deep.truncatedReason).toBe('depth')
    expect(deep.truncated).toBe(false)

    const wide = build(page([board('S', 0, 0, 100, 100, Array.from({ length: 4001 }, (_, i) => rect(`r${i}`, 0, 0, 5, 5)))])).result
    expect(find(wide.root, 'S').cut).toBe('cap')
    expect(wide.truncated).toBe(true)
    expect(wide.truncatedReason).toBe('cap')

    let t = 0
    const timed = build(page([board('S', 0, 0, 100, 100, [rect('a', 0, 0, 5, 5)])]), { now: () => (t += 1000), readBudgetMs: 120 }).result
    expect(timed.root.cut).toBe('time')
    expect(timed.truncated).toBe(true)
  })

  it('checks the read budget inside the child loop, so a flat board is cut', () => {
    let t = 0
    const flat = board('S', 0, 0, 1000, 100, Array.from({ length: 1000 }, (_, i) => rect(`r${i}`, i, 0, 5, 5)))
    const { result } = build(page([flat]), { now: () => { t += 10; return t }, readBudgetMs: 120 })
    const S = find(result.root, 'S')
    expect(S.cut).toBe('time')
    expect(S.children.length).toBeLessThan(30)
    expect(result.truncated).toBe(true)
  })

  it('applies the cap to context reads and does not call a context cut a truncation', () => {
    const kids = Array.from({ length: 400 }, (_, i) => rect(`k${i}`, i * 6, 0, 5, 5))
    const tree = page([board('S', 0, 0, 3000, 100, [board('sel', 0, 200, 50, 50, []), ...kids])])
    const { result } = build(tree, {}, { selection: ['sel'] })
    const S = find(result.root, 'S')
    expect(S.cut).toBe('context')
    expect(S.children.filter((c) => c.scope === 'context')).toHaveLength(300)
    expect(result.truncated).toBe(false)
    const small = build(tree, { maxShapes: 20 }, { selection: ['sel'] }).result
    expect(small.truncated).toBe(true)
    expect(small.truncatedReason).toBe('cap')
  })

  it('reads the page background when it is a hex colour', () => {
    const tree = page([])
    expect(build(tree, {}, { background: '#E8E9EA' }).result.pageBackground).toBe('#e8e9ea')
    expect(build(tree, {}, { background: null }).result.pageBackground).toBeNull()
    expect(build(tree, {}, { background: 'blue' }).result.pageBackground).toBeNull()
  })

  it('takes the box of a rotated shape from bounds', () => {
    const r = rect('r', 100, 100, 50, 20, { rotation: 90, bounds: { x: 115, y: 85, width: 20, height: 50 } })
    const { result } = build(page([r]))
    expect(find(result.root, 'r')).toMatchObject({ x: 115, y: 85, width: 20, height: 50, rotation: 90 })
  })

  it('makes a tree analyzeLayout accepts', () => {
    const { result } = build(page([board('S', 0, 0, 200, 200, [button('b')])]))
    const r = analyzeLayout(result.root)
    expect(r.checked).toBeGreaterThan(2)
  })

  it('readNode never throws on a shape whose reads throw', () => {
    const shape = new Proxy({}, { get() { throw new Error('nope') } })
    expect(() => readNode(shape, { need: NEED })).not.toThrow()
  })
})

describe('SRS-15 AC-1 lint tree scope (FR-19.8)', () => {
  const tree = () => page([
    board('S1', 0, 0, 800, 400, [
      board('cardA', 0, 0, 300, 200, [text('ta', 10, 10, 40, 20), rect('ra', 10, 50, 40, 20)]),
      board('cardB', 320, 0, 300, 200, [text('tb', 330, 10, 40, 20)]),
    ]),
    board('S2', 1000, 0, 800, 400, [rect('x', 1010, 10, 40, 20)]),
  ])
  const kind = (r) => r.scope.kind

  it('reads the page when nothing is selected', () => {
    const { result } = build(tree())
    expect(kind(result)).toBe('page')
    expect(find(result.root, 'tb')).toBeTruthy()
    expect(result.root.isPage).toBe(true)
    expect(result.root.scope).toBeUndefined()
  })
  it('reads a selected card in full, its parent as chain, its siblings as context without children', () => {
    const { result } = build(tree(), {}, { selection: ['cardA'] })
    expect(kind(result)).toBe('selection')
    expect(result.scope.shapeIds).toEqual(['cardA'])
    expect(result.root).toMatchObject({ isPage: true, scope: 'chain' })
    expect(find(result.root, 'S1').scope).toBe('chain')
    expect(find(result.root, 'cardA').scope).toBeUndefined()
    expect(find(result.root, 'ta')).toBeTruthy()
    expect(find(result.root, 'cardB')).toMatchObject({ scope: 'context', unread: true, children: [] })
    expect(find(result.root, 'S2')).toMatchObject({ scope: 'context', unread: true, children: [] })
    expect(find(result.root, 'tb')).toBeFalsy()
  })
  it('lifts a selected label to its button', () => {
    const { result } = build(page([board('S', 0, 0, 400, 400, [button('btn')])]), {}, { selection: ['btn-t'] })
    expect(result.scope.shapeIds).toEqual(['btn'])
    expect(find(result.root, 'btn').scope).toBeUndefined()
  })
  it('lets shapeIds win over the selection, and scope page ignore it', () => {
    const t = tree()
    expect(build(t, { shapeIds: ['cardB'] }, { selection: ['cardA'] }).result.scope).toMatchObject({ kind: 'shapes', shapeIds: ['cardB'] })
    expect(kind(build(t, { scope: 'page' }, { selection: ['cardA'] }).result)).toBe('page')
    expect(kind(build(t, { scope: 'selection' }).result)).toBe('page')
  })
  it('drops unknown ids and fails when none is found', () => {
    expect(build(tree(), { shapeIds: ['nope', 'cardA'] }).result.scope.shapeIds).toEqual(['cardA'])
    expect(() => build(tree(), { shapeIds: ['nope'] })).toThrow('No shape found for the given ids')
  })
  it('drops a target that sits under another target', () => {
    const { result } = build(tree(), { shapeIds: ['cardA', 'ta', 'S2'] })
    expect(result.scope.shapeIds.sort()).toEqual(['S2', 'cardA'])
  })
  it('throws without a page', () => {
    expect(() => buildLintTree({ flags: {} })).toThrow('No current page')
  })
})

describe('SRS-28 AC-8 shadows', () => {
  const shadow = (extra = {}) => ({ style: 'drop-shadow', blur: 8, offsetY: 2, color: { color: '#000000', opacity: 0.2 }, ...extra })
  const WITH = [...NEED, 'strokes', 'shadows']

  it('SRS-28 AC-8 FR-1.4: read only with the need, and only on boards and rectangles', () => {
    const tree = page([board('S', 0, 0, 200, 200, [rect('a', 0, 0, 40, 40, { raw: { shadows: [shadow()] } }), text('t', 50, 0, 40, 20), ellipse('e', 100, 0, 40, 40)])])
    expect(build(tree).fake.log.reads.shadows).toBeUndefined()
    const { fake, result } = build(tree, { need: WITH })
    expect(find(result.root, 'a').shadows).toEqual([{ inner: false }])
    expect(fake.log.reads.shadows).toBe(3) // the page, the board S and the rectangle
  })

  it('SRS-28 AC-8 FR-1.4: hidden, faint and sizeless shadows are dropped; an inner shadow is marked', () => {
    const none = [shadow({ hidden: true }), shadow({ color: { opacity: 0.02 } }), shadow({ blur: 0, offsetY: 0 })]
    const tree = page([rect('a', 0, 0, 40, 40, { raw: { shadows: none } }), rect('b', 50, 0, 40, 40, { raw: { shadows: [shadow({ style: 'inner-shadow' })] } })])
    const { result } = build(tree, { need: WITH })
    expect(find(result.root, 'a').shadows).toBeUndefined()
    expect(find(result.root, 'b').shadows).toEqual([{ inner: true }])
  })

  it('SRS-28 AC-8 FR-1.4: a light context shape has its strokes and shadows read only when the need holds shadows', () => {
    const raw = { strokes: [{ strokeColor: '#cccccc', strokeOpacity: 1, strokeWidth: 1 }], shadows: [shadow()] }
    // the target `k` is lifted to `W`; `N` is not a sibling of the target, so it is read light
    const tree = page([board('S', 0, 0, 400, 400, [
      board('B', 0, 0, 400, 200, [board('W', 0, 0, 100, 100, [rect('k', 10, 10, 40, 40)])]),
      board('N', 0, 200, 400, 100, [], { raw }),
    ])])
    const read = (need) => find(build(tree, { need, shapeIds: ['k'] }).result.root, 'N')
    const light = read([...NEED, 'strokes'])
    expect(light.unread).toBe(true)
    expect([light.strokes, light.shadows]).toEqual([undefined, undefined])
    const withShadows = read(WITH)
    expect([withShadows.strokes?.length, withShadows.shadows]).toEqual([1, [{ inner: false }]])
  })
})

describe('SRS-15 NFR-2 reading large pages', () => {
  const many = (n) => page([board('S', 0, 0, 5000, 100, Array.from({ length: n }, (_, i) => rect(`r${i}`, i * 6, 0, 5, 5)))])

  it('SRS-15 NFR-2: the clock starts after the page\'s children are read, and the first 200 shapes are read whatever the clock says', () => {
    let t = 0
    const fake = fakePenpot(many(50))
    const rootShape = fake.penpot.currentPage.root
    const get = Object.getOwnPropertyDescriptor(rootShape, 'children').get
    Object.defineProperty(rootShape, 'children', { configurable: true, get: () => { t += 10000; return get() } })
    const slowStart = buildLintTree(fake.penpot, { need: NEED, now: () => t, readBudgetMs: 120 })
    expect(slowStart.truncatedReason).toBe(null)
    expect(slowStart.shapes).toBe(52)
    expect(slowStart.msRead).toBeGreaterThanOrEqual(10000)

    let u = 0
    const { result } = build(many(400), { now: () => (u += 1000), readBudgetMs: 120, minShapes: 200 })
    expect(result.shapes).toBe(200)
    expect(result.truncatedReason).toBe('time')
  })

  it('SRS-15 NFR-2: read in steps gives the same tree as read in one go', async () => {
    const tree = page([board('S', 0, 0, 400, 400, [button('btn', { tx: 40 }), group('g', [rect('a', 0, 0, 10, 10), rect('b', 20, 0, 10, 10)])])])
    for (const selection of [[], ['btn']]) {
      const { msRead: _a, ...once } = buildLintTree(fakePenpot(tree, { selection }).penpot, { need: NEED })
      let pauses = 0
      const { msRead: _b, ...stepped } = await buildLintTreeSteps(fakePenpot(tree, { selection }).penpot, { need: NEED }, { pause: async () => { pauses += 1 }, sliceMs: 0 })
      expect(stepped).toEqual(once)
      expect(pauses).toBeGreaterThan(1)
    }
  })

  it('SRS-15 NFR-2: read in steps pauses between slices and restores the child order before each pause', async () => {
    const fake = fakePenpot(many(20))
    const atPause = []
    const result = await buildLintTreeSteps(fake.penpot, { need: NEED }, { pause: async () => { atPause.push(fake.flags.naturalChildOrdering) }, sliceMs: 0 })
    expect(result.shapes).toBe(22)
    expect(atPause.length).toBeGreaterThan(10)
    expect(atPause.every((v) => v === false)).toBe(true)
    expect(fake.flags.naturalChildOrdering).toBe(false)
  })

  it('SRS-15 NFR-2: read in steps stops when the page changes during a pause', async () => {
    const fake = fakePenpot(many(20))
    const pause = async () => { fake.penpot.currentPage = { id: 'other' } }
    await expect(buildLintTreeSteps(fake.penpot, { need: NEED }, { pause, sliceMs: 0 })).rejects.toThrow('The page changed while it was read')
  })
})

describe('SRS-26 what the read gives for parts', () => {
  const path = (x, y, dx = 0) => ({
    id: 'p', type: 'path', x, y, width: 10, height: 10,
    commands: [{ command: 'move-to', params: { x, y } }, { command: 'curve-to', params: { c1x: x + 1, c1y: y + 2, c2x: x + 3, c2y: y + 4, x: x + 10 + dx, y: y + 10 } }],
  })
  const read = (shape) => readNode(shape, { need: ['parts'] })

  it('AC-7 (FR-1.5): two paths with the same drawing at two places have one signature, another drawing has another', () => {
    expect(read(path(0, 0)).pathSig).toBe(read(path(300.02, 77)).pathSig)
    expect(read(path(0, 0)).pathSig).not.toBe(read(path(0, 0, 2)).pathSig)
  })

  it('AC-12 (FR-5.3): a locked and a flipped group say so', () => {
    expect(read({ id: 'g', type: 'group', blocked: true }).locked).toBe(true)
    expect(read({ id: 'g', type: 'board', flipY: true }).flipped).toBe(true)
  })

  it('NFR-1: without parts a node is as before', () => {
    const keys = Object.keys(readNode({ id: 'g', type: 'group', blocked: true, flipX: true }))
    expect(keys).not.toContain('locked')
    expect(keys).not.toContain('flipped')
    expect(Object.keys(readNode(path(0, 0)))).not.toContain('pathSig')
  })
})
