// SRS-34 FR-11.5: a colour of the design as a planned write (fixRun.js), and the sentence of a taken edit.
import { describe, it, expect } from 'vitest'
import { board, findNode, page, rect, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { ClientQueryType as T } from '../../types/types'
import { colourPlan, sentenceOf } from '../fastEdit'
import { lintOptionsOf, reader, runPlannedWrite } from '../fixRun'

const BLUE = '#0000ff'
const tree = () => page([board('S', 0, 0, 400, 800, [
  text('a', 20, 20, 100, 20, { fills: [solid('#111111')] }),
  text('b', 20, 80, 100, 20, { fills: [solid('#111111')], tokens: ['fill'] }),
  text('c', 20, 140, 100, 20, { fills: [{ ...solid('#111111'), refId: 'lib' }] }),
  rect('d', 20, 200, 100, 40, { fills: [solid('#111111'), solid('#222222')] }),
], { name: 'Home' })])

/** A made-up plugin over one tree. */
function world(start = tree()) {
  const w = { tree: structuredClone(start), sent: [] }
  let before = null
  w.send = async (type, payload) => {
    w.sent.push({ type, payload })
    if (type === T.LINT_DESIGN) return { success: true, payload: { tree: structuredClone(w.tree), pageBackground: '#ffffff', libraryColours: [], layout: 'ok', scope: { pageId: 'p1' } } }
    if (type === T.PLAN_WRITE) {
      before = structuredClone(w.tree)
      for (const { id, fill } of payload.writes) findNode(w.tree, id).fills[0].color = fill
      return { success: true, payload: { status: 'written' } }
    }
    if (!payload.keep) w.tree = before
    return { success: true, payload: { status: payload.keep ? 'kept' : 'back' } }
  }
  return w
}

const run = (w, ids, extra = {}) => runPlannedWrite({
  read: reader({ send: w.send, rules: ['B-4'] }),
  plan: (p, { locked }) => colourPlan(p, { ids, colour: '#0000FF', locked, lintOptions: lintOptionsOf(p, ['B-4']), ...extra }),
  send: w.send,
})

describe('SRS-34 AC-25 a colour edit', () => {
  it('SRS-34 AC-25: a colour edit is written, checked and kept, with its sentence', async () => {
    const w = world()
    const result = await run(w, ['a'])
    expect(result.status).toBe('applied')
    expect(findNode(w.tree, 'a').fills[0].color).toBe(BLUE)
    expect(sentenceOf(result)).toBe('Done: colour of "a", #111111 to #0000FF. To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).')
  })

  it('SRS-34 AC-25: a colour edit leaves protected shapes alone and is put back when the page gets a new warning', async () => {
    for (const id of ['b', 'c', 'd', 'nothing']) {
      const w = world()
      expect(await run(w, [id]), id).toMatchObject({ status: 'unchanged', why: 'protected' })
      expect(w.sent.map((s) => s.type)).toEqual([T.LINT_DESIGN])
    }
    // a light grey text on white gets a contrast warning
    const w = world()
    const result = await run(w, ['a'], { colour: '#EEEEEE' })
    expect(result).toMatchObject({ status: 'unchanged', why: 'not-better' })
    expect(findNode(w.tree, 'a').fills[0].color).toBe('#111111')
  })

  it('SRS-34 AC-21 AC-25: a card colour that makes its failing text harder to read is put back', async () => {
    // #888888 on white already fails (3.54 : 1); on the darker card it is lower still
    const card = () => page([board('S', 0, 0, 400, 400, [
      rect('card', 20, 20, 200, 100, { fills: [solid('#ffffff')] }),
      text('t', 40, 40, 100, 20, { fills: [solid('#888888')] }),
    ], { name: 'Home' })])
    const darker = world(card())
    expect(await run(darker, ['card'], { colour: '#DDDDDD' })).toMatchObject({ status: 'unchanged' })
    expect(findNode(darker.tree, 'card').fills[0].color).toBe('#ffffff')
    // asked for itself, the text may
    const own = world(card())
    expect(await run(own, ['t'], { colour: '#999999' })).toMatchObject({ status: 'applied' })
  })

  it('SRS-34 AC-25: the colour already there writes nothing', async () => {
    const w = world()
    expect(await run(w, ['a'], { colour: '#111111' })).toMatchObject({ status: 'unchanged' })
    expect(w.sent.map((s) => s.type)).toEqual([T.LINT_DESIGN])
  })

  it('SRS-34 AC-25: all alike takes only those with the same colour, and nothing when one may not be written', async () => {
    const row = (id, y, extra) => board(`k${id}`, 0, y, 200, 60, [text(id, 10, y + 10, 100, 20, { fills: [solid('#111111')], ...extra })], { name: `k${id}` })
    const screen = (...more) => page([board('S', 0, 0, 400, 800, [row('a', 0), row('b', 100), row('c', 200, { fills: [solid('#333333')] }), ...more], { name: 'Home' })])
    const linked = world(screen(row('d', 300, { tokens: ['fill'] })))
    expect(await run(linked, ['a'], { alike: true })).toMatchObject({ status: 'unchanged', why: 'protected' })
    expect(linked.sent.map((s) => s.type)).toEqual([T.LINT_DESIGN])
    const w = world(screen())
    const result = await run(w, ['a'], { alike: true })
    expect(result.status).toBe('applied')
    expect(w.sent.find((s) => s.type === T.PLAN_WRITE).payload.shapeIds.sort()).toEqual(['a', 'b'])
    expect(sentenceOf(result)).toContain('colour of "a" and 1 more, #111111 to #0000FF.')
  })
})

describe('SRS-34 FR-11.5 the sentence of an edit by goal', () => {
  const change = { kind: 'fs', label: 'the font size', name: 'Ti<t>le', old: 16, value: 24, others: 0, also: 0 }
  const done = 'To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).'

  it('SRS-34 AC-25: what changed, with cleaned names', () => {
    expect(sentenceOf({ status: 'applied', change, steps: [] })).toBe(`Done: the font size of "Ti‹t›le", 16 to 24. ${done}`)
    expect(sentenceOf({ status: 'kept', why: 'user-changed', change, steps: [] }))
      .toBe('Changed, but not checked: the font size of "Ti‹t›le", 16 to 24. You changed the page meanwhile, so nothing was taken back.')
    const line = { kind: 'line-up', label: 'left', name: 'Price', others: 0 }
    expect(sentenceOf({ status: 'applied', change: line, steps: [{ shapes: ['Title'] }] })).toBe(`Done: lined up "Title", left to "Price". ${done}`)
    expect(sentenceOf({ status: 'failed', outcomeUnknown: true })).toBe('It is not known whether anything was changed: Penpot did not answer in time.')
  })
})
