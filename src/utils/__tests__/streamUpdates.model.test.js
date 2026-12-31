// SRS-34 FR-4: model-based test tying the real StreamHandler and streaming store to
// specs/quint/srs34_stream_updates.qnt. Seeded random walks over the model's actions (begin, text, tick,
// toolCall, close, cancel); the pieces of text are fed by hand and the timers are fired by hand, also the
// timers of a message that is already closed. The model's invariants are checked after every step.
// Bounded testing, not proof. scripts/checkSrs34Mutants.js runs it against copies with one rule removed.
// @covers SRS-34 FR-4.1 FR-4.2 FR-4.3 FR-4.4 FR-4.5
import { describe, it, expect, vi, afterEach } from 'vitest'
import { StreamHandler } from '../streamingMessageUtils.js'
import {
  $streamingMessage, startStreaming, finalizeStreaming, cancelStreamingWithMessage,
} from '@/stores/streamingMessageStore'

const WALKS = 300
const STEPS = 40
const MAX_TEXT = 6
const MAX_MSG = 3

afterEach(() => vi.restoreAllMocks())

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

/** A stream fed by hand. `send` resolves once the handler has dealt with the chunk and asks for the next. */
function feed() {
  let give
  let fail
  let asked
  let ready = new Promise((r) => { asked = r })
  const iterator = {
    next: () => new Promise((resolve, reject) => { give = resolve; fail = reject; asked() }),
  }
  const step = async (action) => {
    await ready
    ready = new Promise((r) => { asked = r })
    action()
  }
  return {
    stream: { [Symbol.asyncIterator]: () => iterator },
    send: async (chunk) => { await step(() => give({ value: chunk, done: false })); await ready },
    end: () => step(() => give({ done: true })),
    fail: (error) => step(() => fail(error)),
  }
}

/** The clocks of one handler. A cleared timer is remembered, so a walk can still fire it. */
function clocks() {
  const timers = []
  return {
    timers,
    armed: () => timers.filter((t) => !t.cleared && !t.fired),
    api: {
      now: () => 0,
      setTimer: (fn) => { const t = { fn, cleared: false, fired: false }; timers.push(t); return t },
      clearTimer: (t) => { t.cleared = true },
      afterDraw: () => {},
    },
  }
}

const abort = () => Object.assign(new Error('aborted'), { name: 'AbortError' })

async function walk(seed, reached) {
  const r = rng(seed)
  const handlers = []
  let msg = 0
  let now = null // the handler of the open message
  let draws = 0
  const where = (step, what) => `seed ${seed}, step ${step}: ${what}`
  const shownText = () => $streamingMessage.get()?.content ?? ''

  $streamingMessage.set(null)
  // inv_order: whoever adds a tool call, the text is all there at that moment
  let calls = 0
  let badOrder = false
  const unlisten = $streamingMessage.listen((m) => {
    const n = m?.toolCalls?.length ?? 0
    if (n > calls && now && m.content !== now.got) badOrder = true
    calls = n
  })

  const close = async (h, how) => {
    const done = h.done.then(() => {}, () => {})
    if (how === 'abort') await h.feed.fail(abort())
    else if (how === 'throw') await h.feed.fail(new Error('boom'))
    else {
      if (how === 'errorChunk') await h.feed.send({ type: 'error', error: new Error('boom') })
      await h.feed.end()
    }
    await done
  }

  for (let step = 0; step < STEPS; step += 1) {
    const timed = handlers.filter((h) => h.clocks.armed().length)
    const actions = []
    if (!now && msg < MAX_MSG) actions.push('begin')
    if (now && now.pieces < MAX_TEXT) actions.push('text', 'text', 'text')
    if (now) actions.push('toolCall', 'close', 'cancel')
    if (timed.length) actions.push('tick', 'tick')
    // a cleared timer of the open message never fires (clearTimeout); one of a closed message is fired on purpose
    const stale = handlers.filter((h) => h !== now && h.cleared())
    if (stale.length) actions.push('stale')
    if (handlers.some((h) => h.dropped)) actions.push('straggler')
    if (!actions.length) break
    const action = pick(r, actions)

    if (action === 'begin') {
      msg += 1
      startStreaming(`m${msg}`, 'a')
      calls = 0
      draws = 0
      const f = feed()
      const c = clocks()
      const handler = new StreamHandler(f.stream, undefined, undefined, { timers: c.api })
      const h = { msg, feed: f, clocks: c, got: '', pieces: 0, done: handler.handleStream(), dropped: false }
      h.cleared = () => c.timers.some((t) => t.cleared && !t.fired)
      h.done.catch(() => {})
      handlers.push(h)
      now = h
    } else if (action === 'text') {
      const before = shownText()
      now.pieces += 1
      now.got += `${now.msg}.${now.pieces} `
      await now.feed.send({ type: 'text-delta', text: `${now.msg}.${now.pieces} ` })
      if (shownText() !== before) draws += 1
    } else if (action === 'tick' || action === 'stale') {
      // tick: a running timer, the model's action. stale: a timer of a closed message fires all the same.
      const h = pick(r, action === 'tick' ? timed : stale)
      const t = action === 'tick' ? h.clocks.armed()[0] : h.clocks.timers.find((x) => x.cleared && !x.fired)
      const before = $streamingMessage.get()
      t.fired = true
      t.fn()
      if (h !== now) expect($streamingMessage.get(), where(step, 'inv_no_late')).toBe(before)
      else draws = 0
    } else if (action === 'toolCall') {
      const id = `t${step}`
      await now.feed.send({ type: 'tool-call', toolCallId: id, toolName: 'x', input: {} })
      await now.feed.send({ type: 'tool-result', toolCallId: id, toolName: 'x', output: {} })
    } else if (action === 'close') {
      const h = now
      await close(h, pick(r, ['end', 'abort', 'throw', 'errorChunk']))
      if (h.got && h.pieces === MAX_TEXT) reached.add('w_closed_after_wait')
      expect(finalizeStreaming().content, where(step, 'inv_complete')).toBe(h.got)
      now = null
    } else if (action === 'cancel') {
      cancelStreamingWithMessage()
      now.dropped = true
      now = null
    } else {
      // a piece for a stream whose message was dropped
      const h = pick(r, handlers.filter((x) => x.dropped))
      const before = $streamingMessage.get()
      await h.feed.send({ type: 'text-delta', text: 'late ' })
      expect($streamingMessage.get(), where(step, 'inv_no_late')).toBe(before)
    }

    expect(badOrder, where(step, 'inv_order')).toBe(false)
    expect(draws, where(step, 'inv_rate')).toBeLessThanOrEqual(1)
    if (now) {
      expect(now.got.startsWith(shownText()), where(step, 'inv_sane')).toBe(true)
      if (shownText() !== now.got) {
        reached.add('w_waiting')
        expect(now.clocks.armed().length, where(step, 'inv_will_show')).toBeGreaterThan(0)
      }
    }
    if (msg === MAX_MSG) reached.add('w_third_message')
  }

  unlisten()
  for (const h of handlers.filter((x) => x.dropped)) await close(h, 'abort')
  if (now) {
    await close(now, 'end')
    expect(finalizeStreaming().content, where('end', 'inv_complete')).toBe(now.got)
  }
}

describe('SRS-34 AC-6 model: drawing streamed text (Quint srs34_stream_updates)', () => {
  it(`all_inv holds over ${WALKS} seeded walks of up to ${STEPS} steps on the real StreamHandler`, async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const reached = new Set()
    for (let n = 0; n < WALKS; n += 1) await walk(34_000 + n, reached)
    expect([...reached].sort()).toEqual(['w_closed_after_wait', 'w_third_message', 'w_waiting'])
  })
})
