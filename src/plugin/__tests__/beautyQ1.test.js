import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { board, page, path, rect, text } from './beautyFixtures'
import { bare } from './beautyP4Fixtures'
import { applyQFix, mirrorTree, shiftTree } from './srs17Fixtures'

const q1 = (tree, opts) => lintDesign(tree, { rules: ['Q-1'], ...opts })
const scr = (children, extra) => page([board('S', 0, 0, 400, 800, children, { name: 'Home', ...extra })])
const kind = (r, k) => r.findings.filter((f) => f.measured.kind === k)
const margins = (r) => kind(r, 'margins')
const centre = (r) => kind(r, 'centre')
const R = (id, x, y, w = 100) => rect(id, x, y, w, 40)
const col = (xs, w = 100) => xs.map((x, i) => R(String.fromCharCode(97 + i), x, 20 + i * 60, w))

describe('SRS-17 AC-3 Q-1 side margins', () => {
  it('SRS-17 AC-3 SRS-17 FR-2.3: three margins are a warning, with the message and the fix', () => {
    const r = q1(scr(col([16, 16, 32, 64])))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.level).toBe('warning')
    expect(f.owner.id).toBe('S')
    expect(f.message).toBe('"Home" uses 3 side margins: 16, 32 and 64 px')
    expect(f.measured).toMatchObject({ k: 3, margins: [16, 32, 64], target: 16 })
    expect(f.fix.text).toBe('Use 16 px on both sides')
    expect(f.fix.moves).toEqual([{ shapeId: 'c', dx: -16, dy: 0 }, { shapeId: 'd', dx: -48, dy: 0 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-2.3: two margins are a hint, one is quiet', () => {
    const r = q1(scr(col([16, 16, 32])))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].level).toBe('hint')
    expect(r.findings[0].message).toBe('"Home" uses 2 side margins: 16 and 32 px')
    expect(q1(scr(col([16, 16, 16]))).findings).toEqual([])
  })

  it('SRS-17 AC-3 SRS-17 FR-2.2: near cases on each side of each limit', () => {
    const n = (kids) => margins(q1(scr(kids))).length
    expect(n(col([16, 18]))).toBe(0)
    expect(n(col([16, 18.25]))).toBe(1)
    expect(n(col([16, 16, 100]))).toBe(1)
    expect(n(col([16, 16, 100.25]))).toBe(0)
    expect(n(col([16, 16, 0.04]))).toBe(0)
    expect(n(col([16, 16, 0.25]))).toBe(1)
    // background by area alone: 380 x 758 is 90.01% of 400 x 800
    const bgOut = (h) => [rect('bg', 10, 20, 380, h), rect('a', 32, 100, 100, 40), rect('b', 32, 770, 100, 20)]
    expect(n(bgOut(758))).toBe(0)
    const r = margins(q1(scr(bgOut(750))))
    expect(r).toHaveLength(1)
    expect(r[0].measured.margins).toEqual([10, 32])
  })

  it('SRS-17 AC-3 SRS-17 FR-2.1: left and right margins count together; a free text edge and a part behind another give none', () => {
    const n = (kids) => margins(q1(scr(kids))).length
    expect(n([R('a', 16, 20), R('b', 284, 80)])).toBe(0)
    expect(n([R('a', 16, 20), R('b', 260, 80)])).toBe(1)
    expect(n([R('a', 16, 20), text('t', 16, 80, 360, 20)])).toBe(0)
    expect(n([R('a', 16, 20, 48), R('b', 80, 20)])).toBe(0)
  })

  it('SRS-17 FR-2.1: a background rectangle over the whole screen hides no margin', () => {
    const rows = [0, 1, 2].map((i) => rect(`r${i}`, 16, 20 + i * 70, 358, 60))
    const tiles = [0, 1, 2].map((i) => rect(`t${i}`, 30 + i * 114, 300, 102, 80))
    const run = (kids) => margins(q1(page([board('S', 0, 0, 390, 800, kids, { name: 'Home' })]))).map((f) => f.message)
    const found = run([...rows, ...tiles])
    expect(found).toEqual(['"Home" uses 2 side margins: 16 and 30 px'])
    expect(run([rect('bg', 0, 0, 390, 800), ...rows, ...tiles])).toEqual(found)
  })

  it('SRS-17 FR-2.1: a background a little short of the screen, or a sheet inset by 8 px, is no card', () => {
    const rows = [0, 1, 2].map((i) => rect(`r${i}`, 16, 20 + i * 70, 358, 60))
    const tiles = [0, 1, 2].map((i) => rect(`t${i}`, 30 + i * 114, 300, 102, 80))
    const run = (kids) => margins(q1(page([board('S', 0, 0, 390, 800, kids, { name: 'Home' })]))).map((f) => f.message)
    for (const bg of [rect('bg', 0, 0, 389, 799), rect('bg', 8, 8, 374, 784)]) {
      expect(run([bg, ...rows, ...tiles])).toContain('"Home" uses 2 side margins: 16 and 30 px')
    }
  })

  it('SRS-17 AC-3 SRS-17 FR-2.4: the target is the most used margin; a tie goes to the topmost part; a wide part gets dx and width', () => {
    const t = (xs, ys) => margins(q1(scr(xs.map((x, i) => R(String.fromCharCode(97 + i), x, ys[i]))))).map((f) => f.measured.target)
    expect(t([32, 32, 16, 16], [20, 100, 200, 300])).toEqual([32])
    expect(t([16, 16, 32, 32], [200, 300, 20, 100])).toEqual([32])
    const r = margins(q1(scr([rect('w', 40, 20, 320, 40), R('a', 16, 80), R('b', 16, 140), R('c', 16, 200)])))
    expect(r[0].fix.moves).toEqual([{ shapeId: 'w', dx: -24, dy: 0, width: 368 }])
  })

  it('SRS-17 AC-3 SRS-17 FR-2.4: applying the fix leaves no Q-1 finding', () => {
    for (const tree of [scr(col([16, 16, 32, 64])), scr([rect('w', 40, 20, 320, 40), R('a', 16, 80), R('b', 16, 140), R('c', 16, 200)])]) {
      const f = margins(q1(tree))[0]
      expect(f).toBeTruthy()
      expect(margins(q1(applyQFix(tree, f.fix)))).toEqual([])
    }
  })

  it('SRS-17 AC-3 SRS-17 FR-2.5: a wide part off centre is a warning; near cases on each side', () => {
    const w = (id, l, r) => rect(id, l, 100, 400 - l - r, 40)
    const c = (l, r) => centre(q1(scr([R('s', 16, 20), w('w', l, r)])))
    expect(c(16, 24)).toEqual([])
    const f = c(16, 24.25)
    expect(f).toHaveLength(1)
    expect(f[0].message).toBe('"w" is 4.1 px off centre in "Home": margins 16 and 24.3 px')
    expect(f[0].fix.moves[0].dx).toBe(4.1)
    expect(f[0].fix.text).toBe('Move it 4.1 px right')
    expect(c(16, 32)).toEqual([])
    expect(c(16, 31.75)).toHaveLength(1)
    const tree = scr([R('s', 16, 20), w('w', 16, 24.25)])
    expect(centre(q1(applyQFix(tree, f[0].fix)))).toEqual([])
    const flex = page([board('L', 0, 0, 400, 800, [R('s', 16, 20), w('w', 16, 24.25)], { name: 'Row', layout: 'flex', dir: 'row', justifyContent: 'center' })])
    expect(centre(q1(flex))).toEqual([])
  })

  it('SRS-17 AC-4 Q-1 on a flex board names the layout setting', () => {
    const kids = col([16, 16, 32, 64]).map((k) => ({ ...k }))
    const tree = page([board('L', 0, 0, 400, 600, kids, { name: 'List', layout: 'flex', dir: 'column', alignItems: 'start', paddingLeft: 16 })])
    const f = margins(q1(tree))
    expect(f).toHaveLength(1)
    expect(f[0].level).toBe('warning')
    expect(f[0].fix.text).toBe('Set the side padding of "List" to 16 px and let these parts fill the width')
    expect(f[0].fix.action).toBe('padding')
    expect(f[0].fix.moves).toBeUndefined()
  })

  it('SRS-17 AC-3 SRS-17 FR-2.6 SRS-17 NFR-4: translation, mirroring and the order of the parts', () => {
    const tree = scr(col([16, 16, 32, 64]))
    const base = q1(tree).findings
    const shifted = q1(shiftTree(tree, 137.25, -48.5)).findings
    expect(shifted.map((f) => f.key)).toEqual(base.map((f) => f.key))
    expect(shifted.map((f) => f.message)).toEqual(base.map((f) => f.message))
    const mirrored = q1(mirrorTree(tree)).findings
    expect(mirrored.map((f) => [f.message, f.level, f.key])).toEqual(base.map((f) => [f.message, f.level, f.key]))
    const rev = q1({ ...tree, children: [{ ...tree.children[0], children: [...tree.children[0].children].reverse() }] }).findings
    expect(rev.map((f) => f.key)).toEqual(base.map((f) => f.key))
    expect(rev.map((f) => f.message)).toEqual(base.map((f) => f.message))
    // centre case: left and right swap, dx changes sign
    const wide = scr([R('s', 16, 20), rect('w', 16, 100, 359.75, 40)])
    const a = centre(q1(wide))[0]
    const b = centre(q1(mirrorTree(wide)))[0]
    expect(a.measured.left).toBe(b.measured.right)
    expect(a.measured.right).toBe(b.measured.left)
    expect(a.fix.moves[0].dx).toBe(-b.fix.moves[0].dx)
  })

  it('SRS-17 FR-2.4: a margin that Q-2 calls crowded is not the target (N-23)', () => {
    const tree = scr([text('t', 297, 20, 100, 20, { align: 'right' }), R('a', 16, 100)])
    const r = margins(q1(tree))
    expect(r).toHaveLength(1)
    expect(r[0].level).toBe('hint')
    expect(r[0].measured.target).toBe(16)
    expect(r[0].fix.text).toBe('Use 16 px on both sides')
  })

  it('SRS-17 FR-1.2: units with fewer than 2 parts, icons and controls are not judged', () => {
    expect(q1(scr([R('a', 16, 20)])).findings).toEqual([])
    const ic = board('ic', 16, 100, 24, 24, [path('p1', 18, 102, 8, 8), path('p2', 28, 108, 8, 8)], { name: 'Icon', fills: [] })
    expect(q1(scr([ic, R('z', 16, 300)])).findings).toEqual([])
    const btn = bare('btn', 100, 400, 120, 40, [rect('bi', 108, 412, 16, 16), text('bt', 140, 410, 60, 20)], { name: 'Button' })
    expect(q1(page([btn])).findings).toEqual([])
  })

  it('SRS-17 NFR-3: the same tree twice, and its JSON copy, give equal findings', () => {
    const tree = scr(col([16, 16, 32, 64]))
    expect(q1(tree)).toEqual(q1(tree))
    expect(q1(JSON.parse(JSON.stringify(tree)))).toEqual(q1(tree))
  })
})

describe('SRS-17 FR-2.1 what lies on a card gives no margin', () => {
  // three rows at 16 px give the screen its margin; `more` sits below them
  const rows = [0, 1, 2].map((i) => R(`row${i}`, 16, 20 + i * 60, 368))
  const named = (kids) => {
    const r = q1(scr([...rows, ...kids]))
    return r.findings.flatMap((f) => [f.fix.shapeId, ...(f.fix.moves ?? []).map((m) => m.shapeId)]).filter(Boolean)
  }
  const card = (x = 40, w = 300, extra) => rect('card', x, 300, w, 120, extra)

  it('SRS-17 FR-2.1: a text and an icon on a card give none; the card itself still does', () => {
    const ids = named([card(40, 344), text('word', 64, 320, 100, 20, { align: 'right' }), rect('icon', 70, 360, 32, 32)])
    expect(ids).toContain('card')
    expect(ids).not.toContain('icon')
    expect(ids).not.toContain('word')
  })

  it('SRS-17 FR-2.1: a tile at the edge of its unit with its icon and label', () => {
    const tiles = [16, 112, 208].flatMap((x, i) => [rect(`tile${i}`, x, 300, 80, 80), rect(`ic${i}`, x + 28, 312, 24, 24), text(`l${i}`, x + 20, 350, 40, 16, { align: 'center' })])
    expect(named(tiles).filter((id) => /^(ic|l)\d/.test(id))).toEqual([])
  })

  it('SRS-17 FR-2.1: not on a card, on a full-width band, on a text or under the shape: as before', () => {
    expect(named([rect('loose', 70, 320, 32, 32)])).toContain('loose')
    expect(named([rect('band', 0, 300, 400, 120), rect('onBand', 70, 320, 32, 32)])).toContain('onBand')
    expect(named([rect('under', 70, 320, 32, 32), card(40, 344)])).toContain('under')
    expect(named([card(40, 344, { fills: [], opaque: false }), rect('inside', 70, 320, 32, 32)])).toContain('inside')
  })

  it('SRS-17 FR-2.1: a wide text on a card is not reported as off centre; the card is', () => {
    const wide = R('wide', 16, 320, 356)
    const ids = (kids) => centre(q1(scr([...rows, ...kids]))).flatMap((f) => [f.fix.shapeId, ...(f.fix.moves ?? []).map((m) => m.shapeId)])
    expect(ids([wide])).toContain('wide')
    expect(ids([card(10, 376), wide])).not.toContain('wide')
  })

  it('SRS-17 FR-2.1: inside a card that is a board, its own children are judged', () => {
    const kids = [16, 16, 32, 64].map((x, i) => R(`k${i}`, 40 + x, 120 + i * 60, 200))
    const r = q1(scr([board('K', 40, 100, 320, 300, kids, { fills: [{ kind: 'solid', color: '#eeeeee', opacity: 1 }] })]))
    expect(margins(r).map((f) => f.owner.id)).toContain('K')
  })
})

describe('SRS-17 FR-2.1 items spread over a band', () => {
  it('SRS-17 FR-2.1: the icons of a tab bar get no margin advice', () => {
    const rows = [0, 1, 2].map((i) => R(`row${i}`, 16, 20 + i * 60, 358))
    const icons = [0, 1, 2, 3].map((i) => rect(`icon${i}`, 37 + 97.5 * i, 514, 24, 24))
    const named = (kids) => q1(scr([...rows, ...kids])).findings.flatMap((f) => [f.fix.shapeId, ...(f.fix.moves ?? []).map((m) => m.shapeId)])
    expect(named([rect('bar', 0, 500, 390, 80), ...icons]).filter((id) => id?.startsWith('icon'))).toEqual([])
  })
})

describe('SRS-17 FR-2.1 what hangs over a card', () => {
  const rows = [0, 1, 2].map((i) => R(`row${i}`, 16, 20 + i * 60, 368))
  const named = (kids) => q1(scr([...rows, ...kids])).findings.flatMap((f) => [f.fix.shapeId, ...(f.fix.moves ?? []).map((m) => m.shapeId)])

  it('SRS-17 FR-2.1: a badge on a corner and letters wider than their tile give no margin', () => {
    const ids = named([rect('tile', 40, 300, 72, 72), rect('badge', 102, 294, 16, 16), text('word', 37, 340, 78, 16, { align: 'center' })])
    expect(ids).not.toContain('badge')
    expect(ids).not.toContain('word')
  })

  it('SRS-17 FR-2.1: a floating button over a large panel is judged as before', () => {
    const panel = rect('panel', 10, 220, 370, 500)
    expect(named([panel, rect('fab', 320, 660, 56, 56, { borderRadius: 28 })])).toContain('fab')
    expect(named([panel, rect('square', 320, 660, 56, 56)])).not.toContain('square')
  })
})
