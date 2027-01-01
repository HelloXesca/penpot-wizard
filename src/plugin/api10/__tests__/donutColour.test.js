// SRS-37 U-5 and SRS-10 FR-4.4: replace-color changes colours and nothing else, on the segments of a donut chart
// and wherever else a colour is (FR-8.1).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState } from '../turnState'
import { designSystemHandlers } from '../designSystem'
import { API10_QUERY_TYPES as Q } from '../queryTypes'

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

const replace = (to) => runGated(Q.REPLACE_COLOR, { scope: 'page', from: { hex: '#8B6CF6' }, to },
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

  it('a write that takes a token other than the colour is reported; the colour token may go', async () => {
    const taken = (tokens) => {
      const s = shape({})
      let strokes = [{ strokeColor: OLD }]
      Object.defineProperty(raw(s), 'strokes', { get: () => strokes, set: (v) => { strokes = v; raw(s).tokens = tokens }, enumerable: true })
      raw(s).tokens = { strokeColor: 'accent', strokeWidth: 'w.2' }
    }
    taken({ strokeWidth: 'w.2' })
    expect((await replace({ hex: NEW })).success).toBe(true)
    fake.penpot.currentPage.root.children.forEach((c) => c.remove())
    taken({})
    expect((await replace({ hex: NEW })).success).toBe(false)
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
