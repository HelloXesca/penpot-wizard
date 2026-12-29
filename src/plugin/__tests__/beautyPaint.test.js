// SRS-28 AC-8: what is painted at a point of a screen (paint.js, FR-1).
import { describe, it, expect } from 'vitest'
import { buildIndex } from '../designUnits'
import { OUTSIDE, ownColour, paintAt, sameColour, sceneOf, UNKNOWN, UNREAD, visBox } from '../beautyRules/paint'
import { board, ellipse, group, path, rect, solid, text } from './beautyFixtures'
import { G, W, scr } from './srs28Fixtures'

const contextOf = (tree, pageBackground = '#e8e9ea') => {
  const index = buildIndex(tree)
  return { ctx: { index, cache: new Map(), pageBackground }, get: (id) => index.order.find((i) => i.node.id === id) }
}
const at = (tree, x, y, pageBackground) => {
  const { ctx, get } = contextOf(tree, pageBackground)
  return paintAt(sceneOf(ctx, get('S')), x, y)
}
const RGB = (v) => ({ r: v, g: v, b: v })

describe('SRS-28 AC-8 paint', () => {
  it('SRS-28 AC-8 FR-1.2: the top opaque colour, a half-opaque layer blended over what is under it, and its owner', () => {
    const tree = scr([rect('a', 0, 0, 100, 100, { fills: [solid('#000000')] }), rect('b', 0, 0, 50, 50, { fills: [solid('#ffffff', 0.5)] })])
    const under = at(tree, 75, 75)
    expect([under.colour.r, under.owner.node.id]).toEqual([0, 'a'])
    const mix = at(tree, 25, 25)
    expect(mix.owner.node.id).toBe('b')
    expect(Math.round(mix.colour.r)).toBeGreaterThan(100)
    expect(Math.round(mix.colour.r)).toBeLessThan(200)
  })

  it('SRS-28 AC-8 FR-1.2: a clipping board hides a child outside it; visBox is the box cut by the clip', () => {
    const tree = scr([board('B', 0, 0, 100, 100, [rect('a', 50, 50, 100, 100, { fills: [solid('#000000')] })], { fills: [solid(G)] })])
    const { get } = contextOf(tree)
    expect(visBox(get('a'))).toMatchObject({ x0: 50, y0: 50, x1: 100, y1: 100, w: 50, h: 50 })
    expect(at(tree, 120, 120).owner.node.id).toBe('S')
    expect(at(tree, 80, 80).owner.node.id).toBe('a')
  })

  it('SRS-28 AC-8 FR-1.3: outside the screen, and what cannot be told as a colour', () => {
    expect(at(scr([]), 900, 10)).toBe(OUTSIDE)
    const unknown = [
      rect('x', 0, 0, 100, 100, { fills: [{ kind: 'gradient' }] }),
      rect('x', 0, 0, 100, 100, { fills: [{ kind: 'image' }] }),
      path('x', 0, 0, 100, 100),
      rect('x', 0, 0, 100, 100, { blendMode: 'multiply' }),
      rect('x', 0, 0, 100, 100, { rotation: 30 }),
      group('g', [rect('x', 0, 0, 100, 100)], { masked: true }),
    ]
    for (const shape of unknown) expect(at(scr([shape]), 50, 50), JSON.stringify(shape)).toBe(UNKNOWN)
    const dot = scr([ellipse('e', 0, 0, 100, 100, { fills: [solid('#000000')] })])
    expect(at(dot, 50, 50).owner.node.id).toBe('e')
    expect(at(dot, 3, 3).owner.node.id).toBe('S')
  })

  it('SRS-28 AC-8 FR-1.3: nothing filled down to the screen: the page background when it is a hex colour, else unknown', () => {
    const tree = scr([], { fills: [] })
    expect(at(tree, 10, 10, '#000000')).toMatchObject({ kind: 'colour', colour: RGB(0), owner: null })
    expect(at(tree, 10, 10, null)).toBe(UNKNOWN)
    expect(at(tree, 10, 10, 'white')).toBe(UNKNOWN)
  })

  it('SRS-28 AC-8 FR-1.3: a shape that was not read counts as its own colour only when its fill is one opaque colour', () => {
    const unread = (extra) => scr([board('U', 0, 0, 100, 100, [], { unread: true, ...extra })])
    expect(at(unread({ fills: [solid(W)] }), 50, 50)).toMatchObject({ kind: 'colour', colour: RGB(255) })
    for (const fills of [[], [{ kind: 'gradient' }], [solid(W, 0.5)]]) expect(at(unread({ fills }), 50, 50)).toBe(UNREAD)
    const g = group('g', [rect('a', 0, 0, 100, 100)])
    expect(at(scr([{ ...g, unread: true, children: [] }]), 50, 50)).toBe(UNREAD)
  })

  it('SRS-28 AC-8 FR-1.5: two colours are the same within 2 per channel', () => {
    expect(sameColour(RGB(254), RGB(255), 2)).toBe(true)
    expect(sameColour(RGB(253), RGB(255), 2)).toBe(true)
    expect(sameColour(RGB(247), RGB(255), 2)).toBe(false)
    expect(sameColour({ r: 255, g: 255, b: 252 }, RGB(255), 2)).toBe(false)
  })

  it('SRS-28 AC-8 FR-1.2: ownColour is one opaque solid colour of the shape itself, else null', () => {
    const { get } = contextOf(scr([rect('a', 0, 0, 10, 10, { fills: [solid(W)] }), rect('h', 0, 0, 10, 10, { fills: [solid(W, 0.5)] }), text('t', 0, 0, 10, 10), ellipse('e', 0, 0, 10, 10)]))
    expect(ownColour(get('a'))).toEqual(RGB(255))
    for (const id of ['h', 't', 'e']) expect(ownColour(get(id)), id).toBeNull()
  })

  it('SRS-28 AC-8 FR-1.2: the scene is built once per screen, and is cut when a part was not read', () => {
    const { ctx, get } = contextOf(scr([rect('a', 0, 0, 10, 10)]))
    const scene = sceneOf(ctx, get('a'))
    expect(sceneOf(ctx, get('S'))).toBe(scene)
    expect(scene.cut).toBe(false)
    const cut = contextOf(scr([rect('a', 0, 0, 10, 10, { cut: 'cap' })]))
    expect(sceneOf(cut.ctx, cut.get('a')).cut).toBe(true)
  })
})
