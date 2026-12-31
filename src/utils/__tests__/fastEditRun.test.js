// SRS-34 FR-11.5 to FR-11.8, FR-11.11: one request, then code or the agent, with a made-up plugin and fetch and the
// real decision client and fix engine.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { board, findNode, page, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { ClientQueryType as T } from '../../types/types'
import { decide } from '../decisionClient'
import { tryFastEdit } from '../fastEditRun'
import { setFastEditsBuilt } from '../fastEditSwitch'

const screen = () => page([board('S', 0, 0, 400, 800, [
  text('a', 20, 20, 200, 20, { fontSize: 16, fills: [solid('#111111')] }),
  text('b', 20, 80, 200, 30, { fontSize: 24, fills: [solid('#333333')] }),
], { name: 'Home' })])

/** A made-up plugin over one tree. */
function world({ boards = 1, hold = 0, lose = false } = {}) {
  const w = { tree: screen(), sent: [] }
  let before = null
  w.send = async (type, payload) => {
    w.sent.push({ type, payload })
    if (type === T.PAGE_SUMMARY) return { success: true, payload: { boards: Array.from({ length: boards }, () => ({ id: 'S' })), moreBoards: 0 } }
    if (type === T.LINT_DESIGN) {
      if (hold) await new Promise((resolve) => setTimeout(resolve, hold))
      return { success: true, payload: { tree: structuredClone(w.tree), pageBackground: '#ffffff', libraryColours: [], layout: 'ok', scope: { pageId: 'p1' } } }
    }
    if (type === T.PLAN_WRITE) {
      if (lose) throw new Error('no answer')
      before = structuredClone(w.tree)
      for (const { id, fill, fontSize } of payload.writes) {
        if (fill) findNode(w.tree, id).fills[0].color = fill
        if (fontSize) findNode(w.tree, id).fontSize = Number(fontSize)
      }
      return { success: true, payload: { status: 'written' } }
    }
    if (!payload.keep) w.tree = before
    return { success: true, payload: { status: payload.keep ? 'kept' : 'back' } }
  }
  w.writes = () => w.sent.filter((s) => s.type === T.PLAN_WRITE)
  return w
}

const choice = (name, value, confidence = 1) => ({ name, type: 'choice', value, confidence })
const noul = (name, probability) => ({ name, type: 'predicate', probability })
const reply = (over = {}) => {
  const a = { operation: 'adjust', shape: '2', goal: 'bigger', amount: 'clearly', colour: 'none', edge: 'none', sure: 1, ...over }
  return new Response(JSON.stringify({
    id: 'd1',
    answers: [
      choice('operation', a.operation, a.sure), choice('shape', a.shape), noul('alike', 0), choice('goal', a.goal),
      choice('amount', a.amount), choice('colour', a.colour), choice('edge', a.edge), noul('several', 0), noul('words', 0), noul('deletes', 0),
    ],
    usage: { input_tokens: 900, output_tokens: 10 },
  }), { status: 200 })
}

const SETTINGS = { enabled: true, judge: 'luna', primaryProvider: 'openai', keys: { openai: 'sk-test-0123456789' }, valid: { openai: true } }
const SELECTION = { pageId: 'p1', total: 1, shapes: [{ id: 'a', name: 'a', type: 'text' }] }

function deps(w, fetch = () => reply(), settings = SETTINGS) {
  const fetchImpl = vi.fn(async (url, init) => fetch(url, init))
  return { fetchImpl, send: w.send, record: vi.fn(), settings: () => settings, decide: (a) => decide({ ...a, apiKey: 'sk-test-0123456789', fetchImpl }) }
}
const ask = (d, over = {}) => tryFastEdit({ text: 'make this bigger', selection: SELECTION, conversationId: 'c1', ...over }, d)
const later = (ms, value) => new Promise((resolve) => setTimeout(() => resolve(value()), ms))

beforeEach(() => setFastEditsBuilt(true))
afterEach(() => setFastEditsBuilt(false))

describe('SRS-34 AC-24 one request', () => {
  it('SRS-34 AC-24: with the switch off, or not built, nothing is read and nothing is sent', async () => {
    const off = [
      () => setFastEditsBuilt(false),
      () => {},
    ]
    for (const [i, prepare] of off.entries()) {
      setFastEditsBuilt(true)
      prepare()
      const w = world()
      const d = deps(w, undefined, i ? { ...SETTINGS, enabled: false } : SETTINGS)
      expect(await ask(d)).toEqual({ taken: false, why: 'off' })
      expect(w.sent).toEqual([])
      expect(d.fetchImpl).not.toHaveBeenCalled()
    }
  })

  it('SRS-34 AC-24: with the real settings, which have no Fast edits yet, it is off', async () => {
    const w = world()
    expect(await ask({ send: w.send })).toEqual({ taken: false, why: 'off' })
    expect(w.sent).toEqual([])
  })

  it('SRS-34 AC-24: no usable route, a long message or more than 20 selected: nothing is read', async () => {
    const w = world()
    expect((await ask(deps(w, undefined, { ...SETTINGS, valid: {} }))).why).toBe('no-route')
    expect((await ask(deps(w), { text: 'x'.repeat(301) })).why).toBe('message')
    expect((await ask(deps(w), { selection: { ...SELECTION, total: 21 } })).why).toBe('selection')
    expect(w.sent).toEqual([])
  })

  it('SRS-34 AC-24: several boards and no selection, or a read over the limit: no request', async () => {
    const many = deps(world({ boards: 2 }))
    expect((await ask(many, { selection: null })).why).toBe('board')
    const slow = world({ hold: 30 })
    const d = deps(slow)
    expect((await ask({ ...d, readMs: 10 })).taken).toBe(false)
    for (const x of [many, d]) expect(x.fetchImpl).not.toHaveBeenCalled()
  })

  it('SRS-34 AC-24: one request, without a picture, and a cost entry under Fast edits', async () => {
    const w = world()
    const d = deps(w)
    await ask(d, { selection: null })
    expect(d.fetchImpl).toHaveBeenCalledTimes(1)
    const body = JSON.parse(d.fetchImpl.mock.calls[0][1].body)
    expect(body.input[0].content.map((c) => c.type)).toEqual(['input_text'])
    expect(d.record).toHaveBeenCalledWith(expect.objectContaining({ conversationId: 'c1', judge: 'luna', route: 'openai', label: 'Fast edits (Luna)', tag: 'fast-edit' }))
  })

  it('SRS-34 AC-24: one request, also after an error', async () => {
    for (const [route, status, message] of [['openai', 500, 'no'], ['openrouter', 400, 'This model requires moderation']]) {
      const w = world()
      const settings = { ...SETTINGS, primaryProvider: route, keys: { [route]: 'sk-test-0123456789' }, valid: { [route]: true } }
      const d = deps(w, () => new Response(JSON.stringify({ error: { message } }), { status }), settings)
      expect(await ask(d)).toEqual({ taken: false, why: 'http' })
      expect(d.fetchImpl).toHaveBeenCalledTimes(1)
      expect(w.writes()).toEqual([])
    }
  })
})

describe('SRS-34 AC-25 code or the agent', () => {
  it('SRS-34 AC-25: a sure answer is carried out, with a fixed sentence', async () => {
    const w = world()
    const out = await ask(deps(w))
    expect(out).toMatchObject({ taken: true, result: { status: 'applied', edit: { doneBy: 'code' } } })
    expect(out.result.edit.askMs).toEqual(expect.any(Number))
    expect(findNode(w.tree, 'a').fontSize).toBe(24)
    expect(out.sentence).toBe('Done: the font size of "a", 16 to 24. To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).')
    expect(w.writes()[0].payload.fromPanel).toBe(true)
  })

  it('SRS-34 AC-25: a colour of the board', async () => {
    const w = world()
    const out = await ask(deps(w, () => reply({ operation: 'colour', colour: '#333333' })))
    expect(out.taken).toBe(true)
    expect(findNode(w.tree, 'a').fills[0].color).toBe('#333333')
  })

  it('SRS-34 AC-25: an unsure answer: not taken, page as before', async () => {
    const w = world()
    expect(await ask(deps(w, () => reply({ sure: 0.5 })))).toEqual({ taken: false, why: 'operation' })
    expect(w.writes()).toEqual([])
  })

  it('SRS-34 AC-25: a put-back edit: not taken, page as before', async () => {
    const w = world()
    const send = w.send
    // Penpot's layout is not what the copy said: the write does nothing on the real page
    w.send = async (type, payload) => (type === T.PLAN_WRITE ? (w.sent.push({ type, payload }), { success: true, payload: { status: 'written' } }) : send(type, payload))
    const out = await ask(deps(w))
    expect(out).toEqual({ taken: false, why: 'not-better' })
    expect(w.sent.at(-1)).toMatchObject({ type: T.PLAN_SETTLE, payload: { keep: false } })
  })

  it('SRS-34 AC-25: an unanswered write may be on the page: the agent does not get the message', async () => {
    const out = await ask(deps(world({ lose: true })))
    expect(out).toMatchObject({ taken: true, sentence: 'It is not known whether anything was changed: Penpot did not answer in time.' })
  })

  it('SRS-34 AC-25: no answer after 800 ms: not taken, and an answer after the limit does nothing', async () => {
    const w = world()
    const d = deps(w, () => later(950, () => reply()))
    const t = Date.now()
    expect(await ask(d)).toEqual({ taken: false, why: 'timeout' })
    expect(Date.now() - t).toBeLessThan(950)
    await later(300, () => {})
    expect(w.writes()).toEqual([])
    expect(d.record).not.toHaveBeenCalled()
  })

  it('SRS-34 AC-25: Stop while deciding writes nothing and does not call the agent', async () => {
    const w = world()
    const stop = new AbortController()
    const d = deps(w, () => { stop.abort(); return later(20, () => reply()) })
    expect(await ask(d, { signal: stop.signal })).toEqual({ taken: false, why: 'stopped' })
    await later(50, () => {})
    expect(w.writes()).toEqual([])
  })

  it('SRS-34 AC-25: Stop before the request sends nothing', async () => {
    const stop = new AbortController()
    stop.abort()
    const d = deps(world())
    expect((await ask(d, { signal: stop.signal })).why).toBe('stopped')
    expect(d.fetchImpl).not.toHaveBeenCalled()
  })
})
