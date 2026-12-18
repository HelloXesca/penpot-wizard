// @vitest-environment node
// FR-4.7 hardening (WP-1.6). The prelude MUST be imported before zod.
import '../realmPrelude'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { z } from 'zod'
import { hardenRealm, getHardeningReport, HARDENED_GLOBALS } from '../hardening'
import { dispatchClientQuery } from '../../dispatch'
import { ClientQueryType } from '@/types/types'
import { createFakePenpot } from '@/codeMode/testing/fakePenpotApi'
import { createScriptRunner } from '../scriptRunner'
import { prepareScript } from '@/codeMode/prepareScript'

const FN = 'Func' + 'tion'
const EV = 'ev' + 'al'

describe('hardenRealm on a fake realm global', () => {
  it('deletes every FR-4.7 global, verifies XHR/WebSocket, freezes __zod_* globals', () => {
    const target = {
      fetch() {}, [FN]: function () {}, [EV]() {}, Compartment() {}, lockdown() {}, harden() {},
      setTimeout() {}, setInterval() {}, clearTimeout() {}, XMLHttpRequest() {},
      __zod_globalConfig: { jitless: true }, penpot: { keep: true },
    }
    Object.defineProperty(target, 'WebSocket', { value() {}, writable: true, configurable: false, enumerable: true })
    const refs = { setTimeout() {} }
    expect(hardenRealm(refs, { target })).toBe(refs)
    for (const name of HARDENED_GLOBALS) expect(target[name], name).toBeUndefined()
    expect(target.XMLHttpRequest).toBeUndefined()
    expect(target.WebSocket).toBeUndefined() // not configurable: overwritten with undefined
    expect(target.clearTimeout).toBeTypeOf('function') // not in the FR-4.7 list
    expect(target.penpot).toEqual({ keep: true })
    expect(Object.isFrozen(target.__zod_globalConfig)).toBe(true)
    expect(() => { 'use strict'; target.__zod_globalConfig = {} }).toThrow()
    const report = getHardeningReport()
    expect(report.removed.sort()).toEqual([...HARDENED_GLOBALS].sort())
    expect(report).toMatchObject({ failed: [], xhrUndefined: true, webSocketUndefined: true, frozen: ['__zod_globalConfig'] })
  })

  it('reports globals it cannot remove', () => {
    const target = {}
    Object.defineProperty(target, 'fetch', { value() {}, writable: false, configurable: false })
    hardenRealm({}, { target })
    expect(getHardeningReport().failed).toEqual(['fetch'])
  })
})

describe('the plugin keeps working after the real globals are deleted', () => {
  let saved
  let savedPenpot
  let fake

  beforeEach(() => {
    savedPenpot = globalThis.penpot
    fake = createFakePenpot()
    globalThis.penpot = fake.penpot
    saved = {}
    for (const name of [...HARDENED_GLOBALS, 'XMLHttpRequest', 'WebSocket']) saved[name] = Object.getOwnPropertyDescriptor(globalThis, name)
  })
  afterEach(() => {
    for (const [name, desc] of Object.entries(saved)) {
      if (desc) Object.defineProperty(globalThis, name, desc)
      else delete globalThis[name]
    }
    globalThis.penpot = savedPenpot
  })

  it('zod is jitless (prelude) and dispatches classic message types; scripts run with private refs', async () => {
    expect(globalThis.__zod_globalConfig.jitless).toBe(true)
    const schema = z.object({ a: z.number(), b: z.object({ c: z.string() }) })
    const refs = {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      now: Date.now.bind(Date),
      [FN]: globalThis[FN],
    }
    const runner = createScriptRunner({ refs })
    const prepared = prepareScript('await null; const r = penpot.createRectangle(); return r.id')

    hardenRealm(refs, { target: globalThis, freezeZod: false })
    let results
    try {
      // no expect() inside this window: the assertion library itself uses the deleted globals
      results = {
        gone: [typeof globalThis[FN], typeof globalThis[EV], typeof globalThis.setTimeout, typeof globalThis.fetch],
        parse: schema.safeParse({ a: 1, b: { c: 'x' } }).success,
        badParse: schema.safeParse({ a: 'x' }).success,
        draw: await dispatchClientQuery(ClientQueryType.DRAW_SHAPE, { shapeType: 'rectangle', params: { name: 'Classic' } }),
        page: await dispatchClientQuery(ClientQueryType.GET_CURRENT_PAGE, undefined),
        selection: await dispatchClientQuery(ClientQueryType.GET_SELECTED_SHAPES, undefined),
        unknown: await dispatchClientQuery('NOPE', {}),
        run: await runner.handleScriptRun({ runId: 'h', source: prepared.source, lineOffset: prepared.lineOffset, limits: { layoutWaitMs: 100, saveWaitMs: 100 } }),
      }
    } finally {
      for (const [name, desc] of Object.entries(saved)) if (desc) Object.defineProperty(globalThis, name, desc)
    }
    expect(results.gone).toEqual(['undefined', 'undefined', 'undefined', 'undefined'])
    expect(results.parse).toBe(true)
    expect(results.badParse).toBe(false)
    expect(results.draw.success).toBe(true)
    expect(results.page.success).toBe(true)
    expect(results.page.payload.shapes.map((s) => s.name)).toContain('Classic')
    expect(results.selection.success).toBe(true)
    expect(results.unknown.success).toBe(false)
    expect(results.run.payload.ok).toBe(true)
    expect(fake.shapes()).toHaveLength(2)
  })
})
