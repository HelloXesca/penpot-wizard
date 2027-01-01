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
  $dsAudit, runAudit, stopAudit, checkAgain, checkRest, currentOrRun, checkRevision, noteDesignSignal,
  healthAfterTurn, checkLibrary, __setDsAuditTransport, __setDsAuditIndex, resetDsAuditStoreForTests,
} from '../dsAuditStore'
import { $healthTurn } from '../healthTurnStore'
import { takeDsBaseline } from '@/plugin/dsReads'
import { $dsHome } from '../dsHomeStore'
import { $beautyFile, ignoreFindings, restoreIgnored } from '../beautyLintStore'
import { $guardrailsV2 } from '../settingsStore'
import { withLevelSwitch, withTypeOn, emptyGuardrailsV2 } from '@/utils/guardrailSettings'
import { healthRuleIds } from '@/utils/guardrailRouting'

let fake
let calls
/** Runs around every message: may change the reply or send a signal. */
let around

function build(units = ['One', 'Two', 'Three', 'Four', 'Five']) {
  fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const [p1] = fake.pages()
  const lib = fake.penpot.library.local
  const board = fake.shapeOn(p1.id, 'board', { name: 'COMPONENTS' })
  for (const name of units) {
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

  it('AC-8 (NFR-1): the pages read in more than one step are all in the report', async () => {
    const reads = []
    around = async (type, payload, send) => {
      if (payload?.part !== 'home') return send()
      // no work time: one page in each step
      const res = structuredClone(await dispatchClientQuery(type, { ...payload, workMs: 0 }))
      reads.push(res.payload.pages.length)
      return res
    }
    const [, p2] = fake.pages()
    const view = fake.penpot.currentFile.pages[1]
    const main = fake.shapeOn(p2.id, 'board', { name: 'Card / Far' })
    fake.penpot.library.local.createComponent([view.getShapeById(main)])
    const { report } = await runAudit()
    expect(reads).toEqual([1, 1])
    expect(report.findings.find((f) => f.rule === 'H-1').subject.mainPageName).toBe('Page 2')
  })

  it('AC-8 (NFR-1): pages that change in every read give no report', async () => {
    let total = 10
    around = async (type, payload, send) => {
      if (payload?.part !== 'home') return send()
      const res = await send()
      return { ...res, payload: { ...res.payload, total: total++, next: payload.from ? null : 1 } }
    }
    expect(await runAudit()).toMatchObject({ status: 'failed', report: null })
  })

  it('AC-8: Stop while the pages are read ends after the step in flight, with a partial report', async () => {
    let reads = 0
    around = async (type, payload, send) => {
      if (payload?.part !== 'home') return send()
      const res = await send()
      if (reads++ === 1) stopAudit()
      return { ...res, payload: { ...res.payload, total: 60, next: reads < 60 ? reads : null } }
    }
    const { status, report } = await runAudit()
    expect(reads).toBe(2)
    expect(status).toBe('done')
    expect(report.headline).toBe('partial')
  })

  it('a second call while one runs returns the same one', async () => {
    const first = runAudit()
    expect(runAudit()).toBe(first)
    await first
    expect(calls.filter((c) => c.payload.part === 'home' && !c.payload.from)).toHaveLength(1)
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
    expect($dsAudit.get().report.areas.map((a) => a.state)).toEqual(Array(9).fill('partial'))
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
    around = async (type, payload, send) => (type === T.GET_TOKENS_SETS ? { success: false, message: 'no' } : send())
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

describe('SRS-25 FR-4.3 the read of uses and Check the rest', () => {
  const isUses = (payload) => payload?.part === 'uses'
  const parts = () => calls.map((c) => c.payload.part).filter(Boolean)
  /** A check whose read of uses was stopped after its first step. */
  const stopped = async (inner = (type, payload, send) => send()) => {
    around = async (type, payload, send) => {
      const reply = await inner(type, payload, send)
      if (isUses(payload)) {
        reply.payload.done = false
        stopAudit()
      }
      return reply
    }
    await runAudit()
    around = null
    calls = []
  }

  it('Stop during the uses keeps Place and gives Use partial', async () => {
    await stopped()
    expect(area('use')).toMatchObject({ state: 'partial', why: REASONS.stopped })
    expect(area('place').state).not.toBe('partial')
    expect($dsAudit.get().rest).toBe(true)
  })

  it('Check the rest reads the uses and not what was read in full', async () => {
    await stopped()
    await checkRest()
    expect(parts()).toContain('uses')
    expect(parts()).not.toContain('places')
    expect(parts()).not.toContain('home')
    expect(calls.filter((c) => c.type === T.GET_TOKENS_SETS || (c.type === T.READ_PROJECT_ASSETS && !c.payload.only))).toEqual([])
    expect($dsAudit.get()).toMatchObject({ rest: false, old: false })
    expect($dsAudit.get().report.headline).toBe('complete')
  })

  it('FR-4.4: after an edit, before or during Check the rest, it reads everything', async () => {
    await stopped()
    noteDesignSignal({ type: CONTENT_SAVE })
    await checkRest()
    expect(parts()).toEqual(expect.arrayContaining(['home', 'places', 'uses']))
    await stopped()
    let once = true
    around = async (type, payload, send) => {
      const reply = await send()
      if (isUses(payload) && once) {
        once = false
        noteDesignSignal({ type: CONTENT_SAVE })
      }
      return reply
    }
    await checkRest()
    expect(parts()).toEqual(expect.arrayContaining(['home', 'places']))
    expect($dsAudit.get().report.headline).toBe('complete')
  })

  it('FR-4.4: a change that sent no signal shows in the revision number, and Check the rest then reads everything', async () => {
    let revn = 7
    const numbered = async (type, payload, send) => {
      const reply = await send()
      if (payload.only === 'revn') reply.payload.file.revn = revn
      return reply
    }
    await stopped(numbered)
    revn = 8
    around = numbered
    await checkRest()
    expect(parts()).toEqual(expect.arrayContaining(['home', 'places', 'uses']))
  })

  it('FR-4.3: a stop after the last step of Use is no stop: nothing is left to check', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (isUses(payload) && reply.payload.done) stopAudit()
      return reply
    }
    await runAudit()
    expect($dsAudit.get()).toMatchObject({ rest: false })
    expect($dsAudit.get().report.headline).toBe('complete')
    around = null
    calls = []
    await currentOrRun()
    expect(calls.map((c) => c.payload.only)).toEqual(['revn'])
  })

  it('a read of uses that fails makes Use partial; the limit of layers offers no Check the rest', async () => {
    around = async (type, payload, send) => (isUses(payload) ? { success: false, message: 'no' } : send())
    await runAudit()
    expect(area('use')).toMatchObject({ state: 'partial', why: REASONS.failed })
    expect($dsAudit.get().rest).toBe(true)
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload)) Object.assign(reply.payload, { layers: 20000, next: 3 })
      return reply
    }
    await runAudit()
    expect($dsAudit.get().rest).toBe(false)
  })

  it('AC-15 (FR-6.5): H-7 never runs after a turn', () => {
    const v2 = withLevelSwitch(emptyGuardrailsV2(), 'H-7', 'hint', 'show', true)
    expect(healthRuleIds(v2)).not.toContain('H-7')
  })
})

describe('SRS-25 FR-6.5, FR-6.7 after a turn', () => {
  const turn = async (write) => {
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 1, rootTurnId: 'r1', health: true })
    takeDsBaseline(10000)
    write?.(fake.penpot.library.local)
    calls = []
    return healthAfterTurn({ turnId: 1 })
  }
  const another = (lib) => Object.assign(lib.createColor(), { name: 'Accent', color: '#ff0000' })
  const duplicate = (lib) => { another(lib); another(lib) }
  const nameOf = (f) => `${f.rule} ${f.subject.name}`

  it('AC-15 (FR-6.5): after a turn that created a duplicate colour, its H-4 Warning is new', async () => {
    const result = await turn(duplicate)
    expect(result.fresh.filter((f) => f.level === 'warning').map(nameOf)).toEqual(['H-4 Accent'])
    expect(result.send.map(nameOf)).toEqual(['H-4 Accent'])
    expect($healthTurn.get()).toMatchObject({ turnId: 1, findings: result.fresh })
  })

  it('AC-15 (FR-6.5): the check after a turn does not read the uses, and its report does not claim Use', async () => {
    await turn(duplicate)
    expect(calls.filter((c) => c.payload.part === 'uses')).toEqual([])
    expect(area('use')).toMatchObject({ state: 'partial', why: REASONS.later })
    expect($dsAudit.get()).toMatchObject({ rest: true, old: false })
    // the tool of the agent reads the rest, and nothing twice
    calls = []
    await currentOrRun()
    expect(calls.map((c) => c.payload.part).filter(Boolean)).toContain('uses')
    expect(calls.filter((c) => isPlaces(c.payload) || c.type === T.GET_TOKENS_SETS)).toEqual([])
    expect(area('use').state).not.toBe('partial')
  })

  it('FR-4.3: a whole check asked for while the check after a turn runs waits, then reads the uses', async () => {
    let asked
    around = async (type, payload, send) => {
      if (isPlaces(payload)) asked ??= currentOrRun()
      return send()
    }
    const result = await turn(duplicate)
    expect(result.send.map(nameOf)).toEqual(['H-4 Accent'])
    await asked
    expect(calls.map((c) => c.payload.part)).toContain('uses')
    expect(area('use').state).not.toBe('partial')
  })

  it('a check after a turn that the user stopped is not followed by another for who waited', async () => {
    let asked
    around = async (type, payload, send) => {
      if (isPlaces(payload)) {
        asked ??= runAudit()
        stopAudit()
      }
      return send()
    }
    await turn(duplicate)
    await asked
    expect(calls.filter((c) => c.payload.part === 'places')).toHaveLength(1)
    expect(calls.filter((c) => c.payload.part === 'uses')).toEqual([])
  })

  it('a change of file while a whole check waits starts no check of the new file', async () => {
    let asked
    let after = 0
    around = async (type, payload, send) => {
      if (asked) after += 1
      if (isPlaces(payload) && !asked) {
        asked = runAudit()
        noteDesignSignal({ type: M.FILE_CHANGE, payload: { event: 'filechange' } })
      }
      return send()
    }
    await turn(duplicate)
    await asked
    expect($dsAudit.get().status).toBe('none')
    // only the release of the list that was left
    expect(after).toBeLessThanOrEqual(1)
  })

  it('AC-15 (FR-6.5): a new H-5 Hint is not sent to the agent', async () => {
    // the switch "Show me" brings the rule into the check after a turn; Send to agent stays off
    $guardrailsV2.set(withLevelSwitch(emptyGuardrailsV2(), 'H-5', 'hint', 'show', true))
    const result = await turn((lib) => {
      for (const name of ['Button / A', 'Button / B']) {
        const main = fake.penpot.createBoard()
        main.name = name
        lib.createComponent([main])
      }
    })
    expect(result.fresh.map((f) => f.rule)).toContain('H-5')
    expect(result.send.map((f) => f.rule)).not.toContain('H-5')
  })

  it('AC-15 (FR-6.7): a problem that was there before the turn is not new', async () => {
    const result = await turn(another)
    expect($dsAudit.get().report.findings.map(nameOf)).toContain('H-4 Primary')
    expect(result.fresh.map(nameOf)).not.toContain('H-4 Primary')
  })

  it('AC-15: with a baseline that ran out of time nothing is new, nothing is sent and the report is marked "May be out of date"', async () => {
    await runAudit()
    around = async (type, payload, send) => {
      const reply = await send()
      if (payload.part === 'baseline') reply.payload.complete = false
      return reply
    }
    const result = await turn(duplicate)
    expect(result).toEqual({ fresh: [], send: [] })
    expect($dsAudit.get().old).toBe(true)
    expect(calls).toHaveLength(1)
  })

  it('AC-15: a turn without an asset write asks for one message and runs nothing', async () => {
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 2, rootTurnId: 'r2', health: true })
    calls = []
    expect(await healthAfterTurn({ turnId: 2 })).toBeNull()
    expect(calls.map((c) => c.payload.part)).toEqual(['baseline'])
  })

  it('AC-15: with Lint off nothing runs', async () => {
    $guardrailsV2.set(withTypeOn(emptyGuardrailsV2(), 'lint', false))
    expect(await turn(duplicate)).toBeNull()
    expect(calls).toEqual([])
  })

  it('AC-15: an ignored or dismissed finding is not new', async () => {
    const first = await turn(duplicate)
    const [found] = first.send
    for (const where of ['ignored', 'dismissed']) {
      $beautyFile.set({ fileId: 'f', ignored: {}, dismissed: {}, saveFailed: false, [where]: { [found.key]: { rule: 'H-4' } } })
      expect((await healthAfterTurn({ turnId: 1 })).fresh.map((f) => f.key)).not.toContain(found.key)
    }
  })

  it('AC-15 (D-5.2-10): a later audit drops what it no longer finds, and another file drops all', async () => {
    const result = await turn(duplicate)
    const lib = fake.penpot.library.local
    lib.colors.find((c) => c.name === 'Accent').name = 'Accent 2'
    await runAudit()
    expect($healthTurn.get().findings.map((f) => f.key)).not.toContain(result.send[0].key)
    noteDesignSignal({ type: M.FILE_CHANGE, payload: { event: 'filechange' } })
    expect($healthTurn.get().findings).toEqual([])
  })
})

describe('SRS-25 repair: what a run may claim', () => {
  const strays = () => $dsAudit.get().report.findings.filter((f) => f.rule === 'H-1')
  /** One component more, in a screen; the run is stopped after its first component. */
  const stopAfterOne = () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload)) {
        Object.assign(reply.payload, { next: 1 })
        stopAudit()
      }
      return reply
    }
  }

  it('AC-8 (FR-4.3): a check stopped among the places invents no stray and names no home', async () => {
    stopAfterOne()
    await runAudit()
    expect(area('place').state).toBe('partial')
    expect(strays()).toEqual([])
    expect($dsAudit.get().report.home).toBe('Home: not known, not every component was read')
    expect(calls.some((c) => c.payload.part === 'release' && c.payload.by === 'audit')).toBe(true)
  })

  it('AC-9 (FR-4.5): every places message carries the layer limit', async () => {
    await runAudit()
    for (const c of calls.filter((x) => isPlaces(x.payload))) expect(c.payload.limit).toBe(20000)
  })

  it('AC-10 (FR-1.3): the choice the file did not keep is the home of the report', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (payload.part === 'home') {
        const [page] = reply.payload.pages
        $dsHome.set({ ...$dsHome.get(), fileId: reply.payload.file.id, session: JSON.stringify({ v: 1, home: { pageId: page.id, boardId: null } }) })
      }
      return reply
    }
    const before = $dsHome.get()
    await runAudit()
    expect($dsAudit.get().report.home).toBe('Home: page Page 1 (your choice)')
    $dsHome.set(before)
  })

  it('AC-8: a failed validate or extras makes its areas partial and keeps the report', async () => {
    around = async (type, payload, send) => (type === T.VALIDATE_FILE || payload.part === 'extras' ? { success: false, message: 'no' } : send())
    await runAudit()
    expect($dsAudit.get().status).toBe('done')
    for (const id of ['names', 'duplicates', 'integrity']) expect(area(id)).toMatchObject({ state: 'partial', why: REASONS.failed })
    expect(area('tokens').state).not.toBe('partial')
  })

  it('AC-8: cut errors alone make File integrity partial', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.VALIDATE_FILE) reply.payload.truncated = true
      return reply
    }
    await runAudit()
    expect(area('integrity')).toMatchObject({ state: 'partial', why: REASONS.part })
  })

  it('AC-8: cut names and cut errors are not a full read', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.READ_PROJECT_ASSETS && !payload.only) reply.payload.truncated = ['colors']
      if (type === T.VALIDATE_FILE) reply.payload.truncated = true
      return reply
    }
    await runAudit()
    for (const id of ['names', 'duplicates', 'integrity']) expect(area(id)).toMatchObject({ state: 'partial', why: REASONS.part })
  })

  it('AC-8: another file opened during a run leaves no report of the first', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload)) noteDesignSignal({ type: M.FILE_CHANGE, payload: { event: 'filechange' } })
      return reply
    }
    await runAudit()
    expect($dsAudit.get()).toMatchObject({ status: 'none', report: null })
  })

  it('AC-8: a change before the places were read leaves them good', async () => {
    let once = true
    around = async (type, payload, send) => {
      const reply = await send()
      if (once && type === T.GET_TOKENS_SETS) { once = false; noteDesignSignal({ type: CONTENT_SAVE }) }
      return reply
    }
    await runAudit()
    expect($dsAudit.get().report.headline).toBe('complete')
  })

  it('AC-8: a revision that changes during a run is noticed without a signal', async () => {
    let revn = 7
    around = async (type, payload, send) => {
      const reply = await send()
      if (payload.only === 'revn') reply.payload.file.revn = revn
      if (isPlaces(payload)) revn = 8
      return reply
    }
    await runAudit()
    expect(area('place')).toMatchObject({ state: 'partial', why: REASONS.changed })
  })

  it('AC-10 (FR-4.9): an old report is not given to the tool', async () => {
    await runAudit()
    calls = []
    await currentOrRun()
    expect(calls.map((c) => c.payload.only)).toEqual(['revn'])
    noteDesignSignal({ type: CONTENT_SAVE })
    await currentOrRun()
    expect($dsAudit.get().old).toBe(false)
    expect(calls.some((c) => isPlaces(c.payload))).toBe(true)
  })
})

describe('SRS-25 repair: new since the turn began', () => {
  const begin = async (write, extra) => {
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 1, rootTurnId: 'r1', health: true })
    takeDsBaseline(10000)
    write?.(fake.penpot.library.local)
    calls = []
    return healthAfterTurn({ turnId: 1, ...extra })
  }
  const another = (lib) => Object.assign(lib.createColor(), { name: 'Accent', color: '#ff0000' })
  const duplicate = (lib) => { another(lib); another(lib) }
  const nameOf = (f) => `${f.rule} ${f.subject.name}`
  const tokenSet = (name, value) => {
    const { tokens } = fake.penpot.library.local
    const s = tokens.sets[0] ?? tokens.addSet({ name: 'core', active: true })
    s.addToken({ type: 'color', name, value })
  }
  const component = (name) => {
    const page = fake.penpot.currentFile.pages[0]
    const main = fake.childOf(fake.shapeOn(fake.pages()[0].id, 'board', { name: 'COMPONENTS' }), 'board', { name })
    fake.penpot.library.local.createComponent([page.getShapeById(main)])
  }

  it('AC-15 (FR-6.7): old problems are not new when the turn makes the fifth component', async () => {
    build(['One', 'Two', 'Three', 'Four'])
    const result = await begin((lib) => { component('Card / Five'); duplicate(lib) })
    expect(result.fresh.map(nameOf)).toContain('H-4 Accent')
    expect(result.fresh.map(nameOf)).not.toContain('H-4 Primary')
  })

  it('AC-15 (FR-6.7): the baseline is judged with the home of the new check', async () => {
    const page = fake.penpot.currentFile.pages[0]
    const main = fake.childOf(fake.shapeOn(fake.pages()[0].id, 'board', { name: 'Screen' }), 'board', { name: 'Card / Stray' })
    fake.shapeOn(fake.pages()[0].id, 'rect', { name: 'bg' })
    fake.childOf(page.getShapeById(main).parent.id, 'rect', { name: 'bg' })
    fake.penpot.library.local.createComponent([page.getShapeById(main)])
    around = async (type, payload, send) => {
      const reply = await send()
      if (payload.part === 'baseline') reply.payload.home.stored = JSON.stringify({ v: 1, home: { pageId: page.id, boardId: page.getShapeById(main).parent.id } })
      return reply
    }
    await begin()
    expect($dsAudit.get().report.findings.map(nameOf)).toContain('H-1 Stray')
    expect($healthTurn.get().findings.map(nameOf)).not.toContain('H-1 Stray')
  })

  it('AC-15: a value that cannot be worked out does not silence the new token findings', async () => {
    tokenSet('color.mix', 'color-mix(in srgb, red, blue)')
    const result = await begin(() => tokenSet('color.broken', '{gone}'))
    expect(area('tokens').state).toBe('partial')
    expect(result.fresh.map(nameOf)).toContain('H-6 color.broken')
  })

  it('AC-15: an old index makes no finding new', async () => {
    __setDsAuditIndex(async () => {
      const reply = await dispatchClientQuery(T.READ_PROJECT_ASSETS, { fromPanel: true })
      const names = Object.fromEntries(['components', 'colors', 'typographies'].map((p) => [p, reply.payload.parts[p].items]))
      return { names, why: 'stale' }
    })
    expect((await begin(duplicate)).fresh).toEqual([])
  })

  /** A save from Penpot while the places are read, and one more while the cheap reads are made again. */
  const changingOnce = () => {
    let places = 0
    let tokens = 0
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload) && ++places === 1) noteDesignSignal({ type: CONTENT_SAVE })
      if (type === T.GET_TOKENS_SETS && ++tokens === 2) noteDesignSignal({ type: CONTENT_SAVE })
      return reply
    }
  }

  it('AC-15: a save that falls into the check makes it check once more', async () => {
    changingOnce()
    const result = await begin(duplicate)
    expect(result.fresh.map(nameOf)).toContain('H-4 Accent')
    // all but the uses, which the check after a turn does not read
    expect($dsAudit.get().report.missing.map((m) => m.area)).toEqual(['Use'])
    expect(calls.filter((c) => c.payload.part === 'home')).toHaveLength(3)
  })

  it('AC-15: no second check when a new turn has begun', async () => {
    changingOnce()
    const result = await begin(duplicate, { superseded: () => true })
    expect(result.fresh).toEqual([])
    expect(calls.filter((c) => c.payload.part === 'home')).toHaveLength(2)
  })

  it('AC-15: a check that already runs is not taken for the one after the turn', async () => {
    let release
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.GET_TOKENS_SETS && !release) await new Promise((r) => { release = r })
      return reply
    }
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 1, rootTurnId: 'r1', health: true })
    takeDsBaseline(10000)
    runAudit()
    await sleep(20)
    duplicate(fake.penpot.library.local)
    const after = healthAfterTurn({ turnId: 1 })
    await sleep(20)
    release()
    expect((await after).fresh.map(nameOf)).toContain('H-4 Accent')
  })

  it('AC-15: another file opened during the check says nothing', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload)) noteDesignSignal({ type: M.FILE_CHANGE, payload: { event: 'filechange' } })
      return reply
    }
    expect(await begin(duplicate)).toBeNull()
    expect($healthTurn.get().findings).toEqual([])
  })

  it('AC-15: it says when the turn has a check to wait for', async () => {
    const onWait = vi.fn()
    await begin(duplicate, { onWait })
    expect(onWait).toHaveBeenCalledTimes(1)
    onWait.mockClear()
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 2, rootTurnId: 'r2', health: true })
    await healthAfterTurn({ turnId: 2, onWait })
    expect(onWait).not.toHaveBeenCalled()
  })
})

describe('SRS-25 repair: progress and the home', () => {
  it('AC-16: progress changes at most every 3 s', async () => {
    vi.useFakeTimers()
    let places = 0
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload) && ++places < 20) reply.payload.next = places
      if (isPlaces(payload)) await sleep(470)
      return reply
    }
    const seen = []
    const stop = $dsAudit.listen(({ progress }) => { if (progress && progress !== seen.at(-1)?.progress) seen.push({ progress, at: Date.now() }) })
    await finish(runAudit())
    stop()
    expect(seen.length).toBeGreaterThan(1)
    for (let i = 1; i < seen.length; i++) expect(seen[i].at - seen[i - 1].at).toBeGreaterThanOrEqual(3000)
  })

  it('AC-10 (FR-1.3): a home that changes, also for the session only, makes the report old', async () => {
    const before = $dsHome.get()
    let file
    around = async (type, payload, send) => {
      const reply = await send()
      if (payload.part === 'home') file = reply.payload.file.id
      return reply
    }
    await runAudit()
    const read = { ...before, status: 'ready', fileId: file, stored: '', session: null }
    $dsHome.set(read)
    expect($dsAudit.get().old).toBe(false)
    $dsHome.set({ ...read, session: JSON.stringify({ v: 1, home: 'default' }) })
    expect($dsAudit.get().old).toBe(true)
    $dsHome.set(before)
  })
})

describe('SRS-25 last repair', () => {
  const turn = async (write, extra) => {
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 1, rootTurnId: 'r1', health: true })
    takeDsBaseline(10000)
    write?.(fake.penpot.library.local)
    calls = []
    return healthAfterTurn({ turnId: 1, ...extra })
  }
  const tokenSet = () => fake.penpot.library.local.tokens.sets[0] ?? fake.penpot.library.local.tokens.addSet({ name: 'core', active: true })
  const listed = () => $healthTurn.get().findings.map((f) => `${f.rule} ${f.subject.name}`)
  const fileChange = () => noteDesignSignal({ type: M.FILE_CHANGE, payload: { event: 'filechange' } })

  it('AC-15 (D-5.2-10): a token problem solved by hand leaves the list, though another value cannot be worked out', async () => {
    tokenSet().addToken({ type: 'color', name: 'color.named', value: 'red' })
    await turn(() => tokenSet().addToken({ type: 'color', name: 'color.broken', value: '{c.gone}' }))
    expect(listed()).toContain('H-6 color.broken')
    tokenSet().tokens.find((t) => t.name === 'color.broken').value = '#000000'
    await runAudit()
    expect(area('tokens').state).toBe('partial')
    expect(listed()).not.toContain('H-6 color.broken')
  })

  it('AC-8: a finding stays listed while its area was not read in full', async () => {
    await turn((lib) => { for (let i = 0; i < 2; i++) Object.assign(lib.createColor(), { name: 'Accent', color: '#ff0000' }) })
    for (const c of fake.penpot.library.local.colors) if (c.name === 'Accent') c.name = `Accent ${c.id}`
    around = async (type, payload, send) => (payload.part === 'extras' ? { success: false, message: 'no' } : send())
    await runAudit()
    expect(listed()).toContain('H-4 Accent')
  })

  it('AC-15: Stop in the check after a turn starts no second one, also with a save', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (isPlaces(payload)) { noteDesignSignal({ type: CONTENT_SAVE }); stopAudit() }
      return reply
    }
    await turn()
    expect(calls.filter((c) => c.payload.part === 'home')).toHaveLength(1)
  })

  it('AC-8: after another file is opened the running check asks for nothing more', async () => {
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.GET_TOKENS_SETS) fileChange()
      return reply
    }
    await runAudit()
    expect(calls.some((c) => c.payload.part === 'extras' || isPlaces(c.payload) || c.type === T.VALIDATE_FILE)).toBe(false)
  })

  it('AC-15: another file opened while the turn\'s check waits for one that runs says nothing', async () => {
    let release
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.GET_TOKENS_SETS && !release) await new Promise((r) => { release = r })
      return reply
    }
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 1, rootTurnId: 'r1', health: true })
    takeDsBaseline(10000)
    runAudit()
    await sleep(20)
    const after = healthAfterTurn({ turnId: 1 })
    await sleep(20)
    fileChange()
    release()
    expect(await after).toBeNull()
    expect($healthTurn.get()).toEqual({ turnId: null, findings: [] })
  })
})

describe('SRS-25 an area that may speak of another state keeps its findings', () => {
  const tokenSet = () => fake.penpot.library.local.tokens.sets[0] ?? fake.penpot.library.local.tokens.addSet({ name: 'core', active: true })
  const listed = () => $healthTurn.get().findings.map((f) => f.rule).filter((r) => r === 'H-6' || r === 'H-8').sort()

  /** A turn that leaves a broken token and a pair with low contrast, both then solved by hand. */
  async function solvedByHand() {
    await dispatchClientQuery(T.TURN_BEGIN, { turnId: 1, rootTurnId: 'r1', health: true })
    takeDsBaseline(10000)
    for (const [name, value] of [['color.broken', '{c.gone}'], ['color.surface', '#ffffff'], ['color.text', '#eeeeee']]) tokenSet().addToken({ type: 'color', name, value })
    await healthAfterTurn({ turnId: 1 })
    expect(listed()).toEqual(['H-6', 'H-8'])
    for (const name of ['color.broken', 'color.text']) tokenSet().tokens.find((t) => t.name === name).value = '#000000'
  }

  it('AC-8 (D-5.2-10): after Stop', async () => {
    await solvedByHand()
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.GET_TOKENS_SETS) stopAudit()
      return reply
    }
    await runAudit()
    expect($dsAudit.get().report.findings.map((f) => f.rule)).not.toContain('H-6')
    expect(listed()).toEqual(['H-6', 'H-8'])
    around = null
    await runAudit()
    expect(listed()).toEqual([])
  })

  it('AC-8 (D-5.2-10): after a second change', async () => {
    await solvedByHand()
    around = async (type, payload, send) => {
      const reply = await send()
      if (type === T.GET_TOKENS_SETS) noteDesignSignal({ type: CONTENT_SAVE })
      return reply
    }
    await runAudit()
    expect($dsAudit.get().report.findings.map((f) => f.rule)).not.toContain('H-6')
    expect(listed()).toEqual(['H-6', 'H-8'])
  })
})

describe('SRS-25 FR-4.1 Check of a connected library', () => {
  const acme = () => {
    const colour = (id, name) => ({ id, name, path: 'Brand', color: '#2563eb', opacity: 1 })
    const token = { id: 't', name: 'role', type: 'color', value: '{gone}' }
    return {
      id: 'acme', name: 'Acme DS', typographies: [], colors: [colour('a', 'Blue'), colour('b', 'Blue')],
      components: [1, 2, 3, 4, 5].map((n) => ({ id: `c${n}`, name: `C${n}`, path: 'Card' })),
      tokens: { sets: [{ id: 's', name: 'roles', active: true, tokens: [token] }], themes: [] },
    }
  }
  const withLibrary = () => {
    fake = createFakePenpot10({ connected: [acme()] })
    globalThis.penpot = fake.penpot
  }

  it('AC-8: what can be read is checked, four areas are Partial with the reason, and nothing can be changed', async () => {
    withLibrary()
    await runAudit()
    const own = $dsAudit.get().report
    expect(own.empty).toBe('library-only')
    expect(own.libraries.checkable).toEqual([{ id: 'acme', name: 'Acme DS' }])
    await checkLibrary(own.libraries.checkable[0])
    const { report, at, name } = $dsAudit.get().library
    expect([name, typeof at, report.headline]).toEqual(['Acme DS', 'number', 'partial'])
    expect(report.missing.map((m) => [m.area, m.why])).toEqual(['Place', 'Use', 'Documentation', 'File integrity'].map((a) => [a, REASONS.otherFile]))
    expect(report.findings.map((f) => f.rule)).toEqual(expect.arrayContaining(['H-4', 'H-6']))
    for (const f of report.findings) {
      expect(f).toMatchObject({ ask: false, subject: { libraryId: 'acme', libraryName: 'Acme DS' } })
      expect(f.action).toBeUndefined()
    }
    // the file's own report is as it was
    expect($dsAudit.get().report).toBe(own)
  })

  it('a library that is gone says so, and another file drops the check', async () => {
    withLibrary()
    await checkLibrary({ id: 'nope', name: 'Gone' })
    expect($dsAudit.get().library).toMatchObject({ failed: true })
    noteDesignSignal({ type: M.FILE_CHANGE, payload: { event: 'filechange' } })
    expect($dsAudit.get().library).toBeNull()
  })
})
