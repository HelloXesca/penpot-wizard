// SRS-34 FR-4.1 to FR-4.6: the real StreamHandler on the real streaming store, with fake timers.
// @covers SRS-34 FR-4.1 FR-4.3 FR-4.4 FR-4.5 FR-4.6
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { StreamHandler } from '../streamingMessageUtils.js'
import {
  $streamingMessage, startStreaming, finalizeStreaming, addToolCall, getToolCallById,
  cancelStreamingWithMessage, setPendingHandoff, abortCurrentStream, createAbortController,
  clearPendingHandoff, resetUserStop,
} from '@/stores/streamingMessageStore'

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  $streamingMessage.set(null)
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); clearPendingHandoff(); resetUserStop() })

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const delta = (text) => ({ type: 'text-delta', text })
const abort = () => Object.assign(new Error('aborted'), { name: 'AbortError' })

/** Pieces 5 ms apart, then `end` (chunks to yield, or an error to throw). */
async function* stream(pieces, { then = [], error } = {}) {
  for (const p of pieces) {
    yield delta(p)
    await sleep(5)
  }
  yield* then
  if (error) throw error
}
const PIECES = Array.from({ length: 200 }, (_, i) => `${i} `)
const ALL = PIECES.join('')

/** Draws = changes of the watched value. */
function watch(read = () => $streamingMessage.get()?.content) {
  const seen = []
  let last = read()
  const stop = $streamingMessage.listen(() => {
    const v = read()
    if (v !== last && v !== undefined) seen.push(v)
    last = v
  })
  return { seen, stop }
}

async function run(handler) {
  const done = handler.handleStream().then(() => null, (e) => e)
  await vi.advanceTimersByTimeAsync(5 * PIECES.length + 10)
  return done
}

describe('SRS-34 AC-6: StreamHandler draws at most once per interval', () => {
  it('200 pieces 5 ms apart: at most one draw per 50 ms, and all the text at the end (FR-4.1, FR-4.2)', async () => {
    startStreaming('m1', 'a')
    const { seen } = watch()
    await run(new StreamHandler(stream(PIECES)))
    expect(seen.length).toBeLessThanOrEqual(1 + (5 * PIECES.length) / 50 + 1)
    expect(finalizeStreaming().content).toBe(ALL)
  })

  it('draws waiting text although no more arrives (FR-4.2)', async () => {
    startStreaming('m1', 'a')
    let release
    async function* parts() {
      yield delta('one ')
      yield delta('two')
      await new Promise((r) => { release = r })
    }
    const done = new StreamHandler(parts()).handleStream()
    await vi.advanceTimersByTimeAsync(0)
    expect($streamingMessage.get().content).toBe('one ')
    await vi.advanceTimersByTimeAsync(50)
    expect($streamingMessage.get().content).toBe('one two')
    release()
    await done
  })

  it('the text is there when the tool call appears (FR-4.3)', async () => {
    startStreaming('m1', 'a')
    const atCall = []
    $streamingMessage.listen((m) => { if (m?.toolCalls?.length && atCall.length === 0) atCall.push(m.content) })
    await run(new StreamHandler(stream(['a', 'b', 'c'], {
      then: [delta('d'), { type: 'tool-call', toolCallId: 't1', toolName: 'x', input: {} }, { type: 'tool-result', toolCallId: 't1', toolName: 'x', output: {} }],
    })))
    expect(atCall).toEqual(['abcd'])
  })

  const endings = {
    'the normal end': {},
    'Stop (AbortError)': { error: abort() },
    'a thrown stream error': { error: new Error('boom') },
    'an error chunk': { then: [{ type: 'error', error: new Error('boom') }] },
  }
  it.each(Object.entries(endings))('%s: the closed message holds all the text (FR-4.4)', async (name, end) => {
    startStreaming('m1', 'a')
    const contentAtError = []
    $streamingMessage.listen((m) => { if (m?.error) contentAtError.push(m.content) })
    // two last pieces with no pause: the second one is still waiting when the stream ends
    await run(new StreamHandler(stream(PIECES, { ...end, then: [delta('x'), delta('y'), ...(end.then ?? [])] })))
    const message = finalizeStreaming()
    expect(message.content).toBe(`${ALL}xy`)
    if (name.includes('error')) {
      expect(message.error).toMatch(/^Error: /)
      expect(contentAtError[0]).toBe(`${ALL}xy`) // the text is there before the error is
    }
  })

  const call = { type: 'tool-call', toolCallId: 't1', toolName: 'x', input: {} }
  const writes = {
    'a tool result': [{ type: 'tool-result', toolCallId: 't1', toolName: 'x', output: { ok: 1 } }, (m) => m.toolCalls[0].state === 'success'],
    'a tool error': [{ type: 'tool-error', toolCallId: 't1', toolName: 'x', error: 'boom' }, (m) => m.toolCalls[0].state === 'error'],
    'a tool call that failed (error chunk)': [{ type: 'error', toolCallId: 't1', error: 'boom' }, (m) => m.toolCalls[0].state === 'error'],
    'a stream error (error chunk)': [{ type: 'error', error: new Error('boom') }, (m) => Boolean(m.error)],
  }
  it.each(Object.entries(writes))('waiting text is drawn before %s is written', async (name, [chunk, written]) => {
    startStreaming('m1', 'a')
    let content
    $streamingMessage.listen((m) => { if (content === undefined && m?.toolCalls && written(m)) content = m.content })
    async function* parts() {
      yield delta('a')
      yield call
      yield delta('b') // the timer of 'a' still runs: 'b' and 'c' wait
      yield delta('c')
      yield chunk
    }
    await new StreamHandler(parts()).handleStream()
    expect(content).toBe('abc')
  })

  it('text that arrives after an error chunk is kept, as before', async () => {
    startStreaming('m1', 'a')
    await run(new StreamHandler(stream(['a'], { then: [{ type: 'error', error: new Error('boom') }, delta('b')] })))
    expect(finalizeStreaming().content).toBe('ab')
  })

  it('a handoff: the stream is aborted with a handoff pending, and no text is lost (FR-4.4)', async () => {
    startStreaming('m1', 'a')
    const controller = createAbortController()
    async function* parts() {
      yield delta('before ')
      yield delta('the handoff')
      setPendingHandoff({ agentId: 'b' })
      abortCurrentStream()
      expect(controller.signal.aborted).toBe(true)
      throw abort()
    }
    await run(new StreamHandler(parts()))
    expect(finalizeStreaming().content).toBe('before the handoff')
  })

  it('after the end no timer changes this message or the next one (FR-4.5)', async () => {
    startStreaming('m1', 'a')
    await run(new StreamHandler(stream(['a', 'b'])))
    finalizeStreaming()
    startStreaming('m2', 'a')
    const next = $streamingMessage.get()
    await vi.runAllTimersAsync()
    expect($streamingMessage.get()).toBe(next)
  })

  it('a handler whose message was dropped draws nothing into the next one (FR-4.5)', async () => {
    startStreaming('m1', 'a')
    async function* parts() {
      yield delta('old ')
      yield delta('waiting')
      await sleep(100)
      yield delta(' and more')
    }
    const done = new StreamHandler(parts()).handleStream()
    await vi.advanceTimersByTimeAsync(10)
    cancelStreamingWithMessage()
    startStreaming('m2', 'a')
    const next = $streamingMessage.get()
    await vi.advanceTimersByTimeAsync(500)
    await done
    expect($streamingMessage.get()).toBe(next)
  })
})

describe('SRS-34 AC-6: the text of a sub-agent follows the same rule (FR-4.6)', () => {
  const output = () => getToolCallById('p1')?.output
  const begin = () => {
    startStreaming('m1', 'a')
    addToolCall({ toolCallId: 'p1', toolName: 'ask', state: 'started', input: {} })
  }

  it('draws at most once per interval and ends with all the text', async () => {
    begin()
    const { seen } = watch(output)
    await run(new StreamHandler(stream(PIECES), 'p1'))
    expect(seen.length).toBeLessThanOrEqual(1 + (5 * PIECES.length) / 50 + 1)
    expect(output()).toBe(ALL)
    expect($streamingMessage.get().content).toBe('')
  })

  it('no late text overwrites the result the caller sets', async () => {
    begin()
    await run(new StreamHandler(stream(['a', 'b']), 'p1'))
    await run(new StreamHandler(stream([], { then: [{ type: 'tool-result', toolCallId: 'p1', toolName: 'ask', output: 'the result' }] })))
    await vi.runAllTimersAsync()
    expect(output()).toBe('the result')
  })

  it('a failed sub-agent stream ends with the error, not with late text', async () => {
    begin()
    await run(new StreamHandler(stream(['a', 'b'], { error: new Error('boom') }), 'p1'))
    await vi.runAllTimersAsync()
    expect(output()).toEqual({ success: false, error: 'boom' })
  })
})
