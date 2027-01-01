import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { nearColour, nearValue, offGrid } from '../beautyRules/b9Consistency'
import { board, page, rect } from './beautyFixtures'
import { bare, filled, icon } from './beautyP4Fixtures'

const b9 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-9'], ...opts })
const rounded = (id, x, r, extra = {}) => rect(id, x, 20, 100, 60, { borderRadius: r, ...extra })
const screen = (kids, extra = {}) => page([bare('S', 0, 0, 1400, 800, kids, { name: 'Home', ...extra })])
const hex = (i) => '#' + [(40 + i * 25) % 256, (200 - i * 20 + 256) % 256, (90 + i * 37) % 256].map((v) => v.toString(16).padStart(2, '0')).join('')

describe('SRS-15 AC-14 B-9 predicates (Lean Consistency)', () => {
  it('nearValue, nearColour, offGrid', () => {
    expect(nearValue(0.05, 1, 6, 7)).toBe(true)
    expect(nearValue(0.05, 1, 6, 8)).toBe(false)
    expect(nearValue(0.05, 1, 6, 6.04)).toBe(false)
    expect(nearColour(6, { r: 11, g: 79, b: 138 }, { r: 13, g: 81, b: 140 })).toBe(true)
    expect(nearColour(6, { r: 11, g: 79, b: 138 }, { r: 193, g: 18, b: 31 })).toBe(false)
    expect(nearColour(6, { r: 1, g: 2, b: 3 }, { r: 1, g: 2, b: 3 })).toBe(false)
    expect(offGrid(4, 13, 0.05)).toBe(true)
    expect(offGrid(4, 16, 0.05)).toBe(false)
    expect(offGrid(4, 16.04, 0.05)).toBe(false)
  })
})

describe('SRS-15 AC-14 B-9 near duplicate radii and spacing', () => {
  const radii = (a, b) => screen([rounded('a', 0, a), rounded('b', 120, a), rounded('c', 240, a), rounded('d', 360, a), rounded('e', 480, b)])
  it('reports 6 and 7 px with the more used as the fix', () => {
    const r = b9(radii(6, 7))
    const f = r.findings.filter((x) => x.measured.values)
    expect(f).toHaveLength(1)
    expect(f[0]).toMatchObject({ level: 'hint', fix: { action: 'use-value', value: 6, shapeId: 'e', text: 'Use 6 px' } })
    expect(f[0].message).toBe('Corner radii 6 and 7 px are both used (on 4 and 1 shapes)')
  })
  it('leaves out 6 and 8 px, equal radii and a token-bound 7', () => {
    expect(b9(radii(6, 8)).findings).toEqual([])
    expect(b9(radii(6, 6.04)).findings).toEqual([])
    const tok = radii(6, 7)
    tok.children[0].children[4].tokens = ['borderRadius']
    expect(b9(tok).findings).toEqual([])
  })
  it('compares flex paddings and gaps', () => {
    const flex = (id, x, p) => bare(id, x, 0, 200, 100, [], { layout: 'flex', dir: 'row', paddingTop: p, paddingRight: p, paddingBottom: p, paddingLeft: p, columnGap: p })
    const r = b9(screen([flex('a', 0, 12), flex('b', 220, 12), flex('c', 440, 13)]))
    expect(r.findings.filter((f) => f.message.startsWith('Paddings and gaps 12 and 13 px'))).toHaveLength(1)
  })
})

describe('SRS-15 AC-14 B-9 near duplicate colours', () => {
  const two = (a, b, extra = {}) => screen([filled('a', 0, 0, 100, 100, a), filled('b', 120, 0, 100, 100, b), filled('c', 240, 0, 100, 100, a)], extra)
  it('warns about two almost equal blues, with counts', () => {
    const r = b9(two('#0b4f8a', '#0d518c'))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ level: 'warning', fix: { action: 'colour', value: '#0b4f8a', shapeId: 'b', text: 'Use #0b4f8a' } })
    expect(r.findings[0].message).toBe('#0b4f8a and #0d518c are almost the same blue (on 2 and 1 shapes)')
  })
  it('is quiet for equal colours and for clearly different blues and reds', () => {
    expect(b9(two('#0b4f8a', '#0b4f8a')).findings).toEqual([])
    expect(b9(two('#0b4f8a', '#c1121f')).findings).toEqual([])
  })
  it('prefers the library colour; two library colours are quiet', () => {
    const lib = [{ id: '1', name: 'Primary', color: '#0d518c', opacity: 1 }]
    const r = b9(two('#0b4f8a', '#0d518c'), { libraryColours: lib })
    expect(r.findings[0].fix).toMatchObject({ value: '#0d518c', shapeId: 'a', text: 'Use the library colour "Primary"' })
    expect(b9(two('#0b4f8a', '#0d518c'), { libraryColours: [...lib, { id: '2', name: 'Dark', color: '#0b4f8a', opacity: 1 }] }).findings).toEqual([])
  })
  it('owns the pair at the deepest unit, for any order of children', () => {
    const card = (id, x, kids) => bare(id, x, 0, 300, 300, kids, { name: id })
    const mk = (flip) => {
      const c1 = card('Card 1', 0, [filled('a', 0, 0, 100, 100, '#0b4f8a')])
      const c2 = card('Card 2', 400, [filled('b', 400, 0, 100, 100, '#0d518c')])
      return screen(flip ? [c2, c1] : [c1, c2])
    }
    expect(b9(mk(false)).findings.map((f) => f.owner.name)).toEqual(['Home'])
    expect(b9(mk(true)).findings.map((f) => f.owner.name)).toEqual(['Home'])
    const inside = screen([card('Button', 0, [filled('a', 0, 0, 100, 100, '#0b4f8a'), filled('b', 100, 0, 100, 100, '#0d518c')]), card('Other', 400, [filled('c', 400, 0, 100, 100, '#0b4f8a')])])
    expect(b9(inside).findings.map((f) => f.owner.name)).toEqual(['Button'])
  })
})

describe('SRS-15 AC-14 B-9 grid and too many values', () => {
  const pad = (id, x, p) => bare(id, x, 0, 200, 100, [], { layout: 'flex', dir: 'row', paddingTop: p, paddingRight: p, paddingBottom: p, paddingLeft: p })
  it('flags 13 px next to 8, 16 and 24 px, and nothing when most values are off the grid', () => {
    const r = b9(screen([pad('a', 0, 8), pad('b', 220, 16), pad('c', 440, 24), pad('d', 660, 13)]))
    const g = r.findings.filter((f) => f.message.includes('grid'))
    expect(g).toHaveLength(1)
    expect(g[0].message).toBe('Padding 13 px in "d" is off the 4 px grid')
    expect(g[0].fix).toMatchObject({ value: 12, text: 'Use 12 or 16 px' })
    expect(b9(screen([pad('a', 0, 13), pad('b', 220, 14), pad('c', 440, 9), pad('d', 660, 8)])).findings.filter((f) => f.message.includes('grid'))).toEqual([])
    expect(b9(screen([pad('a', 0, 8), pad('b', 220, 16), pad('c', 440, 24), pad('d', 660, 13)]), { tolerances: { b9: { grid: 8 } } }).findings.filter((f) => f.message.includes('grid')).length).toBeGreaterThanOrEqual(g.length)
  })
  const seven = (n) => Array.from({ length: n }, (_, i) => filled(`f${i}`, i * 110, 0, 100, 100, hex(i)))
  it('hints a card with 7 colours, not the screen with the same 7, and a section that adds its own', () => {
    const card = (kids) => bare('Card', 0, 0, 500, 500, kids, { name: 'Card' })
    const section = (kids) => bare('Sec', 0, 0, 900, 900, kids, { name: 'Section' })
    const own = (n) => Array.from({ length: n }, (_, i) => filled(`o${i}`, 600 + i * 10, 600, 8, 8, hex(20 + i)))
    const many = (r) => r.findings.filter((f) => f.message.includes('the usual limit'))
    expect(many(b9(screen([card(seven(7))]))).map((f) => f.owner.name)).toEqual(['Card'])
    expect(many(b9(page([board('S', 0, 0, 1400, 1400, [section([card(seven(7))])], { name: 'Home', fills: [] })]))).map((f) => f.owner.name)).toEqual(['Card'])
    const withOwn = b9(page([board('S', 0, 0, 1400, 1400, [section([card(seven(7)), ...own(3)])], { name: 'Home', fills: [] })]))
    expect(many(withOwn).map((f) => f.owner.name).sort()).toEqual(['Card', 'Section'])
    expect(many(b9(screen(seven(7)))).filter((f) => f.owner.name === 'Home')).toEqual([])
    expect(many(b9(screen([card(seven(7))]), { libraryColours: seven(3).map((n, i) => ({ id: String(i), name: 'L' + i, color: n.fills[0].color, opacity: 1 })) }))).toEqual([])
    expect(many(b9(screen([card(seven(7))])))[0].message).toBe('"Card" uses 7 colours, 0 corner radii, 0 font sizes and 0 paddings; the usual limit is 6 colours')
  })
  it('scores every unit', () => {
    const r = b9(screen([filled('a', 0, 0, 10, 10, '#123456')]))
    for (const u of r.units) expect(u.scores['B-9']).toEqual({ colours: expect.any(Number), radii: expect.any(Number), sizes: expect.any(Number), paddings: expect.any(Number) })
  })
})

describe('SRS-15 AC-16 B-9 icons', () => {
  const toolbar = (kids) => screen([bare('Bar', 0, 0, 400, 60, kids, { name: 'Toolbar' })])
  it('hints an icon with two stroke widths', () => {
    const one = icon('i', 0, 0)
    one.children[0].strokes = [{ color: '#222222', opacity: 1, width: 1.5 }]
    one.children[1].strokes = [{ color: '#222222', opacity: 1, width: 2 }]
    const r = b9(toolbar([one]))
    expect(r.findings.map((f) => f.message)).toEqual(['"i" uses 2 stroke widths (1.5 and 2 px)'])
  })
  it('warns about 24 and 23 px icons, hints 16, 20 and 24 px once', () => {
    const w = b9(toolbar([icon('a', 0, 0), icon('b', 40, 0, { size: 23, gw: 12, gh: 12 })]))
    expect(w.findings).toHaveLength(1)
    expect(w.findings[0]).toMatchObject({ level: 'warning', owner: { name: 'Toolbar' } })
    expect(w.findings[0].message).toBe('Icons "a" and "b" in "Toolbar" are 24 and 23 px wide')
    const h = b9(toolbar([icon('a', 0, 0, { size: 16, gw: 8, gh: 8 }), icon('b', 40, 0, { size: 20, gw: 10, gh: 10 }), icon('c', 80, 0)]))
    expect(h.findings.map((f) => [f.level, f.message])).toEqual([['hint', 'Icons in "Toolbar" have 3 sizes: 16, 20 and 24 px']])
  })
  it('warns about near strokes and is quiet for equal icons', () => {
    const mk = (id, x, s) => icon(id, x, 0, { stroke: s })
    expect(b9(toolbar([mk('a', 0, 1.5), mk('b', 40, 2)])).findings.map((f) => f.message)).toEqual(['Icons "a" and "b" in "Toolbar" have strokes of 1.5 and 2 px'])
    expect(b9(toolbar([mk('a', 0, 2), mk('b', 40, 2)])).findings).toEqual([])
  })
})

describe('SRS-15 AC-16 B-9 fix round: flags, owners, outliers', () => {
  const card = (kids) => bare('Card', 0, 0, 500, 500, kids, { name: 'Card' })
  it('an agent recolouring one rect next to a near colour gets a warning that is not unit level', () => {
    const r = b9(screen([card([filled('a', 0, 0, 100, 100, '#0b4f8a'), filled('b', 130, 0, 100, 100, '#0d518c')])]))
    const f = r.findings.find((x) => x.level === 'warning')
    expect(f.owner.name).toBe('Card')
    expect(f.unitLevel).toBe(false)
  })
  it('near colours inside an icon are found, owned by the icon', () => {
    const i = icon('ic', 10, 10)
    i.children[0].fills = [{ kind: 'solid', color: '#0b4f8a', opacity: 1 }]
    i.children[1].fills = [{ kind: 'solid', color: '#0d518c', opacity: 1 }]
    const r = b9(screen([i]))
    expect(r.findings.map((f) => f.owner.name)).toEqual(['ic'])
  })
  it('near colours inside a control are owned by the control', () => {
    const c = bare('Btn', 0, 0, 200, 40, [filled('a', 0, 0, 100, 40, '#0b4f8a'), filled('b', 100, 0, 100, 40, '#0d518c')], { name: 'Btn' })
    expect(b9(screen([c])).findings.map((f) => f.owner.name)).toEqual(['Btn'])
  })
  it('reports one icon of 23 px among four of 24 px once', () => {
    const bar = bare('Bar', 0, 0, 400, 60, [icon('a', 0, 0), icon('b', 40, 0), icon('c', 80, 0), icon('d', 120, 0, { size: 23, gw: 12, gh: 12 })], { name: 'Toolbar' })
    const r = b9(screen([bar]))
    expect(r.findings.map((f) => f.message)).toEqual(['Icon "d" in "Toolbar" is 23 px wide; the others are 24 px'])
  })
})

describe('SRS-26 FR-1.7 the button of B-9', () => {
  const RED = '#d92d20'
  const NEAR = '#d92d21'
  const colour = { type: 'colour', id: 'c', libraryId: 'me', libraryName: 'this file', local: true, name: 'Red', color: RED, opacity: 1 }
  const nodes = (extra = []) => screen([
    filled('red', 0, 0, 100, 100, RED, {}),
    filled('a', 120, 0, 100, 100, NEAR),
    rect('b', 240, 0, 100, 100, { fills: [], strokes: [{ color: NEAR, opacity: 1, width: 2, i: 0 }] }),
    rect('c', 360, 0, 100, 100, { fills: [{ kind: 'solid', color: NEAR, opacity: 0.5 }, { kind: 'solid', color: '#ffffff', opacity: 1 }] }),
    ...extra,
  ])
  const run = (tree, reuse = { colours: [colour], pageId: 'p' }, library = [{ id: 'c', name: 'Red', color: RED }]) =>
    b9(tree, { libraryColours: library, ...(reuse ? { reuse } : {}) }).findings.filter((f) => f.variant?.startsWith('colour') || f.measured.colours)

  it('AC-2: names every layer of the near colour, with each paint, and is lossy', () => {
    const [f] = run(nodes())
    expect(f.action).toMatchObject({ kind: 'link-colour', label: 'Link all 3', lossless: false, unavailable: null, pageId: 'p', asset: { id: 'c', value: { color: RED, opacity: 1 } } })
    expect(f.action.targets.map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(f.action.expects.flat().map((e) => [e.property, e.color, e.opacity])).toEqual([['fill', NEAR, 1], ['stroke', NEAR, 1], ['fill', NEAR, 0.5]])
    expect(f.asset).toBeUndefined()
    expect(f.fix).toMatchObject({ action: 'colour', value: RED })
  })

  it('AC-8: a linked, a token-bound and a copy layer are no targets', () => {
    const [f] = run(nodes([
      rect('linked', 480, 0, 100, 100, { fills: [{ kind: 'solid', color: NEAR, opacity: 1, refId: 'x' }] }),
      filled('tokened', 600, 0, 100, 100, NEAR, { tokens: ['fill'] }),
      bare('copy', 720, 0, 100, 100, [filled('in', 720, 0, 10, 10, NEAR)], { component: 'copy' }),
    ]))
    expect(f.action.targets.map((t) => t.id)).toEqual(['a', 'b', 'c'])
  })

  it('AC-8: no button without a Reuse read, near a plain colour, a token or a colour of a library', () => {
    expect(run(nodes(), null)[0].action).toBeUndefined()
    expect(run(nodes(), { colours: [{ ...colour, local: false }] })[0].action).toBeUndefined()
    expect(run(nodes(), { colours: [] }, [])[0].action).toBeUndefined()
    const tokened = screen([filled('red', 0, 0, 100, 100, RED, { tokens: ['fill'] }), filled('a', 120, 0, 100, 100, NEAR)])
    expect(run(tokened, { colours: [] }, [])[0].action).toBeUndefined()
  })

  it('AC-5: at most 100 targets, with the total', () => {
    const many = Array.from({ length: 101 }, (_, i) => filled(`n${i}`, (i % 12) * 110, 120 + Math.floor(i / 12) * 60, 100, 40, NEAR))
    const [f] = run(screen([filled('red', 0, 0, 100, 100, RED), ...many]))
    expect(f.action).toMatchObject({ label: 'Link the first 100 of 101', total: 101 })
    expect(f.action.targets).toHaveLength(100)
  })
})
