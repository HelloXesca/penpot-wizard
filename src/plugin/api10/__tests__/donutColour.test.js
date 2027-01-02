// SRS-37 U-5 and SRS-10 FR-4.4: replace-color changes colours and nothing else, on the segments of a donut chart
// and wherever else a colour is (FR-8.1).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState } from '../turnState'
import { designSystemHandlers } from '../designSystem'
import { API10_QUERY_TYPES as Q } from '../queryTypes'
import { configureLintPause } from '../../lintPause'
import { beginSession, endSession } from '../../script/undoSession'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
  // as real Penpot (36 runs, 2027-01-01): replaceColor also sets a stroke's alignment and style, and it matches the
  // opacity as it stands, so a paint without one is not found
  fake.penpot.replaceColor = (shapes, from, to) => {
    for (const s of shapes) {
      s.strokes = (s.strokes ?? []).map((k) => (k.strokeColor?.toUpperCase() === from.color && k.strokeOpacity === from.opacity
        ? { ...k, strokeColor: to.color, strokeAlignment: 'inner', strokeStyle: 'solid' } : k));
      s.fills = (s.fills ?? []).map((f) => (f.fillColor?.toUpperCase() === from.color && f.fillOpacity === from.opacity
        ? { ...f, fillColor: to.color } : f));
    }
  }
  globalThis.penpot = fake.penpot
  resetTurnState()
})
afterEach(() => { delete globalThis.penpot })

const replace = (to) => runGated(Q.REPLACE_COLOR, { from: { hex: '#8B6CF6' }, to },
  designSystemHandlers[Q.REPLACE_COLOR].run, designSystemHandlers[Q.REPLACE_COLOR].gate)

const STROKE = { strokeColor: '#8B6CF6', strokeOpacity: 1, strokeWidth: 16, strokeStyle: 'solid', strokeAlignment: 'center', strokeCapStart: 'round', strokeCapEnd: 'round' }

function segment() {
  const path = fake.penpot.createPath()
  path.strokes = [{ ...STROKE }]
  return path
}
const geometry = (s) => [s.x, s.y, s.width, s.height, s.rotation]

describe('SRS-37 U-5: replace-color on a stroked arc', () => {
  it.each(['hex', 'library colour'])('to a %s it changes the colour of the stroke and nothing else', async (kind) => {
    const path = segment()
    const before = geometry(path)
    let to = { hex: '#2F7D73' }
    if (kind === 'library colour') {
      const colour = fake.penpot.library.local.createColor()
      colour.name = 'Accent'
      colour.color = '#2F7D73'
      to = { libraryColorId: colour.id }
    }
    const r = await replace(to)
    expect(r.success, r.message).toBe(true)
    const { strokeColor, strokeColorRefId, strokeColorRefFile, ...rest } = path.strokes[0]
    const { strokeColor: _old, ...kept } = STROKE
    expect(strokeColor.toUpperCase()).toBe('#2F7D73')
    expect(rest).toEqual(kept)
    expect(geometry(path)).toEqual(before)
  })
})

describe('SRS-10 FR-4.4: replace-color hex to hex writes the colour and nothing else', () => {
  const OLD = '#8B6CF6'
  const NEW = '#2F7D73'
  const shape = (props, make = 'createRectangle') => Object.assign(fake.penpot[make](), props)
  const raw = (s) => fake.record(s.id)
  const change = async () => {
    const r = await replace({ hex: NEW })
    expect(r.success, r.message).toBe(true)
    return r
  }

  // what an imported dashed circle holds in Penpot: no alignment and no style
  it('a dashed stroke without alignment or style keeps them unset', async () => {
    const stroke = { strokeColor: '#8b6cf6', strokeOpacity: 1, strokeWidth: 24, strokeAlignment: null, strokeStyle: null }
    const circle = shape({ strokes: [{ ...stroke }] }, 'createEllipse')
    await change()
    expect(raw(circle).strokes).toStrictEqual([{ ...stroke, strokeColor: NEW }])
  })

  it('a fill without an opacity is changed and gets none', async () => {
    const wedge = shape({ fills: [{ fillColor: OLD }] }, 'createPath')
    const r = await change()
    expect(r.payload.changed).toBe(1)
    expect(raw(wedge).fills).toStrictEqual([{ fillColor: NEW }])
  })

  it('gradient stops and shadows of the colour change, other colours and opacities stay', async () => {
    const gradient = { type: 'linear', stops: [{ color: OLD, offset: 0, opacity: 0.5 }, { color: '#FFFFFF', offset: 1 }] }
    const card = shape({
      fills: [{ fillColorGradient: gradient }, { fillColor: '#FFFFFF', fillOpacity: 1 }],
      strokes: [{ strokeColorGradient: gradient, strokeWidth: 2 }],
      shadows: [{ style: 'drop-shadow', blur: 4, color: { color: OLD, opacity: 0.2 } }],
    })
    await change()
    const stops = [{ color: NEW, offset: 0, opacity: 0.5 }, { color: '#FFFFFF', offset: 1 }]
    expect(raw(card).fills).toStrictEqual([{ fillColorGradient: { type: 'linear', stops } }, { fillColor: '#FFFFFF', fillOpacity: 1 }])
    expect(raw(card).strokes).toStrictEqual([{ strokeColorGradient: { type: 'linear', stops }, strokeWidth: 2 }])
    expect(raw(card).shadows).toStrictEqual([{ style: 'drop-shadow', blur: 4, color: { color: NEW, opacity: 0.2 } }])
  })

  it('a colour linked to the library stays linked and unchanged', async () => {
    const linked = { fillColor: OLD, fillOpacity: 1, fillColorRefId: 'lib', fillColorRefFile: 'file' }
    const s = shape({ fills: [{ ...linked }], strokes: [{ strokeColor: OLD, strokeOpacity: 1 }] })
    await change()
    expect(raw(s).fills).toStrictEqual([linked])
    expect(raw(s).strokes[0].strokeColor).toBe(NEW)
  })

  it('in a text with several fills only the stretches of that colour change', async () => {
    const text = fake.penpot.createText('abcd')
    const a = [{ fillColor: '#000000', fillOpacity: 1 }]
    const b = [{ fillColor: OLD }]
    Object.assign(raw(text), { fills: 'mixed', charFills: [a, b, b, a] })
    const r = await change()
    expect(r.payload.changed).toBe(1)
    expect(raw(text).charFills).toStrictEqual([a, [{ fillColor: NEW }], [{ fillColor: NEW }], a])
    expect(fake.calls.filter((c) => c === 'textRange.fills')).toHaveLength(1)
  })

  it('a write that Penpot ignores is reported', async () => {
    const s = shape({ fills: [{ fillColor: OLD }] })
    Object.defineProperty(raw(s), 'fills', { get: () => [{ fillColor: OLD }], set: () => {}, enumerable: true })
    const r = await replace({ hex: NEW })
    expect(r.success).toBe(false)
    expect(r.message).toContain('Penpot did not apply replacing #8B6CF6 on 1 shape(s).')
  })

  it('when one shape refuses, the failure names the shapes that were changed', async () => {
    const good = shape({ fills: [{ fillColor: OLD }] })
    const stuck = shape({ fills: [{ fillColor: OLD }] })
    Object.defineProperty(raw(stuck), 'fills', { get: () => [{ fillColor: OLD }], set: () => {}, enumerable: true })
    const r = await replace({ hex: NEW })
    expect(r.success).toBe(false)
    expect(r.message).toContain('on 1 shape(s). 1 other shape(s) were changed.')
    expect(r.payload).toMatchObject({ changed: 1, changedShapeIds: [good.id], shapeIds: [stuck.id], skipped: [] })
  })

  it.each([
    ['the width of a side', { strokeColor: OLD, strokeWidthTop: 4 }],
    ['an image', { strokeColor: OLD, strokeImage: { id: 'i', width: 10 } }],
  ])('a write that loses %s is reported as not applied', async (_what, stroke) => {
    const s = shape({})
    let strokes = [{ ...stroke }]
    const drop = ({ strokeWidthTop: _w, strokeImage: _i, ...kept }) => kept
    Object.defineProperty(raw(s), 'strokes', { get: () => strokes, set: (v) => { strokes = v.map(drop) }, enumerable: true })
    const r = await replace({ hex: NEW })
    expect(r.success).toBe(false)
    expect(r.payload.shapeIds).toEqual([s.id])
    const name = Object.keys(stroke)[1]
    expect(r.payload.damaged).toEqual([{ shapeId: s.id, lost: [name] }])
    expect(r.message).toBe(`The colour changed on 1 shape(s), but another value was lost (${name}). Undo, or set it again.`)
    expect(strokes[0].strokeColor).toBe(NEW)
  })

  // the whole list is written back: what is beside the recoloured paint can be lost too
  it.each([
    ['fills', 'fillImage', { fillColor: OLD }, { fillImage: { id: 'i', width: 10 }, fillOpacity: 1 }],
    ['strokes', 'strokeImage', { strokeColor: OLD }, { strokeImage: { id: 'i', width: 10 }, strokeWidth: 2 }],
    ['fills', 'fillColor', { fillColor: OLD }, { fillColor: '#FFFFFF', fillOpacity: 1 }],
  ])('a write of %s that loses the %s beside the colour is reported', async (kind, name, mine, other) => {
    const s = shape({})
    let paints = [mine, other]
    const drop = (p) => (p.fillColor === NEW || p.strokeColor === NEW ? p : Object.fromEntries(Object.entries(p).filter(([k]) => k !== name)))
    Object.defineProperty(raw(s), kind, { get: () => paints, set: (v) => { paints = v.map(drop) }, enumerable: true })
    const r = await replace({ hex: NEW })
    expect(r.success).toBe(false)
    expect(r.payload.damaged).toEqual([{ shapeId: s.id, lost: [name] }])
    expect(r.message).toContain(`another value was lost (${name})`)
  })

  // as real Penpot (2027-01-01): writing strokes takes the width token off, writing fills the colour token
  const widthToken = () => {
    const tokens = fake.penpot.library.local.tokens
    tokens.addSet({ name: 'core', active: true }).addToken({ type: 'borderWidth', name: 'w.2', value: '2' })
  }
  const tokened = () => {
    const s = shape({ strokes: [{ strokeColor: OLD, strokeWidth: 2 }] })
    raw(s).tokens = { strokeColor: 'color.accent', strokeWidth: 'w.2', borderRadiusTopLeft: 'r.1' }
    return s
  }
  const KEPT = { strokeWidth: 'w.2', strokeWidthTop: 'w.2', strokeWidthRight: 'w.2', strokeWidthBottom: 'w.2', strokeWidthLeft: 'w.2', borderRadiusTopLeft: 'r.1' }

  it('a width token that the write takes off is put back, and the colour token is said to be gone', async () => {
    widthToken()
    const two = [tokened(), tokened()]
    const r = await change()
    for (const s of two) expect(raw(s).tokens).toEqual(KEPT)
    expect(r.payload).toMatchObject({ changed: 2, unlinkedTokens: { 'color.accent': 2 } })
    expect(r.message).toContain('2 shapes no longer follow the token color.accent.')
    expect(fake.history.open).toBe(0)
  })

  it('a fill with a colour token is said to follow it no longer', async () => {
    const s = shape({ fills: [{ fillColor: OLD }] })
    raw(s).tokens = { fill: 'color.accent' }
    const r = await change()
    expect(r.message).toContain('1 shape no longer follows the token color.accent.')
    expect(raw(s).tokens).toEqual({})
  })

  it('a width token that cannot be put back is reported as a lost value', async () => {
    const s = tokened() // no such token in an active set
    const r = await replace({ hex: NEW })
    expect(r.success).toBe(false)
    expect(r.message).toContain('another value was lost (strokeWidth token)')
    expect(r.message).toContain('1 shape no longer follows the token color.accent.')
    expect(raw(s).strokes[0].strokeColor).toBe(NEW)
  })

  it('a shadow token is left off and named when shadows are written', async () => {
    const s = shape({ shadows: [{ style: 'drop-shadow', color: { color: OLD, opacity: 1 } }] })
    raw(s).tokens = { shadow: 'sh.1' }
    const r = await change()
    expect(r.message).toContain('1 shape no longer follows the token sh.1.')
    expect(raw(s).tokens).toEqual({})
    expect(raw(s).shadows[0].color.color).toBe(NEW)
  })

  it('the width of all sides is put back before the token of one side', async () => {
    const set = fake.penpot.library.local.tokens.addSet({ name: 'core', active: true })
    for (const name of ['w.top', 'w.all']) set.addToken({ type: 'borderWidth', name, value: '2' })
    const s = shape({ strokes: [{ strokeColor: OLD, strokeWidth: 2 }] })
    const tokens = { strokeWidthTop: 'w.top', strokeWidth: 'w.all', strokeWidthRight: 'w.all', strokeWidthBottom: 'w.all', strokeWidthLeft: 'w.all' }
    raw(s).tokens = { ...tokens }
    await change()
    expect(raw(s).tokens).toEqual(tokens)
  })

  it('a text with several fills is read only when it is listed with the colour or a gradient', async () => {
    const other = fake.penpot.createText('abcd')
    Object.assign(raw(other), { fills: 'mixed', charFills: Array.from({ length: 4 }, () => [{ fillColor: '#000000' }]) })
    let reads = 0
    const chars = raw(other).charFills
    raw(other).charFills = new Proxy(chars, { get: (target, key) => { if (key === 'slice') reads += 1; return Reflect.get(target, key) } })
    shape({ fills: [{ fillColor: OLD }] })
    await change()
    expect(reads).toBe(0)
  })

  // real Penpot hands out shadow.color as a new object at each read
  const shadow = (color) => ({ style: 'drop-shadow', blur: 4, color: { color, opacity: 0.2 } })

  it('a shadow of another colour is not a use of the colour', async () => {
    const card = shape({ shadows: [shadow('#000000')] })
    const r = await change()
    expect(r.message).toContain('uses #8B6CF6')
    expect(r.payload.changed).toBe(0)
    expect(raw(card).shadows).toStrictEqual([shadow('#000000')])
  })

  it('a shadow of another colour does not fail a shape whose fill changes', async () => {
    const card = shape({ fills: [{ fillColor: OLD }], shadows: [shadow('#000000')] })
    const r = await change()
    expect(r.payload.changed).toBe(1)
    expect(r.message).not.toContain('gradient')
    expect(raw(card).fills).toStrictEqual([{ fillColor: NEW }])
    expect(raw(card).shadows).toStrictEqual([shadow('#000000')])
  })

  it('a shadow of the colour changes, and is not counted as a gradient', async () => {
    const card = shape({ shadows: [shadow(OLD)] })
    const r = await change()
    expect(r.payload.changed).toBe(1)
    expect(r.message).not.toContain('gradient')
    expect(raw(card).shadows).toStrictEqual([shadow(NEW)])
  })

  it('the result says how many shapes were changed in a gradient', async () => {
    const stops = [{ color: OLD, offset: 0 }, { color: '#FFFFFF', offset: 1 }]
    shape({ fills: [{ fillColorGradient: { type: 'linear', stops } }] })
    shape({ fills: [{ fillColor: OLD }] })
    const r = await change()
    expect(r.payload).toMatchObject({ changed: 2, gradientShapes: 1 })
    expect(r.message).toContain('1 of them in a gradient.')
  })
})

describe('SRS-10 FR-4.4: a large replace-color gives way between shapes', () => {
  let clock
  let onPause
  let pauses
  beforeEach(() => {
    clock = 0
    pauses = 0
    onPause = () => {}
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 200)) // every third shape uses up the slice
    configureLintPause({ refs: { setTimeout: (fn) => { pauses += 1; onPause(); return setTimeout(fn, 0) } } })
  })
  afterEach(() => {
    vi.restoreAllMocks()
    configureLintPause({ refs: {} })
  })

  const many = () => Array.from({ length: 12 }, () => {
    const s = fake.penpot.createRectangle()
    s.fills = [{ fillColor: '#8B6CF6' }]
    return s
  })
  const colours = (list) => list.map((s) => fake.record(s.id).fills[0].fillColor)

  it('changes every shape, and all writes are inside a block that ends closed', async () => {
    const list = many()
    const open = []
    onPause = () => open.push(fake.history.open)
    const r = await replace({ hex: '#2F7D73' })
    expect(r.success, r.message).toBe(true)
    expect(pauses).toBeGreaterThan(2)
    expect(open.every((n) => n > 0)).toBe(true)
    expect(new Set(colours(list))).toEqual(new Set(['#2F7D73']))
    expect(fake.history.open).toBe(0)
  })

  it('stops when the user opens another page, and says how many are left', async () => {
    const list = many()
    onPause = () => { if (colours(list).includes('#2F7D73')) fake.setActivePage(fake.pages()[1].id) }
    const r = await replace({ hex: '#2F7D73' })
    const left = colours(list).filter((c) => c === '#8B6CF6').length
    expect(left).toBeGreaterThan(0)
    expect(left).toBeLessThan(12)
    expect(r.success).toBe(false)
    expect(r.message).toContain(`replace-color stopped: ${left} shape(s) were not changed. Open page "Page 1"`)
    expect(r.payload).toMatchObject({ changed: 12 - left, notChanged: left })
    expect(fake.history.open).toBe(0)
  })

  // Stop and a script's time limit: a tool cannot be cancelled (SRS-3), so it finishes, still as one undo step
  it.each([['hex', 'library colour'], ['library colour', 'hex'], ['library colour', 'library colour']])(
    'from a %s to a %s, a colour the user changes while it runs is left', async (fromKind, toKind) => {
      const colour = (hex) => {
        const c = fake.penpot.library.local.createColor()
        c.color = hex
        return c
      }
      const [a, b] = [colour('#8B6CF6'), colour('#2F7D73')]
      const list = many()
      if (fromKind !== 'hex') for (const s of list) s.fills = [{ fillColor: '#8B6CF6', fillOpacity: 1, fillColorRefId: a.id }]
      const last = fake.record(list[11].id)
      onPause = () => { if (last.fills[0].fillColor === '#8B6CF6') last.fills = [{ fillColor: '#FF0000', fillOpacity: 1 }] }
      const ref = (kind, c, hex) => (kind === 'hex' ? { hex } : { libraryColorId: c.id })
      const r = await runGated(Q.REPLACE_COLOR, { from: ref(fromKind, a, '#8B6CF6'), to: ref(toKind, b, '#2F7D73') },
        designSystemHandlers[Q.REPLACE_COLOR].run, designSystemHandlers[Q.REPLACE_COLOR].gate)
      expect(r.success, r.message).toBe(true)
      expect(r.payload.changed).toBe(11)
      expect(r.payload.skipped).toMatchObject([{ reason: 'its colour was changed while the tool ran' }])
      expect(last.fills).toEqual([{ fillColor: '#FF0000', fillOpacity: 1 }])
    })

  // both shapes are written and their tokens asked for: what follows happens during the token wait
  const tokensAsked = async () => {
    while (fake.calls.filter((c) => c === 'shape.applyToken').length < 2) await new Promise((resolve) => { setTimeout(resolve, 1) })
  }
  const widthTokens = () => {
    fake.penpot.library.local.tokens.addSet({ name: 'core', active: true }).addToken({ type: 'borderWidth', name: 'w.2', value: '2' })
    return Array.from({ length: 2 }, () => {
      const s = fake.penpot.createRectangle()
      s.strokes = [{ strokeColor: '#8B6CF6', strokeWidth: 2 }]
      fake.record(s.id).tokens = { strokeWidth: 'w.2' }
      return s
    })
  }

  it('a shape deleted while its tokens come back is skipped, and the call does not fail', async () => {
    const [first, second] = widthTokens()
    const pending = replace({ hex: '#2F7D73' })
    await tokensAsked()
    first.remove()
    const r = await pending
    expect(r.success, r.message).toBe(true)
    expect(r.payload).toMatchObject({ changed: 1, skipped: [{ shapeId: first.id, reason: 'deleted while the tool ran' }] })
    expect(fake.record(second.id).tokens.strokeWidth).toBe('w.2')
  })

  it('waits for the tokens inside its own block, also when the script has closed its own', async () => {
    widthTokens()
    beginSession({ runId: 'r2' })
    const pending = replace({ hex: '#2F7D73' })
    await tokensAsked()
    endSession({ runId: 'r2' })
    expect(fake.history.open).toBeGreaterThan(0)
    expect((await pending).success).toBe(true)
    expect(fake.history.open).toBe(0)
    expect(fake.history.loose).toBe(0)
  })

  it('finishes, in one undo step, when the script that called it closes its block first', async () => {
    const list = many()
    beginSession({ runId: 'r1' })
    let closed = false
    onPause = () => {
      if (closed || !colours(list).includes('#2F7D73')) return
      closed = true
      endSession({ runId: 'r1' })
      expect(fake.history.open).toBeGreaterThan(0)
    }
    const r = await replace({ hex: '#2F7D73' })
    expect(closed).toBe(true)
    expect(r.success, r.message).toBe(true)
    expect(new Set(colours(list))).toEqual(new Set(['#2F7D73']))
    expect(fake.history.open).toBe(0)
  })
})

describe('SRS-10 FR-4.4: the opacity of a fill or stroke never changes silently', () => {
  const HEX = '#8B6CF6'
  const colour = (hex, opacity = 1) => {
    const c = fake.penpot.library.local.createColor()
    c.color = hex
    c.opacity = opacity
    return c
  }
  const rect = (props) => Object.assign(fake.penpot.createRectangle(), props)
  const raw = (s) => fake.record(s.id)
  const call = (from, to) => runGated(Q.REPLACE_COLOR, { from, to },
    designSystemHandlers[Q.REPLACE_COLOR].run, designSystemHandlers[Q.REPLACE_COLOR].gate)

  it('hex to a library colour links what has its opacity and leaves and names the rest', async () => {
    const c = colour(HEX)
    const solid = rect({ fills: [{ fillColor: HEX }] })
    const overlay = rect({ fills: [{ fillColor: HEX, fillOpacity: 0.12 }], strokes: [{ strokeColor: HEX, strokeOpacity: 0.5 }] })
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.success, r.message).toBe(true)
    expect(r.payload.changed).toBe(1)
    expect(r.message).toContain('2 fill(s) or stroke(s) were not changed')
    expect(r.message).not.toContain('skipped.')
    expect(raw(solid).fills[0].fillColorRefId).toBe(c.id)
    expect(raw(overlay).fills).toEqual([{ fillColor: HEX, fillOpacity: 0.12 }])
    expect(raw(overlay).strokes).toEqual([{ strokeColor: HEX, strokeOpacity: 0.5 }])
  })

  it('a see-through library colour is linked only where the opacity is already that', async () => {
    const c = colour(HEX, 0.12)
    const same = rect({ fills: [{ fillColor: HEX, fillOpacity: 0.12 }] })
    const opaque = rect({ fills: [{ fillColor: HEX, fillOpacity: 1 }] })
    await call({ hex: HEX }, { libraryColorId: c.id })
    expect(raw(same).fills[0].fillColorRefId).toBe(c.id)
    expect(raw(opaque).fills).toEqual([{ fillColor: HEX, fillOpacity: 1 }])
  })

  it('promote-to-library with link leaves a see-through layer, puts width tokens back and names colour tokens', async () => {
    fake.penpot.library.local.tokens.addSet({ name: 'core', active: true }).addToken({ type: 'borderWidth', name: 'w.2', value: '2' })
    const overlay = rect({ fills: [{ fillColor: HEX, fillOpacity: 0.12 }] })
    const both = rect({ fills: [{ fillColor: HEX }], strokes: [{ strokeColor: '#101010', strokeWidth: 2 }] })
    raw(both).tokens = { strokeWidth: 'w.2', fill: 'color.accent' }
    const r = await promote({ colors: [{ color: HEX, name: 'Accent' }, { color: '#101010', name: 'Ink' }] })
    expect(r.success, r.message).toBe(true)
    expect(r.payload.colors.map((x) => x.linkedShapes)).toEqual([1, 1])
    expect(r.payload.colors[0].skipped).toHaveLength(1)
    expect(r.message).toContain('1 fill(s) or stroke(s) were not changed')
    expect(r.message).toContain('1 shape no longer follows the token color.accent.')
    expect(raw(both).tokens.strokeWidth).toBe('w.2')
    expect(raw(overlay).fills).toEqual([{ fillColor: HEX, fillOpacity: 0.12 }])
    expect(fake.history.open).toBe(0)
  })

  it('a place that Penpot lists twice is written once, and nothing is called skipped', async () => {
    const c = colour(HEX)
    const s = rect({ fills: [{ fillColor: HEX }] })
    const listed = fake.penpot.shapesColors
    fake.penpot.shapesColors = (shapes) => listed(shapes).map((e) => ({ ...e, shapesInfo: [...e.shapesInfo, ...e.shapesInfo] }))
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.payload.changed).toBe(1)
    expect(r.payload.skipped).toBeUndefined()
    expect(r.message).not.toContain('skipped')
    expect(raw(s).fills[0].fillColorRefId).toBe(c.id)
  })

  const promote = (payload) => runGated(Q.PROMOTE_TO_LIBRARY, payload,
    designSystemHandlers[Q.PROMOTE_TO_LIBRARY].run, designSystemHandlers[Q.PROMOTE_TO_LIBRARY].gate)

  it.each([['the opaque one first', [1, 0.12]], ['the see-through one first', [0.12, 1]]])(
    'promote-to-library with two colours of one hex links each paint to its opacity, %s', async (_, order) => {
      const solid = rect({ fills: [{ fillColor: HEX }] })
      const overlay = rect({ fills: [{ fillColor: HEX, fillOpacity: 0.12 }] })
      const other = rect({ fills: [{ fillColor: HEX, fillOpacity: 0.5 }] })
      const r = await promote({ colors: order.map((opacity) => ({ color: HEX, opacity, name: `C ${opacity}` })) })
      expect(r.success, r.message).toBe(true)
      const byName = Object.fromEntries(r.payload.colors.map((x) => [x.name, x]))
      expect([byName['C 1'].linkedShapes, byName['C 0.12'].linkedShapes]).toEqual([1, 1])
      expect(raw(solid).fills[0].fillColorRefId).toBe(byName['C 1'].id)
      expect(raw(overlay).fills[0]).toMatchObject({ fillColorRefId: byName['C 0.12'].id, fillOpacity: 0.12 })
      expect(raw(other).fills).toEqual([{ fillColor: HEX, fillOpacity: 0.5 }])
      expect(r.payload.colors.flatMap((x) => x.skipped ?? []).map((s) => s.shapeId)).toEqual([other.id])
      expect(r.payload.changedShapes).toBe(2)
      expect(r.message).toContain('2 shape(s) now use them')
    })

  it('promote-to-library gives way on many shapes and stops when another page is opened', async () => {
    let clock = 0
    vi.spyOn(Date, 'now').mockImplementation(() => (clock += 200))
    configureLintPause({ refs: { setTimeout: (fn) => { fake.setActivePage(fake.pages()[1].id); return setTimeout(fn, 0) } } })
    try {
      for (let i = 0; i < 12; i += 1) rect({ fills: [{ fillColor: HEX }] })
      const r = await promote({ colors: [{ color: HEX, name: 'Accent' }] })
      expect(r.success).toBe(false)
      expect(r.payload.notChanged).toBeGreaterThan(0)
      expect(r.payload.changedShapes + r.payload.notChanged).toBe(12)
      expect(r.message).toContain('Open page "Page 1"')
      expect(fake.history.open).toBe(0)
    } finally {
      vi.restoreAllMocks()
      configureLintPause({ refs: {} })
    }
  })
})

describe('SRS-10 FR-4.5: a scope that is given and names nothing is refused', () => {
  it.each([[{}], [{ shapeIds: [] }], [{ selection: false }], [{ pageId: '' }], [{ ids: ['x'] }], [{ shapeIds: [], extra: 1 }]])('%j', async (scope) => {
    const s = Object.assign(fake.penpot.createRectangle(), { fills: [{ fillColor: '#8B6CF6' }] })
    const r = await runGated(Q.REPLACE_COLOR, { scope, from: { hex: '#8B6CF6' }, to: { hex: '#2F7D73' } },
      designSystemHandlers[Q.REPLACE_COLOR].run, designSystemHandlers[Q.REPLACE_COLOR].gate)
    expect(r.success).toBe(false)
    expect(r.message).toMatch(/names nothing|Unknown scope key/)
    expect(fake.record(s.id).fills[0].fillColor).toBe('#8B6CF6')
  })

  it('no scope still means the open page', async () => {
    Object.assign(fake.penpot.createRectangle(), { fills: [{ fillColor: '#8B6CF6' }] })
    const r = await replace({ hex: '#2F7D73' })
    expect(r.payload.changed).toBe(1)
  })
})

describe('SRS-10 FR-4.4: replace-color and a library colour on text', () => {
  const HEX = '#8B6CF6'
  const colour = (hex, opacity = 1) => {
    const c = fake.penpot.library.local.createColor()
    c.color = hex
    c.opacity = opacity
    return c
  }
  const raw = (s) => fake.record(s.id)
  const text = (fills) => Object.assign(fake.penpot.createText('abcd'), { fills })
  const mixed = (chars) => {
    const t = fake.penpot.createText('abcd')
    Object.assign(raw(t), { fills: 'mixed', charFills: chars })
    return t
  }
  const call = (from, to) => runGated(Q.REPLACE_COLOR, { from, to },
    designSystemHandlers[Q.REPLACE_COLOR].run, designSystemHandlers[Q.REPLACE_COLOR].gate)
  const linkOf = (fills) => fills.map((f) => f.fillColorRefId ?? null)

  it('the fills of a text are listed as "content", as Penpot lists them', () => {
    const t = text([{ fillColor: HEX }])
    expect(fake.penpot.shapesColors([t])[0].shapesInfo).toEqual([{ property: 'content', index: 0, shapeId: t.id }])
  })

  it('a text of one colour is linked, and the count says so', async () => {
    const c = colour('#2F7D73')
    const t = text([{ fillColor: HEX, fillOpacity: 1 }])
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.success, r.message).toBe(true)
    expect(r.message).toContain('on 1 shape(s)')
    expect(r.message).not.toContain('skipped')
    expect(raw(t).fills[0]).toMatchObject({ fillColor: '#2F7D73', fillColorRefId: c.id })
    expect(fake.history.open).toBe(0)
    expect(fake.history.loose).toBe(0)
  })

  it('only the stretches of that colour are linked; gradients, pictures and other colours stay', async () => {
    const c = colour('#2F7D73')
    const old = [{ fillColor: HEX }]
    const other = [{ fillColor: '#000000' }]
    const rest = [{ fillColorGradient: { type: 'linear', stops: [{ color: HEX, offset: 0 }] } }, { fillImage: { id: 'i' } }]
    const t = mixed([other, old, old, rest])
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.payload.changed).toBe(1)
    const chars = raw(t).charFills
    expect(chars.map(linkOf)).toEqual([[null], [c.id], [c.id], [null, null]])
    expect(chars[0]).toEqual(other)
    expect(chars[3]).toEqual(rest)
    expect(fake.calls.filter((x) => x === 'textRange.fills')).toHaveLength(1)
  })

  it('a see-through stretch stays and is counted once, and the solid one is linked', async () => {
    const c = colour(HEX)
    const solid = [{ fillColor: HEX }]
    const faint = [{ fillColor: HEX, fillOpacity: 0.12 }]
    const t = mixed([faint, solid, faint, solid])
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.success, r.message).toBe(true)
    expect(r.payload.changed).toBe(1)
    expect(r.message).toContain('1 fill(s) or stroke(s) were not changed')
    expect(raw(t).charFills[0]).toEqual(faint)
    expect(raw(t).charFills[1][0].fillColorRefId).toBe(c.id)
  })

  it('a linked text goes back to a hex colour, and from one library colour to another', async () => {
    const a = colour(HEX)
    const b = colour('#2F7D73')
    const t = text([{ fillColor: HEX, fillOpacity: 1, fillColorRefId: a.id, fillColorRefFile: a.fileId }])
    await call({ libraryColorId: a.id }, { libraryColorId: b.id })
    expect(raw(t).fills[0].fillColorRefId).toBe(b.id)
    await call({ libraryColorId: b.id }, { hex: '#101010' })
    expect(raw(t).fills).toEqual([{ fillColor: '#101010', fillOpacity: 1 }])
  })

  it('a fill without an opacity and one with opacity 1 are both linked, and nothing is skipped', async () => {
    const c = colour('#2F7D73')
    const t = mixed([[{ fillColor: HEX }], [{ fillColor: HEX }], [{ fillColor: HEX, fillOpacity: 1 }], [{ fillColor: HEX, fillOpacity: 1 }]])
    expect(fake.penpot.shapesColors([t])).toHaveLength(2)
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.success, r.message).toBe(true)
    expect(r.payload.changed).toBe(1)
    expect(r.payload.skipped).toBeUndefined()
    expect(raw(t).charFills.map(linkOf)).toEqual([[c.id], [c.id], [c.id], [c.id]])
  })

  it('a fill of a library that is not connected stays, with that reason', async () => {
    const c = colour('#2F7D73')
    const gone = { fillColor: HEX, fillOpacity: 1, fillColorRefId: 'x', fillColorRefFile: 'gone' }
    const alone = text([{ ...gone }])
    const beside = mixed([[{ ...gone }], [{ ...gone }], [{ fillColor: HEX, fillOpacity: 1 }], [{ fillColor: HEX, fillOpacity: 1 }]])
    const box = Object.assign(fake.penpot.createRectangle(), { fills: [{ ...gone }] })
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.payload.changed).toBe(1)
    expect(r.payload.skipped.map((x) => [x.shapeId, x.reason])).toEqual([alone, beside, box]
      .map((x) => [x.id, 'it is linked to a library that is not connected']))
    expect(raw(alone).fills).toEqual([gone])
    expect(raw(box).fills).toEqual([gone])
    expect(raw(beside).charFills.map(linkOf)).toEqual([['x'], ['x'], [c.id], [c.id]])
  })

  it('a write that Penpot ignores on a text is reported', async () => {
    const c = colour('#2F7D73')
    const t = text([{ fillColor: HEX }])
    Object.defineProperty(raw(t), 'fills', { get: () => [{ fillColor: HEX }], set: () => {}, enumerable: true })
    const r = await call({ hex: HEX }, { libraryColorId: c.id })
    expect(r.success).toBe(false)
    expect(r.message).toContain('Penpot did not apply')
  })

  it('promote-to-library links two colours of one text, each to its own', async () => {
    const t = mixed([[{ fillColor: HEX }], [{ fillColor: HEX }], [{ fillColor: '#101010' }], [{ fillColor: '#101010' }]])
    const r = await runGated(Q.PROMOTE_TO_LIBRARY, { colors: [{ color: HEX, name: 'Accent' }, { color: '#101010', name: 'Ink' }] },
      designSystemHandlers[Q.PROMOTE_TO_LIBRARY].run, designSystemHandlers[Q.PROMOTE_TO_LIBRARY].gate)
    expect(r.success, r.message).toBe(true)
    expect(r.payload.colors.map((x) => x.linkedShapes)).toEqual([1, 1])
    const ids = r.payload.colors.map((x) => x.id)
    expect(raw(t).charFills.map(linkOf)).toEqual([[ids[0]], [ids[0]], [ids[1]], [ids[1]]])
    expect(r.payload.changedShapes).toBe(1)
  })
})
