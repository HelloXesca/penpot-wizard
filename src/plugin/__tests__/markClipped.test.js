import { describe, it, expect } from 'vitest'
import { analyzeLayout, clippedMarks, painted, toLayoutNode } from '../layoutCheck.js'

// Builders. Children are listed bottom -> top.
const node = (type, name, x, y, width, height, extra = {}, children = []) =>
  ({ id: name, name, type, x, y, width, height, children, ...extra })
const board = (name, x, y, w, h, children = [], extra = {}) => node('board', name, x, y, w, h, { clip: true, ...extra }, children)
const group = (name, x, y, w, h, children, extra = {}) => node('group', name, x, y, w, h, extra, children)
const shape = (name, x, y, w, h, extra = {}) => node('rectangle', name, x, y, w, h, { painted: true, ...extra })
const path = (name, x, y, w, h, extra = {}) => node('path', name, x, y, w, h, { painted: true, path: true, ...extra })
const text = (name, x, y, w, h) => node('text', name, x, y, w, h, { content: true, painted: true })
const title = (x = 30, y = 40) => text('Title', x, y, 120, 24)

/** An icon of two paths on a filled circle, 48 x 48. */
const bell = (x, y, name = 'bell', extra = {}) => group(name, x, y, 48, 48, [
  shape(`${name}-bg`, x, y, 48, 48, { type: 'ellipse' }), path(`${name}-a`, x + 12, y + 12, 24, 20), path(`${name}-b`, x + 18, y + 34, 12, 4),
], extra)
const screen = (...children) => board('Screen', 0, 0, 390, 844, children, { painted: true })
const row = (...children) => board('Row', 20, 100, 350, 60, [title(30, 118), ...children])
const found = (root, ids) => clippedMarks(root, ids).map((i) => `${i.shape.name}|${i.by.name}|${i.side}|${i.missing}|${i.visible}`)

describe('SRS-41 FR-1: a cut-off mark is reported', () => {
  it('SRS-41 FR-1.1, FR-1.2, FR-1.4: the round button 17 px above its row, which cuts inside the screen', () => {
    const [issue, ...rest] = clippedMarks(screen(row(bell(300, 83))))
    expect(rest).toEqual([])
    expect(issue).toEqual({
      type: 'mark-clipped', severity: 'warning', shape: { id: 'bell', name: 'bell' }, by: { id: 'Row', name: 'Row' },
      side: 'top', missing: 17, visible: 0.67,
      fix: 'Move "bell" and what lies behind it inside "Row" or enlarge that board, unless meant.',
    })
  })

  it('SRS-41 FR-1.2: cut by the screen, and two boards deep', () => {
    expect(found(screen(title(), bell(360, 40)))).toEqual(['bell|Screen|right|18|0.65'])
    const deep = screen(title(), board('Card', 20, 100, 350, 200, [title(30, 110), board('Head', 20, 100, 350, 60, [bell(300, 110)], { clip: false })]))
    expect(found(screen(deep))).toEqual([])
    const cut = screen(title(), board('Card', 20, 100, 350, 200, [title(30, 110), board('Head', 20, 100, 340, 60, [bell(320, 110)], { clip: false })]))
    expect(found(cut)).toEqual([])
    const over = screen(board('Card', 20, 100, 350, 200, [title(30, 180), board('Head', 20, 100, 340, 60, [bell(340, 110)], { clip: false })]))
    expect(found(over)).toEqual(['bell|Card|right|18|0.65'])
  })

  it('SRS-41 FR-1.1: a button with a whole label, and one issue for a mark of many paths', () => {
    const buy = group('Buy', 340, 200, 100, 40, [shape('buy-bg', 340, 200, 100, 40), text('Buy label', 345, 210, 30, 20)])
    expect(found(screen(title(), buy))).toEqual(['Buy|Screen|right|50|0.57'])
    const many = group('star', 370, 300, 40, 40, Array.from({ length: 9 }, (_, i) => path(`p${i}`, 370, 300, 40, 40)))
    expect(found(screen(title(), many))).toEqual(['star|Screen|right|20|0.5'])
  })

  // the layers of the header that started the SRS, read in Penpot on 1 January 2027
  const header = (baseFill, ...first) => screen(board('Header', 20, 24, 350, 58, [
    ...first,
    shape('Notifications button', 342, 30, 46, 46, { type: 'ellipse' }),
    group('icon-bell', 353, 41, 24, 24, [
      shape('base-background', 353, 41, 24, 24, { painted: baseFill }), path('p1', 357, 44, 16, 14), path('p2', 361, 59, 8, 4),
    ]),
  ]))

  it('SRS-41 AC-6: the bell of §1: the icon group once, with and without a fill on its background', () => {
    expect(found(header(true, title(30, 40)))).toEqual(['icon-bell|Header|right|7|0.75'])
    expect(found(header(false, title(30, 40)))).toEqual(['icon-bell|Header|right|3|0.84'])
    // FR-2.5: with no text in the header the rule takes it for a drawing
    expect(found(header(true))).toEqual([])
    // the button behind the bell is cut too, and is one plain shape: only the bell is named, so the words take both along
    const issues = clippedMarks(header(true, title(30, 40)))
    expect(issues.map((i) => i.shape.name)).toEqual(['icon-bell'])
    expect(issues[0].fix).toContain('"icon-bell" and what lies behind it inside "Header"')
  })
})

describe('SRS-41 FR-2: what is not reported, and the partner that is', () => {
  const cutAt = (mark) => found(screen(title(), mark)).length
  const icon = (w, h, x = 390 - w / 2) => group('g', x, 300, w, h, [path('a', x, 300, w, h)])

  it('SRS-41 FR-1.3: 90% seen or wholly outside are quiet', () => {
    const wide = (x) => group('g', x, 300, 40, 40, [path('a', x, 300, 40, 40)])
    expect([cutAt(wide(354)), cutAt(wide(355))]).toEqual([0, 1])
    expect([cutAt(wide(390)), cutAt(wide(388))]).toEqual([0, 1])
  })

  it('SRS-41 FR-2.1: a board that does not clip cuts nothing', () => {
    const at = (clip) => found(screen(board('Card', 20, 100, 200, 100, [title(30, 150), bell(196, 76)], { clip })))
    expect(at(false)).toEqual([])
    expect(at(true)).toHaveLength(1)
  })

  it('SRS-41 FR-2.2: a shadow or an empty margin over the edge is quiet', () => {
    const margin = (inner) => group('g', 360, 300, 40, 40, [shape('empty', 360, 300, 40, 40, { painted: false }), path('a', inner, 310, 20, 20), path('b', 365, 310, 5, 5)])
    expect([cutAt(margin(368)), cutAt(margin(378))]).toEqual([0, 1])
  })

  it('SRS-41 FR-1.3: only what lies in the box of the mark counts: a mask or a board inside hides the rest', () => {
    const card = (mark) => screen(board('Card', 20, 100, 350, 100, [title(30, 110), mark]))
    const avatar = group('avatar', 40, 140, 48, 48, [shape('mask', 40, 140, 48, 48, { type: 'ellipse' }), path('art', 40, 140, 48, 90)])
    expect(found(card(avatar))).toEqual([])
    const button = group('Buy', 40, 150, 120, 40, [
      shape('bg', 40, 150, 120, 40), board('ic', 48, 158, 24, 24, [path('big', 48, 158, 24, 82)]), text('Label', 80, 162, 60, 16),
    ])
    expect(found(card(button))).toEqual([])
    expect(found(card(group('cut', 40, 170, 48, 48, avatar.children.map((c) => ({ ...c, y: 170 })))))).toHaveLength(1)
  })

  it('SRS-41 FR-1.3: wholly outside and flush with the edge is quiet, also when rounding leaves a sliver', () => {
    const flush = (x) => found(screen(title(), bell(x, 300.4)))
    expect([flush(390), flush(390 - 1e-9), flush(389.99)]).toEqual([[], [], []])
    expect(flush(388)).toHaveLength(1)
  })

  it('SRS-41 FR-2.3: sizes: 16 px and 64 px sides, and a mark inside a larger group', () => {
    expect([cutAt(icon(15, 40)), cutAt(icon(16, 40))]).toEqual([0, 1])
    expect([cutAt(icon(65, 40)), cutAt(icon(64, 40))]).toEqual([0, 1])
    expect([cutAt(icon(40, 65)), cutAt(icon(40, 64))]).toEqual([0, 1])
    const large = group('large', 200, 300, 220, 80, [path('a', 200, 300, 30, 30), bell(372, 300)])
    // the large group is cut by the screen too, so what is in it is quiet (FR-2.6); inside the screen it is not
    expect(cutAt(large)).toBe(0)
    const within = board('Box', 20, 200, 350, 200, [title(30, 360), group('large', 40, 180, 220, 80, [path('a', 40, 220, 30, 30), bell(200, 180)])])
    expect(found(screen(within))).toEqual([])
    const plain = board('Box', 20, 200, 350, 200, [title(30, 360), group('large', 40, 220, 360, 60, [path('a', 40, 220, 30, 30), bell(200, 185)])])
    expect(found(screen(plain))).toEqual([])
  })

  it('SRS-41 FR-2.4: one plain shape, and a faint mark', () => {
    expect(cutAt(shape('circle', 370, 300, 48, 48, { type: 'ellipse' }))).toBe(0)
    expect(cutAt(group('one', 370, 300, 40, 40, [shape('c', 370, 300, 40, 40)]))).toBe(0)
    expect(cutAt(group('two', 370, 300, 40, 40, [shape('c', 370, 300, 40, 40), shape('d', 375, 305, 10, 10)]))).toBe(1)
    const faint = (a, b) => screen(title(), board('Layer', 0, 0, 390, 844, [bell(370, 300, 'bell', { opacity: b })], { clip: false, opacity: a }))
    expect([found(faint(0.7, 0.7)).length, found(faint(1, 0.5)).length]).toEqual([0, 1])
    expect(cutAt(group('pic', 370, 300, 40, 40, [path('a', 370, 300, 40, 40), shape('photo', 370, 300, 40, 40, { content: true })]))).toBe(0)
    const two = group('two texts', 340, 300, 100, 40, [shape('bg', 340, 300, 100, 40), text('a', 345, 305, 20, 10), text('b', 345, 320, 20, 10)])
    expect(cutAt(two)).toBe(0)
  })

  it('SRS-41 FR-2.5: a drawing: no text in the board that cuts, or a small board', () => {
    const drawing = (...more) => screen(title(), board('Art', 20, 100, 200, 200, [bell(196, 120), ...more]))
    expect(found(drawing())).toEqual([])
    expect(found(drawing(title(30, 250)))).toHaveLength(1)
    const small = (w) => screen(title(), board('Avatar', 100, 100, w, w, [text('n', 101, 101, 10, 10), bell(100 + w - 20, 110)]))
    expect([found(small(64)).length, found(small(65)).length]).toEqual([0, 1])
  })

  it('SRS-41 FR-2.6: the end of a row or a column of equal marks', () => {
    const inRow = (...xs) => screen(title(), ...xs.map((x, i) => bell(x, 300, `b${i}`)))
    expect(found(inRow(195, 255, 315, 375))).toEqual([])
    expect(found(inRow(255, 315, 375))).toHaveLength(1)
    expect(found(inRow(192, 255, 315, 375))).toHaveLength(1)
    const left = (...xs) => screen(title(), ...xs.map((x, i) => bell(x, 300, `b${i}`)))
    expect(found(left(-30, 30, 90, 150))).toEqual([])
    const column = (...ys) => screen(title(), ...ys.map((y, i) => bell(100, y, `b${i}`)))
    expect(found(column(640, 700, 760, 820))).toEqual([])
    expect(found(column(700, 760, 820))).toHaveLength(1)
    // cut across the row, not along it
    expect(found(screen(title(), ...[195, 255, 315, 375].map((x, i) => bell(x - 20, 820, `b${i}`))))).toHaveLength(4)
  })

  it('SRS-41 FR-2.6: a mark in a card that is cut itself', () => {
    const card = (x) => screen(title(), board('Card', x, 300, 200, 100, [bell(x + 180, 310)], { clip: false }))
    expect(found(card(200))).toEqual([])
    expect(found(card(190))).toHaveLength(1)
  })

  it('SRS-41 FR-3.2: a button whose label is already reported', () => {
    const root = screen(title(), group('Buy', 340, 200, 100, 40, [shape('bg', 340, 200, 100, 40), text('Buy label', 370, 210, 60, 20)]))
    const clipped = analyzeLayout(root).issues.filter((i) => i.type === 'clipped').map((i) => i.shape.id)
    expect(clipped).toEqual(['Buy label'])
    expect(found(root, new Set(clipped))).toEqual([])
    expect(found(root)).toHaveLength(1)
  })
})

describe('SRS-41 NFR-1: what is read from Penpot, and the time', () => {
  it('SRS-41 FR-2.2: painted, per kind of fill and stroke', () => {
    expect([{ fillColor: '#000' }, { fillImage: {} }, { fillColorGradient: {} }].map((f) => painted([f]))).toEqual([true, true, true])
    expect([painted([{ fillColor: '#000', fillOpacity: 0 }]), painted([]), painted('mixed'), painted([], [{ strokeColor: '#000', strokeStyle: 'none' }])])
      .toEqual([false, false, false, false])
    expect([painted([], [{ strokeColor: '#000' }]), painted([], [{ strokeColorGradient: {} }])]).toEqual([true, true])
    expect(painted([], [{ strokeColor: '#000', strokeOpacity: 0 }])).toBe(false)
  })

  it('SRS-41 NFR-1: strokes are read only for a small shape that no fill shows', () => {
    let reads = 0
    const make = (width, fills) => ({ id: 's', type: 'rectangle', x: 0, y: 0, width, height: 20, fills, get strokes() { reads += 1; return [{ strokeColor: '#000' }] } })
    expect([toLayoutNode(make(65, [])).painted, toLayoutNode(make(64, [{ fillColor: '#000' }])).painted, reads]).toEqual([false, true, 0])
    expect([toLayoutNode(make(64, [])).painted, reads]).toEqual([true, 1])
    expect(toLayoutNode({ id: 'b', type: 'boolean', width: 20, height: 20 })).toMatchObject({ path: true, painted: false })
  })

  it('SRS-41 NFR-1: 4,000 shapes within 20 ms', () => {
    const many = screen(title(), ...Array.from({ length: 999 }, (_, i) => bell(360, i % 780, `b${i}`)))
    const times = Array.from({ length: 5 }, () => { const t = performance.now(); clippedMarks(many); return performance.now() - t })
    process.stdout.write(`\nclippedMarks, 4,000 shapes, ms: ${times.map((t) => t.toFixed(1))}\n`)
    expect(times.sort((a, b) => a - b)[2]).toBeLessThan(20)
  })
})
