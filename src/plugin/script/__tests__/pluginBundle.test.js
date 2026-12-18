// @vitest-environment node
// @covers AC-10 AC-11 AC-14 (the built plugin.js bundle: classic dispatch after hardening, deleted globals, no forbidden tokens)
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
import { prepareScript } from '@/codeMode/prepareScript'
import { MessageSourceName, ClientQueryType } from '@/types/types'

const root = resolve(__dirname, '../../../..')
const FN = 'Func' + 'tion'
const EV = 'ev' + 'al'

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

function boot() {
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

describe('plugin bundle with the script runner', () => {
  it('has no SES-forbidden tokens and stays under the size limit', () => {
    expect(findForbiddenTokens(code)).toEqual([])
    expect(code.length).toBeLessThan(400 * 1024)
  })

  it('hardens the realm at start-up and keeps the classic handlers working', async () => {
    const { fake, ctx, ask, handlerReady } = boot()
    expect(handlerReady()).toBe(true)
    const gone = vm.runInContext(
      `[typeof ${FN}, typeof ${EV}, typeof setTimeout, typeof setInterval, typeof fetch, typeof Compartment, Object.isFrozen(globalThis.__zod_globalConfig), globalThis.__zod_globalConfig.jitless]`,
      ctx,
    )
    expect(gone).toEqual(['undefined', 'undefined', 'undefined', 'undefined', 'undefined', 'undefined', true, true])

    const caps = await ask(ClientQueryType.SCRIPT_CAPS, {})
    expect(caps.payload).toMatchObject({ evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true })

    const draw = await ask(ClientQueryType.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'Classic' } })
    expect(draw.success).toBe(true)
    const page = await ask(ClientQueryType.GET_CURRENT_PAGE, {})
    expect(page.success).toBe(true)
    expect(page.payload.shapes.map((s) => s.name)).toContain('Classic')
    expect(fake.shapes()).toHaveLength(1)
  })

  it('runs scripts through onMessage: penpot, api (zod in-realm), utils.sleep, errors, abort', async () => {
    const { fake, ask } = boot()
    const prepared = prepareScript(`
      const b = penpot.createBoard();
      b.name = 'Bundle';
      await utils.sleep(5);
      const page = await api.getCurrentPage({});
      console.log('shapes', page.shapes.length);
      return { id: b.id, count: page.shapes.length };
    `)
    const res = await ask(ClientQueryType.SCRIPT_RUN, {
      runId: 'b1', source: prepared.source, lineOffset: prepared.lineOffset,
      limits: { layoutWaitMs: 200, saveWaitMs: 200 }, onError: 'keep', surface: 'both',
    })
    expect(res.success).toBe(true)
    expect(res.payload).toMatchObject({ ok: true, engine: 'plugin', result: { count: 1 }, undo: { grouped: true }, saved: true })
    expect(res.payload.logs).toEqual(['[log] shapes 1'])
    expect(fake.history.open).toBe(0)
    expect(fake.flags).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })

    const loop = prepareScript('while (true) {}')
    const bad = await ask(ClientQueryType.SCRIPT_RUN, { runId: 'b2', source: loop.source, lineOffset: 2, limits: { maxIterations: 1000 } })
    expect(bad.success).toBe(false)
    expect(bad.payload.error.name).toBe('LoopBudgetExceeded')

    const val = await ask(ClientQueryType.SCRIPT_RUN, { runId: 'b3', source: prepareScript("await api.getShape({ shapeId: 1 })").source, lineOffset: 2 })
    expect(val.payload.error.name).toBe('ApiValidationError')

    const abort = await ask(ClientQueryType.SCRIPT_ABORT, { runId: 'nope' })
    expect(abort.payload).toEqual({ known: false })
  })
})
