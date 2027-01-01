// The research checks' scripts run for real: fake Penpot 10, real runScript, scriptRunner and dispatch.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createScriptRunner } from '@/plugin/script/scriptRunner'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { ClientQueryType } from '@/types/types'
import { cleanupCode, createContext } from '../suite.js'
import { CHECKS, GROUPS } from '../suiteDefs.js'
import { createCommandChannel } from '../commandChannel.js'
import { planS3, batchSizes, withCleanup, s3Check, largeCheck } from '../researchChecks.js'

// only the real ctx of suite.js goes through this; the other tests inject their transport
const plugin = vi.hoisted(() => ({ send: null }))
vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: (...a) => plugin.send(...a) }))

let fake
let saved
let sent
let ctx
let onRun // test hook: may rewrite or fail a script before it runs

beforeEach(() => {
  fake = createFakePenpot10()
  saved = globalThis.penpot
  globalThis.penpot = fake.penpot
  sent = []
  onRun = null
  const runner = createScriptRunner({ tools: [], caps: { evaluator: 'function' } })
  const send = async (type, payload) => {
    sent.push(type)
    if (type === 'SCRIPT_CAPS') return { success: true, payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true } }
    if (type === 'SCRIPT_RUN') return runner.handleScriptRun(onRun ? onRun(payload) : payload)
    if (type === 'SCRIPT_ABORT') return runner.handleScriptAbort(payload)
    return dispatchClientQuery(type, payload)
  }
  plugin.send = send
  const run = (code, { surface, limits } = {}) => runScript({
    code,
    agentCodeMode: { engine: 'plugin', surface, limits: { timeoutMs: 20000, layoutWaitMs: 100, saveWaitMs: 100, ...limits } },
    deps: { sendMessageToPlugin: send, mutex: createMutex(), debug() {} },
  })
  ctx = {
    send, run, ClientQueryType,
    now: () => Date.now(),
    sleep: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 300))),
    last: { freezeMs: 0 },
    async cleanup(prefix) {
      const r = await run(cleanupCode(prefix))
      const left = await run(`return penpot.currentPage.findShapes().filter((s) => s.name.startsWith(${JSON.stringify(prefix)})).length`)
      return { left: left.success ? left.result : null, error: r.error?.message }
    },
  }
})
afterEach(() => { globalThis.penpot = saved })

const [page1, page2] = [() => fake.pages()[0], () => fake.pages()[1]]
const liveComponents = () => fake.components().filter((c) => !c.deleted)
const shapesOn = (page) => {
  const back = fake.activePageId()
  fake.setActivePage(page.id)
  const names = fake.penpot.currentPage.findShapes().map((s) => s.name)
  fake.setActivePage(back)
  return names
}
const expectClean = () => {
  expect(shapesOn(page1())).toEqual([])
  expect(shapesOn(page2())).toEqual([])
  expect(liveComponents()).toEqual([])
  expect(fake.activePageId()).toBe(page1().id)
}
const keepComponents = () => {
  const send = ctx.send
  ctx.send = async (type, payload) => (type === 'DELETE_COMPONENT' ? { success: false, message: 'refused' } : send(type, payload))
}
const rewrite = (match, fn) => { onRun = (p) => (p.source.includes(match) ? { ...p, source: fn(p.source) } : p) }

describe('research helpers', () => {
  const pages = [{ id: 'a', name: 'Page 1' }, { id: 'b', name: ' page 2 ' }]
  it('plans origin and target, or says what to do by hand', () => {
    expect(planS3({ pages, currentPageId: 'a' })).toMatchObject({ origin: { id: 'a' }, target: { id: 'b' } })
    expect(planS3({ pages: [pages[0]], currentPageId: 'a' }).detail).toContain("create a page named 'Page 2'")
    expect(planS3({ pages, currentPageId: 'b' }).detail).toContain('open another page')
    expect(planS3({ pages, currentPageId: null }).manual).toBe(true)
  })
  it('splits into batches and rejects a bad n', () => {
    expect(batchSizes(250, 100)).toEqual([100, 100, 50])
    for (const n of [0, -1, 1.5, '3']) expect(() => batchSizes(n, 100)).toThrow('positive integer')
  })
  it('never keeps PASS after a failed cleanup, and keeps the original failure first', () => {
    expect(withCleanup({ ok: true, detail: 'x' }, [])).toEqual({ ok: true, detail: 'x | cleanup ok' })
    expect(withCleanup({ ok: true, detail: 'x' }, ['y'])).toEqual({ warn: true, detail: 'x | CLEANUP FAILED: y' })
    expect(withCleanup({ ok: false, detail: 'x' }, ['y'])).toEqual({ ok: false, detail: 'x | CLEANUP FAILED: y' })
  })
})

describe('S3-cross-page', () => {
  it('is manual without a Page 2 and creates nothing', async () => {
    fake.penpot.currentFile.pages[1].remove()
    const out = await s3Check(ctx)
    expect(out.manual).toBe(true)
    expect(fake.components()).toEqual([])
    expect(sent).not.toContain('SCRIPT_RUN')
  })
  it('is manual when Page 2 is the open page', async () => {
    fake.setActivePage(page2().id)
    expect((await s3Check(ctx)).manual).toBe(true)
    expect(fake.components()).toEqual([])
  })
  it('places a variant component across pages and cleans up', async () => {
    const out = await s3Check(ctx)
    expect(out.detail).toContain('variant=ok')
    expect(out.detail).toContain('200,200')
    expect(out.detail).toContain('cleanup ok')
    expect(out.ok).toBe(true)
    expect(fake.variantSets()).toHaveLength(1)
    expectClean()
  })
  it('removes the variant container even when it does not carry the prefix', async () => {
    rewrite('createVariantFromComponents', (s) => s.replace('out.container =', "v.name = 'renamed'; out.shapes.length = 0; out.container ="))
    const out = await s3Check(ctx)
    expect(out.detail).toContain('cleanup ok')
    expectClean()
  })
  it('warns that the variant half is unanswered when variants return nothing', async () => {
    fake.penpot.createVariantFromComponents = () => null
    const out = await s3Check(ctx)
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('VARIANT HALF UNANSWERED: createVariantFromComponents returned nothing')
    expectClean()
  })
  it('fails when no instance comes back', async () => {
    rewrite('c.instance()', (s) => s.replace('c.instance()', 'null'))
    const out = await s3Check(ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('instance() returned nothing')
    expectClean()
  })
  it('keeps the message of a mid-run error and still cleans up', async () => {
    rewrite('c.instance()', (s) => s.replace('const c =', "throw new Error('boom'); const c ="))
    const out = await s3Check(ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('boom')
    expectClean()
  })
  it('shows a cleanup failure next to the original error', async () => {
    onRun = (p) => {
      if (p.source.includes('c.instance()')) return { ...p, source: p.source.replace('const c =', "throw new Error('boom'); const c =") }
      return p
    }
    keepComponents()
    const out = await s3Check(ctx)
    expect(out.ok).toBe(false)
    expect(out.detail).toMatch(/boom.*CLEANUP FAILED: .*2 components left/)
    expect(fake.activePageId()).toBe(page1().id)
  })
})

describe('PERF-large-components', () => {
  const small = { n: 12, batch: 5 }
  it('creates, counts, reports and removes everything, and stops pinging', async () => {
    const out = await largeCheck(ctx, small)
    expect(out.detail).toContain('12 of 12 components GENERATED (one empty board each), synthetic, NOT a real design file')
    expect(out.detail).toContain('read of 12 components')
    expect(out.detail).toContain('removed 12 components, left 0 components and 0 shapes')
    expect(out.detail).toContain('cleanup ok')
    expect(out.ok).toBe(true)
    expectClean()
    const pings = () => sent.filter((t) => t === 'SCRIPT_CAPS').length
    const before = pings()
    await ctx.sleep(600)
    expect(pings()).toBe(before)
  })
  it('reports the partial count of a failed batch and cleans up', async () => {
    rewrite('let created = 0', (s) => (s.includes('let i = 5;') ? "throw new Error('no more')" : s))
    const out = await largeCheck(ctx, small)
    expect(out.ok).toBe(false)
    expect(out.detail).toMatch(/^STOPPED: batch 2 of 3 failed: .*no more/)
    expect(out.detail).toContain('5 of 12 components')
    expectClean()
  })
  it('does not pass when components stay behind, and does not loop for ever', async () => {
    keepComponents()
    const spy = vi.fn(ctx.run)
    ctx.run = spy
    const out = await largeCheck(ctx, small)
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('CLEANUP FAILED: 12 components left')
    expect(spy.mock.calls.length).toBeLessThan(20)
  })
})

describe('PERF-large-components, things going wrong', () => {
  const small = { n: 12, batch: 5 }
  /** Fails removal scripts whose call number matches (call 1 is the leftover sweep). */
  const failRemovals = (match) => {
    let calls = 0
    rewrite('mine().slice', (s) => (match(++calls) ? "throw new Error('removal down')" : s))
  }
  it('retries a failed removal batch', async () => {
    failRemovals((c) => c === 2)
    const out = await largeCheck(ctx, small)
    expect(out.detail).toContain('removed 12 components, left 0 components')
    expect(out.ok).toBe(true)
    expectClean()
  })
  it('finishes over several batches when one returns early on time', async () => {
    let calls = 0
    rewrite('mine().slice', (s) => { calls += 1; return s })
    let skew = 0
    const send = ctx.send
    ctx.now = () => Date.now() + skew
    ctx.send = (type, payload) => {
      if (type === 'DELETE_COMPONENT') skew += 30000 // two to a time slice
      return send(type, payload)
    }
    const out = await largeCheck(ctx, small)
    expect(calls).toBeGreaterThan(3) // the sweep plus several partial batches
    expect(out.detail).toContain('removed 12 components, left 0 components')
    expect(out.ok).toBe(true)
    expectClean()
  })
  it('gives up on removal after three failures and says so', async () => {
    let calls = 0
    rewrite('mine().slice', (s) => (++calls > 1 ? "throw new Error('removal down')" : s))
    const out = await largeCheck(ctx, small)
    expect(calls).toBe(4)
    expect(out.warn).toBe(true)
    expect(out.detail).toMatch(/CLEANUP FAILED: unknown number of components left \(.*removal down/)
  })
  it('fails when the library count differs from N', async () => {
    rewrite('let others = 0', (s) => s.replace('return { count,', 'return { count: count - 1,'))
    const out = await largeCheck(ctx, small)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('library holds 11 of 12')
    expectClean()
  })
  it('fails with partial numbers when the time budget is used up', async () => {
    rewrite('let created = 0', (s) => `await utils.sleep(150);\n${s}`)
    const out = await largeCheck(ctx, { ...small, budgetMs: 100 })
    expect(out.ok).toBe(false)
    expect(out.detail).toMatch(/^STOPPED: creation time budget.*5 of 12 components/)
    expectClean()
  })
  it.each([['slow', true], ['failed', false]])('warns on %s pings', async (kind, success) => {
    let skew = 0
    const send = ctx.send
    ctx.now = () => Date.now() + skew
    ctx.send = async (type, payload) => {
      if (type !== 'SCRIPT_CAPS') return send(type, payload)
      if (success) skew += 2000
      return { success }
    }
    const out = await largeCheck(ctx, small)
    expect(out.warn).toBe(true)
    expect(out.detail).toContain('cleanup ok')
  })
  it('does not claim clean when the open page changed during the run', async () => {
    rewrite('let i = 5;', (s) => { fake.setActivePage(page2().id); return s })
    const out = await largeCheck(ctx, small)
    expect(out.ok).toBe(false)
    expect(out.detail).toContain('the open page changed during the run')
    expect(out.detail).toMatch(/CLEANUP FAILED: .*boards are on another page/)
    expect(out.detail).toContain('tab visibility at start visible')
    expect(fake.activePageId()).toBe(page1().id)
  })
})

describe('ctx.cleanup of suite.js', () => {
  it.each([[100, 100, 0], [101, 0, 101]])('with %i stuck shapes sends %i DELETE_SHAPE messages', async (n, messages, left) => {
    for (let i = 0; i < n; i++) fake.penpot.createRectangle().name = 'E2E-stuck'
    rewrite('s.remove(); n++', (s) => s.replace('s.remove(); n++', '0'))
    const real = createContext()
    try {
      expect(await real.cleanup('E2E-')).toMatchObject({ viaMessages: messages, left })
      expect(sent.filter((t) => t === 'DELETE_SHAPE')).toHaveLength(messages)
    } finally { real.dispose() }
  }, 30000)
})

describe('research wiring', () => {
  it('registers the research rows in the research group', () => {
    expect(CHECKS.filter((c) => c.group === 'research').map((c) => c.id)).toEqual(['S3-cross-page', 'PERF-large-components-2000'])
  })
  it('registers the S-1 library read in its own group', () => {
    expect(CHECKS.filter((c) => c.group === 'research-s1').map((c) => c.id)).toEqual(['S1-library-read'])
    expect(GROUPS).toContain('research-s1')
  })
  it('runs only on run-research, never on run-all', async () => {
    const seen = {}
    for (const action of ['run-all', 'run-research']) {
      const ch = createCommandChannel({
        handlers: { runGroups: async (label, groups) => { seen[action] = groups; return [] }, summarize: () => ({}), formatText: () => '' },
        fetchFn: async (url) => (url.endsWith('command') ? { status: 200, text: async () => JSON.stringify({ id: action, action }) } : {}),
      })
      await ch.poll()
    }
    expect(GROUPS).toContain('research')
    expect(seen['run-all']).not.toContain('research')
    expect(seen['run-research']).toEqual(['research'])
  })
  it('cleanupCode leaves other shapes alone', async () => {
    for (const name of ['E2E-x', 'keep me']) fake.penpot.createRectangle().name = name
    expect((await ctx.run(cleanupCode('E2E-'))).result).toBe(1)
    expect(shapesOn(page1())).toEqual(['keep me'])
  })
})
