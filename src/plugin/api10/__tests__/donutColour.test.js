// SRS-37 U-5, the spike: what replace-color writes on the segments of a donut chart (FR-8.1).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { createFakePenpot10 } from '../testing/fakePenpot10'
import { runGated } from '../gate'
import { resetTurnState } from '../turnState'
import { designSystemHandlers } from '../designSystem'
import { API10_QUERY_TYPES as Q } from '../queryTypes'

let fake
beforeEach(() => {
  fake = createFakePenpot10()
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
