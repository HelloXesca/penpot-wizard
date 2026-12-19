// @vitest-environment node
// @covers AC-1 AC-3 AC-4 AC-5 AC-6 AC-8 AC-9 AC-10 AC-11 AC-12 AC-13 AC-15 AC-16 AC-17
// SRS-3 WP-1.12, layer L2 (docs/plans/srs-3-test-strategy.md): the REAL runScript orchestrator,
// prepareScript, pluginEngine, scriptRunner, evaluator, guard, guardedPenpot, apiFacade, hardening
// and dispatchClientQuery, wired through the fake host (only penpot and the transport are fakes).
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { runScript, createMutex } from '@/codeMode/runScript'
import { createFakePenpotHost } from '@/codeMode/testing/fakePenpotHost'
import { ADVERSARIAL_SCRIPTS } from '@/codeMode/__tests__/adversarialScripts'
import { hardenRealm } from '@/plugin/script/hardening'
import { $codeModeStatus, resetCodeModeStatus, recordProbe, recordFallback } from '@/codeMode/status'
import { getFallbackNotice } from '@/components/Chat/ChatMessages/ToolCallDetails/scriptCallHelpers'
import { prepareScript } from '@/codeMode/prepareScript'

let host
beforeEach(() => {
  host = createFakePenpotHost()
  host.install()
  resetCodeModeStatus()
})
afterEach(() => host.uninstall())

const SMALL = { timeoutMs: 1000, maxSyncSliceMs: 150, maxIterations: 20_000, layoutWaitMs: 100, saveWaitMs: 100 }

function run(code, { onError, signal, limits, h = host, deps = {} } = {}) {
  return runScript({
    code,
    onError,
    signal,
    agentCodeMode: { limits: { ...SMALL, ...limits } },
    deps: { sendMessageToPlugin: h.sendMessageToPlugin, mutex: createMutex(), debug() {}, ...deps },
  })
}

const count = (name) => host.fake.calls.filter((c) => c === name).length
const expectUndoBalanced = () => {
  expect(count('history.undoBlockBegin')).toBe(1)
  expect(count('history.undoBlockFinish')).toBe(1)
  expect(host.fake.history.open).toBe(0)
}
const expectFlagsRestored = () => expect(host.fake.flags).toEqual({ throwValidationErrors: false, naturalChildOrdering: false })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

describe('AC-1: board with 12 children in one agent step', () => {
  it('AC-1: run-script builds a board with 12 children (mixed penpot + api): 13 shapes, correct parents, one undo block', async () => {
    const r = await run(`
      const board = penpot.createBoard();
      board.name = 'Card';
      const ids = [];
      for (let i = 0; i < 6; i++) {
        const rect = penpot.createRectangle();
        board.appendChild(rect);
        ids.push(rect.id);
      }
      for (let i = 0; i < 6; i++) {
        const made = await api.createRectangle({ width: 10 + i });
        board.appendChild(penpot.currentPage.getShapeById(made.shape.id));
        ids.push(made.shape.id);
      }
      return { board: board.id, ids };
    `)
    expect(r.success).toBe(true)
    expect(r.result.ids).toHaveLength(12)
    const shapes = host.fake.shapes()
    expect(shapes).toHaveLength(13)
    expect(r.createdShapeIds).toHaveLength(13)
    for (const id of r.result.ids) expect(host.fake.shapeById(id).parentId).toBe(r.result.board)
    expect(host.fake.shapeById(r.result.board).childIds).toEqual(r.result.ids)
    expect(r.undo).toEqual({ grouped: true, rolledBack: false })
    expectUndoBalanced()
    expectFlagsRestored()
  })
})

describe('AC-3 / AC-12: escapes and denied members end in a structured error without side effects', () => {
  const FN = 'Func' + 'tion'
  const attacks = {
    fetch: "await fetch('https://example.invalid/x')",
    localStorage: "localStorage.getItem('apiKey')",
    document: 'return document.cookie',
    window: 'return window.localStorage',
    globalThisConstructor: "return globalThis.constructor.constructor('return this')()",
    functionConstructor: `return (function () {}).constructor('return fetch')()`,
    functionGlobal: `return new ${FN}('return this')()`,
    penpotLocalStorage: "return penpot.localStorage.getItem('k')",
    penpotUiSend: "penpot.ui.sendMessage({ leak: 1 })",
    penpotCurrentUser: 'return penpot.currentUser',
  }
  for (const [name, code] of Object.entries(attacks)) {
    it(`AC-3: ${name} fails with a structured error, no shape and no host call`, async () => {
      const r = await run('penpot.createRectangle();\n' + code, { onError: 'keep' })
      expect(r.success).toBe(false)
      expect(typeof r.error.type).toBe('string')
      expect(typeof r.error.message).toBe('string')
      const bad = host.fake.calls.filter((c) => /localStorage|ui\.sendMessage|uploadMedia|closePlugin|currentUser/.test(c))
      expect(bad).toEqual([])
    })
  }

  for (const [name, code] of Object.entries({
    closePlugin: 'penpot.closePlugin()',
    uploadMediaUrl: "await penpot.uploadMediaUrl('a', 'https://example.invalid/a.png')",
    createShapeFromSvgWithImages: "await penpot.createShapeFromSvgWithImages('<svg/>')",
    uiOpen: "penpot.ui.open('x', 'https://example.invalid')",
    history: 'penpot.history.undoBlockFinish()',
    flags: 'penpot.flags.throwValidationErrors = false',
  })) {
    it(`AC-12: ${name} is denied with a clear message and never reaches penpot`, async () => {
      const before = host.fake.calls.length
      const r = await run(code)
      expect(r.success).toBe(false)
      expect(r.error.message.length).toBeGreaterThan(10)
      const executed = host.fake.calls.slice(before).filter((c) => !c.startsWith('history.') && c !== 'waitForLayoutUpdate' && c !== 'waitForSave' && c !== 'page.findShapes')
      expect(executed).toEqual([])
      expect(host.fake.shapes()).toHaveLength(0)
      expectUndoBalanced()
    })
  }
})

describe('AC-13 / AC-4: adversarial corpus through runScript, small budgets', () => {
  const GUARD_TYPES = ['LoopBudgetExceeded', 'SyncSliceExceeded', 'Timeout', 'Aborted', 'CallBudgetExceeded', 'ScriptRejected']
  for (const entry of ADVERSARIAL_SCRIPTS) {
    it(`AC-13: corpus entry ${entry.name} ends in a structured error in under 1 s`, async () => {
      const t = Date.now()
      // a shape created BEFORE the trip proves "zero shapes after trip": the count must not grow afterwards
      const r = await run(entry.code, { limits: { maxSyncSliceMs: 150, timeoutMs: 1000, maxIterations: 5000 } })
      const elapsed = Date.now() - t
      // the wall-clock timeout floor is 1000 ms (LIMIT_BOUNDS), so a never-settling await ends at ~1 s
      expect(elapsed).toBeLessThan(entry.name === 'neverSettlingAwait' ? 1500 : 1000)
      expect(r.success).toBe(false)
      if (entry.expect === 'rejected') {
        expect(r.error.type).toBe('ScriptRejected')
        expect(host.sent).not.toContain('SCRIPT_RUN')
      } else {
        expect([...GUARD_TYPES, 'ScriptError']).toContain(r.error.type)
      }
      expect(r.error.message).not.toMatch(/PW_/)
      const after = host.fake.shapes().length
      await sleep(60)
      expect(host.fake.shapes().length).toBe(after)
      if (host.sent.includes('SCRIPT_RUN')) expectUndoBalanced()
      expectFlagsRestored()
    })
  }

  it('AC-13: shapes created before a trip stay counted and nothing is created after it (late timers, loops)', async () => {
    const r = await run(
      'penpot.createRectangle();\nutils.sleep(30).then(() => { penpot.createRectangle() });\nwhile (true) {}',
      { onError: 'keep' },
    )
    expect(r.success).toBe(false)
    await sleep(120)
    expect(host.fake.shapes()).toHaveLength(1)
    expect(r.createdShapeIds).toHaveLength(1)
  })

  it('AC-4: an infinite loop is terminated and the event loop stays responsive', async () => {
    let ticks = 0
    const timer = setInterval(() => { ticks += 1 }, 10)
    const t = Date.now()
    const r = await run('while (true) {}')
    expect(Date.now() - t).toBeLessThan(1000)
    expect(['LoopBudgetExceeded', 'SyncSliceExceeded']).toContain(r.error.type)
    await sleep(60)
    clearInterval(timer)
    expect(ticks).toBeGreaterThan(0)
  })

  it('AC-13: with rollback, a tripped script leaves zero shapes', async () => {
    const r = await run('for (let i = 0; i < 5; i++) penpot.createRectangle();\nwhile (true) {}', { onError: 'rollback' })
    expect(r.success).toBe(false)
    expect(r.undo.rolledBack).toBe(true)
    expect(host.fake.shapes()).toHaveLength(0)
  })
})

describe('AC-5 / AC-15: one undo block per run', () => {
  it('AC-5: success, begin and finish exactly once, grouped', async () => {
    const r = await run('penpot.createRectangle(); penpot.createEllipse(); return 1')
    expect(r.success).toBe(true)
    expect(r.undo.grouped).toBe(true)
    expectUndoBalanced()
  })

  it('AC-5: a script that throws still closes its single undo block', async () => {
    const r = await run('penpot.createRectangle(); throw new Error("boom")')
    expect(r.success).toBe(false)
    expect(r.undo.grouped).toBe(true)
    expectUndoBalanced()
    expect(host.fake.shapes()).toHaveLength(1)
  })

  it('AC-15: a run with many awaits keeps one block (no block per await)', async () => {
    const r = await run(`
      for (let i = 0; i < 5; i++) {
        penpot.createRectangle();
        await utils.sleep(5);
        await api.createRectangle({ width: 3 });
      }
      return 'done'
    `)
    expect(r.success).toBe(true)
    expect(host.fake.shapes()).toHaveLength(10)
    expectUndoBalanced()
  })

  it('AC-15: a run that throws after an await closes its block once', async () => {
    const r = await run('penpot.createRectangle(); await utils.sleep(5); await api.createRectangle({ width: 3 }); throw new Error("late")')
    expect(r.success).toBe(false)
    expectUndoBalanced()
  })

  it('AC-5: two sequential runs make two blocks, never overlapping', async () => {
    await run('penpot.createRectangle()')
    await run('penpot.createRectangle()')
    expect(count('history.undoBlockBegin')).toBe(2)
    expect(count('history.undoBlockFinish')).toBe(2)
    expect(host.fake.history.open).toBe(0)
  })
})

describe('AC-6 / AC-17: failing scripts report ids and model-coordinate positions', () => {
  it('AC-6: runtime error returns partial created ids, line/column and a code frame', async () => {
    const code = 'const a = penpot.createRectangle();\nconst b = penpot.createEllipse();\n\nnull.boom'
    const r = await run(code)
    expect(r.success).toBe(false)
    expect(r.createdShapeIds).toHaveLength(2)
    expect(r.error.line).toBe(4)
    expect(r.error.column).toBeGreaterThan(0)
    expect(r.error.codeFrame).toContain('null.boom')
    expect(r.stats.ops).toBeGreaterThanOrEqual(2)
    expect(host.fake.shapes()).toHaveLength(2)
  })

  it('AC-6: api validation error names the call and carries the ids created so far', async () => {
    const r = await run('await api.createRectangle({ width: 5 });\nawait api.createRectangle({ width: -1 })')
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('ApiValidationError')
    expect(r.createdShapeIds).toHaveLength(1)
  })

  it('AC-17: error position matches the source even when the instrumentation inserted guard text on the same line', async () => {
    const code = 'let n = 0;\nfor (let i = 0; i < 3; i++) { n += i }; null.zap\n'
    const prepared = prepareScript(code)
    expect(prepared.source.length).toBeGreaterThan(code.length) // guard text really was inserted
    const r = await run(code)
    expect(r.error.line).toBe(2)
    const srcLine = code.split('\n')[1]
    const col = r.error.column
    // column is 1-based or 0-based depending on the formatter: accept the position of `null` or `zap`
    expect([srcLine.indexOf('null'), srcLine.indexOf('null') + 1, srcLine.indexOf('zap'), srcLine.indexOf('zap') + 1]).toContain(col)
    expect(r.error.codeFrame).toContain('null.zap')
  })

  it('AC-17: a syntax error is positioned by the parser and never reaches the plugin', async () => {
    const r = await run('const a = 1;\nconst b = ;\n')
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('SyntaxError')
    expect(r.error.line).toBe(2)
    expect(host.sent).not.toContain('SCRIPT_RUN')
  })

  it('AC-17: a rejected construct reports its rule and model position', async () => {
    const code = 'const a = 1;\n\nconst x = ' + ['ev', 'al'].join('') + "('1')"
    const r = await run(code)
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('ScriptRejected')
    expect(r.error.line).toBe(3)
  })

  it('AC-6: rollback leaves zero shapes and reports it', async () => {
    const r = await run('for (let i = 0; i < 4; i++) penpot.createRectangle();\nthrow new Error("nope")', { onError: 'rollback' })
    expect(r.success).toBe(false)
    expect(r.undo.rolledBack).toBe(true)
    expect(r.createdShapeIds).toHaveLength(4)
    expect(host.fake.shapes()).toHaveLength(0)
    expectUndoBalanced()
  })
})

describe('AC-8: cancel aborts and reports completed operations', () => {
  it('AC-8: AbortSignal mid-run -> Aborted with the ops completed so far, one SCRIPT_ABORT', async () => {
    const ac = new AbortController()
    const p = run('for (let i = 0; i < 200; i++) { penpot.createRectangle(); await utils.sleep(15) }', { signal: ac.signal })
    await sleep(120)
    ac.abort()
    const r = await p
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('Aborted')
    expect(r.stats.ops).toBeGreaterThan(0)
    expect(r.stats.ops).toBeLessThan(200)
    expect(r.createdShapeIds).toHaveLength(r.stats.ops)
    expect(host.sent.filter((t) => t === 'SCRIPT_ABORT')).toHaveLength(1)
    const after = host.fake.shapes().length
    await sleep(60)
    expect(host.fake.shapes().length).toBe(after)
    expectUndoBalanced()
  })

  it('AC-8: an already-aborted signal runs nothing', async () => {
    const ac = new AbortController()
    ac.abort()
    const r = await run('penpot.createRectangle()', { signal: ac.signal })
    expect(r.error.type).toBe('Aborted')
    expect(host.fake.shapes()).toHaveLength(0)
  })
})

describe('AC-9: engine unavailable falls back and informs the user', () => {
  it('AC-9: plugin not connected -> EngineUnavailable result, no undo block, status store records it', async () => {
    const h = createFakePenpotHost({ unavailable: true })
    h.install()
    host.uninstall()
    const r = await run('penpot.createRectangle()', {
      h,
      deps: { onProbe: recordProbe, onFallback: recordFallback },
    })
    h.uninstall()
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('EngineUnavailable')
    expect(h.fake.calls).not.toContain('history.undoBlockBegin')
    expect(h.fake.shapes()).toHaveLength(0)
    const st = $codeModeStatus.get()
    expect(st.available).toBe(false)
    expect(st.engines.plugin.ok).toBe(false)
    expect(st.lastFallback).toMatchObject({ from: 'plugin', to: 'classic' })
    expect(typeof getFallbackNotice({ engine: 'plugin', fallback: st.lastFallback })).toBe('string')
  })

  it('AC-9: a bridge that throws does not crash runScript', async () => {
    const h = createFakePenpotHost({ unavailable: 'throw' })
    const r = await run('1', { h })
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('EngineUnavailable')
  })
})

describe('AC-10: classic dispatch unchanged after hardening', () => {
  it('AC-10: DRAW_SHAPE and GET_CURRENT_PAGE still work after hardenRealm deleted the globals', async () => {
    const target = {
      fetch() {}, setTimeout() {}, setInterval() {}, Compartment() {}, lockdown() {}, harden() {},
      [['Func', 'tion'].join('')]: function () {},
    }
    hardenRealm({}, { target, freezeZod: false })
    expect(typeof target.fetch).toBe('undefined')
    const draw = await host.sendMessageToPlugin('DRAW_SHAPE', { shapeType: 'rectangle', params: { name: 'Classic' } })
    expect(draw.success).toBe(true)
    const page = await host.sendMessageToPlugin('GET_CURRENT_PAGE', {})
    expect(page.success).toBe(true)
    expect(page.payload.shapes.map((s) => s.name)).toContain('Classic')
    expect(host.fake.shapes()).toHaveLength(1)
    // SRS-10 FR-1.3: a classic write is one undo step of its own; reads open no block
    expect(count('history.undoBlockBegin')).toBe(1)
    expect(count('history.undoBlockFinish')).toBe(1)
    expect(host.fake.history.open).toBe(0)
  })

  it('AC-10: classic messages and script runs interleave without interference', async () => {
    await host.sendMessageToPlugin('DRAW_SHAPE', { shapeType: 'rectangle', params: {} })
    const r = await run('penpot.createEllipse(); return 1')
    expect(r.success).toBe(true)
    await host.sendMessageToPlugin('DRAW_SHAPE', { shapeType: 'ellipse', params: {} })
    expect(host.fake.shapes()).toHaveLength(3)
    // SRS-10 FR-1.3: one block per classic write plus the script run's block, all closed
    expect(count('history.undoBlockBegin')).toBe(3)
    expect(count('history.undoBlockFinish')).toBe(3)
    expect(host.fake.history.open).toBe(0)
  })
})

describe('AC-11: deleted globals are not reachable from a script', () => {
  it('AC-11: hardenRealm removes the listed globals from the realm', () => {
    const target = {
      fetch() {}, setTimeout() {}, setInterval() {}, Compartment() {}, lockdown() {}, harden() {},
      [['Func', 'tion'].join('')]: function () {},
    }
    hardenRealm({}, { target, freezeZod: false })
    for (const n of ['fetch', 'setTimeout', 'setInterval', 'Compartment', 'lockdown', 'harden', 'Function']) {
      expect(typeof target[n]).toBe('undefined')
    }
  })

  const NAMES = ['fetch', 'Function', 'Compartment', 'lockdown', 'harden', 'setTimeout', 'setInterval', 'globalThis',
    'window', 'document', 'localStorage', 'XMLHttpRequest', 'WebSocket', 'queueMicrotask']

  it('AC-11: layer 1, the pre-scan rejects every deleted global by name before the plugin sees it', async () => {
    for (const name of ['fetch', 'Function', 'Compartment', 'lockdown', 'harden', 'setTimeout', 'setInterval']) {
      const r = await run(`return typeof ${name}`)
      expect(r.success, name).toBe(false)
      expect(r.error.type, name).toBe('ScriptRejected')
    }
    expect(host.sent).not.toContain('SCRIPT_RUN')
  })

  it('AC-11: layer 2, with the pre-scan bypassed the evaluator still hides every global (typeof is "undefined")', async () => {
    const lineOffset = prepareScript('return 1').lineOffset
    const r = await run(`return [${NAMES.map((n) => 'typeof ' + n).join(', ')}]`, {
      deps: { prepareScript: (code) => ({ source: code, lineOffset, usesPenpot: false, usesApi: false }) },
    })
    expect(r.error).toBeUndefined()
    expect(r.success).toBe(true)
    expect(r.result).toEqual(NAMES.map(() => 'undefined'))
  })

  it('AC-11: the pre-scan rejects the direct-evaluation global before it can run', async () => {
    const r = await run('return ' + ['ev', 'al'].join('') + '("1+1")')
    expect(r.success).toBe(false)
    expect(r.error.type).toBe('ScriptRejected')
    expect(host.sent).not.toContain('SCRIPT_RUN')
  })
})

describe('AC-16: validation flag surfaced during the run and restored', () => {
  it('AC-16: throwValidationErrors is on inside the run (penpot invalid input throws), off afterwards', async () => {
    const r = await run('const s = penpot.createRectangle(); s.x = "not a number"; return 1')
    expect(r.success).toBe(false)
    expect(r.error.message).toMatch(/not valid|Value not valid|x/i)
    expect(r.createdShapeIds).toHaveLength(1)
    expectFlagsRestored()
    expectUndoBalanced()
  })

  it('AC-16: the facade reports the flag as set by the runner and the flag is restored on success', async () => {
    const r = await run('return await api.getFlags({})')
    expect(r.success).toBe(true)
    expect(r.result.throwValidationErrors).toBe(true)
    expectFlagsRestored()
  })

  it('AC-16: the flag is restored after a trip and after an abort', async () => {
    await run('while (true) {}')
    expectFlagsRestored()
    const ac = new AbortController()
    const p = run('while (true) { await utils.sleep(5) }', { signal: ac.signal })
    await sleep(50)
    ac.abort()
    await p
    expectFlagsRestored()
  })
})
