// SRS-25 FR-4: the audit, over the plugin's own handlers on a fake Penpot.
import './beautyMemoryStorage' // FIRST
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { ClientQueryType as T, PluginMessageType as M } from '@/types/types'
import { CONTENT_SAVE } from '@/utils/beautyEvents'
import { WORDS } from '@/projectSearch/status'
import { REASONS } from '@/assets/healthTexts'
import {
  $dsAudit, runAudit, stopAudit, checkAgain, currentOrRun, checkRevision, noteDesignSignal,
  __setDsAuditTransport, __setDsAuditIndex, resetDsAuditStoreForTests,
} from '../dsAuditStore'
import { $beautyFile, ignoreFindings, restoreIgnored } from '../beautyLintStore'
import { $guardrailsV2 } from '../settingsStore'
import { withTypeOn, emptyGuardrailsV2 } from '@/utils/guardrailSettings'

let fake
let calls
/** Runs around every message: may change the reply or send a signal. */
let around

function build() {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const [p1] = fake.pages()
  const lib = fake.penpot.library.local
  const board = fake.shapeOn(p1.id, 'board', { name: 'COMPONENTS' })
  for (const name of ['One', 'Two', 'Three', 'Four', 'Five']) {
    const main = fake.childOf(board, 'board', { name: `Card / ${name}` })
    lib.createComponent([fake.penpot.currentFile.pages[0].getShapeById(main)])
  }
  for (let i = 0; i < 2; i++) Object.assign(lib.createColor(), { name: 'Primary', color: '#2563eb' })
}

const transport = async (type, payload) => {
  calls.push({ type, payload })
  const send = async () => structuredClone(await dispatchClientQuery(type, payload))
  return around ? around(type, payload, send) : send()
}

beforeEach(() => {
  resetDsAuditStoreForTests()
  build()
  calls = []
  around = null
  __setDsAuditTransport(transport)
  $beautyFile.set({ fileId: 'f', ignored: {}, dismissed: {}, saveFailed: false })
})
afterEach(() => {
  delete globalThis.penpot
  $guardrailsV2.set(emptyGuardrailsV2())
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const area = (id) => $dsAudit.get().report.areas.find((a) => a.id === id)
const isPlaces = (payload) => payload?.part === 'places'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function finish(promise) {
  let done = false
  promise.then(() => { done = true })
  while (!done) await vi.advanceTimersByTimeAsync(50)
  return promise
}

describe('SRS-25 FR-4 the audit', () => {
  it('AC-9: two audits of an unchanged file are equal but for the time, also when every read is slow', async () => {
    vi.useFakeTimers()
    const at = async (ms) => {
      around = async (type, payload, send) => { await sleep(ms); return send() }
      return (await finish(runAudit())).report
    }
    const fast = await at(0)
    const slow = await at(200)
    expect(slow).toEqual(fast)
    expect(fast.headline).toBe('complete')
    expect(fast.findings.map((f) => f.rule)).toContain('H-4')
  })

  it('a second call while one runs returns the same one', async () => {
    const first = runAudit()
    expect(runAudit()).toBe(first)
    await first
    expect(calls.filter((c) => c.payload.part === 'home')).toHaveLength(1)
  })

  it('AC-8: Stop keeps a partial report', async () => {
    around = async (type, payload, send) => {
      if (type === T.GET_TOKENS_SETS) stopAudit()
      return send()
    }
    await runAudit()
    const { status, report } = $dsAudit.get()
    expect(status).toBe('done')
    expect(report.headline).toBe('partial')
    expect(area('place')).toMatchObject({ state: 'partial', why: REASONS.components(0, 5) })
    expect(report.areas.filter((a) => a.state === 'healthy').map((a) => a.id)).not.toContain('integrity')
    expect(calls.some((c) => isPlaces(c.payload) || c.type === T.VALIDATE_FILE)).toBe(false)
    // a stopped report is not good enough for the tool
    around = null
    await currentOrRun()
    expect($dsAudit.get().report.headline).toBe('complete')
  })

  it('AC-8: at 20,000 layers the places stop and Place is partial', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload)) Object.assign(reply.payload, { layers: 20000, next: 3 })
      return reply
    }
    await runAudit()
    expect(calls.filter((c) => isPlaces(c.payload))).toHaveLength(1)
    expect(area('place')).toMatchObject({ state: 'partial', why: REASONS.layers })
    expect($dsAudit.get().report.headline).toBe('partial')
  })

  it('AC-8: a change half way makes Place partial and the cheap areas are read again', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload)) noteDesignSignal({ type: CONTENT_SAVE })
      return reply
    }
    await runAudit()
    expect(area('place')).toMatchObject({ state: 'partial', why: REASONS.changed })
    expect(area('integrity').state).toBe('partial')
    expect(area('names').state).not.toBe('partial')
    expect(calls.filter((c) => c.type === T.GET_TOKENS_SETS)).toHaveLength(2)
    expect(calls.filter((c) => isPlaces(c.payload))).toHaveLength(1)
  })

  it('AC-8: a second change makes every area partial', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.GET_TOKENS_SETS) noteDesignSignal({ type: M.PROJECT_WRITE, payload: {} })
      return reply
    }
    await runAudit()
    expect($dsAudit.get().report.areas.map((a) => a.state)).toEqual(Array(6).fill('partial'))
  })

  it('AC-8: an edit after the report marks it "May be out of date", and Check again clears it', async () => {
    await runAudit()
    noteDesignSignal({ type: M.PROJECT_WRITE, payload: { comments: true } })
    expect($dsAudit.get().old).toBe(false)
    noteDesignSignal({ type: CONTENT_SAVE })
    expect($dsAudit.get()).toMatchObject({ old: true, status: 'done' })
    await checkAgain()
    expect($dsAudit.get().old).toBe(false)
    noteDesignSignal({ type: M.FILE_CHANGE, payload: { event: 'filechange' } })
    expect($dsAudit.get()).toMatchObject({ status: 'none', report: null })
  })

  it('AC-8: a change of the revision number alone marks it too', async () => {
    let revn = 7
    around = async (type, payload, send) => {
      const reply = await send()
      if (payload.only === 'revn') reply.payload.file.revn = revn
      return reply
    }
    await runAudit()
    await checkRevision()
    expect($dsAudit.get().old).toBe(false)
    revn = 8
    await checkRevision()
    expect($dsAudit.get().old).toBe(true)
  })

  it('AC-10: an ignored finding stays ignored in the next audit', async () => {
    await runAudit()
    const found = $dsAudit.get().report.findings.find((f) => f.rule === 'H-4')
    const before = calls.length
    ignoreFindings([found], 'not-a-problem')
    expect($dsAudit.get().report.findings.map((f) => f.key)).not.toContain(found.key)
    expect($dsAudit.get().report.ignored.map((f) => f.key)).toContain(found.key)
    expect(calls).toHaveLength(before)
    await checkAgain()
    expect($dsAudit.get().report.ignored.map((f) => f.key)).toEqual([found.key])
    restoreIgnored(found.key)
    expect($dsAudit.get().report.findings.map((f) => f.key)).toContain(found.key)
  })

  it('NFR-1: no message asks for more than 12 ms of work, and progress appears after 1 s', async () => {
    vi.useFakeTimers()
    let places = 0
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload) && ++places < 3) reply.payload.next = places
      if (isPlaces(payload)) await sleep(600)
      return reply
    }
    const run = runAudit()
    await vi.advanceTimersByTimeAsync(900)
    expect($dsAudit.get().progress).toBeNull()
    await vi.advanceTimersByTimeAsync(200)
    expect($dsAudit.get()).toMatchObject({ status: 'running', progress: { total: 5 } })
    await finish(run)
    expect($dsAudit.get().progress).toBeNull()
    const asked = calls.filter((c) => isPlaces(c.payload))
    expect(asked).toHaveLength(3)
    for (const c of asked) expect(c.payload.workMs).toBeLessThanOrEqual(12)
  })

  it('AC-16 (NFR-3): only the plugin transport is called', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    await runAudit()
    expect(fetched).not.toHaveBeenCalled()
    expect([...new Set(calls.map((c) => c.type))].sort()).toEqual(
      [T.GET_TOKENS_SETS, T.READ_DS, T.READ_PROJECT_ASSETS, T.VALIDATE_FILE].sort(),
    )
  })

  it('FR-4.8: a failed read gives "failed"', async () => {
    around = async (type, payload, send) => (type === T.VALIDATE_FILE ? { success: false, message: 'no' } : send())
    await runAudit()
    expect($dsAudit.get()).toMatchObject({ status: 'failed', report: null, progress: null })
  })

  it('FR-6.1: with Lint off an audit still runs', async () => {
    $guardrailsV2.set(withTypeOn(emptyGuardrailsV2(), 'lint', false))
    await runAudit()
    expect($dsAudit.get().report.findings.map((f) => f.rule)).toContain('H-4')
  })

  it('FR-6.6: names come from the SRS-23 index, and a dirty one makes Names and Duplicates partial', async () => {
    const reply = await dispatchClientQuery(T.READ_PROJECT_ASSETS, { fromPanel: true })
    const names = Object.fromEntries(['components', 'colors', 'typographies'].map((p) => [p, reply.payload.parts[p].items]))
    __setDsAuditIndex(async () => ({ names, why: 'stale', notConnected: ['Acme DS'] }))
    await runAudit()
    expect(area('names')).toMatchObject({ state: 'partial', why: WORDS.stale })
    expect(area('duplicates')).toMatchObject({ state: 'partial', why: WORDS.stale })
    expect(area('tokens').state).not.toBe('partial')
    expect($dsAudit.get().report.libraries.notConnected).toEqual(['Acme DS'])
    expect(calls.filter((c) => c.type === T.READ_PROJECT_ASSETS && !c.payload.only)).toEqual([])
  })
})
