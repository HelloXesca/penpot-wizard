// SRS-23 AC-1: model-based test of specs/quint/srs23_project_search.qnt. Seeded random walks drive the
// REAL index (createProjectIndex, auto: false, so the test starts and ends each update), the real
// status (answerStatus) and the real glob tool over two agents' skills. After every step it checks
// the invariants of the model against a reference kept from the fake content, not from the index:
//   clean_means_fresh, complete_is_fresh, unsearched_flagged, unread_flagged, reasons_exact,
//   skills_private, no_silent_create (the card is due when the latest search of this turn that reached a
//   source found it out of date).
// Long writes (marked at their start and end only) run over reads.
// Covers FR-2.1, FR-2.2, FR-2.4, FR-2.5 (late changes), FR-2.6, FR-2.12 (the decision), FR-3.1 and the
// unconnected-library part of FR-3.2.
// Half the runs read the file alone, as built now, and connect and disconnect two libraries. The other
// half read all three sources, as step 4 will; there the libraries stay connected, because the index
// has a fixed list of sources until step 4.
// Bounds: SRS23_MODEL_RUNS runs (500) of SRS23_MODEL_STEPS steps (30), seed 23. Every witness state of
// the model must be reached over the whole walk. A passing run is evidence, not proof.
import { describe, it, expect } from 'vitest'
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js'
import { literalRunner } from '@/skills/grepRunner.js'
import { createProjectIndex } from '../index.js'
import { needsCreateCard } from '../createGuard.js'
import { beginSearchTurn, lastSearch } from '../turn.js'
import { assets, colour } from './fixtures.js'

const RUNS = Number(process.env.SRS23_MODEL_RUNS ?? 500)
const STEPS = Number(process.env.SRS23_MODEL_STEPS ?? 30)
const ITEMS = ['i1', 'i2', 'i3']
const AGENTS = ['a', 'b']
const LIBS = ['l1', 'l2']
const KEYS = ['project', ...LIBS]
const NAMES = { project: 'Checkout', l1: 'Lib one', l2: 'Lib two' }
const ROOTS = { project: '/project', l1: '/libraries/Lib one', l2: '/libraries/Lib two' }

/** Small seeded PRNG (mulberry32), so a failure prints a seed that reproduces it. */
function rng(seed) {
  let t = seed >>> 0
  const next = () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
  return { next, pick: (arr) => arr[Math.floor(next() * arr.length)] }
}

function world(readsLibraries) {
  const readable = readsLibraries ? KEYS : ['project']
  const content = Object.fromEntries(KEYS.map((k) => [k, new Set(['i1'])]))
  const connected = new Set(readsLibraries ? LIBS : ['l1'])
  const pending = {}
  let revn = 1
  const write = { running: false }
  const snapshotOf = (key) => ({
    key,
    kind: key === 'project' ? 'file' : 'library',
    id: key,
    name: NAMES[key],
    revn,
    assets: assets({ colors: [...content[key]].sort().map((i) => colour(`${key}-${i}`, i)) }),
    unread: [],
    truncated: [],
    ...(key === 'project' && write.running ? { writing: true } : {}),
  })
  const reader = {
    refs: () => readable.map((key) => ({ key, kind: key === 'project' ? 'file' : 'library', id: key, name: NAMES[key] })),
    read: (ref) => new Promise((resolve) => {
      const captured = snapshotOf(ref.key)
      pending[ref.key] = () => resolve(captured)
    }),
    revn: async () => revn,
    lists: async () => {
      const named = (list) => list.map((id) => ({ id, name: NAMES[id] }))
      return { connected: named(LIBS.filter((l) => connected.has(l))), notConnected: named(LIBS.filter((l) => !connected.has(l))) }
    },
  }
  return { readable, content, connected, pending, reader, write, bump: () => { revn += 1 } }
}

const witness = {
  complete: 0, dirtyOnly: 0, unconnectedOnly: 0, unreadOnly: 0, bothReasons: 0, lateChange: 0,
  cardShown: 0, declined: 0, skippedCard: 0, readWhileWriting: 0,
}

const skillOf = (agent) => ({ id: agent, name: `skill-${agent}`, scope: 'user', files: { 'SKILL.md': agent } })
const sorted = (list) => [...list].sort()

async function runOnce(seed) {
  const r = rng(seed)
  const w = world(seed % 2 === 0)
  const index = createProjectIndex({ reader: w.reader, auto: false, setTimer: () => 0, clearTimer: () => {} })
  const [glob] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: Object.fromEntries(AGENTS.map((a) => [a, { visible: [skillOf(a)] }])) }),
    recordUse() {},
    runner: literalRunner,
    project: { isOn: () => true, provider: index },
  })
  await index.refreshLists()
  // The reference of the index: what is out of date, and what changed after a running update began.
  const ref = Object.fromEntries(KEYS.map((k) => [k, { dirty: true, touched: false, indexed: null, snapshot: null }]))
  const trail = [`seed ${seed}`]
  const where = () => trail.join(' | ')

  const change = (key) => {
    ref[key].dirty = true
    ref[key].touched = true
    index.markDirty(key)
    if (key === 'project') w.bump()
  }
  const start = async (key) => {
    if (!w.readable.includes(key) || ref[key].snapshot) return
    ref[key].snapshot = sorted(w.content[key])
    ref[key].touched = false
    ref[key].readWhileWriting = key === 'project' && w.write.running
    index.updateStart(key)
  }
  const finish = async (key) => {
    if (!ref[key].snapshot) return
    const running = index.updateStart(key)
    w.pending[key]()
    await running
    ref[key].indexed = ref[key].snapshot
    ref[key].snapshot = null
    ref[key].dirty = ref[key].touched || ref[key].readWhileWriting
    if (ref[key].readWhileWriting) witness.readWhileWriting += 1
    if (ref[key].touched) witness.lateChange += 1
  }
  if (w.readable.length > 1) {
    for (const key of w.readable) {
      await start(key)
      await finish(key)
    }
  }

  let chat = 1
  let noAsk = false
  const foundDirty = new Set()
  const indexing = () => foundDirty.size > 0
  beginSearchTurn(chat)

  const search = async (agent) => {
    const out = await glob.function({ pattern: '/**' }, { experimental_context: { delegationChain: [agent] } })
    expect(out.success, where()).toBe(true)
    const p = out.payload
    const searched = w.readable.filter((k) => k === 'project' || w.connected.has(k))
    // the file is reached also before it is indexed; a library only once it is
    const outdated = searched.filter((k) => ref[k].dirty && (k === 'project' || ref[k].indexed))
    const notConnected = LIBS.filter((l) => !w.connected.has(l)).map((l) => NAMES[l])
    const unread = LIBS.filter((l) => w.connected.has(l) && !w.readable.includes(l)).map((l) => NAMES[l])

    const said = (p.dirty ?? []).map((d) => d.source)
    expect(sorted(said), `reasons_exact dirty ${where()}`).toEqual(sorted(outdated.map((k) => ROOTS[k])))
    expect(p.notConnected ?? [], `reasons_exact not connected ${where()}`).toEqual(notConnected)
    expect((p.notRead ?? []).filter((n) => n.part === 'all').map((n) => n.name), `reasons_exact not read ${where()}`).toEqual(unread)
    const partial = !!(outdated.length || notConnected.length || unread.length)
    expect(p.status, `reasons_exact status ${where()}`).toBe(partial ? 'partial' : 'complete')
    if (notConnected.length) expect(p.status, `unsearched_flagged ${where()}`).toBe('partial')
    if (unread.length) expect(p.status, `unread_flagged ${where()}`).toBe('partial')

    const paths = p.paths.map((x) => x.path)
    if (p.status === 'complete') {
      const truth = searched.flatMap((k) => [...w.content[k]].map((i) => `${ROOTS[k]}/colors/${i}.md`))
      expect(sorted(paths.filter((x) => x.includes('/colors/'))), `complete_is_fresh ${where()}`).toEqual(sorted(truth))
      witness.complete += 1
    }
    expect(paths.filter((x) => x.startsWith('/skills/')), `skills_private ${where()}`).toEqual([`/skills/skill-${agent}/SKILL.md`])

    for (const k of searched) {
      if (outdated.includes(k)) foundDirty.add(k)
      else if (k === 'project' || ref[k].indexed) foundDirty.delete(k)
    }
    if (outdated.length && !notConnected.length && !unread.length) witness.dirtyOnly += 1
    if (!outdated.length && notConnected.length && !unread.length) witness.unconnectedOnly += 1
    if (!outdated.length && !notConnected.length && unread.length) witness.unreadOnly += 1
    if (outdated.length && notConnected.length) witness.bothReasons += 1
  }

  const create = (item, answer) => {
    const needed = indexing() && !noAsk
    const asked = needsCreateCard({ toolId: 'create-component', last: lastSearch(), noAsk })
    expect(asked, `no_silent_create ${where()}`).toBe(needed)
    if (indexing() && noAsk) witness.skippedCard += 1
    if (asked) witness.cardShown += 1
    if (asked && answer === 'decline') {
      witness.declined += 1
      return
    }
    if (asked && answer === 'always') noAsk = true
    w.content.project.add(item)
    change('project')
  }

  const actions = [
    ['writeStart', () => { if (!w.write.running) { w.write.running = true; change('project') } }],
    ['writeChange', () => { if (w.write.running) w.content.project.add(r.pick(ITEMS)) }],
    ['writeEnd', () => { if (w.write.running) { w.write.running = false; change('project') } }],
    ['addToFile', () => { const i = r.pick(ITEMS); w.content.project.add(i); change('project') }],
    ['removeFromFile', () => { w.content.project.delete(r.pick(ITEMS)); change('project') }],
    ['publishToLibrary', () => { const l = r.pick(LIBS); w.content[l].add(r.pick(ITEMS)); change(l) }],
    ['updateStart', () => start(r.pick(KEYS))],
    ['updateStart', () => start('project')],
    ['updateFinish', () => finish(r.pick(KEYS))],
    ['updateFinish', () => finish('project')],
    ...(w.readable.length > 1 ? [] : [
      ['connect', async () => { w.connected.add(r.pick(LIBS)); await index.refreshLists() }],
      ['disconnect', async () => { w.connected.delete(r.pick(LIBS)); await index.refreshLists() }],
    ]),
    ['search', () => search(r.pick(AGENTS))],
    ['search', () => search(r.pick(AGENTS))],
    ['turnStart', () => { beginSearchTurn(chat); foundDirty.clear() }],
    ['newChat', () => { chat += 1; beginSearchTurn(chat); noAsk = false; foundDirty.clear() }],
    ['create', () => create(r.pick(ITEMS), r.pick(['create', 'decline', 'always']))],
    ['create', () => create(r.pick(ITEMS), r.pick(['create', 'decline', 'always']))],
  ]

  for (let step = 0; step < STEPS; step += 1) {
    const [name, act] = r.pick(actions)
    trail.push(name)
    await act()
    const view = index.view()
    for (const key of w.readable) {
      const clean = view.state.sources[key].dirty === false
      expect(clean, `dirty flag of ${key} ${where()}`).toBe(!ref[key].dirty)
      if (!clean || (key !== 'project' && !w.connected.has(key))) continue
      const held = view.sources.find((s) => s.key === key).assets.colors.map((c) => c.name)
      expect(sorted(held), `clean_means_fresh ${where()}`).toEqual(sorted(w.content[key]))
    }
  }
}

describe('SRS-23 AC-1: the index against the model', () => {
  it(`SRS-23 AC-1 holds the invariants over ${RUNS} runs of ${STEPS} steps`, async () => {
    for (let i = 0; i < RUNS; i += 1) await runOnce(23 + i)
    for (const [name, count] of Object.entries(witness)) expect(count, `witness ${name} not reached`).toBeGreaterThan(0)
  }, 120000)
})
