// SRS-34 FR-11.5 to FR-11.8, FR-11.11: one request, then code or the agent, with a made-up plugin and fetch and the
// real decision client and fix engine.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { board, findNode, page, solid, text } from '../../plugin/__tests__/beautyFixtures'
import { ClientQueryType as T } from '../../types/types'
import { decide } from '../decisionClient'
import { tryFastEdit } from '../fastEditRun'
import { $fastEditLog, fastEditLog } from '../fastEditLog'
import { setFastEditsBuilt } from '../fastEditSwitch'
import { $fastEditsEnabled } from '../../stores/settingsStore'
import { SWITCHES } from '../switches'

const screen = () => page([board('S', 0, 0, 400, 800, [
  text('a', 20, 20, 200, 20, { fontSize: 16, fills: [solid('#111111')] }),
  text('b', 20, 80, 200, 30, { fontSize: 24, fills: [solid('#333333')] }),
], { name: 'Home' })])

/** A made-up plugin over one tree. */
function world({ boards = 1, hold = 0, lose = false, start = screen(), onCheck } = {}) {
  const w = { tree: start, sent: [] }
  let before = null
  w.send = async (type, payload) => {
    w.sent.push({ type, payload })
    if (type === T.PAGE_SUMMARY) return { success: true, payload: { boards: Array.from({ length: boards }, () => ({ id: 'S' })), moreBoards: 0 } }
    if (type === T.LINT_DESIGN) {
      if (hold) await new Promise((resolve) => setTimeout(resolve, hold))
      if (before) onCheck?.()
      return { success: true, payload: { tree: structuredClone(w.tree), pageBackground: '#ffffff', libraryColours: [], layout: 'ok', scope: { pageId: 'p1' } } }
    }
    if (type === T.PLAN_WRITE) {
      if (lose) throw new Error('no answer')
      before = structuredClone(w.tree)
      for (const { id, fill, fontSize, parentX } of payload.writes) {
        if (parentX !== undefined) findNode(w.tree, id).x = parentX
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
afterEach(() => setFastEditsBuilt(SWITCHES.fastEdits))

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

  it('SRS-34 AC-24: with the real settings the user\'s switch follows the build switch; switched off by the user, off', async () => {
    const w = world()
    // built, no key: on at first it stops at the route, never at a read
    expect(await ask({ send: w.send })).toEqual({ taken: false, why: SWITCHES.fastEdits ? 'no-route' : 'off' })
    $fastEditsEnabled.set(false)
    try {
      expect(await ask({ send: w.send })).toEqual({ taken: false, why: 'off' })
    } finally {
      $fastEditsEnabled.set(SWITCHES.fastEdits)
    }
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

// --------------------------------------------------------------- never a part of the edit

const label = (id, x, y, extra) => text(id, x, y, 100, 20, { fontSize: 16, fills: [solid('#111111')], ...extra })
const head = () => text('head', 20, 700, 200, 30, { fontSize: 24, fills: [solid('#333333')] })
const home = (...children) => page([board('S', 0, 0, 400, 800, [...children, head()], { name: 'Home' })])
const card = (i, extra, more = []) => board(`card${i}`, 20, i * 100, 200, 60, [label(`t${i}`, 30, i * 100 + 10, extra), ...more], { name: `card${i}` })
const select = (...ids) => ({ pageId: 'p1', total: ids.length, shapes: ids.map((id) => ({ id })) })

/** One message about `id`, its number looked up in the table of the request. */
async function about(start, over, { id = 't0', selection = select(id), alike = 1, ...extra } = {}) {
  const w = world({ start, ...extra })
  const fetch = (url, init) => {
    const list = JSON.parse(init.body).questions.find((q) => q.name === 'shape').choices
    const body = reply({ shape: list.find((c) => c.description.startsWith(`${id} (`)).value, ...over })
    return body.text().then((t) => new Response(t.replace('"name":"alike","type":"predicate","probability":0', `"name":"alike","type":"predicate","probability":${alike}`)))
  }
  const out = await ask(deps(w, fetch), { selection })
  return { out, written: w.writes().flatMap((s) => s.payload.writes.map((x) => x.id)).sort(), w }
}

const refused = (why) => ({ taken: false, why })
const COLOUR = { operation: 'colour', colour: '#333333' }

describe('SRS-34 AC-25 "all alike" is done for all or not at all', () => {
  it('SRS-34 AC-25: siblings of one parent, of equal size, of different widths, texts: nothing written', async () => {
    const equal = home(label('t0', 20, 20), label('t1', 20, 60), label('t2', 20, 100))
    const widths = home(label('t0', 20, 20), { ...label('t1', 20, 60), width: 140 }, { ...label('t2', 20, 100), width: 180 })
    for (const start of [equal, widths]) {
      for (const over of [{}, COLOUR]) {
        const got = await about(structuredClone(start), over)
        // a text bigger than its equals in line is harm already (FR-10.3)
        expect(got.out).toEqual(refused(over !== COLOUR && start === equal ? 'nothing-fits' : 'alike'))
        expect(got.written).toEqual([])
      }
    }
  })

  it('SRS-34 AC-25: align and space with "all" go to the agent', async () => {
    for (const over of [{ operation: 'align', edge: 'left' }, { goal: 'more-space' }, { goal: 'less-space' }]) {
      const got = await about(home(card(0), card(1)), over)
      expect(got.out, JSON.stringify(over)).toEqual(refused('alike'))
      expect(got.written).toEqual([])
    }
  })

  it('SRS-34 AC-25: equal texts each in its own slot are all written', async () => {
    for (const over of [{}, COLOUR]) {
      const got = await about(home(card(0), card(1), card(2)), over)
      expect(got.out).toMatchObject({ taken: true, result: { status: 'applied' } })
      expect(got.written).toEqual(['t0', 't1', 't2'])
    }
  })

  it('SRS-34 AC-25: a sibling of the same kind that would be left as it is: nothing written', async () => {
    const more = () => [{ ...label('extra', 30, 40), width: 120 }]
    const start = () => home(card(0, {}, more()), card(1, {}, [label('other', 30, 140, { fontSize: 24 })]))
    for (const over of [{}, COLOUR]) expect((await about(start(), over)).out).toEqual(refused('alike'))
    // one that has the colour already is done
    const done = home(card(0, {}, [label('extra', 30, 40, { fills: [solid('#333333')] })]), card(1, {}, [label('x', 30, 140, { fontSize: 9 })]))
    done.children[0].children[1].children[1].hidden = true
    const got = await about(done, COLOUR)
    expect(got.out).toMatchObject({ taken: true })
    expect(got.written).toEqual(['t0', 't1'])
  })
})

describe('SRS-34 AC-25 other edits that would be done in part', () => {
  it('SRS-34 AC-25: several selected and one protected: not taken, for a size as for a colour', async () => {
    const start = () => home(label('t0', 20, 20), { ...label('t1', 20, 60, { tokens: ['fill'] }), width: 120 })
    for (const over of [{}, COLOUR]) {
      const got = await about(start(), over, { alike: 0, selection: select('t0', 't1') })
      expect(got.out).toEqual(refused('protected'))
      expect(got.written).toEqual([])
    }
  })

  it('SRS-34 AC-25: an edge with one line is taken; with the parent or another neighbour as likely, not', async () => {
    const lined = (x, ...others) => about(home(label('t0', x, 20), ...others), { operation: 'align', edge: 'left' }, { alike: 0 })
    expect((await lined(64, label('n', 60, 60))).out).toMatchObject({ taken: true })
    for (const got of [await lined(14, label('n', 30, 60)), await lined(100, label('n', 96, 60), label('m', 110, 100))]) {
      expect(got.out).toEqual(refused('edge'))
      expect(got.written).toEqual([])
    }
  })

  it('SRS-34 AC-25: Stop during the check and a put-back: stopped, the agent is not started', async () => {
    const stop = new AbortController()
    const w = world({ onCheck: () => stop.abort() })
    const d = deps(w, () => reply({ operation: 'colour', colour: '#333333' }))
    const send = w.send
    w.send = async (type, payload) => (type === T.PLAN_WRITE ? (await send(type, payload), w.tree = screen(), { success: true, payload: { status: 'written' } }) : send(type, payload))
    expect(await ask({ ...d, send: w.send }, { signal: stop.signal })).toEqual({ taken: false, why: 'stopped' })
    expect(w.sent.at(-1)).toMatchObject({ type: T.PLAN_SETTLE, payload: { keep: false } })
  })

  it('SRS-34 AC-25: a sentence that cannot be made: the edit stays taken', async () => {
    const w = world()
    const out = await ask({ ...deps(w), say: () => { throw new Error('no words') } })
    expect(out.taken).toBe(true)
    expect(out.sentence).toContain('The design was changed, but the change cannot be described.')
    expect(findNode(w.tree, 'a').fontSize).toBe(24)
  })
})

describe('SRS-34 AC-25 "all alike" with a protected match', () => {
  it('SRS-34 AC-25: a match linked to a token: nothing written, for a size as for a colour', async () => {
    for (const over of [{}, COLOUR]) {
      const got = await about(home(card(0), card(1), card(2, { tokens: ['fill'] })), over)
      expect(got.out).toEqual(refused('protected'))
      expect(got.written).toEqual([])
    }
  })

  it('SRS-34 AC-25: a match the plugin finds locked: no second write', async () => {
    for (const over of [{}, COLOUR]) {
      const w = world({ start: home(card(0), card(1), card(2)) })
      const send = w.send
      w.send = async (type, payload) => (type === T.PLAN_WRITE
        ? (w.sent.push({ type, payload }), { success: true, payload: { status: 'refused', locked: ['t2'], changed: [] } })
        : send(type, payload))
      const fetch = (url, init) => {
        const list = JSON.parse(init.body).questions.find((q) => q.name === 'shape').choices
        return reply({ shape: list.find((c) => c.description.startsWith('t0 (')).value, ...over }).text()
          .then((t) => new Response(t.replace('"name":"alike","type":"predicate","probability":0', '"name":"alike","type":"predicate","probability":1')))
      }
      expect(await ask(deps(w, fetch), { selection: select('t0') })).toEqual(refused('protected'))
      expect(w.writes()).toHaveLength(1)
    }
  })
})

describe('SRS-34 FR-11.11 each message leaves its reason', () => {
  beforeEach(() => $fastEditLog.set([]))

  it('SRS-34 AC-25: one entry per message: taken, refused, thrown and stopped', async () => {
    await ask(deps(world()))
    await ask(deps(world(), () => reply({ sure: 0.2 })))
    await ask(deps(world(), () => { throw new Error('boom') }))
    const stop = new AbortController()
    await ask(deps(world(), () => { stop.abort(); return reply() }), { signal: stop.signal })
    const log = fastEditLog()
    expect(log.map((e) => [e.why, e.stage])).toEqual([['taken', 'check'], ['operation', 'answer'], ['http', 'answer'], ['stopped', 'answer']])
    expect(log[0]).toMatchObject({ judge: 'luna', route: 'openai', shapes: 3, confidences: { operation: 1, shape: 1 } })
    for (const key of ['ms', 'readMs', 'askMs']) expect(log[0][key]).toEqual(expect.any(Number))
    const kept = JSON.stringify(log)
    for (const word of ['make this bigger', 'Home', '#111111']) expect(kept).not.toContain(word)
  })

  it('SRS-34 AC-24: with the switch off nothing is stored', async () => {
    await ask(deps(world(), undefined, { ...SETTINGS, enabled: false }))
    setFastEditsBuilt(false)
    await ask(deps(world()))
    expect(fastEditLog()).toEqual([])
  })
})
