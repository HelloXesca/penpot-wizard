// SRS-26 FR-1.2: R-6 with a selection asks the whole page which token types are in use. From the read to the finding.
import { describe, it, expect, afterEach } from 'vitest'
import { buildLintTree, buildLintTreeSteps } from '../beautyTree'
import { handleLintDesign } from '../lintHandlers'
import { runLint } from '../../utils/beautyLintClient'
import { TOLERANCES } from '../beautyRules/shared'
import { board, fakePenpot, page, rect, text } from './beautyFixtures'

const TYPES = ['borderRadius', 'spacing', 'fontSizes', 'borderWidth']
const VALUES = { borderRadius: 8, spacing: 8, fontSizes: 16, borderWidth: 2 }
const NEED = ['strokes', 'tokens', 'radius', 'layout', 'text', 'reuse', 'tokenUse']
const line = [{ color: '#000000', opacity: 1, width: 2 }]
const flex = (id, x, y, extra) => board(id, x, y, 300, 100, [], { layout: 'flex', dir: 'row', rowGap: 0, columnGap: 0, paddingTop: 0, paddingRight: 0, paddingBottom: 0, paddingLeft: 0, ...extra })

// per property: the layer that gets the card, and a layer elsewhere that uses a token of that type
const CASES = {
  radius: [(x) => rect('a', 0, 0, 100, 40, { borderRadius: 8, ...x }), (id, x) => rect(id, 500, 0, 40, 40, { borderRadius: 4, tokens: ['borderRadiusTopLeft'], ...x })],
  gap: [(x) => flex('a', 0, 0, { rowGap: 8, ...x }), (id, x) => flex(id, 500, 0, { tokens: ['columnGap'], ...x })],
  padding: [(x) => flex('a', 0, 0, { paddingTop: 8, ...x }), (id, x) => flex(id, 500, 0, { tokens: ['paddingLeft'], ...x })],
  fontSize: [(x) => text('a', 0, 0, 100, 20, x), (id, x) => text(id, 500, 0, 100, 20, { fontSize: 12, tokens: ['fontSize'], ...x })],
  strokeWidth: [(x) => rect('a', 0, 0, 100, 40, { strokes: line, ...x }), (id, x) => rect(id, 500, 0, 40, 40, { tokens: ['strokeWidth'], ...x })],
}

const library = () => ({
  tokens: { sets: [{ active: true, tokens: TYPES.map((type) => ({ id: type, name: `${type}.md`, type, resolvedValue: VALUES[type] })) }] },
})

function open(nodes, selected = []) {
  const tree = page(nodes)
  const fake = fakePenpot(tree, { library: library(), selection: selected })
  fake.penpot.library.local.id = 'me'
  globalThis.penpot = fake.penpot
  return fake
}

async function cards(nodes, selected) {
  open(nodes, selected)
  const result = await runLint({ rules: ['R-6'] }, { send: (type, payload) => handleLintDesign(payload) })
  return { scope: result.scope.kind, list: result.findings.map((f) => [f.shapes[0].id, f.message, f.asset.id, f.action.expects]) }
}

afterEach(() => { delete globalThis.penpot })

describe('SRS-26 R-6 with a selection', () => {
  it.each(Object.keys(CASES))('AC-7 (FR-1.2): %s: the selection gets the card the page check gives that layer', async (property) => {
    const [target, used] = CASES[property]
    const group = (extra) => board('g', 450, 200, 400, 200, [used('in', extra)])
    // a sibling of the selection is read with its tokens by the read itself: a layer in a board is left to the search
    const places = {
      'a layer elsewhere': [used('u')],
      'inside a board': [group()],
      'inside a copy': [board('c', 450, 200, 400, 200, [used('in')], { component: 'copy', componentRoot: true })],
      'a hidden layer': [used('u', { hidden: true })],
      'inside a hidden board': [{ ...group(), hidden: true }],
      'a transparent layer': [used('u', { opacity: 0 })],
      'a tiny layer': [used('u', { width: 1, height: 1 })],
      'a hidden layer in a board': [group({ hidden: true })],
      'a transparent layer in a board': [group({ opacity: 0 })],
      'a tiny layer in a board': [group({ width: 1, height: 1 })],
      'no layer': [],
    }
    const seen = {}
    for (const [where, others] of Object.entries(places)) {
      const whole = await cards([target(), ...others])
      const part = await cards([target(), ...others], ['a'])
      expect([whole.scope, part.scope]).toEqual(['page', 'selection'])
      const ofTarget = whole.list.filter(([id]) => id === 'a')
      expect([where, part.list]).toEqual([where, ofTarget])
      seen[where] = ofTarget.length
    }
    expect(seen).toEqual({
      'a layer elsewhere': 1, 'inside a board': 1, 'inside a copy': 1, 'a hidden layer': 0, 'inside a hidden board': 0,
      'a transparent layer': 0, 'a tiny layer': 0, 'no layer': 0,
      'a hidden layer in a board': 0, 'a transparent layer in a board': 0, 'a tiny layer in a board': 0,
    })
  })

  // the search repeats the skip values of the rules: a drift shows as another answer than the page's
  it('AC-7: a layer just under and just over the skip limits counts for a selection as for the page', async () => {
    const [target, used] = CASES.radius
    const { minOpacity, minSize } = TOLERANCES.skip
    const layers = {
      'opacity under': { opacity: minOpacity }, 'opacity over': { opacity: minOpacity + 0.001 },
      'size under': { width: minSize - 0.01, height: minSize - 0.01 }, 'one side long enough': { width: minSize, height: minSize - 0.01 },
    }
    const seen = {}
    for (const [name, extra] of Object.entries(layers)) {
      const nodes = () => [target(), board('g', 450, 200, 400, 200, [used('in', extra)])]
      const whole = await cards(nodes())
      const part = await cards(nodes(), ['a'])
      expect([name, part.list]).toEqual([name, whole.list.filter(([id]) => id === 'a')])
      seen[name] = part.list.length
    }
    expect(seen).toEqual({ 'opacity under': 0, 'opacity over': 1, 'size under': 0, 'one side long enough': 1 })
  })

  it('AC-7: a layer whose tokens cannot be read has none, and page and selection still answer', async () => {
    const [target, used] = CASES.radius
    const run = async (selected) => {
      const fake = open([target(), board('g', 450, 200, 400, 200, [rect('bad', 460, 210, 40, 40), used('in')])], selected)
      const g = Array.from(fake.penpot.currentPage.root.children).find((s) => s.id === 'g')
      const bad = Array.from(g.children).find((s) => s.id === 'bad')
      Object.defineProperty(bad, 'tokens', { configurable: true, get: () => { throw new Error('unreadable') } })
      const result = await runLint({ rules: ['R-6'] }, { send: (type, payload) => handleLintDesign(payload) })
      return [result.scope.kind, result.findings.map((f) => f.shapes[0].id)]
    }
    expect(await run([])).toEqual(['page', ['a']])
    expect(await run(['a'])).toEqual(['selection', ['a']])
  })

  const nodes = () => [CASES.radius[0](), ...Array.from({ length: 30 }, (_, i) => rect(`f${i}`, i * 50, 300, 40, 40)), CASES.radius[1]('u')]
  const readsOf = (selected, need, opts = {}) => {
    const fake = open(nodes(), selected)
    const tree = buildLintTree(fake.penpot, { need, ...opts })
    return { tree, reads: fake.log.reads, calls: fake.log.calls }
  }
  const without = NEED.filter((n) => n !== 'tokenUse')
  const usedTypes = ({ tree }) => tree.valueTokens.filter((t) => t.used).map((t) => t.type)

  it('AC-7: a check of the page reads nothing more than before', () => {
    const a = readsOf([], NEED)
    const b = readsOf([], without)
    expect([a.reads, a.calls]).toEqual([b.reads, b.calls])
    expect(a.tree.valueTokens.filter((t) => 'used' in t)).toEqual([])
  })

  it('AC-7: a selection that uses every type there is a token of is not searched beyond', () => {
    const all = rect('a', 0, 0, 100, 40, { tokens: ['borderRadiusTopLeft', 'rowGap', 'fontSize', 'strokeWidth'] })
    const run = (need) => {
      const fake = open([all, rect('b', 200, 0, 10, 10)], ['a'])
      buildLintTree(fake.penpot, { need })
      return fake.log.reads
    }
    expect(run(NEED)).toEqual(run(without))
  })

  it('AC-7: the search stops when every type was seen, and at the reading time of the check', () => {
    const tokens = (r) => r.reads.tokens
    const full = readsOf(['a'], NEED)
    expect(usedTypes(full)).toEqual(['borderRadius'])
    // a clock that moves 1 ms at every look; `minShapes` keeps the read of the selection whole
    let t = 0
    const cut = readsOf(['a'], NEED, { readBudgetMs: 10, minShapes: 1000, now: () => (t += 1) })
    expect(usedTypes(cut)).toEqual([])
    expect(cut.tree.truncated).toBe(false)
    expect(cut.tree.shapes).toBe(full.tree.shapes)
    expect(tokens(cut)).toBeLessThan(tokens(full))
  })

  it('AC-7: the search pauses like the read', async () => {
    const fake = open(nodes(), ['a'])
    let pauses = 0
    const tree = await buildLintTreeSteps(fake.penpot, { need: NEED }, { pause: async () => { pauses += 1 }, sliceMs: 0 })
    expect(usedTypes({ tree })).toEqual(['borderRadius'])
    expect(pauses).toBeGreaterThan(30)
  })
})
