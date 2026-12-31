// SRS-34 FR-11: model-based test tying the real fastEditRun.js, decisionClient.js, fixRun.js and planWrite.js (reached
// through the plugin's dispatch, on a fake Penpot) to specs/quint/srs34_fast_edit.qnt, kind "edit". Seeded random walks
// over the model's actions (ask, answer, timeOut, lateAnswer, write and check, userEdits, pressStop): every message to
// the plugin and the answer of the decision request wait until the walk hands them over, and time passes only when the
// walk says so. The model's invariants are checked at the end of every walk and at each write. Bounded testing, not
// proof. scripts/checkSrs34Mutants.js runs it against copies with one rule removed.
// @covers SRS-34 FR-11.4 FR-11.6 FR-11.7 FR-11.8 FR-11.9
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { createFakePenpot10 } from '../../plugin/api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../../plugin/dispatch'
import { configurePlanWrite } from '../../plugin/planWrite'
import { abandonAll, beginSession, configureUndoSession, endSession, hasSession, openSessionCount } from '../../plugin/script/undoSession'
import { ClientQueryType as T } from '../../types/types'
import { decide } from '../decisionClient'
import { tryFastEdit } from '../fastEditRun'
import { setFastEditsBuilt } from '../fastEditSwitch'

const WALKS = 300
const STEPS = 40
const FIRST_SEED = 34600
const KEY = 'sk-test-0123456789'
const START = '#111111'
const DARK = '#333333'
const LIGHT = '#eeeeee' // on white: a contrast warning, so the check puts it back
const USERS = '#222222'

beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); setFastEditsBuilt(false); abandonAll(); delete globalThis.penpot })

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (r, list) => list[Math.floor(r() * list.length)]
const flush = () => vi.advanceTimersByTimeAsync(0)

function makeWorld() {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  configureUndoSession({ refs: { setTimeout: () => 0, clearTimeout: () => {} }, getPenpot: () => fake.penpot })
  configurePlanWrite({ begin: beginSession, end: endSession, busy: openSessionCount, open: hasSession })
  const board = fake.penpot.createBoard()
  Object.assign(fake.record(board.id), { name: 'Home', x: 0, y: 0, width: 400, height: 400, fills: [{ fillColor: '#ffffff', fillOpacity: 1 }] })
  const texts = [['Title', START, 20], ['Note', DARK, 80], ['Faint', LIGHT, 140]].map(([name, colour, y]) => {
    const t = fake.penpot.createText(name)
    Object.assign(fake.record(t.id), { name, x: 20, y, width: 200, height: 30, fontSize: '16', fontWeight: '400', fills: [{ fillColor: colour, fillOpacity: 1 }] })
    board.appendChild(t)
    return t.id
  })
  return { fake, board: board.id, target: texts[0] }
}

/** One walk: one message, its reads, request, write and check handed over one at a time. */
async function walk(seed, reached) {
  vi.clearAllTimers()
  const r = rng(seed)
  const { fake, target } = makeWorld()
  const built = r() < 0.9
  const enabled = r() < 0.85
  const route = pick(r, ['openai', 'openrouter'])
  const stopChance = pick(r, [0, 0, 0.1, 0.3])
  const userChance = pick(r, [0, 0, 0.15, 0.4])
  const lateChance = pick(r, [0, 0.1, 0.4])
  const at = `seed ${seed}`
  setFastEditsBuilt(built)

  const fill = () => fake.record(target).fills[0].fillColor.toLowerCase()
  const queue = [] // messages to the plugin
  const asked = [] // decision requests waiting for an answer
  let requests = 0
  let good = false
  let timedOut = false
  let written = false // a write of ours is on the page
  let userColour = false
  let userAfterWrite = false
  const controller = new AbortController()
  const broken = []
  const hold = (ok, what) => { if (!ok) broken.push(what) }
  fake.penpot.waitForLayoutUpdate = async () => {}

  const send = (type, payload) => {
    if (type === T.PLAN_WRITE) {
      hold(!controller.signal.aborted, 'inv_stop: a write after Stop')
      hold(good, 'inv_sure: a write after an unsure or unsuitable answer')
      hold(!timedOut, 'inv_one_path: a write after the time limit')
    }
    return new Promise((resolve, reject) => queue.push(() => {
      const stale = type === T.PLAN_WRITE && payload.expects.some((e) => e.fill !== undefined && e.fill !== fake.record(e.id).fills[0].fillColor.toLowerCase())
      return dispatchClientQuery(type, payload).then((reply) => {
        if (type === T.PLAN_WRITE) {
          if (stale) hold(reply.payload.status !== 'written', 'inv_fresh')
          if (reply.payload.status === 'written') {
            written = true
            hold(fake.history.open === 1, 'inv_undo: open until the check')
          }
        }
        resolve(reply)
      }, reject)
    }))
  }

  // the number of the title in the table of this request
  const titleIn = ({ body }) => {
    const { questions } = JSON.parse(body)
    const list = route === 'openai'
      ? questions.find((q) => q.name === 'shape').choices.map((c) => [c.value, c.description])
      : Object.entries(questions.shape.criteria)
    return list.find(([, d]) => d?.startsWith('Title ('))[0]
  }
  const fetchImpl = (url, init) => new Promise((resolve) => {
    requests += 1
    asked.push(() => {
      const kind = pick(r, ['good', 'good', 'good', 'unsure', 'words', 'light', 'light', 'light', 'http', 'moderation'])
      if (kind === 'http' || kind === 'moderation') {
        const message = kind === 'http' ? 'no' : 'This model requires moderation'
        resolve({ ok: false, status: kind === 'http' ? 500 : 400, text: async () => JSON.stringify({ error: { message } }) })
        return
      }
      const colour = kind === 'light' ? LIGHT.toUpperCase() : DARK.toUpperCase()
      const choice = (value, confidence = 1) => ({ type: 'choice', choice: value, confidence })
      const noul = (p) => ({ type: 'noul', noul: p })
      const answers = {
        operation: choice('colour', kind === 'unsure' ? 0.6 : 1), shape: choice(titleIn(init)), alike: noul(0), goal: choice('none'), amount: choice('clearly'),
        colour: choice(colour), edge: choice('none'), several: noul(0), words: noul(kind === 'words' ? 0.9 : 0), deletes: noul(0),
      }
      const body = route === 'openai' ? { answers: Object.entries(answers).map(([name, a]) => ({ name, ...a, ...(a.type === 'noul' ? { type: 'predicate', probability: a.noul } : {}) })) } : { answers }
      // inv_sure looks at the answer the code got in time
      if (!timedOut) good = kind === 'good' || kind === 'light'
      resolve({ ok: true, status: 200, text: async () => JSON.stringify(body) })
    })
  })

  const settings = () => ({ enabled, judge: 'luna', primaryProvider: route, keys: { [route]: KEY }, valid: { [route]: true } })
  const selection = r() < 0.5 ? { total: 1, shapes: [{ id: target }] } : null
  let result = null
  // ask
  const running = tryFastEdit({ text: 'make the title grey', selection, signal: controller.signal, conversationId: 'c' }, {
    send, settings, record: () => {}, decide: (a) => decide({ ...a, apiKey: KEY, fetchImpl }),
  }).then((res) => { result = res })

  const userEdits = () => {
    fake.record(target).fills = [{ fillColor: USERS, fillOpacity: 1 }]
    userColour = true
    if (written) userAfterWrite = true
  }

  for (let step = 0; step < STEPS && !result; step += 1) {
    await flush()
    if (result) break
    const roll = r()
    if (roll < userChance / 2) userEdits()
    else if (roll < userChance / 2 + stopChance / 3) controller.abort()
    // Stop between the write and its check is the rarest order: tried more often
    else if (written && stopChance && r() < 0.5 && !controller.signal.aborted) controller.abort()
    else if (asked.length && roll > 1 - lateChance) {
      // timeOut: nothing may hold the agent back after 800 ms
      await vi.advanceTimersByTimeAsync(800)
      timedOut = true
      await flush()
      hold(result !== null, 'inv_one_path: still waiting after the time limit')
      reached.add('timed out')
    } else if (queue.length) await queue.shift()()
    else if (asked.length) asked.shift()()
  }
  while (!result) {
    await flush()
    if (queue.length) await queue.shift()()
    else if (asked.length) asked.shift()()
    else await vi.advanceTimersByTimeAsync(800)
  }
  // lateAnswer: it comes after the agent took over
  const settledFill = fill()
  while (asked.length) {
    asked.shift()()
    reached.add('late answer')
    for (let i = 0; i < 10; i += 1) {
      await flush()
      while (queue.length) await queue.shift()()
    }
  }
  await running

  hold(requests === 0 || (built && enabled), 'inv_consent')
  hold(requests <= 1, 'inv_one_request')
  hold(fill() === settledFill, 'inv_one_path: a late answer changed the page')
  hold(fake.history.open === 0, 'inv_undo: open block')
  hold(fake.history.begun <= 1, 'inv_undo: one block')
  // inv_one_path: when the agent has the message, no fast edit is on the page
  if (!result.taken) hold(fill() === (userColour ? USERS : START), 'inv_one_path: an edit left on the page')
  // inv_stop_quiet: after Stop the agent is not started
  if (controller.signal.aborted && !result.taken) hold(result.why === 'stopped', 'inv_stop_quiet')
  if (controller.signal.aborted && written && !result.taken) reached.add('stopped after the write')
  // inv_mine
  if (userAfterWrite) hold(fill() === USERS, 'inv_mine: the user\'s change was overwritten')
  // inv_real
  if (result.taken && !userColour) hold(fill() === DARK, 'inv_real: kept, not better')
  expect(broken, at).toEqual([])

  if (result.taken && result.result.status === 'applied') reached.add('applied')
  if (result.why === 'not-better') reached.add('put back')
  if (result.why === 'off') reached.add('off')
  if (result.why === 'operation') reached.add('unsure')
  if (result.why === 'http') reached.add('failed request')
  if (result.why === 'stopped') reached.add('stopped')
  if (result.taken && result.result.status === 'kept') reached.add("a user's change kept")
  abandonAll()
}

describe('SRS-34 model srs34_fast_edit, kind "edit", on the real code', () => {
  it(`SRS-34 AC-25: the invariants of a fast edit hold on ${WALKS} seeded walks`, async () => {
    const reached = new Set()
    for (let seed = FIRST_SEED; seed < FIRST_SEED + WALKS; seed += 1) await walk(seed, reached)
    expect([...reached].sort()).toEqual(['a user\'s change kept', 'applied', 'failed request', 'late answer', 'off', 'put back', 'stopped', 'stopped after the write', 'timed out', 'unsure'])
  }, 60000)
})
