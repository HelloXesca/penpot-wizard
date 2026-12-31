// SRS-23 AC-1: model-based test of specs/quint/srs23_project_search.qnt. Seeded random walks drive the
// REAL index (createProjectIndex, auto: false, so the test starts and ends each read), the real status
// and the real glob tool over two agents' skills. The library check, the lists, the assets, the screens
// and the comments are answered by hand. A change in a library and a connect or disconnect by the user tell
// the index nothing. After every step, and on every search, it checks the invariants of the model
// against a reference kept from the fake content and the replies, not from the index:
//   clean_means_fresh, complete_is_fresh, unsearched_flagged, unchecked_flagged, background_flagged,
//   card_only_for_sources, recheck_once, reasons_exact, skills_private, no_silent_create.
// Covers FR-2.1, FR-2.2, FR-2.4, FR-2.5 (late changes, long writes, two-instant reads), FR-2.6, FR-2.8,
// FR-2.10, FR-2.11 (one retry), FR-2.12 (the decision), FR-3.1, FR-3.2.
// Beyond the model: a library never read whose read is running asks before a create, one that could not
// be read does not (D-8 cases 1 and 2). The screens hold the same items as the assets, as in the model;
// that they are read only while somebody needs them is not covered here (screens.read.test.js).
// Bounds: SRS23_MODEL_RUNS runs (500) of SRS23_MODEL_STEPS steps (30), seed 23. Every witness state of
// the model must be reached over the whole walk. A passing run is evidence, not proof.
import { describe, it, expect } from 'vitest'
import { createSkillFsTools } from '@/assets/tools/skillFsTools.js'
import { literalRunner } from '@/skills/grepRunner.js'
import { createProjectIndex, LIMITS } from '../index.js'
import { needsCreateCard } from '../createGuard.js'
import { beginSearchTurn, lastSearch } from '../turn.js'
import { assets, colour } from './fixtures.js'

const RUNS = Number(process.env.SRS23_MODEL_RUNS ?? 500)
const STEPS = Number(process.env.SRS23_MODEL_STEPS ?? 30)
const ITEMS = ['i1', 'i2', 'i3']
const AGENTS = ['a', 'b']
const LIBS = ['l1', 'l2']
const NAMES = { l1: 'Lib one', l2: 'Lib two' }
const COMMENTS = 'project#comments'
const SCREENS = 'project#screens'
const WAIT_MS = 9999 // unlike every other limit, so that the test can tell the timer of a wait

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

const sorted = (list) => [...list].sort()
const flush = () => new Promise((resolve) => setImmediate(resolve))

/** The design as it is, and a reader whose reads wait in `pending` until the test answers them. */
function world(connected) {
  const content = Object.fromEntries(['project', ...LIBS].map((k) => [k, new Set(['i1'])]))
  const comments = new Set(['i1'])
  const state = { revn: 1, writing: false }
  const pending = { file: [], screens: [], comments: [], check: [], lists: [] }
  const ask = (kind, extra) => new Promise((resolve, reject) => pending[kind].push({ ...extra, resolve, reject }))
  const named = (list) => list.map((id) => ({ id, name: NAMES[id] }))
  const assetsOf = (key, items) => assets({ colors: sorted(items).map((i) => colour(`${key}-${i}`, i)) })
  const reader = {
    refs: () => [
      { key: 'project', kind: 'file', id: '', name: '' },
      { key: SCREENS, kind: 'file', part: 'screens', id: '', name: '' },
      { key: COMMENTS, kind: 'file', part: 'comments', id: '', name: '' },
    ],
    read: (ref) => {
      if (ref.part === 'comments') return ask('comments', { items: sorted(comments) })
      return ask(ref.part ?? 'file', { items: new Set(content.project), writing: state.writing, revn: state.revn })
    },
    revn: async () => state.revn,
    lists: () => ask('lists'),
    check: (known) => ask('check', { known }),
  }
  const answers = {
    file: (p) => p.resolve({
      key: 'project', kind: 'file', id: 'f', name: 'Checkout', revn: p.revn, assets: assetsOf('project', p.items),
      unread: [], truncated: [], ...(p.writing ? { writing: true } : {}),
    }),
    screens: (p) => p.resolve({
      pages: [{ id: 'p', name: 'Home', loose: [], boards: [{ id: 'b', name: 'Board', nodes: sorted(p.items).map((i) => ({ name: i, type: 'text', depth: 1 })) }] }],
      truncated: [], revn: p.revn, ...(p.writing ? { writing: true } : {}),
    }),
    comments: (p) => p.resolve({ comments: p.items.map((i, n) => ({ seq: n + 1, comments: [{ author: 'x', text: i }] })), truncated: [] }),
    lists: (p) => p.resolve({ connected: named(LIBS.filter((l) => connected.has(l))), notConnected: named(LIBS.filter((l) => !connected.has(l))) }),
    /** `failed`: the libraries that could not be read. */
    check: (p, failed) => p.resolve({
      connected: named(LIBS.filter((l) => connected.has(l))),
      libraries: Object.fromEntries(LIBS.filter((l) => connected.has(l)).map((l) => {
        const hash = sorted(content[l]).join()
        if (failed.has(l)) return [l, { error: 'busy' }]
        if (p.known[l] === hash) return [l, { same: true }]
        return [l, { source: { key: `lib:${l}`, kind: 'library', id: l, name: NAMES[l], hash, assets: assetsOf(l, content[l]), unread: [], truncated: [] } }]
      })),
    }),
  }
  return { content, comments, connected, state, pending, reader, answers }
}

const witness = Object.fromEntries([
  'screensOnly', 'complete', 'completeWithLibrary', 'dirtyOnly', 'unconnectedOnly', 'uncheckedOnly', 'backgroundOnly',
  'publishedAfterCheck', 'userConnectedUnknown', 'cardShown', 'declined', 'skippedCard', 'bothReasons',
  'lateChange', 'readWhileWriting', 'twoInstantsKeptDirty', 'retried',
].map((name) => [name, 0]))

const skillOf = (agent) => ({ id: agent, name: `skill-${agent}`, scope: 'user', files: { 'SKILL.md': agent } })

async function runOnce(seed) {
  const r = rng(seed)
  const w = world(new Set(r.pick([[], ['l1'], LIBS, LIBS])))
  const waitTimers = new Set()
  const index = createProjectIndex({
    reader: w.reader,
    auto: false,
    now: () => 0,
    limits: { ...LIMITS, waitMs: WAIT_MS },
    setTimer: (f, ms) => {
      if (ms === WAIT_MS) waitTimers.add(f)
      return f
    },
    clearTimer: (f) => waitTimers.delete(f),
  })
  const [glob] = createSkillFsTools({
    getSnapshot: () => ({ perAgent: Object.fromEntries(AGENTS.map((a) => [a, { visible: [skillOf(a)] }])) }),
    recordUse() {},
    runner: literalRunner,
    project: { isOn: () => true, provider: index },
  })

  // The reference: the file and its comments, each library's last check, the lists last asked for.
  const file = { dirty: true, touched: false, read: null }
  const notes = { dirty: true, touched: false, read: null, held: null }
  const screens = { dirty: true, touched: false, read: null }
  const libs = { turn: 0, checked: {}, atCheck: {}, failed: new Set() }
  let lists = { phase: 'never', connected: [], notConnected: [] }
  let checkCalls = 0
  let listsAdded = 0
  const trail = [`seed ${seed}`]
  const where = () => trail.join(' | ')

  const known = () => LIBS.filter((l) => index.view().state.sources[`lib:${l}`])
  /** A library the plugin forgot takes its check with it. */
  const forget = () => {
    for (const l of LIBS) {
      if (known().includes(l)) continue
      delete libs.checked[l]
      delete libs.atCheck[l]
      libs.failed.delete(l)
    }
  }
  const change = () => {
    file.dirty = true
    file.touched = true
    screens.dirty = true
    screens.touched = true
    w.state.revn += 1
    index.markDirty()
  }
  /** A check was asked: it reads again what was never read. */
  const noteChecks = () => {
    for (const p of w.pending.check) {
      if (p.turn !== undefined) continue
      p.turn = libs.turn
      checkCalls += 1
      for (const l of LIBS) if (!libs.atCheck[l]) libs.failed.delete(l)
    }
  }

  const fileStart = () => {
    if (file.read) return
    file.touched = false
    file.atStart = new Set(w.content.project)
    index.updateStart('project')
    file.read = w.pending.file.at(-1)
    file.whileWriting = file.read.writing
    file.twoInstants = false
  }
  /** The read comes to items 2 and 3 later, as the file is then. */
  const fileMid = () => {
    if (!file.read) return
    for (const i of ['i2', 'i3']) {
      if (file.read.items.has(i) === w.content.project.has(i)) continue
      file.twoInstants = true
      if (w.content.project.has(i)) file.read.items.add(i)
      else file.read.items.delete(i)
    }
    if (w.state.writing) file.read.writing = file.whileWriting = true
  }
  const fileFinish = async () => {
    const p = file.read
    if (!p) return
    w.pending.file.splice(w.pending.file.indexOf(p), 1)
    w.answers.file(p)
    await flush()
    file.read = null
    file.indexed = true
    file.dirty = file.touched || file.whileWriting
    if (file.whileWriting) witness.readWhileWriting += 1
    if (file.touched) witness.lateChange += 1
    if (file.twoInstants && file.dirty) witness.twoInstantsKeptDirty += 1
  }
  const screensStart = () => {
    if (screens.read) return
    screens.touched = false
    index.updateStart(SCREENS)
    screens.read = w.pending.screens.at(-1)
  }
  const screensFinish = async () => {
    const p = screens.read
    if (!p) return
    w.pending.screens.splice(w.pending.screens.indexOf(p), 1)
    w.answers.screens(p)
    await flush()
    screens.read = null
    screens.dirty = screens.touched || p.writing
  }
  const notesStart = () => {
    if (notes.read) return
    notes.touched = false
    index.updateStart(COMMENTS)
    notes.read = w.pending.comments.at(-1) ?? null
  }
  const notesFinish = async (works) => {
    const p = notes.read
    if (!p) return
    w.pending.comments.splice(w.pending.comments.indexOf(p), 1)
    if (works) w.answers.comments(p)
    else p.reject(new Error('no comments'))
    await flush()
    notes.read = null
    if (works) {
      notes.held = p.items
      notes.dirty = notes.touched
    } else notes.dirty = true // FR-2.10: comments that could not be read are out of date
  }
  const listsFinish = async () => {
    // Only the answer to the latest request counts.
    const p = w.pending.lists.pop()
    w.pending.lists.length = 0
    if (!p) return
    const before = known()
    w.answers.lists(p)
    await flush()
    lists = {
      phase: 'done',
      connected: LIBS.filter((l) => w.connected.has(l)),
      notConnected: LIBS.filter((l) => !w.connected.has(l)).map((l) => NAMES[l]),
    }
    if (known().some((l) => !before.includes(l))) listsAdded += 1
    noteChecks()
    forget()
  }
  /** `works`: false fails the whole message, a Set names the libraries that fail. */
  const checkFinish = async (works) => {
    const p = w.pending.check.shift()
    if (!p) return
    const failed = works instanceof Set ? works : new Set()
    const current = p.turn === libs.turn
    if (works) w.answers.check(p, failed)
    else p.reject(new Error('no check'))
    const answered = LIBS.filter((l) => w.connected.has(l))
    const held = Object.fromEntries(answered.map((l) => [l, sorted(w.content[l])]))
    await flush()
    noteChecks()
    forget()
    if (!current) return
    for (const l of known()) {
      // "same" says nothing to a record that was forgotten and made again since the check was asked.
      const same = p.known[l] === held[l]?.join()
      if (works && answered.includes(l) && !failed.has(l) && !(same && !libs.atCheck[l])) {
        libs.checked[l] = libs.turn
        libs.atCheck[l] = held[l]
        libs.failed.delete(l)
      } else if (!libs.atCheck[l] && (!works || failed.has(l)) && !w.pending.check.length) libs.failed.add(l)
    }
  }

  const beginTurn = async () => {
    libs.turn += 1
    checkCalls = 0
    listsAdded = 0
    lists = { phase: 'reading', connected: [], notConnected: [] }
    notes.dirty = true
    notes.touched = true
    index.beginTurn()
    if (!notes.read) {
      notes.touched = false
      notes.read = w.pending.comments.at(-1)
    }
    noteChecks()
    await flush()
  }

  let chat = 1
  let noAsk = false
  const found = new Set() // the sources whose latest search of the turn asks before creating

  // The comments cannot be searched before the file was read once.
  const notesDirty = () => notes.dirty || !file.indexed
  const screensDirty = () => screens.dirty || !file.indexed

  /** The answer the index must give now. */
  const expected = () => {
    const have = known()
    const unchecked = have.filter((l) => libs.checked[l] !== libs.turn)
    const missing = lists.connected.filter((l) => !have.includes(l))
    const dirty = [
      ...(file.dirty ? ['/project'] : []),
      ...(screensDirty() ? ['/project/pages'] : []),
      ...(notesDirty() ? ['/project/comments'] : []),
      ...unchecked.map((l) => `/libraries/${NAMES[l]}`),
      ...(lists.phase === 'reading' ? ['library lists'] : []),
    ]
    const partial = !!(dirty.length || lists.notConnected.length || missing.length || lists.phase !== 'done')
    return { have, unchecked, missing, dirty, partial }
  }

  const search = async (agent, wait) => {
    let out = null
    const before = checkCalls
    const works = wait && r.next() < 0.5
    const promise = glob.function({ pattern: '/**', waitForFresh: wait }, { experimental_context: { delegationChain: [agent] } })
    promise.then((o) => { out = o })
    await flush()
    // A wait ends when everything is answered, or at its limit.
    for (let round = 0; wait && !out && round < 20; round += 1) {
      noteChecks()
      if (w.pending.file.length) {
        if (!file.read) {
          file.read = w.pending.file.at(-1)
          file.touched = false
          file.whileWriting = file.read.writing
          file.twoInstants = false
        }
        await fileFinish()
      } else if (w.pending.screens.length) {
        if (!screens.read) {
          screens.read = w.pending.screens.at(-1)
          screens.touched = false
        }
        await screensFinish()
      } else if (w.pending.comments.length) {
        if (!notes.read) {
          notes.read = w.pending.comments.at(-1)
          notes.touched = false
        }
        await notesFinish(true)
      } else if (w.pending.lists.length) await listsFinish()
      else if (w.pending.check.length) await checkFinish(works)
      else {
        for (const f of [...waitTimers]) f()
        await flush()
      }
    }
    await promise
    noteChecks()
    if (checkCalls > before) witness.retried += 1
    const p = out.payload
    expect(out.success, where()).toBe(true)
    const e = expected()
    const said = (p.dirty ?? []).map((d) => d.source)
    expect(sorted(said), `reasons_exact dirty ${where()}`).toEqual(sorted(e.dirty))
    expect(p.notConnected ?? [], `reasons_exact not connected ${where()}`).toEqual(lists.notConnected)
    expect((p.notRead ?? []).map((n) => n.name), `reasons_exact not read ${where()}`).toEqual(e.missing.map((l) => NAMES[l]))
    expect(p.status, `reasons_exact status ${where()}`).toBe(e.partial ? 'partial' : 'complete')
    if (e.unchecked.length) expect(p.status, `unchecked_flagged ${where()}`).toBe('partial')
    if (notesDirty()) expect(p.status, `background_flagged ${where()}`).toBe('partial')

    const paths = p.paths.map((x) => x.path)
    if (p.status === 'complete') {
      expect(e.have, `unsearched_flagged ${where()}`).toEqual(LIBS)
      const truth = [
        ...[...w.content.project].map((i) => `/project/colors/${i}.md`),
        ...e.have.flatMap((l) => libs.atCheck[l].map((i) => `/libraries/${NAMES[l]}/colors/${i}.md`)),
      ]
      expect(sorted(paths.filter((x) => x.includes('/colors/'))), `complete_is_fresh ${where()}`).toEqual(sorted(truth))
      const held = index.view().sources.find((s) => s.kind === 'file').comments.map((t) => t.comments[0].text)
      expect(held, `complete_is_fresh comments ${where()}`).toEqual(notes.held)
      expect(layers(index.view()), `complete_is_fresh screens ${where()}`).toEqual(sorted(w.content.project))
      witness.complete += 1
      if (e.have.length) witness.completeWithLibrary += 1
      if (e.have.some((l) => sorted(w.content[l]).join() !== libs.atCheck[l].join())) witness.publishedAfterCheck += 1
    }
    expect(paths.filter((x) => x.startsWith('/skills/')), `skills_private ${where()}`).toEqual([`/skills/skill-${agent}/SKILL.md`])

    // The card: the file out of date, or a library whose first read is still running.
    // Only a source this search reached is judged again: a library that left keeps what was last found.
    for (const key of ['/project', ...e.have]) found.delete(key)
    if (file.dirty) found.add('/project')
    for (const l of e.have) if (!libs.atCheck[l] && !libs.failed.has(l)) found.add(l)

    if (screensDirty() && !file.dirty && !lists.notConnected.length && !e.unchecked.length && !notesDirty() && lists.phase !== 'reading') {
      witness.screensOnly += 1
    }
    const flags = [file.dirty, lists.notConnected.length > 0, e.unchecked.length > 0, notesDirty() || lists.phase === 'reading']
    const only = (n) => flags.every((f, i) => f === (i === n))
    if (only(0)) witness.dirtyOnly += 1
    if (only(1)) witness.unconnectedOnly += 1
    if (only(2)) witness.uncheckedOnly += 1
    if (only(3)) witness.backgroundOnly += 1
    if (flags[0] && flags[1]) witness.bothReasons += 1
    if (e.partial && [...w.connected].some((l) => !e.have.includes(l))) witness.userConnectedUnknown += 1
  }

  const create = (item, reply) => {
    const needed = found.size > 0 && !noAsk
    const asked = needsCreateCard({ toolId: 'create-component', last: lastSearch(), noAsk })
    expect(asked, `no_silent_create, card_only_for_sources ${where()}`).toBe(needed)
    if (found.size > 0 && noAsk) witness.skippedCard += 1
    if (asked) witness.cardShown += 1
    if (asked && reply === 'decline') {
      witness.declined += 1
      return
    }
    if (asked && reply === 'always') noAsk = true
    w.content.project.add(item)
    change()
  }

  const layers = (view) => view.sources.find((s) => s.kind === 'file').pages[0].boards[0].nodes.map((n) => n.name)

  const newTurn = () => { beginSearchTurn(chat); found.clear() }
  const settle = async () => {
    await fileFinish()
    fileStart()
    await fileFinish()
    screensStart()
    await screensFinish()
    await notesFinish(true)
    await listsFinish()
    while (w.pending.check.length) await checkFinish(true)
  }
  const someFail = () => r.pick([true, true, false, new Set(['l1']), new Set(LIBS)])
  const actions = [
    () => { if (!w.state.writing) { w.state.writing = true; change() } },
    () => { if (w.state.writing) w.content.project.add(r.pick(ITEMS)) },
    () => { if (w.state.writing) { w.state.writing = false; change() } },
    () => { w.content.project.add(r.pick(ITEMS)); change() },
    () => { w.content.project.delete(r.pick(ITEMS)); change() },
    function publishToLibrary() { w.content[r.pick(LIBS)].add(r.pick(ITEMS)) },
    function connectByUser() { w.connected.add(r.pick(LIBS)) },
    function disconnectByUser() { w.connected.delete(r.pick(LIBS)) },
    fileStart, fileStart, fileMid, fileFinish, fileFinish,
    screensStart, screensStart, screensFinish, screensFinish,
    function newComment() {
      w.comments.add(r.pick(ITEMS))
      if (r.next() < 0.5) return
      notes.dirty = true
      notes.touched = true
      index.markDirty(COMMENTS)
    },
    notesStart,
    function commentsFinish() { return notesFinish(r.next() < 0.8) },
    listsFinish, listsFinish,
    function checkSome() { return checkFinish(someFail()) },
    function checkAll() { return checkFinish(true) },
    settle, settle,
    async function turnStart() { newTurn(); await beginTurn() },
    function newChat() { chat += 1; noAsk = false; newTurn() },
    function searchOnce() { return search(r.pick(AGENTS), false) },
    function searchTwice() { return search(r.pick(AGENTS), false) },
    function searchThrice() { return search(r.pick(AGENTS), false) },
    function searchWait() { return search(r.pick(AGENTS), true) },
    function createOne() { return create(r.pick(ITEMS), r.pick(['create', 'decline', 'always'])) },
    function createTwo() { return create(r.pick(ITEMS), r.pick(['create', 'decline', 'always'])) },
  ]

  newTurn()
  await beginTurn()
  if (r.next() < 0.7) await settle()

  for (let step = 0; step < STEPS; step += 1) {
    const act = r.pick(actions)
    trail.push(act.name || String(actions.indexOf(act)))
    await act()
    await flush()
    noteChecks()
    forget()
    expect(checkCalls, `recheck_once ${where()}`).toBeLessThanOrEqual(2 + listsAdded)
    const view = index.view()
    expect(view.state.sources.project.dirty, `dirty flag of the file ${where()}`).toBe(file.dirty)
    expect(view.state.sources[COMMENTS].dirty, `dirty flag of the comments ${where()}`).toBe(notesDirty())
    const held = (s) => s.assets.colors.map((c) => c.name)
    expect(view.state.sources[SCREENS].dirty, `dirty flag of the screens ${where()}`).toBe(screensDirty())
    if (!screensDirty()) expect(layers(view), `clean_means_fresh screens ${where()}`).toEqual(sorted(w.content.project))
    if (!file.dirty) {
      expect(held(view.sources.find((s) => s.kind === 'file')), `clean_means_fresh file ${where()}`).toEqual(sorted(w.content.project))
    }
    for (const l of known()) {
      if (libs.checked[l] !== libs.turn) continue
      expect(held(view.sources.find((s) => s.key === `lib:${l}`)), `clean_means_fresh ${l} ${where()}`).toEqual(libs.atCheck[l])
    }
  }
}

describe('SRS-23 AC-1: the index against the model', () => {
  it(`SRS-23 AC-1 holds the invariants over ${RUNS} runs of ${STEPS} steps`, async () => {
    for (let i = 0; i < RUNS; i += 1) await runOnce(23 + i)
    for (const [name, count] of Object.entries(witness)) expect(count, `witness ${name} not reached`).toBeGreaterThan(0)
  }, 120000)
})
