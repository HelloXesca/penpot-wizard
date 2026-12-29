// Test helper for the SRS-23 checks: the fake Penpot, the real probe and dispatch, the real script
// runner, and a fake clock that only ctx.sleep advances. A change to the fake file emits
// contentsave `saveDelay` ms later (null: never).
import { vi } from 'vitest'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createScriptRunner } from '@/plugin/script/scriptRunner'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { resetTurnState } from '@/plugin/api10/turnState'
import { handleSrs23Probe, resetSrs23Probe, isSrs23Probe } from '@/plugin/e2eSrs23Probe.js'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { ClientQueryType } from '@/types/types'

const ZERO_ID = '00000000-0000-0000-0000-000000000000'

/**
 * Comments as real Penpot has them (SRS-23 7.2): findCommentThreads gives every thread of the file
 * from any page and removeCommentThread goes by the thread alone. thread.board.id depends on the
 * page the threads were asked on: the board's id when it is on that page, "" when it is not (another
 * page, or a deleted board), all zeros on the bare canvas.
 * Counts the calls. The raw threads stay in fake.threads(pageId).
 */
export function fileWideComments(fake) {
  const pp = fake.penpot
  const file = pp.currentFile
  const rawPages = Object.getOwnPropertyDescriptor(file, 'pages').get
  const rawCurrent = Object.getOwnPropertyDescriptor(pp, 'currentPage').get
  const rawCreate = pp.createPage.bind(pp)
  const c = {
    threadCalls: 0, commentCalls: 0, inFlight: 0, maxInFlight: 0, removed: [],
    failThreads: null, // Error: findCommentThreads rejects
    nullThreads: false, // findCommentThreads resolves null
    duplicate: false, // every thread is listed twice
    reversed: false, // threads come newest first
    failComments: null, // (seq) => Error | undefined
    nullComments: null, // (seq) => boolean
    failRemove: null, // (seq) => Error | undefined
    hangRemove: null, // (seq) => boolean: the removal never settles (the real one has no reject)
    delayRemove: null, // (seq) => Promise | undefined: the removal waits for it
    ticks: null, // (seq) => microtasks before findComments settles (default 1)
    reset() { Object.assign(c, { threadCalls: 0, commentCalls: 0, inFlight: 0, maxInFlight: 0, removed: [] }) },
  }
  const wrapThread = (tv, asked) => {
    const raw = tv.__raw
    const find = tv.findComments.bind(tv)
    tv.findComments = async () => {
      c.commentCalls += 1
      c.inFlight += 1
      c.maxInFlight = Math.max(c.maxInFlight, c.inFlight)
      try {
        for (let i = c.ticks?.(raw.seqNumber) ?? 1; i > 0; i -= 1) await null
        const error = c.failComments?.(raw.seqNumber)
        if (error) throw error
        return c.nullComments?.(raw.seqNumber) ? null : await find()
      } finally {
        c.inFlight -= 1
      }
    }
    const boardId = () => {
      if (!raw.boardId) return ZERO_ID
      return asked.getShapeById(raw.boardId) ? raw.boardId : ''
    }
    Object.defineProperty(tv, 'board', { get: () => ({ id: boardId() }), configurable: true })
    return tv
  }
  const wrapPage = (pv) => {
    if (!pv) return pv
    pv.findCommentThreads = async (criteria = {}) => {
      c.threadCalls += 1
      if (c.failThreads) throw c.failThreads
      if (c.nullThreads) return null
      let all = []
      // listed twice: two views of each thread, not one view twice (it would be wrapped twice)
      for (const p of c.duplicate ? [...rawPages(), ...rawPages()] : rawPages()) all.push(...await p.findCommentThreads(criteria))
      if (c.reversed) all.reverse()
      return all.map((t) => wrapThread(t, pv))
    }
    pv.removeCommentThread = async (tv) => {
      const error = c.failRemove?.(tv.__raw.seqNumber)
      if (error) throw error
      if (c.hangRemove?.(tv.__raw.seqNumber)) await new Promise(() => {})
      await c.delayRemove?.(tv.__raw.seqNumber)
      c.removed.push(tv.__raw.seqNumber)
      for (const p of fake.pages()) {
        const raw = fake.threads(p.id)
        const i = raw.indexOf(tv.__raw)
        if (i >= 0) raw.splice(i, 1) // in place: signature() and threads() read the raw pages
      }
    }
    return pv
  }
  Object.defineProperty(file, 'pages', { get: () => rawPages().map(wrapPage), configurable: true })
  Object.defineProperty(pp, 'currentPage', { get: () => wrapPage(rawCurrent()), configurable: true })
  pp.createPage = () => wrapPage(rawCreate())
  return c
}

export function makeKit({ saveDelay = 400, fakeOptions = {}, hooks = {} } = {}) {
  resetSrs23Probe()
  resetTurnState()
  const rev = { n: 80 }
  const fake = createFakePenpot10({ revn: () => rev.n, ...fakeOptions })
  const comments = fileWideComments(fake)
  globalThis.penpot = fake.penpot

  const clock = { t: 0 }
  let timers = []
  const at = (ms, fn) => timers.push({ ms, fn })
  const sleep = async (ms) => {
    const end = clock.t + ms
    for (;;) {
      const next = timers.filter((x) => x.ms <= end).sort((a, b) => a.ms - b.ms)[0]
      if (!next) break
      timers = timers.filter((x) => x !== next)
      clock.t = Math.max(clock.t, next.ms)
      next.fn()
    }
    clock.t = end
  }

  const signature = () => {
    const back = fake.activePageId()
    const pages = fake.pages().map((p) => {
      fake.setActivePage(p.id)
      const shapes = fake.penpot.currentPage.findShapes().map((s) => [s.id, s.name, s.x, s.y])
      return [p.id, p.name, shapes, fake.threads(p.id).length]
    })
    fake.setActivePage(back)
    return JSON.stringify([pages, fake.colorsRaw, fake.tokenSetsRaw, fake.components().map((c) => [c.id, c.name, c.annotation, c.deleted])])
  }
  const saveSoon = (delay = saveDelay) => {
    if (delay !== null) at(clock.t + delay, () => fake.emit('contentsave'))
  }
  const tracked = async (f) => {
    const before = signature()
    const out = await f()
    if (signature() !== before) saveSoon()
    return out
  }

  // as plugin.js passes its private timers
  const pluginTimers = { setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (id) => clearTimeout(id) }
  const sent = []
  const payloads = []
  const runner = createScriptRunner({ tools: [], caps: { evaluator: 'function' } })
  const send = async (type, payload, options) => {
    sent.push(type)
    payloads.push({ type, payload })
    const override = await hooks.reply?.(type, payload, options)
    if (override !== undefined) return override
    // structuredClone: what postMessage would refuse fails here too
    if (isSrs23Probe(type)) return handleSrs23Probe(type, structuredClone(payload), fake.penpot, () => clock.t, pluginTimers)
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } }
    if (type === 'SCRIPT_RUN') return tracked(() => runner.handleScriptRun(payload))
    if (type === 'SCRIPT_ABORT') return runner.handleScriptAbort(payload)
    return tracked(() => dispatchClientQuery(type, payload))
  }
  const mutex = createMutex()
  const run = (code, { surface, limits } = {}) => runScript({
    code,
    agentCodeMode: { engine: 'plugin', surface, limits: { timeoutMs: 20000, layoutWaitMs: 100, saveWaitMs: 100, ...limits } },
    deps: { sendMessageToPlugin: send, mutex, debug() {} },
  })

  const data = new Map()
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
  }

  const ctx = {
    send,
    run,
    sleep,
    now: () => clock.t,
    wall: () => clock.t,
    say: vi.fn(),
    stopRequested: () => false,
    store: {},
    storage,
    ClientQueryType,
    last: { freezeMs: 0 },
  }

  const liveShapes = () => {
    const back = fake.activePageId()
    const names = fake.pages().flatMap((p) => {
      fake.setActivePage(p.id)
      return fake.penpot.currentPage.findShapes().map((s) => s.name)
    })
    fake.setActivePage(back)
    return names
  }
  const shapeNamed = (name) => {
    const back = fake.activePageId()
    let found = null
    for (const p of fake.pages()) {
      fake.setActivePage(p.id)
      found ??= fake.penpot.currentPage.findShapes().find((s) => s.name === name)?.id ?? null
    }
    fake.setActivePage(back)
    return found
  }
  const queries = () => sent.filter((t) => !isSrs23Probe(t) && !String(t).startsWith('SCRIPT_'))

  return { fake, comments, ctx, clock, rev, at, sent, payloads, queries, storage, saveSoon, liveShapes, shapeNamed }
}
