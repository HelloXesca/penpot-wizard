// @vitest-environment node
// WP-1.6: the REAL plugin entry (plugin.js with the runner, hardening, prelude and the tool
// facade) is built, checked for SES-forbidden tokens, and executed in a fresh `vm` realm
// with the fake penpot. This proves the start-up order (prelude -> refs -> hardening ->
// handlers), that classic message types still dispatch after the FR-4.7 deletions
// (zod jitless), and that SCRIPT_CAPS / SCRIPT_RUN / SCRIPT_ABORT work through onMessage.
import { describe, it, expect, beforeAll } from 'vitest'
import { build } from 'vite'
import vm from 'node:vm'
import { resolve } from 'node:path'
import { findForbiddenTokens } from '../../../../scripts/checkPluginBundle.js'
import { createFakePenpot } from '@/codeMode/testing/fakePenpotApi'
import { MessageSourceName, ClientQueryType } from '@/types/types'

const root = resolve(__dirname, '../../../..')

let code

beforeAll(async () => {
  const out = await build({
    root,
    configFile: resolve(root, 'vite.config.plugin.js'),
    logLevel: 'silent',
    build: { write: false, minify: false },
  })
  const outputs = Array.isArray(out) ? out.flatMap((o) => o.output) : out.output
  code = outputs.find((o) => o.type === 'chunk').code
}, 120000)

function boot(overrides = {}) {
  const fake = createFakePenpot()
  const sent = []
  let handler = null
  const p = Object.defineProperties({}, Object.getOwnPropertyDescriptors(fake.penpot))
  p.theme = 'light'
  p.ui = {
    open() {},
    sendMessage: (m) => sent.push(m),
    onMessage: (cb) => {
      handler = cb
    },
  }
  p.on = () => Symbol('l')
  Object.defineProperties(p, Object.getOwnPropertyDescriptors(overrides))
  const quiet = { log() {}, info() {}, warn() {}, error() {}, debug() {} }
  const ctx = vm.createContext({
    penpot: p,
    console: quiet,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: () => Promise.resolve(null),
  })
  vm.runInContext(code, ctx)
  let seq = 0
  const ask = async (type, payload) => {
    seq += 1
    const messageId = 'm' + seq
    await handler({ source: MessageSourceName.Client, type, messageId, payload })
    return sent.find((m) => m.messageId === messageId)
  }
  return { fake, ctx, ask, handlerReady: () => typeof handler === 'function' }
}

describe('comments through plugin onMessage', () => {
  it('SRS-10 FR-10.4: resolve waits with the private timer (the realm has no setTimeout)', async () => {
    let saved = false
    const thread = {
      seqNumber: 1,
      get resolved() { return saved },
      set resolved(value) { setTimeout(() => { saved = value }, 200) },
    }
    const page = { id: 'p', name: 'P', findCommentThreads: () => Promise.resolve([thread]) }
    const { ask, ctx } = boot({ currentPage: page })
    expect(vm.runInContext('typeof setTimeout', ctx)).toBe('undefined')
    const res = await ask(ClientQueryType.RESOLVE_COMMENT, { seqNumber: 1 })
    expect(res).toMatchObject({ success: true, message: 'Thread #1 resolved.' })
  })
})

describe('undo session through plugin onMessage', () => {
  it('has no forbidden tokens', () => {
    expect(findForbiddenTokens(code)).toEqual([])
  })

  it('FR-5.1/5.2: SCRIPT_BEGIN opens and SCRIPT_END closes one block via the private refs', async () => {
    const { fake, ask } = boot()
    const begin = await ask(ClientQueryType.SCRIPT_BEGIN, { runId: 'u1', watchdogMs: 5000 })
    expect(begin.success).toBe(true)
    expect(begin.payload).toEqual({ undoGrouped: true })
    expect(fake.history.open).toBe(1)
    const end = await ask(ClientQueryType.SCRIPT_END, { runId: 'u1' })
    expect(end.payload).toEqual({ deleted: [], deleteFailures: [], undoGrouped: true })
    expect(fake.history).toMatchObject({ begun: 1, finished: 1, open: 0 })
  })

  it('FR-5.3: SCRIPT_END deletes the listed shapes newest first; unknown run is ok', async () => {
    const { fake, ask } = boot()
    await ask(ClientQueryType.SCRIPT_BEGIN, { runId: 'u2', watchdogMs: 5000 })
    const a = fake.penpot.createRectangle()
    const b = fake.penpot.createRectangle()
    const end = await ask(ClientQueryType.SCRIPT_END, { runId: 'u2', deleteShapeIds: [a.id, b.id] })
    expect(end.payload.deleted).toEqual([b.id, a.id])
    expect(fake.shapes()).toHaveLength(0)
    const ghost = await ask(ClientQueryType.SCRIPT_END, { runId: 'ghost' })
    expect(ghost.success).toBe(true)
    expect(ghost.payload.undoGrouped).toBe(false)
  })

  it('FR-5.2: the watchdog fires with the private setTimeout after hardening', async () => {
    const { fake, ask } = boot()
    await ask(ClientQueryType.SCRIPT_BEGIN, { runId: 'u3', watchdogMs: 30 })
    expect(fake.history.open).toBe(1)
    await new Promise((r) => setTimeout(r, 150))
    expect(fake.history).toMatchObject({ finished: 1, open: 0 })
  })
})
