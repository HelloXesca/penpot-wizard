import { describe, it, expect } from 'vitest'
import { lintDesign } from '../beautyLint'
import { textContentBox } from '../beautyRules/containers'
import { board, button, group, page, path, rect, text } from './beautyFixtures'

const b1 = (tree, opts = {}) => lintDesign(tree, { rules: ['B-1'], ...opts })
const flexBoard = (extra) => board('Row', 100, 100, 80, 40, [], { layout: 'flex', dir: 'row', paddingLeft: 12, paddingRight: 20, paddingTop: 10, paddingBottom: 10, ...extra })

describe('SRS-15 AC-2 text content box', () => {
  const t = (extra) => text('t', 10, 20, 50, 16, extra)
  it('without textBounds: auto-width uses both axes, a fixed box only what it knows', () => {
    expect(textContentBox(t({ growType: 'auto-width' }))).toEqual({ x: [10, 60], y: [20, 36], source: 'box' })
    expect(textContentBox(t({ growType: 'fixed', align: 'center' }))).toMatchObject({ x: [10, 60], y: null })
    expect(textContentBox(t({ growType: 'fixed', align: 'left' }))).toMatchObject({ x: null, y: null })
    expect(textContentBox(t({ growType: 'fixed', align: 'left', verticalAlign: 'center' }))).toMatchObject({ x: null, y: [20, 36] })
    expect(textContentBox(t({ growType: 'auto-height', align: 'left' }))).toMatchObject({ x: null, y: [20, 36] })
    expect(textContentBox(t({ growType: 'auto-height', align: 'center' }))).toMatchObject({ x: [10, 60], y: [20, 36] })
  })
  it('with textBounds: always the bounds, also for a fixed left-aligned text', () => {
    const tb = { x: 12, y: 22, width: 30, height: 12 }
    expect(textContentBox(t({ growType: 'fixed', align: 'left', textBounds: tb }))).toEqual({ x: [12, 42], y: [22, 34], source: 'line-box' })
  })
  it('a null or empty textBounds falls back', () => {
    expect(textContentBox(t({ textBounds: null })).source).toBe('box')
    expect(textContentBox(t({ textBounds: { x: 1, y: 1, width: 0, height: 5 } })).source).toBe('box')
    expect(textContentBox(t({ textBounds: { x: NaN, y: 1, width: 4, height: 5 } })).source).toBe('box')
  })
})

describe('SRS-15 AC-1 B-1 off centre', () => {
  it('reports a label 4 px right of centre in a 120 x 40 button', () => {
    const r = b1(page([button('btn', { tx: 40 })]))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f).toMatchObject({ rule: 'B-1', level: 'warning', limit: 2.4, message: '"Buy" is 4 px right of centre in "Button"' })
    expect(f.measured).toMatchObject({ axis: 'x', gaps: [40, 32], offset: 4, tol: 2.4, kind: 'box', contentBox: 'box' })
    expect(f.fix).toMatchObject({ action: 'move', shapeId: 'btn-t', dx: -4 })
    expect(f.fix.text.startsWith('Move it 4 px left')).toBe(true)
    expect(f.fix.text).toContain('flex layout with centred items')
    expect(f.container).toEqual({ id: 'btn', name: 'Button' })
    expect(f.owner).toMatchObject({ id: 'btn', role: 'control' })
  })
  it('is quiet for centred content and for an offset within the tolerance', () => {
    expect(b1(page([button('btn')])).findings).toEqual([])
    expect(b1(page([button('btn', { tx: 37 })])).findings).toEqual([]) // 2 px total, tol 2.4
  })
  it('does not flag a left label in a wide card, and a tall box is no container', () => {
    const card = (h) => page([board('Card', 0, 0, 320, h, [text('t', 16, 20, 48, 20)])])
    expect(b1(card(60)).findings).toEqual([])
    expect(b1(card(200)).findings).toEqual([])
    expect(b1(page([button('btn', { tx: -10 })])).findings).toEqual([])
  })
  it('uses the 1.5 band without a centring signal and 3 with one (FR-2.3)', () => {
    const row = (name, l, r) => page([board(name, 0, 0, l + 48 + r, 40, [text('t', l, 10, 48, 20)])])
    expect(b1(row('Row', 40, 32)).findings).toHaveLength(1)
    expect(b1(row('Row', 20, 36)).findings).toEqual([])
    expect(b1(row('Chip', 20, 36)).findings).toHaveLength(1)
  })
  it('finds a group with a background, a component copy and a sibling button', () => {
    const g = page([group('Chip', [rect('bg', 100, 100, 120, 40), text('t', 140, 110, 48, 20, { align: 'center' })])])
    expect(b1(g).findings[0].container.id).toBe('Chip')
    const copy = page([board('Frame', 100, 100, 120, 40, [text('t', 140, 110, 48, 20)], { component: 'copy', componentRoot: true })])
    expect(b1(copy).findings).toHaveLength(1)
    const screen = board('Screen', 0, 0, 1440, 900, [
      rect('wide', 90, 90, 200, 70, { name: 'Wide' }),
      rect('bg', 100, 100, 120, 40, { name: 'Btn bg' }),
      text('t', 140, 110, 48, 20, { align: 'center' }),
    ])
    const r = b1(page([screen]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0]).toMatchObject({ container: { id: 'bg' }, measured: { kind: 'sibling' } })
    expect(r.findings[0].owner.id).toBe('Screen')
  })
  it('checks the paddings of a flex board and leaves out absolute children', () => {
    const t = text('t', 112, 110, 48, 20)
    const abs = rect('abs', 170, 100, 10, 10, { absolute: true })
    const r = b1(page([flexBoard({ justifyContent: 'center', alignItems: 'start', children: [t, abs] })]))
    expect(r.findings).toHaveLength(1)
    const f = r.findings[0]
    expect(f.shapes.map((s) => s.id)).toEqual(['t'])
    expect(f.fix).toMatchObject({ action: 'padding', shapeId: 'Row', value: 16 })
    expect(f.fix.text).toBe('Make the left and right paddings equal (now 12 and 20 px)')
    expect(f.measured.kind).toBe('flex')
  })
  it('checks only the cross axis for alignItems: center, and nothing when the paddings are equal', () => {
    const v = board('Row', 100, 100, 200, 40, [text('t', 110, 105, 48, 20)], { layout: 'flex', dir: 'row', justifyContent: 'start', alignItems: 'center', paddingTop: 5, paddingBottom: 15, paddingLeft: 10, paddingRight: 10 })
    const r = b1(page([v]))
    expect(r.findings.map((f) => f.measured.axis)).toEqual(['y'])
    expect(r.findings[0].fix.text).toContain('top and bottom')
    const even = { ...v, paddingTop: 10, paddingBottom: 10 }
    expect(b1(page([even])).findings).toEqual([])
  })
  it('takes an icon into the content box and refuses a box with two texts', () => {
    const withIcon = board('Button', 100, 100, 120, 40, [path('ic', 130, 112, 16, 16), text('t', 150, 110, 48, 20, { align: 'center' })])
    const r = b1(page([withIcon]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].measured.gaps).toEqual([30, 22])
    expect(r.findings[0].fix.moves).toEqual([{ shapeId: 't', dx: -4, dy: 0 }, { shapeId: 'ic', dx: -4, dy: 0 }])
    expect(r.findings[0].fix.text.startsWith('Move them 4 px left')).toBe(true)
    const two = board('Button', 100, 100, 120, 40, [text('a', 140, 110, 30, 20), text('b', 175, 110, 30, 20)])
    expect(b1(page([two])).findings).toEqual([])
  })
  it('reports a vertical offset', () => {
    const r = b1(page([button('btn', { ty: 13 })]))
    expect(r.findings).toHaveLength(1)
    expect(r.findings[0].message).toContain('3 px below centre')
    expect(r.findings[0].fix.dy).toBe(-3)
  })
  it('skips axes it cannot know and counts them; uses textBounds when present', () => {
    const fixed = (extra) => page([button('btn', { tx: 30, textExtra: { growType: 'fixed', align: 'left', ...extra } })])
    const r = b1(fixed())
    expect(r.findings).toEqual([])
    expect(r.skipped.textUnknown).toBe(1)
    const narrow = b1(fixed({ textBounds: { x: 110, y: 110, width: 48, height: 20 } }))
    expect(narrow.findings).toEqual([])
    expect(narrow.skipped.textUnknown).toBe(0)
    const off = b1(fixed({ textBounds: { x: 140, y: 110, width: 48, height: 20 } }))
    expect(off.findings).toHaveLength(1)
    expect(off.findings[0].measured.contentBox).toBe('line-box')
  })
  it('skips rotated containers and counts hidden, transparent and tiny shapes', () => {
    expect(b1(page([button('btn', { tx: 40, extra: { rotation: 30 } })])).findings).toEqual([])
    const r = b1(page([rect('h', 0, 0, 10, 10, { hidden: true }), rect('o', 0, 0, 10, 10, { opacity: 0.005 }), rect('s', 0, 0, 1, 1)]))
    expect(r.skipped).toMatchObject({ hidden: 1, transparent: 1, tiny: 1 })
  })
})
