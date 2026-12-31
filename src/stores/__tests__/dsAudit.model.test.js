// SRS-25 AC-1, FR-4.3, FR-4.4: the audit part of specs/quint/srs25_design_system_care.qnt (change, readArea,
// makeReport; no_false_health, old_is_marked) followed on the real store, rules, report and plugin reads.
// Bounds: seeded walks, 300 of 40 steps (MODEL_RUNS for more), over three areas: Place, Names, Tokens. A passing
// bounded check is evidence, not proof.
// Not followed: the code takes one change for a change of every area, which is stronger than the model. The relocation
// part of the model (none_lost to version_first) is not built yet (SRS-25 part 3).
import './beautyMemoryStorage' // FIRST
import { describe, it, expect, afterEach, vi } from 'vitest'
import { createFakePenpot10 } from '@/plugin/api10/testing/fakePenpot10'
import { dispatchClientQuery } from '@/plugin/dispatch'
import { CONTENT_SAVE } from '@/utils/beautyEvents'
import { storedOf } from '@/utils/dsHome'
import { rng } from '@/plugin/__tests__/beautyFixtures'
import {
  $dsAudit, runAudit, stopAudit, noteDesignSignal, __setDsAuditTransport, __setDsAuditIndex, resetDsAuditStoreForTests,
} from '../dsAuditStore'

// the mutants of the model
const off = vi.hoisted(() => ({ coverage: false, reread: false, markOld: false }))
vi.mock('@/utils/health/report', async (original) => {
  const real = await original()
  const all = { names: true, tokens: true, extras: true, errors: true, changed: false }
  return {
    ...real,
    buildReport: (p) => real.buildReport(off.coverage
      ? { ...p, stopped: false, read: { ...all, places: { done: 1, total: 1, layers: 1 } } } : p),
  }
})

const RUNS = Number(process.env.MODEL_RUNS) || 300
const STEPS = 40
const AREAS = ['place', 'names', 'tokens']
const tick = () => new Promise((r) => setImmediate(r))

function world() {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  const [p1] = fake.pages()
  const file = fake.penpot.currentFile
  const lib = fake.penpot.library.local
  const view = (id) => file.pages[0].getShapeById(id)
  const home = fake.shapeOn(p1.id, 'board', { name: 'COMPONENTS' })
  const screen = fake.shapeOn(p1.id, 'board', { name: 'Checkout' })
  fake.childOf(screen, 'rect', { name: 'bg' })
  const mains = ['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((n) => {
    const main = fake.childOf(home, 'board', { name: `Card / ${n}` })
    lib.createComponent([view(main)])
    return main
  })
  file.setSharedPluginData('penpot-ai-wizard', 'ds.home', storedOf({ pageId: p1.id, boardId: home }))
  lib.tokens.addSet({ name: 'roles', active: true }).addToken({ type: 'color', name: 'color.a', value: '#000000' })
  const bad = { place: false, names: false, tokens: false }
  const change = {
    place: () => view(bad.place ? screen : home).appendChild(view(mains[5])),
    names: () => { lib.components.find((c) => c.mainInstance().id === mains[0]).name = bad.names ? 'Rectangle' : 'One' },
    tokens: () => { lib.tokens.sets[0].tokens[0].value = bad.tokens ? '{color.nope}' : '#000000' },
  }
  return { bad, flip(a) { bad[a] = !bad[a]; change[a]() } }
}

/** One walk; the names of the invariants it broke and of the witnesses it met. */
async function walk(seed) {
  resetDsAuditStoreForTests()
  __setDsAuditIndex(async () => null)
  const w = world()
  const random = rng(seed)
  const waiting = []
  let revn = 1
  __setDsAuditTransport((type, payload) => new Promise((resolve) => {
    waiting.push(async () => {
      const reply = structuredClone(await dispatchClientQuery(type, payload))
      // the fake has no revision number of its own that moves with a change
      if (payload.only === 'revn') reply.payload.file.revn = off.reread ? 1 : revn
      resolve(reply)
    })
  }))
  const broken = new Set()
  const met = new Set()
  let running = false
  let published = null
  const start = () => {
    running = true
    runAudit().then(() => { running = false })
  }
  const release = async () => {
    await waiting.shift()()
    for (let i = 0; i < 20 && running && !waiting.length; i += 1) await tick()
    await tick()
  }
  const check = () => {
    const { report, old } = $dsAudit.get()
    if (!report) return
    const state = (a) => report.areas.find((x) => x.id === a).state
    const wrong = (a) => (state(a) === 'healthy' && w.bad[a]) || (state(a) === 'needs-work' && !w.bad[a])
    if (report !== published) {
      published = report
      AREAS.filter((a) => state(a) === 'needs-work').forEach((a) => met.add(`found ${a}`))
      // no_false_health: what is said when the report is made
      if (AREAS.some((a) => state(a) === 'healthy' && w.bad[a])) broken.add('no_false_health')
      if (report.headline === 'complete' && AREAS.some(wrong)) broken.add('no_false_health')
      if (report.headline === 'complete') met.add('w_complete')
      else if (report.areas.some((a) => a.state === 'healthy')) met.add('w_partial')
    }
    if (!old && AREAS.some(wrong)) broken.add('old_is_marked')
  }
  for (let step = 0; step < STEPS; step += 1) {
    const x = random()
    if (x < 0.15) {
      const during = running
      w.flip(AREAS[Math.floor(random() * AREAS.length)])
      revn += 1
      if (!(during ? off.reread : off.markOld)) noteDesignSignal({ type: CONTENT_SAVE })
    } else if (x < 0.85) {
      if (!running) start()
      if (!waiting.length) await tick()
      if (waiting.length) await release()
    } else if (running) {
      if (random() < 0.3) stopAudit()
      while (running && waiting.length) await release()
    }
    check()
  }
  while (running) {
    if (waiting.length) await release()
    else await tick()
  }
  return { broken, met }
}

async function walks(n) {
  const broken = new Set()
  const met = new Set()
  for (let seed = 1; seed <= n; seed += 1) {
    const r = await walk(seed)
    r.broken.forEach((x) => broken.add(x))
    r.met.forEach((x) => met.add(x))
  }
  return { broken: [...broken].sort(), met: [...met].sort() }
}

afterEach(() => {
  Object.assign(off, { coverage: false, reread: false, markOld: false })
  delete globalThis.penpot
  resetDsAuditStoreForTests()
})

describe('SRS-25 AC-1 the audit against its model', () => {
  it('AC-1 (FR-4.3, FR-4.4): no_false_health and old_is_marked hold; a complete and a partial report occur', async () => {
    const r = await walks(RUNS)
    expect(r.broken).toEqual([])
    expect(r.met).toEqual(['found names', 'found place', 'found tokens', 'w_complete', 'w_partial'])
  }, 300000)

  it.each([
    ['G_COVERAGE', 'coverage', 'no_false_health'],
    ['G_REREAD', 'reread', 'no_false_health'],
    ['G_MARK_OLD', 'markOld', 'old_is_marked'],
  ])('AC-1: without %s the walk fails', async (_guard, flag, invariant) => {
    off[flag] = true
    expect((await walks(60)).broken).toContain(invariant)
  }, 300000)
})
