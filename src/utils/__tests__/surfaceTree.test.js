// @covers SRS-21 AC-3, SRS-21 AC-4, SRS-21 AC-5, SRS-21 AC-6, SRS-21 AC-7, SRS-21 AC-11, SRS-21 AC-1, SRS-21 AC-8 (FR-3.1 to FR-3.9, FR-4, FR-5.1 to FR-5.5, FR-6.2 to FR-6.6, FR-5.6, FR-2.4, FR-7.2; D-8, D-9, D-12; NFR-3).
// Mirrors specs/lean/srs21/Srs21/Surface.lean, Stack.lean and Roles.lean examples in px (model values / 100).
import { describe, it, expect } from 'vitest'
import { indexTree, visibleRows } from '../fileTree'
import {
  FLAG_IDS, FLAG_LABELS, GENERIC_NAME_WORDS, boxOf, buildSurfaceView, componentCandidatesFlagged, encloses,
  filterFlagged, flagsLabel, focusIdsOf, isContainer, isGenericName, keyLt, overlaps, pickStacks, pickSurfaceParents,
  roleOf, rowFlags, stacked, summaryText, summaryParts, roleLabel, stackedLabel, iconKind, ICON_KINDS, surfaceTruncatedNote,
  SURFACE_TRUNCATED_NOTE, mergeFlags, reuseFlags, heldFlags,
} from '../surfaceTree'

const L = (id, type, x, y, w, h, extra = {}) => ({
  id, name: id, type, box: { x, y, width: w, height: h },
  ...(['rectangle', 'ellipse', 'image'].includes(type) ? { paint: true } : {}),
  ...(['board', 'group'].includes(type) ? { children: [] } : {}),
  ...extra,
})
const treeOf = (children, geometry = true) => ({
  ...(geometry ? { geometry: true } : {}), currentPageId: 'p', nodeCount: 0, truncated: false,
  pages: [{ id: 'p', name: 'P', isCurrent: true, children }],
})
const screen = (children, id = 'S') => L(id, 'board', 0, 0, 400, 800, { children })
const find = (tree, id) => indexTree(tree).get(id)
const kids = (tree, id) => (find(tree, id).node.children ?? []).map((n) => n.id)
const build = (children, opts) => buildSurfaceView(treeOf([screen(children)]), opts)

const makeRng = (seed0) => {
  let seed = seed0
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  return { rnd, int: (n) => Math.floor(rnd() * n) }
}

describe('SRS-21 AC-3: surface parent rule', () => {
  it('SRS-21 AC-3 the Lean examples through pickSurfaceParents', () => {
    const it_ = (x, y, w, h, z, container) => ({ box: { x, y, width: w, height: h }, z, container })
    const card = [it_(0, 0, 200, 100, 0, true), it_(10, 10, 80, 20, 1, false), it_(10, 60, 60, 30, 2, true), it_(15, 65, 50, 20, 3, false)]
    expect(pickSurfaceParents(card, 2)).toEqual([-1, 0, 0, 2])
    const nudged = [it_(0, 0, 100, 40, 0, true), it_(-1, 5, 50, 20, 1, false)]
    expect(pickSurfaceParents(nudged, 2)).toEqual([-1, 0])
    expect(pickSurfaceParents(nudged, 0)).toEqual([-1, -1])
    const bigText = [it_(0, 0, 100, 100, 0, false), it_(1, 1, 1, 1, 1, true)]
    expect(pickSurfaceParents(bigText, 2)).toEqual([-1, -1])
  })

  it('SRS-21 AC-3 card, button, label nest three deep and the input is untouched', () => {
    const input = treeOf([screen([
      L('label', 'text', 15, 65, 50, 20), L('btn', 'rectangle', 10, 60, 60, 30),
      L('title', 'text', 10, 10, 80, 20), L('card', 'rectangle', 0, 0, 200, 100),
    ])])
    const before = structuredClone(input)
    const out = buildSurfaceView(input)
    expect(kids(out.tree, 'S')).toEqual(['card'])
    expect(kids(out.tree, 'card')).toEqual(['btn', 'title'])
    expect(kids(out.tree, 'btn')).toEqual(['label'])
    for (const id of ['label', 'btn', 'title']) expect(find(out.tree, id).node.surfaceNested).toBe(true)
    expect(find(out.tree, 'card').node.surfaceNested).toBeUndefined()
    expect(find(out.tree, 'card').node.notGrouped).toBe(true)
    expect(find(out.tree, 'btn').node.notGrouped).toBe(true)
    expect(find(out.tree, 'card').node.role).toBe('card')
    expect(find(out.tree, 'btn').node.role).toBe('button')
    expect(find(out.tree, 'label').level).toBe(5)
    expect(indexTree(out.tree).size).toBe(indexTree(input).size)
    expect(input).toEqual(before)
    expect(out.tree.pages).not.toBe(input.pages)
  })

  it('SRS-21 AC-3 a filled rectangle around a text holds the text', () => {
    const { tree } = build([L('t', 'text', 20, 20, 50, 20), L('r', 'rectangle', 10, 10, 200, 100)])
    expect(kids(tree, 'r')).toEqual(['t'])
    expect(kids(tree, 'S')).toEqual(['r'])
  })

  it('SRS-21 AC-3 a 1 px poke-out is inside at 2 px tolerance and outside at 0; float edges are exact', () => {
    const r = L('r', 'rectangle', 10, 10, 100, 40)
    expect(kids(build([L('t', 'text', 9, 20, 50, 20), r]).tree, 'r')).toEqual(['t'])
    expect(kids(build([L('t', 'text', 9, 20, 50, 20), r], { tolerance: 0 }).tree, 'S')).toEqual(['t', 'r'])
    expect(kids(build([L('t', 'text', 8, 20, 50, 20), r]).tree, 'r')).toEqual(['t'])
    expect(kids(build([L('t', 'text', 7.99, 20, 50, 20), r]).tree, 'r')).toEqual([])
    expect(kids(build([L('t', 'text', 59.5, 20, 52.5, 20), r]).tree, 'r')).toEqual(['t'])
    expect(kids(build([L('t', 'text', 59.5, 20, 52.51, 20), r]).tree, 'r')).toEqual([])
    const p = { x: 10, y: 10, width: 100, height: 40 }
    expect(encloses(p, { x: 8, y: 20, width: 50, height: 20 })).toBe(true)
    expect(encloses(p, { x: 7.99, y: 20, width: 50, height: 20 })).toBe(false)
    expect(encloses(p, { x: 59.5, y: 20, width: 52.5, height: 20 })).toBe(true)
    expect(encloses(p, { x: 59.5, y: 20, width: 52.51, height: 20 })).toBe(false)
  })

  it('SRS-21 AC-3 a full-bleed background is not a container, a smaller one is', () => {
    const { tree } = build([L('t', 'text', 20, 20, 50, 20), L('hdr', 'rectangle', 0, 0, 400, 300), L('bg', 'rectangle', 0, 0, 400, 800)])
    expect(kids(tree, 'S')).toEqual(['hdr', 'bg'])
    expect(kids(tree, 'hdr')).toEqual(['t'])
    expect('children' in find(tree, 'bg').node).toBe(false)
    expect('notGrouped' in find(tree, 'bg').node).toBe(false)
    const v = build([L('t', 'text', 20, 20, 50, 20), L('hdr', 'rectangle', 0, 0, 400, 300), L('bg', 'rectangle', -1, -1, 402, 802)])
    expect(kids(v.tree, 'S')).toEqual(['hdr', 'bg'])
    expect('children' in find(v.tree, 'bg').node).toBe(false)
    expect(kids(build([L('t', 'text', 20, 20, 50, 20), L('bg', 'rectangle', 0, 0, 400, 800)]).tree, 'S')).toEqual(['t', 'bg'])
    const sb = { x: 0, y: 0, width: 400, height: 800 }
    expect(isContainer(L('bg', 'rectangle', 0, 0, 400, 800), sb)).toBe(false)
    expect(isContainer(L('hdr', 'rectangle', 0, 0, 400, 300), sb)).toBe(true)
    // FR-3.2, D-1: a painted rectangle that is a component instance head or main is never a container
    expect(isContainer({ ...L('inst', 'rectangle', 0, 0, 400, 300), component: { name: 'Btn' } }, sb)).toBe(false)
    expect(isContainer({ ...L('main', 'rectangle', 0, 0, 400, 300), isMainComponent: true }, sb)).toBe(false)
  })

  it('SRS-21 AC-3 at page level a big rectangle is a container (A-3), and a board it holds is still a screen', () => {
    const t = treeOf([L('t', 'text', 20, 20, 50, 20), L('r', 'rectangle', 0, 0, 5000, 5000)])
    expect(kids(buildSurfaceView(t).tree, 'r')).toEqual(['t'])
    const t2 = treeOf([L('B', 'board', 20, 20, 100, 100, { children: [L('x', 'text', 30, 30, 10, 10)] }), L('big', 'rectangle', 0, 0, 500, 500)])
    const out = buildSurfaceView(t2).tree
    expect(kids(out, 'big')).toEqual(['B'])
    expect(find(out, 'B').node.summary.layers).toBe(1)
  })

  it('SRS-21 AC-3 a text, group, board or path is never a parent', () => {
    for (const type of ['text', 'group', 'board', 'path']) {
      const big = L('big', type, 0, 0, 300, 300)
      const { tree } = build([L('s', 'rectangle', 20, 20, 50, 50), big])
      expect(kids(tree, 'S')).toEqual(['s', 'big'])
      expect(kids(tree, 'big')).toEqual([])
    }
  })

  it('SRS-21 AC-3 container conditions: hidden, paint, type, box', () => {
    const t = () => L('t', 'text', 20, 20, 50, 20)
    const nests = (box) => kids(build([t(), box]).tree, box.id).length === 1
    expect(nests(L('r', 'rectangle', 10, 10, 200, 100, { hidden: true }))).toBe(false)
    expect(nests(L('r', 'rectangle', 10, 10, 200, 100, { paint: false }))).toBe(false)
    const noPaint = L('r', 'rectangle', 10, 10, 200, 100)
    delete noPaint.paint
    expect(nests(noPaint)).toBe(false)
    expect(nests(L('r', 'image', 10, 10, 200, 100, { paint: false }))).toBe(true)
    expect(nests(L('r', 'ellipse', 10, 10, 200, 100))).toBe(true)
    const noBox = L('r', 'rectangle', 10, 10, 200, 100)
    delete noBox.box
    expect(nests(noBox)).toBe(false)
    const textNoBox = t()
    delete textNoBox.box
    expect(kids(build([textNoBox, L('r', 'rectangle', 10, 10, 200, 100)]).tree, 'S')).toEqual(['t', 'r'])
  })

  it('SRS-21 AC-3 nothing nests across real parents (D-4)', () => {
    const mk = (innerBox) => build([
      L('R', 'rectangle', 0, 0, 200, 200),
      L('G', 'group', 10, 10, 100, 100, { children: [L('T', 'text', 20, 20, 30, 10), L('inner', 'rectangle', ...innerBox)] }),
      L('out', 'text', 150, 150, 20, 10),
    ])
    const { tree } = mk([15, 15, 80, 80])
    expect(kids(tree, 'S')).toEqual(['R'])
    expect(kids(tree, 'R')).toEqual(['G', 'out'])
    expect(kids(tree, 'G')).toEqual(['inner'])
    expect(kids(tree, 'inner')).toEqual(['T'])
    expect(find(tree, 'T').node.surfaceNested).toBe(true)
    expect(find(tree, 'G').node.surfaceNested).toBe(true)
    expect(kids(tree, 'inner')).not.toContain('out')
    const full = mk([10, 10, 100, 100]).tree
    expect(kids(full, 'G')).toEqual(['T', 'inner'])
  })

  it('SRS-21 AC-3 the smallest enclosing surface wins; equal areas nest lower in higher', () => {
    const o = L('o', 'rectangle', 0, 0, 300, 300)
    const m = L('m', 'rectangle', 10, 10, 200, 200)
    const i = L('i', 'rectangle', 20, 20, 100, 100)
    const t = L('t', 'text', 30, 30, 10, 10)
    for (const order of [[t, i, m, o], [o, m, i, t]]) {
      const { tree } = build(order)
      expect(kids(tree, 'S')).toEqual(['o'])
      expect(kids(tree, 'o')).toEqual(['m'])
      expect(kids(tree, 'm')).toEqual(['i'])
      expect(kids(tree, 'i')).toEqual(['t'])
    }
    // D-8 changed this: two identical boxes are now a stack (see below). The tie uses equal areas that are not stacked.
    const tie = build([L('t', 'text', 30, 30, 10, 10), L('A', 'rectangle', 10, 10, 100, 99), L('B', 'rectangle', 13, 9, 99, 100)]).tree
    expect(stacked(find(tie, 'A').node.box, find(tie, 'B').node.box, 2)).toBe(false)
    expect(kids(tie, 'S')).toEqual(['A'])
    expect(kids(tie, 'A')).toEqual(['B'])
    expect(kids(tie, 'B')).toEqual(['t'])
    expect('stackMembers' in find(tie, 'A').node).toBe(false)
    // FR-3.3, A-13, FR-3.8: identical boxes are one stack, the row of the top-most.
    const same = build([L('t', 'text', 30, 30, 10, 10), L('A', 'rectangle', 10, 10, 100, 100), L('B', 'rectangle', 10, 10, 100, 100)]).tree
    expect(kids(same, 'S')).toEqual(['A'])
    expect(kids(same, 'A')).toEqual(['t'])
    expect(find(same, 'B')).toBeUndefined()
    expect(find(same, 'A').node).toMatchObject({
      stackedCount: 1, stackMembers: [{ id: 'B', name: 'B', type: 'rectangle' }], focusIds: ['A', 'B'], notGrouped: true, role: 'area',
    })
  })

  it('SRS-21 AC-3 children keep the SRS-19 order under a surface parent', () => {
    const { tree } = build([
      L('a', 'text', 20, 20, 10, 10), L('x', 'text', 300, 300, 10, 10), L('b', 'text', 40, 20, 10, 10),
      L('c', 'text', 60, 20, 10, 10), L('r', 'rectangle', 10, 10, 100, 100),
    ])
    expect(kids(tree, 'r')).toEqual(['a', 'b', 'c'])
    expect(kids(tree, 'S')).toEqual(['x', 'r'])
  })

  it('SRS-21 AC-3 SRS-19 fields are kept and visibleRows works on the output; without geometry the structure is unchanged', () => {
    const t = treeOf([screen([
      L('trunc', 'board', 300, 10, 50, 50, { childrenTruncated: true, childCount: 9 }),
      L('inst', 'board', 300, 100, 50, 50, { component: { name: 'Card' } }),
      L('ghost', 'text', 20, 20, 50, 20, { hidden: true }),
      L('r', 'rectangle', 10, 10, 200, 100),
    ])])
    const { tree } = buildSurfaceView(t)
    expect(find(tree, 'trunc').node).toMatchObject({ childrenTruncated: true, childCount: 9 })
    expect(find(tree, 'inst').node.component).toEqual({ name: 'Card' })
    expect(find(tree, 'ghost').node.hidden).toBe(true)
    const all = new Set(indexTree(tree).keys())
    const rows = visibleRows(tree, all)
    expect(rows.map((r) => r.id).sort()).toEqual([...all].sort())
    expect(rows.find((r) => r.id === 'ghost').parentId).toBe('r')

    const plain = { currentPageId: 'p', pages: [{ id: 'p', name: 'P', children: [
      { id: 'S', name: 'S', type: 'board', children: [{ id: 'a', name: 'a', type: 'rectangle' }, { id: 'b', name: 'b', type: 'text' }] },
    ] }] }
    const out = buildSurfaceView(plain).tree
    expect(out).toEqual(plain)
    const json = JSON.stringify(out)
    for (const k of ['summary', 'role', 'notGrouped', 'surfaceNested']) expect(json).not.toContain(k)
  })
})

describe('SRS-21 AC-4: property test', () => {
  it('SRS-21 AC-4 1,000 random sibling sets keep the model theorems', () => {
    const { rnd, int } = makeRng(20261221)
    let nested = 0
    for (let round = 0; round < 1000; round += 1) {
      const n = 1 + int(12)
      const t = [2, 2, 2, 0, 0.5, 5][int(6)]
      const items = []
      for (let i = 0; i < n; i += 1) {
        let box
        const withBox = items.filter((q) => q.box)
        const roll = rnd()
        if (roll < 0.1) box = null
        else if (roll < 0.6 && withBox.length > 0) {
          const b = withBox[int(withBox.length)].box
          box = {
            x: b.x + (rnd() * 23 - 3), y: b.y + (rnd() * 23 - 3),
            width: Math.max(0, b.width - rnd() * 46 + 3), height: Math.max(0, b.height - rnd() * 46 + 3),
          }
        } else if (roll < 0.7 && withBox.length > 0) box = { ...withBox[int(withBox.length)].box }
        else box = { x: rnd() * 300 - 50, y: rnd() * 300 - 50, width: rnd() * 200, height: rnd() * 200 }
        items.push({ box, z: n - 1 - i, container: rnd() < 0.6 })
      }
      const sp = pickSurfaceParents(items, t)
      expect(sp).toHaveLength(n)
      for (let i = 0; i < n; i += 1) {
        expect(sp[i] === -1 || (sp[i] >= 0 && sp[i] < n && sp[i] !== i)).toBe(true)
        let cur = i
        let steps = 0
        while (cur !== -1 && steps <= n) {
          cur = sp[cur]
          steps += 1
          expect(cur).not.toBe(i)
        }
        expect(cur).toBe(-1)
        const cands = []
        for (let k = 0; k < n; k += 1) {
          if (k === i || !items[k].container || !items[k].box || !items[i].box) continue
          if (encloses(items[k].box, items[i].box, t) && keyLt(items[i], items[k])) cands.push(k)
        }
        if (sp[i] !== -1) {
          nested += 1
          const j = sp[i]
          expect(items[j].container).toBe(true)
          expect(items[j].box && items[i].box).toBeTruthy()
          expect(encloses(items[j].box, items[i].box, t)).toBe(true)
          expect(keyLt(items[i], items[j])).toBe(true)
          for (const k of cands) expect(keyLt(items[k], items[j])).toBe(false)
        } else {
          expect(cands).toEqual([])
        }
        if (!items[i].box) expect(sp[i]).toBe(-1)
      }
      for (const j of sp) if (j !== -1) expect(items[j].container && items[j].box).toBeTruthy()
    }
    expect(nested).toBeGreaterThan(1000)
  })

  it('SRS-21 AC-4 random screens: every layer once, input untouched', () => {
    const { rnd, int } = makeRng(20261222)
    const types = ['rectangle', 'ellipse', 'image', 'text', 'group', 'path']
    for (let round = 0; round < 200; round += 1) {
      let counter = 0
      const mk = (maxBox) => {
        const type = types[int(types.length)]
        const id = `n${counter++}`
        const extra = { paint: rnd() < 0.7 }
        if (rnd() < 0.1) extra.hidden = true
        const node = L(id, type, rnd() * maxBox * 0.6, rnd() * maxBox, rnd() * maxBox * 0.5, rnd() * maxBox * 0.5, extra)
        if (!['rectangle', 'ellipse', 'image'].includes(type)) delete node.paint
        if (rnd() < 0.1) delete node.box
        return node
      }
      const children = []
      const count = 1 + int(12)
      for (let i = 0; i < count; i += 1) {
        const node = mk(300)
        if (node.type === 'group') for (let k = int(4); k > 0; k -= 1) node.children.push(mk(100))
        children.push(node)
      }
      const input = treeOf([screen(children)])
      const before = structuredClone(input)
      const { tree } = buildSurfaceView(input)
      expect(input).toEqual(before)

      const inInfo = new Map()
      const walkIn = (node, parentId, parentBox) => {
        inInfo.set(node.id, { node, parentId, parentBox })
        for (const c of node.children ?? []) walkIn(c, node.id, boxOf(node))
      }
      for (const p of input.pages) for (const c of p.children) walkIn(c, p.id, null)

      const outIds = []
      const outParent = new Map()
      const walkOut = (node, parent) => {
        outIds.push(node.id)
        outParent.set(node.id, parent)
        for (const c of node.children ?? []) walkOut(c, node)
      }
      for (const p of tree.pages) for (const c of p.children) walkOut(c, p)
      // D-8: a layer is either a row or a stack member of a row, exactly once.
      const memberIds = []
      const collectMembers = (node) => { for (const m of node.stackMembers ?? []) memberIds.push(m.id); (node.children ?? []).forEach(collectMembers) }
      for (const p of tree.pages) p.children.forEach(collectMembers)
      expect([...outIds, ...memberIds].sort()).toEqual([...inInfo.keys()].sort())

      const outNodes = new Map()
      const collect = (node) => { outNodes.set(node.id, node); (node.children ?? []).forEach(collect) }
      for (const p of tree.pages) p.children.forEach(collect)
      for (const [id, node] of outNodes) {
        const info = inInfo.get(id)
        if (node.surfaceNested) {
          const P = outParent.get(id)
          const pInfo = inInfo.get(P.id)
          expect(isContainer(pInfo.node, pInfo.parentBox)).toBe(true)
          expect(encloses(P.box, node.box, 2)).toBe(true)
        }
        let cur = node
        while (cur.surfaceNested) cur = outParent.get(cur.id)
        expect(outParent.get(cur.id).id).toBe(info.parentId)
      }
    }
  })
})

describe('SRS-21 AC-5: summary per screen', () => {
  const fixture = () => [
    L('tLoose', 'text', 20, 20, 100, 20),
    L('card', 'rectangle', 10, 10, 200, 100),
    L('img', 'image', 10, 200, 100, 100),
    L('g', 'group', 10, 400, 100, 100, { children: [L('gt', 'text', 10, 400, 50, 20), L('dull', 'rectangle', 20, 430, 30, 30, { paint: false })] }),
    L('inner', 'board', 10, 600, 100, 100, { children: [L('dot', 'ellipse', 20, 610, 10, 10)] }),
    L('p', 'path', 300, 300, 10, 10),
    L('t2', 'text', 300, 10, 50, 20),
    L('bg', 'rectangle', 0, 0, 400, 800),
  ]

  it('SRS-21 AC-5 counts every layer under the screen once and writes the line', () => {
    const { tree } = build(fixture())
    const s = find(tree, 'S').node.summary
    expect(s).toEqual({
      layers: 11,
      counts: { text: 3, shape: 2, group: 1, board: 1, image: 1, other: 3 },
      stacked: 0, // D-8 added the field
      loose: 1,
      text: '11 layers · 3 texts · 2 shapes · 1 group · 1 board · 1 image · 3 other · 1 loose',
    })
    expect(Object.values(s.counts).reduce((a, b) => a + b, 0) + s.stacked).toBe(s.layers)
  })

  it('SRS-21 AC-5 singular, empty, nested boards, page-level layers and no geometry', () => {
    expect(find(build([L('t', 'text', 20, 20, 50, 20)]).tree, 'S').node.summary.text).toBe('1 layer · 1 text')
    expect(find(build([]).tree, 'S').node.summary).toBeNull()
    const { tree } = build(fixture())
    expect('summary' in find(tree, 'inner').node).toBe(false)
    const lone = buildSurfaceView(treeOf([L('r', 'rectangle', 0, 0, 10, 10)])).tree
    expect('summary' in find(lone, 'r').node).toBe(false)
    const noGeo = buildSurfaceView(treeOf([screen([L('t', 'text', 20, 20, 50, 20)])], false)).tree
    expect('summary' in find(noGeo, 'S').node).toBe(false)
    expect(summaryText({ layers: 2, counts: { text: 0, shape: 0, group: 0, board: 0, image: 0, other: 2 }, loose: 0 })).toBe('2 layers · 2 other')
    expect(summaryText({ layers: 0, counts: { text: 0, shape: 0, group: 0, board: 0, image: 0, other: 0 }, loose: 0 })).toBeNull()
  })

  it('SRS-21 AC-5 deep layers count; loose counts only direct children of the screen', () => {
    const deep = build([L('g', 'group', 10, 10, 300, 300, { children: [
      L('b', 'board', 20, 20, 200, 200, { children: [L('x', 'text', 30, 30, 10, 10)] }),
      L('r', 'rectangle', 240, 20, 50, 50),
      L('rt', 'text', 245, 25, 10, 10),
    ] })])
    const s = find(deep.tree, 'S').node.summary
    expect(s.layers).toBe(5)
    expect(s.loose).toBe(0)
  })
})

describe('SRS-21 AC-6: probable roles', () => {
  it('SRS-21 AC-6 roleOf matches the Lean examples and limits', () => {
    expect(roleOf({ width: 120, height: 40 }, true, ['text'])).toBe('button')
    expect(roleOf({ width: 300, height: 200 }, true, ['text', 'text', 'shape'])).toBe('card')
    expect(roleOf({ width: 300, height: 200 }, true, ['image'])).toBe('area')
    expect(roleOf({ width: 120, height: 40 }, false, ['text'])).toBeNull()
    expect(roleOf({ width: 120, height: 90 }, true, ['text'])).toBe('area')
    expect(roleOf({ width: 400, height: 64 }, true, ['text'])).toBe('button')
    expect(roleOf({ width: 400, height: 64.5 }, true, ['text'])).toBe('area')
    expect(roleOf({ width: 400.5, height: 64 }, true, ['text'])).toBe('area')
    expect(roleOf({ width: 120, height: 40 }, true, ['shape', 'image'])).toBe('area')
    expect(roleOf({ width: 120, height: 40 }, true, ['text', 'image'])).toBe('card')
    expect(roleOf({ width: 120, height: 40 }, true, [])).toBeNull()
    expect(roleOf(null, true, ['text'])).toBeNull()
  })

  it('SRS-21 AC-6 roles through buildSurfaceView', () => {
    const roleIn = (rect, inside) => find(build([...inside, rect]).tree, rect.id).node.role
    const txt = () => L('t', 'text', 20, 20, 30, 10)
    expect(roleIn(L('r', 'rectangle', 10, 10, 120, 40), [txt()])).toBe('button')
    expect(roleIn(L('r', 'rectangle', 10, 10, 120, 90), [txt()])).toBe('area')
    expect(roleIn(L('r', 'rectangle', 10, 10, 120, 90), [txt(), L('t2', 'text', 60, 20, 30, 10)])).toBe('card')
    expect(roleIn(L('r', 'rectangle', 10, 10, 120, 90), [L('im', 'image', 20, 20, 30, 10)])).toBe('area')
    expect(roleIn(L('im', 'image', 10, 10, 100, 50), [txt()])).toBe('button')
    const { tree } = build([L('r', 'rectangle', 10, 10, 120, 40)])
    expect('role' in find(tree, 'r').node).toBe(false)
    expect('notGrouped' in find(tree, 'r').node).toBe(false)
    const mixed = build([L('t', 'text', 300, 300, 10, 10), L('g', 'group', 10, 10, 100, 100, { children: [L('c', 'text', 20, 20, 10, 10)] })]).tree
    expect('role' in find(mixed, 't').node).toBe(false)
    expect('role' in find(mixed, 'g').node).toBe(false)
  })
})

describe('SRS-21 AC-7: flags', () => {
  const flagsOf = (flags, id) => flags.get(id) ?? []

  it('SRS-21 AC-7 generic names', () => {
    for (const n of ['Rectangle', 'Rectangle 12', 'Ellipse 3', 'Text', 'Group 2', 'Board', 'Path', 'Image', 'Frame 1', 'Union']) expect(isGenericName(n)).toBe(true)
    for (const n of ['Rectangle copy', 'rectangle', 'Hero', 'Rectangle 12 ', 'Rectangle  2', 'Rectangle-2', 'My Rectangle', 'Rectangle 1a', '', undefined]) expect(isGenericName(n)).toBe(false)
    for (const w of GENERIC_NAME_WORDS) {
      expect(isGenericName(w)).toBe(true)
      expect(isGenericName(w + ' 7')).toBe(true)
    }
    const { flags } = buildSurfaceView(treeOf([screen([L('a', 'text', 1, 1, 5, 5, { name: 'Rectangle 3' }), L('b', 'text', 9, 9, 5, 5, { name: 'Hero' })])], false))
    expect(flags.get('a')).toEqual(['generic-name'])
    expect(flags.has('b')).toBe(false)
  })

  it('SRS-21 AC-7 hidden (A-11)', () => {
    const { flags } = build([
      L('h', 'text', 1, 1, 5, 5, { hidden: true }),
      L('grp', 'group', 100, 100, 50, 50, { hidden: true, children: [L('kid', 'text', 101, 101, 5, 5)] }),
      L('hg', 'group', 200, 200, 50, 50, { hidden: true, name: 'Group 2' }),
    ])
    expect(flags.get('h')).toEqual(['hidden'])
    expect(flags.get('grp')).toEqual(['hidden'])
    expect(flags.has('kid')).toBe(false)
    expect(flags.get('hg')).toEqual(['generic-name', 'hidden'])
  })

  it('SRS-21 AC-7 off screen (A-7)', () => {
    const probes = [
      L('far', 'text', 500, 0, 50, 50), L('touch', 'text', 400, 0, 50, 53), L('edge', 'text', 390, 0, 50, 56),
      L('inside', 'text', 100, 100, 50, 59), L('line', 'text', 100, 100, 0, 50), L('neg', 'text', -60, 10, 50, 62),
      L('nobox', 'text', 0, 0, 5, 5), L('grp', 'group', 10, 10, 20, 20, { children: [L('deep', 'text', 900, 900, 10, 10)] }),
    ]
    delete probes[6].box
    const t = treeOf([screen(probes), L('loose', 'rectangle', 5000, 5000, 10, 10)])
    const { flags } = buildSurfaceView(t)
    const off = (id) => flagsOf(flags, id).includes('off-screen')
    for (const id of ['far', 'touch', 'neg', 'deep']) expect(off(id)).toBe(true)
    for (const id of ['edge', 'inside', 'line', 'nobox', 'S', 'loose', 'grp']) expect(off(id)).toBe(false)
    const noGeo = { ...t }
    delete noGeo.geometry
    for (const list of buildSurfaceView(noGeo).flags.values()) expect(list).not.toContain('off-screen')
    const a = { x: 0, y: 0, width: 400, height: 800 }
    expect(overlaps(a, { x: 400, y: 0, width: 50, height: 50 })).toBe(false)
    expect(overlaps(a, { x: 390, y: 0, width: 50, height: 50 })).toBe(true)
    expect(overlaps(a, { x: 100, y: 100, width: 0, height: 50 })).toBe(true)
    expect(overlaps(a, { x: -60, y: 10, width: 50, height: 50 })).toBe(false)
  })

  it('SRS-21 AC-7 could be a component: three equal cards', () => {
    const { flags } = build([
      L('a', 'text', 20, 20, 50, 20), L('b', 'text', 20, 160, 80, 20), L('c', 'text', 20, 310, 110, 20),
      L('c1', 'rectangle', 10, 10, 200, 100), L('c2', 'rectangle', 10, 150, 200.5, 100.5), L('c3', 'rectangle', 10, 300, 201, 101),
    ])
    for (const id of ['c1', 'c2', 'c3']) expect(flagsOf(flags, id)).toContain('could-be-component')
    for (const id of ['a', 'b', 'c', 'S']) expect(flagsOf(flags, id)).not.toContain('could-be-component')
  })

  it('SRS-21 AC-7 not flagged cases', () => {
    const flagged = (children, geometry = true) => {
      const { flags } = buildSurfaceView(treeOf([screen(children)], geometry))
      return [...flags.entries()].filter(([, l]) => l.includes('could-be-component')).map(([id]) => id)
    }
    const card = (id, y, h = 100) => L(id, 'rectangle', 10, y, 200, h)
    expect(flagged([card('a', 10), card('b', 150)])).toEqual([])
    expect(flagged([L('a', 'rectangle', 10, 10, 200, 100), L('b', 'rectangle', 10, 150, 201, 100), L('c', 'rectangle', 10, 300, 202, 100)])).toEqual([])
    const withImage = flagged([
      L('t1', 'text', 20, 20, 30, 20), L('t2', 'text', 20, 160, 40, 25), card('a', 10), card('b', 150), card('c', 300), L('im', 'image', 20, 310, 30, 30),
    ])
    expect(withImage).toEqual([])
    expect(flagged([L('r', 'rectangle', 10, 10, 100, 100), L('e', 'ellipse', 10, 150, 100, 100), L('i', 'image', 10, 300, 100, 100)])).toEqual([])
    const two = treeOf([screen([card('a', 10), card('b', 150)], 'A'), L('B', 'board', 600, 0, 400, 800, { children: [L('c', 'rectangle', 610, 10, 200, 100)] })])
    expect([...buildSurfaceView(two).flags.keys()]).toEqual([])
    expect(flagged([card('a', 10), card('b', 150), card('c', 300)], false)).toEqual([])
  })

  it('SRS-21 AC-7 instances are not candidates, nor is what they hold', () => {
    const inst = (extra) => ['i1', 'i2', 'i3'].map((id, k) => L(id, 'board', 10 + k * 120, 10, 100, 100, {
      ...extra, children: [L(id + 'r', 'rectangle', 20 + k * 120, 20, 50, 50)],
    }))
    const flaggedIds = (children) => [...buildSurfaceView(treeOf([screen(children)])).flags.entries()].filter(([, l]) => l.includes('could-be-component')).map(([id]) => id).sort()
    expect(flaggedIds(inst({ component: { name: 'Card' } }))).toEqual([])
    const main = inst({ component: { name: 'Card' } })
    main[1] = { ...main[1], isMainComponent: true }
    expect(flaggedIds(main)).toEqual([])
    // D-9 changed this: the plain rectangles inside the boards hold nothing, so they are not candidates.
    expect(flaggedIds(inst({}))).toEqual(['i1', 'i2', 'i3'])
  })

  it('SRS-21 AC-7 agrees with brute force on 300 random candidate sets', () => {
    let seed = 20261223
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
    const vals = [100, 100.5, 101, 101.5, 102, 103]
    const near = (a, b) => Math.abs(a.width - b.width) <= 1 && Math.abs(a.height - b.height) <= 1
    for (let round = 0; round < 300; round += 1) {
      const n = 1 + Math.floor(rnd() * 15)
      const cands = Array.from({ length: n }, (_, i) => ({
        id: `c${i}`, type: 'rectangle', sig: '', width: vals[Math.floor(rnd() * 6)], height: vals[Math.floor(rnd() * 6)],
      }))
      const expected = new Set()
      for (const x of cands) {
        for (const y of cands) for (const z of cands) {
          if (x === y || y === z || x === z) continue
          if (near(x, y) && near(x, z) && near(y, z)) expected.add(x.id)
        }
      }
      expect(componentCandidatesFlagged(cands)).toEqual(expected)
    }
  })

  it('SRS-21 AC-7 ids, labels and order', () => {
    expect(FLAG_IDS).toEqual(['generic-name', 'hidden', 'off-screen', 'could-be-component', 'not-linked', 'copy-of-component'])
    expect(FLAG_LABELS).toEqual({ 'generic-name': 'Generic name', hidden: 'Hidden', 'off-screen': 'Off screen', 'could-be-component': 'Could be a component', 'not-linked': 'Not linked', 'copy-of-component': 'Copy of a component' })
    expect(flagsLabel(['off-screen', 'generic-name'])).toBe('Generic name; Off screen')
    expect(flagsLabel([])).toBe('')
    // D-9 changed this: plain rectangles are not candidates, so the fixture uses groups that hold a layer.
    const g = (id, y, extra = {}) => L(id, 'group', 500, y, 100, 100, { children: [L(id + 'k', 'text', 510, y + 10, 10, 10)], ...extra })
    const { flags } = build([g('Group 1', 10, { hidden: true }), g('x2', 200), g('x3', 400)])
    expect(flags.get('Group 1')).toEqual(FLAG_IDS.slice(0, 4))
  })

  it('SRS-21 AC-7 flags only filter the tree', () => {
    const n = (id, type, children, extra = {}) => ({ id, name: id, type, ...(children ? { children } : {}), ...extra })
    const tree = {
      currentPageId: 'p1', nodeCount: 8, truncated: false,
      pages: [
        { id: 'p1', name: 'p1', children: [n('Clean', 'board', [n('Title', 'text')])] },
        { id: 'p2', name: 'p2', children: [
          n('B', 'board', [n('G', 'group', [n('Rectangle 1', 'rectangle'), n('Label', 'text')]), n('Other', 'text')], { childrenTruncated: true, childCount: 9 }),
          n('B2', 'board', []),
        ] },
      ],
    }
    const before = structuredClone(tree)
    const { flags } = buildSurfaceView(tree)
    expect([...flags.keys()]).toEqual(['Rectangle 1'])
    const out = filterFlagged(tree, flags)
    expect(out.pages.map((p) => p.id)).toEqual(['p2'])
    expect(out.currentPageId).toBe('p1')
    expect(kids(out, 'B')).toEqual(['G'])
    expect(kids(out, 'G')).toEqual(['Rectangle 1'])
    expect('childrenTruncated' in find(out, 'B').node).toBe(false)
    expect('childCount' in find(out, 'B').node).toBe(false)
    expect(tree).toEqual(before)
    expect(filterFlagged(tree, new Map()).pages).toEqual([])

    const grp = { pages: [{ id: 'p', name: 'p', children: [n('Group 1', 'group', [n('x', 'text')])] }] }
    const g = filterFlagged(grp, buildSurfaceView(grp).flags)
    expect(find(g, 'Group 1').node.children).toEqual([])
  })

  it('SRS-21 AC-7 on the surface tree a flagged text keeps its unflagged surface parent', () => {
    const { tree, flags } = build([L('Text 1', 'text', 20, 20, 50, 20), L('Card bg', 'rectangle', 10, 10, 200, 100)])
    const out = filterFlagged(tree, flags)
    const rows = visibleRows(out, new Set(indexTree(out).keys()))
    expect(rows.map((r) => r.id)).toEqual(['p', 'S', 'Card bg', 'Text 1'])
  })
})

describe('SRS-21 NFR-3: panel cost', () => {
  const cards = (x0, count, id0) => {
    const out = []
    for (let k = 0; k < count; k += 1) {
      const id = `${id0}-${k}`
      const y = 100 * k
      out.push(
        L(`${id}-label`, 'text', x0 + 40, y + 65, 80, 20),
        L(`${id}-btn`, 'rectangle', x0 + 30, y + 60, 100, 30),
        L(`${id}-body`, 'text', x0 + 30, y + 35, 300, 20),
        L(`${id}-title`, 'text', x0 + 30, y + 10, 200, 20),
        L(`${id}-card`, 'rectangle', x0 + 20, y + 5, 360, 90, { name: k % 3 === 0 ? 'Rectangle 12' : `Card ${id}` }),
      )
    }
    return out
  }
  const timeIt = (tree) => {
    buildSurfaceView(tree)
    buildSurfaceView(tree)
    const t0 = performance.now()
    const out = buildSurfaceView(tree)
    return { ms: performance.now() - t0, out }
  }

  it('SRS-21 NFR-3 2,000 layers in 10 screens', () => {
    const screens = Array.from({ length: 10 }, (_, i) => L(`S${i}`, 'board', i * 500, 0, 400, 4000, { children: cards(i * 500, 40, `s${i}`) }))
    const { ms, out } = timeIt(treeOf(screens))
    // eslint-disable-next-line no-console
    console.log('SRS-21 NFR-3: 2,000 layers in ' + ms.toFixed(1) + ' ms')
    // NFR-3 target is 50 ms on a laptop; 250 ms is the CI bound so a slow or busy runner does not fail the suite.
    expect(ms).toBeLessThan(250)
    const all = [...indexTree(out.tree).values()].map((e) => e.node)
    expect(all.filter((n) => n.role === 'card')).toHaveLength(400)
    expect(all.filter((n) => n.role === 'button')).toHaveLength(400)
    for (const n of all.filter((q) => q.id.endsWith('-card'))) expect(out.flags.get(n.id)).toContain('could-be-component')
  })

  it('SRS-21 NFR-3 worst case: 2,000 flat siblings in one screen', () => {
    const { ms } = timeIt(treeOf([L('S', 'board', 0, 0, 400, 40000, { children: cards(0, 400, 'x') })]))
    // eslint-disable-next-line no-console
    console.log('SRS-21 NFR-3: 2,000 siblings in one screen in ' + ms.toFixed(1) + ' ms')
    // quadratic in siblings (NFR-3 allows it); generous CI bound
    expect(ms).toBeLessThan(1000)
  })
})

describe('SRS-21 AC-11: stacks', () => {
  const c = (x, y, w, h, container = true) => ({ box: { x, y, width: w, height: h }, z: 0, container })
  const stackFixture = () => [
    L('title', 'text', 20, 20, 50, 20), L('body', 'text', 20, 50, 50, 20),
    L('card', 'rectangle', 10, 10, 200, 100), L('Rectangle 7', 'rectangle', 11, 11, 200, 100), L('shadow', 'rectangle', 10, 12, 200, 100),
    L('lone', 'text', 300, 300, 20, 20),
  ]

  it('SRS-21 AC-11 the Lean examples through pickStacks', () => {
    expect(pickStacks([c(10, 10, 200, 100), c(10, 10, 200, 100)], 2)).toEqual([0, 0])
    expect(pickStacks([c(11, 11, 200, 100), c(10, 10, 200, 100)], 2)).toEqual([0, 0])
    expect(pickStacks([c(15, 15, 200, 100), c(10, 10, 200, 100)], 2)).toEqual([0, 1])
    expect(pickStacks([c(10, 10, 200, 100), c(11.5, 10, 200, 100), c(11, 11, 50, 20, false), c(13, 10, 200, 100)], 2)).toEqual([0, 0, -1, 3])
    expect(stacked({ x: 0, y: 0, width: 10, height: 10 }, { x: 2, y: 0, width: 10, height: 10 }, 2)).toBe(true)
    expect(stacked({ x: 0, y: 0, width: 10, height: 10 }, { x: 2.01, y: 0, width: 10, height: 10 }, 2)).toBe(false)
  })

  it('SRS-21 AC-11 greedy order', () => {
    expect(pickStacks([c(10, 10, 200, 100), c(300, 10, 50, 50), c(301, 11, 50, 50), { box: null, z: 0, container: true }], 2)).toEqual([0, 1, 1, -1])
    expect(pickStacks([c(10, 10, 20, 20, false), c(10, 10, 20, 20)], 2)).toEqual([-1, 1])
    expect(pickStacks([], 2)).toEqual([])
    // a box that fits two tops joins the first
    expect(pickStacks([c(10, 0, 100, 50), c(13.5, 0, 100, 50), c(11.75, 0, 100, 50)], 2)).toEqual([0, 1, 0])
    expect(pickStacks([c(10, 10, 20, 20), c(12, 10, 20, 20), c(14.5, 10, 20, 20)])).toEqual([0, 0, 2])
  })

  it('SRS-21 AC-11 a card and its same-size copy are one row', () => {
    const two = build([L('t', 'text', 20, 20, 50, 20), L('card', 'rectangle', 10, 10, 200, 100), L('copy', 'rectangle', 10, 10, 200, 100)]).tree
    expect(kids(two, 'S')).toEqual(['card'])
    expect(kids(two, 'card')).toEqual(['t'])
    expect(find(two, 'card').node).toMatchObject({ stackedCount: 1, focusIds: ['card', 'copy'] })

    const input = treeOf([screen(stackFixture())])
    const before = structuredClone(input)
    const { tree } = buildSurfaceView(input)
    expect(input).toEqual(before)
    expect(kids(tree, 'S')).toEqual(['card', 'lone'])
    expect(kids(tree, 'card')).toEqual(['title', 'body'])
    expect(find(tree, 'Rectangle 7')).toBeUndefined()
    expect(find(tree, 'shadow')).toBeUndefined()
    const card = find(tree, 'card').node
    expect(card).toMatchObject({
      stackedCount: 2,
      stackMembers: [{ id: 'Rectangle 7', name: 'Rectangle 7', type: 'rectangle' }, { id: 'shadow', name: 'shadow', type: 'rectangle' }],
      focusIds: ['card', 'Rectangle 7', 'shadow'],
      role: 'card',
      notGrouped: true,
    })
    expect(focusIdsOf(card)).toEqual(['card', 'Rectangle 7', 'shadow'])
    const lone = find(tree, 'lone').node
    expect(focusIdsOf(lone)).toEqual(['lone'])
    for (const k of ['stackMembers', 'stackedCount', 'focusIds']) expect(k in lone).toBe(false)
    expect(find(tree, 'title').node.surfaceNested).toBe(true)
    expect(find(tree, 'body').node.surfaceNested).toBe(true)
  })

  it('SRS-21 AC-11 flags of every member show on the row', () => {
    const { tree, flags } = build(stackFixture())
    expect(flags.get('Rectangle 7')).toEqual(['generic-name'])
    expect(flags.has('card')).toBe(false)
    expect(rowFlags(find(tree, 'card').node, flags)).toEqual(['generic-name'])
    expect(rowFlags(find(tree, 'lone').node, flags)).toEqual([])
    expect(rowFlags(null, flags)).toEqual([])
    const m = new Map([['a', ['off-screen']], ['b', ['generic-name', 'off-screen']], ['c', ['could-be-component']]])
    expect(rowFlags({ id: 'a', stackMembers: [{ id: 'b' }, { id: 'c' }] }, m)).toEqual(['generic-name', 'off-screen', 'could-be-component'])

    const off = build([L('x', 'rectangle', 500, 10, 100, 100), L('y', 'rectangle', 500, 10, 100, 100)])
    expect(off.flags.get('x')).toEqual(['off-screen'])
    expect(off.flags.get('y')).toEqual(['off-screen'])
    expect(rowFlags(find(off.tree, 'x').node, off.flags)).toEqual(['off-screen'])

    const kept = filterFlagged(tree, flags)
    expect(kids(kept, 'S')).toEqual(['card'])
    expect(kids(kept, 'card')).toEqual([])
    expect(find(kept, 'card').node.stackedCount).toBe(2)
  })

  it('SRS-21 AC-11 summary counts the stack once plus "N stacked"', () => {
    const { tree } = build(stackFixture())
    const s = find(tree, 'S').node.summary
    expect(s).toEqual({
      layers: 6,
      counts: { text: 3, shape: 1, group: 0, board: 0, image: 0, other: 0 },
      stacked: 2,
      loose: 2,
      text: '6 layers · 3 texts · 1 shape · 2 stacked · 2 loose',
    })
    expect(Object.values(s.counts).reduce((a, b) => a + b, 0) + s.stacked).toBe(s.layers)
    const img = find(build([L('im', 'image', 10, 10, 100, 100), L('r', 'rectangle', 10, 10, 100, 100)]).tree, 'S').node.summary
    expect(img).toMatchObject({ layers: 2, counts: { image: 1, shape: 0 }, stacked: 1 })
  })

  it('SRS-21 AC-11 a stack row inside a bigger container', () => {
    const { tree } = build([
      L('t', 'text', 30, 30, 10, 10), L('btn', 'rectangle', 20, 20, 100, 40), L('btn2', 'rectangle', 21, 21, 100, 40),
      L('big', 'rectangle', 10, 10, 300, 300),
    ])
    expect(kids(tree, 'S')).toEqual(['big'])
    expect(kids(tree, 'big')).toEqual(['btn'])
    expect(kids(tree, 'btn')).toEqual(['t'])
    expect(find(tree, 'btn').node).toMatchObject({ surfaceNested: true, stackedCount: 1, role: 'button' })
    expect(find(tree, 'S').node.summary).toMatchObject({ layers: 4, stacked: 1, loose: 2, counts: { text: 1, shape: 2 } })
  })

  it('SRS-21 AC-11 only containers stack', () => {
    const { tree } = build([
      L('a', 'text', 100, 600, 50, 20), L('b', 'text', 100, 600, 50, 20),
      L('g1', 'group', 100, 650, 50, 20), L('g2', 'group', 100, 650, 50, 20),
      L('card', 'rectangle', 200, 200, 50, 50), L('hid', 'rectangle', 200, 200, 50, 50, { hidden: true }),
      L('np', 'rectangle', 200, 200, 50, 50, { paint: false }),
      L('bg1', 'rectangle', 0, 0, 400, 800), L('bg2', 'rectangle', 0, 0, 400, 800),
    ])
    expect(kids(tree, 'S')).toEqual(['a', 'b', 'g1', 'g2', 'card', 'bg1', 'bg2'])
    expect(kids(tree, 'card')).toEqual(['hid', 'np'])
    expect(JSON.stringify(tree)).not.toContain('stackMembers')
    const plain = treeOf([{ id: 'S', name: 'S', type: 'board', children: [{ id: 'r1', name: 'r1', type: 'rectangle' }, { id: 'r2', name: 'r2', type: 'rectangle' }] }], false)
    const out = JSON.stringify(buildSurfaceView(plain).tree)
    for (const k of ['stackMembers', 'stackedCount', 'focusIds']) expect(out).not.toContain(k)
  })

  it('SRS-21 AC-11 two rectangles 5 px apart are two rows', () => {
    const { tree } = build([L('p', 'rectangle', 10, 10, 100, 100), L('q', 'rectangle', 15, 15, 100, 100)])
    expect(kids(tree, 'S')).toEqual(['p', 'q'])
    expect(JSON.stringify(tree)).not.toMatch(/stackMembers|stackedCount|focusIds/)
  })

  it('SRS-21 AC-11 stacks do not cross real parents', () => {
    const { tree } = build([
      L('r', 'rectangle', 10, 10, 50, 50),
      L('g', 'group', 5, 5, 100, 100, { children: [L('r2', 'rectangle', 10, 10, 50, 50)] }),
    ])
    expect(kids(tree, 'S')).toEqual(['r', 'g'])
    expect(kids(tree, 'g')).toEqual(['r2'])
    expect(JSON.stringify(tree)).not.toContain('stackMembers')
  })

  it('SRS-21 AC-11 random sibling sets with stacked duplicates', () => {
    const { rnd, int } = makeRng(20261224)
    const types = ['rectangle', 'ellipse', 'image', 'text']
    let stacks = 0
    let nearMiss = 0
    for (let round = 0; round < 500; round += 1) {
      const t = [2, 2, 2, 0, 0.5, 5][int(6)]
      const offsets = [0, 0, 0, 0.5 * t, t, -t, t + 0.01, t + 3, -(t + 3)]
      const layers = []
      const n0 = 2 + int(8)
      for (let i = 0; i < n0; i += 1) {
        const type = types[int(types.length)]
        const node = L(`n${layers.length}`, type, rnd() * 300, rnd() * 300, 5 + rnd() * 100, 5 + rnd() * 100, rnd() < 0.8 ? {} : { paint: false })
        if (rnd() < 0.05) delete node.box
        layers.push(node)
      }
      for (const src of [...layers]) {
        if (!src.box || src.paint === false || rnd() >= 0.8) continue
        for (let k = 1 + int(2); k > 0; k -= 1) {
          const o = () => offsets[int(offsets.length)]
          const type = rnd() < 0.5 ? src.type : ['rectangle', 'ellipse', 'image'][int(3)]
          layers.push(L(`n${layers.length}`, type, src.box.x + o(), src.box.y + o(), Math.max(0, src.box.width + o()), Math.max(0, src.box.height + o())))
        }
      }
      for (let i = layers.length - 1; i > 0; i -= 1) {
        const j = int(i + 1);
        [layers[i], layers[j]] = [layers[j], layers[i]]
      }
      const n = layers.length
      const input = treeOf([L('S', 'board', -1000, -1000, 5000, 5000, { children: layers })])
      const before = structuredClone(input)

      // Part A uses its own container flag on purpose: it tests the pure function, not isContainer.
      // Part A, pure: pickStacks against a differently written version, and the model theorems.
      const items = layers.map((node, i) => ({ box: node.box ?? null, z: n - 1 - i, container: node.paint === true && !!node.box }))
      const top = pickStacks(items, t)
      const isTop = []
      for (let i = 0; i < n; i += 1) {
        let expected = -1
        if (items[i].container) {
          expected = i
          for (let j = 0; j < i; j += 1) if (isTop[j] && stacked(items[j].box, items[i].box, t)) { expected = j; break }
        }
        isTop[i] = expected === i
        expect(top[i]).toBe(expected)
        if (top[i] === -1) continue
        expect(top[top[i]]).toBe(top[i])
        expect(top[i]).toBeLessThanOrEqual(i)
        expect(stacked(items[top[i]].box, items[i].box, t)).toBe(true)
        if (top[i] === i) {
          for (let k = 0; k < i; k += 1) if (top[k] === k) expect(stacked(items[k].box, items[i].box, t)).toBe(false)
        } else {
          for (let k = 0; k < top[i]; k += 1) if (top[k] === k) expect(stacked(items[k].box, items[i].box, t)).toBe(false)
        }
      }

      // Part B, the tree.
      const { tree } = buildSurfaceView(input, { tolerance: t })
      expect(input).toEqual(before)
      const index = new Map(layers.map((node, i) => [node.id, i]))
      const rows = new Map()
      const parentOf = new Map()
      const walk = (node, parent) => { rows.set(node.id, node); parentOf.set(node.id, parent); (node.children ?? []).forEach((ch) => walk(ch, node)) }
      tree.pages[0].children[0].children.forEach((ch) => walk(ch, tree.pages[0].children[0]))
      const seen = []
      let members = 0
      for (const [id, row] of rows) {
        seen.push(id)
        if (!row.stackMembers) continue
        stacks += 1
        expect(row.stackedCount).toBe(row.stackMembers.length)
        expect(row.focusIds).toEqual([id, ...row.stackMembers.map((m) => m.id)])
        for (const m of row.stackMembers) {
          seen.push(m.id)
          members += 1
          expect(stacked(row.box, layers[index.get(m.id)].box, t)).toBe(true)
          expect(index.get(id)).toBeLessThan(index.get(m.id))
        }
      }
      for (let i = 0; i < n; i += 1) if (top[i] === i) for (let k = 0; k < i; k += 1) if (items[k].container && items[i].box && encloses(items[k].box, items[i].box, t) !== stacked(items[k].box, items[i].box, t)) { nearMiss += 1; break }
      expect(seen.sort()).toEqual(layers.map((l) => l.id).sort())
      for (const [id, row] of rows) {
        if (row.surfaceNested) expect(encloses(parentOf.get(id).box, row.box, t)).toBe(true)
        let cur = id
        let steps = 0
        while (parentOf.get(cur).id !== 'S') {
          cur = parentOf.get(cur).id
          steps += 1
          expect(steps).toBeLessThanOrEqual(n)
        }
      }
      const s = tree.pages[0].children[0].summary
      expect(s.layers).toBe(n)
      expect(s.stacked).toBe(members)
      expect(Object.values(s.counts).reduce((a, b) => a + b, 0) + s.stacked).toBe(s.layers)
    }
    expect(stacks).toBeGreaterThan(200)
    expect(nearMiss).toBeGreaterThan(200)
  })
})

describe('SRS-21 AC-5: stacked count in the summary line', () => {
  it('SRS-21 AC-5 stacked count and its place in the line', () => {
    const counts = { text: 0, shape: 1, group: 0, board: 0, image: 0, other: 0 }
    expect(summaryText({ layers: 3, counts, stacked: 1, loose: 1 })).toBe('3 layers · 1 shape · 1 stacked · 1 loose')
    expect(summaryText({ layers: 5, counts: { ...counts, other: 2 }, stacked: 2, loose: 0 })).toBe('5 layers · 1 shape · 2 other · 2 stacked')
    expect(summaryText({ layers: 3, counts, stacked: 0, loose: 1 })).toBe('3 layers · 1 shape · 1 loose')
    expect(summaryText({ layers: 3, counts, loose: 1 })).toBe('3 layers · 1 shape · 1 loose')
  })
})

describe('SRS-21 AC-7: D-9 candidates hold other layers', () => {
  const flaggedIds = (children) => [...buildSurfaceView(treeOf([screen(children)])).flags.entries()]
    .filter(([, l]) => l.includes('could-be-component')).map(([id]) => id).sort()
  const three = (type, extra = {}) => ['a', 'b', 'c'].map((id, k) => L(id, type, 10, 10 + 100 * k, 100, 50, extra))

  it('SRS-21 AC-7 D-9 plain rectangles and texts are not candidates', () => {
    expect(flaggedIds(three('rectangle'))).toEqual([])
    expect(flaggedIds(three('text'))).toEqual([])
  })

  it('SRS-21 AC-7 D-9 empty groups and boards are not candidates', () => {
    expect(flaggedIds(three('group', { children: [] }))).toEqual([])
    expect(flaggedIds(three('board', { children: [] }))).toEqual([])
  })

  it('SRS-21 AC-7 D-9 groups and boards that hold layers are candidates', () => {
    const groups = ['a', 'b', 'c'].map((id, k) => L(id, 'group', 10, 10 + 100 * k, 100, 50, { children: [L(id + 'k', 'path', 12, 12 + 100 * k, 5, 5)] }))
    expect(flaggedIds(groups)).toEqual(['a', 'b', 'c'])
    expect(flaggedIds(three('board', { childrenTruncated: true, childCount: 4, children: [] }))).toEqual(['a', 'b', 'c'])
  })

  it('SRS-21 AC-7 D-9 a stack of card + copy three times flags the tops only', () => {
    const { flags, tree } = buildSurfaceView(treeOf([screen(['a', 'b', 'c'].flatMap((id, k) => [
      L(id + 't', 'text', 20, 20 + 150 * k, 50, 20),
      L(id, 'rectangle', 10, 10 + 150 * k, 200, 100),
      L(id + 'copy', 'rectangle', 10, 11 + 150 * k, 200, 100),
    ]))]))
    const ids = [...flags.entries()].filter(([, l]) => l.includes('could-be-component')).map(([id]) => id).sort()
    expect(ids).toEqual(['a', 'b', 'c'])
    expect(rowFlags(find(tree, 'a').node, flags)).toContain('could-be-component')
  })

  it('SRS-21 AC-7 D-9 a plain rectangle does not join two cards', () => {
    const cards = [0, 1].flatMap((k) => [L(`t${k}`, 'text', 20, 20 + 150 * k, 50, 20), L(`c${k}`, 'rectangle', 10, 10 + 150 * k, 200, 100)])
    expect(flaggedIds([...cards, L('plain', 'rectangle', 10, 400, 200, 100)])).toEqual([])
  })
})

describe('SRS-21 AC-7: D-12 groups and boards use their real children', () => {
  const flaggedIds = (children) => [...buildSurfaceView(treeOf([screen(children)])).flags.entries()]
    .filter(([, l]) => l.includes('could-be-component')).map(([id]) => id).sort()
  const holder = (type, id, k, kidList, size = [100, 50]) => L(id, type, 10, 10 + 100 * k, size[0], size[1], { children: kidList(id, k) })
  const textAndRect = (id, k) => [L(id + 't', 'text', 12, 12 + 100 * k, 40, 10), L(id + 'r', 'rectangle', 12, 30 + 100 * k, 40, 10)]
  const rectAndText = (id, k) => [...textAndRect(id, k)].reverse()
  const withText = (id, k) => [L(id + 't', 'text', 12, 12 + 100 * k, 40, 10)]
  const withPath = (id, k) => [L(id + 'p', 'path', 12, 12 + 100 * k, 40, 10)]
  const withImage = (id, k) => [L(id + 'i', 'image', 12, 12 + 100 * k, 40, 10)]
  const withTwoTexts = (id, k) => [L(id + 't', 'text', 12, 12 + 100 * k, 40, 10), L(id + 'u', 'text', 12, 30 + 100 * k, 40, 10)]

  it('SRS-21 AC-7 D-12 three same-size groups with the same child kinds are flagged', () => {
    const groups = [holder('group', 'a', 0, textAndRect), holder('group', 'b', 1, rectAndText), holder('group', 'c', 2, textAndRect)]
    expect(flaggedIds(groups)).toEqual(['a', 'b', 'c'])
  })

  it('SRS-21 AC-7 D-12 same-size groups with different child kinds are not flagged', () => {
    expect(flaggedIds([holder('group', 'a', 0, withText), holder('group', 'b', 1, withPath), holder('group', 'c', 2, withImage)])).toEqual([])
    expect(flaggedIds([holder('group', 'a', 0, withText), holder('group', 'b', 1, withText), holder('group', 'c', 2, withTwoTexts)])).toEqual([])
  })

  it('SRS-21 AC-7 D-12 same for boards; four groups where three match flags only those three', () => {
    expect(flaggedIds([0, 1, 2].map((k) => holder('board', 'abc'[k], k, textAndRect)))).toEqual(['a', 'b', 'c'])
    expect(flaggedIds([holder('board', 'a', 0, withText), holder('board', 'b', 1, withPath), holder('board', 'c', 2, withImage)])).toEqual([])
    const four = [holder('group', 'a', 0, withText), holder('group', 'b', 1, withText), holder('group', 'c', 2, withText), holder('group', 'd', 3, withPath)]
    expect(flaggedIds(four)).toEqual(['a', 'b', 'c'])
  })

  it('SRS-21 AC-7 D-12 containers still use their surface children', () => {
    const cards = [0, 1, 2].map((k) => [L(`t${k}`, 'text', 20, 20 + 150 * k, 50, 20), L(`c${k}`, 'rectangle', 10, 10 + 150 * k, 200, 100)]).flat()
    expect(flaggedIds(cards)).toEqual(['c0', 'c1', 'c2'])
  })
})

describe('SRS-21 AC-1, AC-11: labels', () => {
  it('SRS-21 AC-11 stackedLabel', () => {
    expect(stackedLabel({ stackedCount: 2 })).toBe('+2 stacked')
    expect(stackedLabel({ stackedCount: 0 })).toBe('')
    expect(stackedLabel({})).toBe('')
  })

  it('SRS-21 AC-5 summaryParts carries a kind per count and summaryText joins it', () => {
    const input = { layers: 9, counts: { text: 3, shape: 1, group: 0, board: 0, image: 0, other: 1 }, stacked: 1, loose: 3 }
    const parts = summaryParts(input)
    expect(parts.map((p) => p.kind)).toEqual([null, 'text', 'shape', 'other', null, null])
    expect(parts[1]).toEqual({ n: 3, word: 'texts', kind: 'text' })
    expect(parts[2].word).toBe('shape')
    expect(summaryText(input)).toBe(parts.map((p) => `${p.n} ${p.word}`).join(' \u00b7 '))
    expect(summaryParts({ layers: 0, counts: {} })).toEqual([])
  })

  it('SRS-21 AC-6 roleLabel wording says "probably"', () => {
    expect(roleLabel('button')).toBe('probably a button')
    expect(roleLabel('card')).toBe('probably a card')
    expect(roleLabel('area')).toBe('probably an area')
    expect(roleLabel(null)).toBe('')
    expect(roleLabel(undefined)).toBe('')
    expect(roleLabel('nav')).toBe('')
  })

  it('SRS-21 AC-8 iconKind for every type, component first', () => {
    const k = (type, extra = {}) => iconKind({ kind: 'layer', node: { type, ...extra } })
    expect(iconKind({ kind: 'page', node: { id: 'p' } })).toBe('page')
    expect(k('board')).toBe('board')
    expect(k('group')).toBe('group')
    expect(k('text')).toBe('text')
    expect(k('image')).toBe('image')
    for (const t of ['rectangle', 'ellipse', 'path']) expect(k(t)).toBe('shape')
    expect(k('bool')).toBe('other')
    expect(k('board', { component: { name: 'Card' } })).toBe('component')
    expect(k('rectangle', { isMainComponent: true })).toBe('component')
    for (const t of ['board', 'group', 'text', 'image', 'rectangle', 'bool']) expect(ICON_KINDS).toContain(k(t))
  })

  it('SRS-21 AC-1 surfaceTruncatedNote', () => {
    expect(surfaceTruncatedNote('Only part of the file was read.')).toBe('Only part of the file was read. ' + SURFACE_TRUNCATED_NOTE)
    expect(surfaceTruncatedNote(null)).toBe(null)
    expect(surfaceTruncatedNote('')).toBe(null)
  })
})

describe('SRS-26 Reuse flags', () => {
  const f = (rule, ...ids) => ({ rule, shapes: ids.map((id) => ({ id })) })

  it('AC-10 (FR-4.1): a layer with an R-1 finding is flagged "Not linked"', () => {
    const flags = mergeFlags(new Map(), reuseFlags([f('R-1', 'a'), f('R-1', 'a'), f('B-4', 'b')]))
    expect(rowFlags({ id: 'a' }, flags)).toEqual(['not-linked'])
    expect(flags.has('b')).toBe(false)
  })

  it('AC-8 (FR-1.7): a part with an R-3 finding says "Copy of a component" and no longer "Could be a component"', () => {
    const base = new Map([['a', ['could-be-component']], ['b', ['could-be-component']]])
    const flags = mergeFlags(base, reuseFlags([f('R-3', 'a')]))
    expect(flagsLabel(rowFlags({ id: 'a' }, flags))).toBe('Copy of a component')
    expect(rowFlags({ id: 'b' }, flags)).toEqual(['could-be-component'])
    expect(base.get('a')).toEqual(['could-be-component'])
  })

  it('AC-11 (FR-4.8): the label of a row lists the Reuse flags after the others', () => {
    const flags = mergeFlags(new Map([['a', ['hidden', 'generic-name']]]), reuseFlags([f('R-1', 'a')]))
    expect(flagsLabel(rowFlags({ id: 'a' }, flags))).toBe('Generic name; Hidden; Not linked')
  })
})

describe('SRS-26 FR-4.1 the flags while a selection is checked', () => {
  const f = (id) => ({ rule: 'R-1', shapes: [{ id }] })
  const page = { pageId: 'p', findings: [f('a'), f('b')] }

  it('AC-10: the flags of the page stay; the layers that were checked take the new ones', () => {
    expect(heldFlags(page, { pageId: 'p', findings: [f('c')] }, ['b', 'c']).findings.map((x) => x.shapes[0].id)).toEqual(['a', 'c'])
    expect(heldFlags(page, { pageId: 'q', findings: [] }, ['b']).findings).toEqual([])
    expect(heldFlags(null, page, ['a'])).toBe(page)
  })
})
