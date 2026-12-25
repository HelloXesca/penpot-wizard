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

export function makeKit({ saveDelay = 400, fakeOptions = {}, hooks = {} } = {}) {
  resetSrs23Probe()
  resetTurnState()
  const rev = { n: 80 }
  const fake = createFakePenpot10({ revn: () => rev.n, ...fakeOptions })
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

  const sent = []
  const payloads = []
  const runner = createScriptRunner({ tools: [], caps: { evaluator: 'function' } })
  const send = async (type, payload, options) => {
    sent.push(type)
    payloads.push({ type, payload })
    const override = await hooks.reply?.(type, payload, options)
    if (override !== undefined) return override
    // structuredClone: what postMessage would refuse fails here too
    if (isSrs23Probe(type)) return handleSrs23Probe(type, structuredClone(payload), fake.penpot, () => clock.t)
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

  return { fake, ctx, clock, rev, at, sent, payloads, queries, storage, saveSoon, liveShapes, shapeNamed }
}
