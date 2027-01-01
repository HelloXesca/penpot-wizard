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
    const original = fake.penpot.currentPage.getShapeById
    fake.penpot.currentPage.getShapeById = (id) => {
      const real = original.call(fake.penpot.currentPage, id)
      return id === s.id ? { id, name: 'stuck', get fills() { return [{ fillColor: OLD }] }, set fills(v) {} } : real
    }
    const r = await replace({ hex: NEW })
    expect(r.success).toBe(false)
    expect(r.message).toContain('Penpot did not apply replacing #8B6CF6 on 1 shape(s).')
  })
})
