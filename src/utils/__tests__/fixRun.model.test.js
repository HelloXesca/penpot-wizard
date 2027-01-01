// SRS-34 FR-9 and FR-10.5: model-based test tying the real fixRun.js, planFixes and planWrite.js (reached through the
// plugin's dispatch, on a fake Penpot) to specs/quint/srs34_fast_edit.qnt, kinds "fix" and "goal". Seeded random walks
// over the model's actions (startPlan, improve inside the plan, write, nothingHelps, check, userEdits, pressStop): every
// message to the plugin waits until the walk hands it over, so the user's edits and Stop fall between any two of them.
// The user's edits change a shape the plan may write, or its parent: a change of another shape between the reading and
// the write is not seen (SRS-34 §5). The model's invariants are checked after every step. Bounded testing, not proof.
// scripts/checkSrs34Mutants.js runs it against copies with one rule removed.
// The shape `edge` is in no goal: a finding asks to move it to its board's edge (the copy), and Penpot's layout may
// push it there (the real page).
// @covers SRS-34 FR-9.3 FR-9.4 FR-9.5 FR-9.6 FR-9.8 FR-10.5
import { describe, it, expect, afterEach } from 'vitest'
import { createFakePenpot10 } from '../../plugin/api10/testing/fakePenpot10'
import { dispatchClientQuery } from '../../plugin/dispatch'
import { configurePlanWrite } from '../../plugin/planWrite'
import { abandonAll, beginSession, configureUndoSession, endSession, hasSession, openSessionCount } from '../../plugin/script/undoSession'
import { ClientQueryType as T } from '../../types/types'
import { better, indexTree } from '../fixCopy'
import { runAdjust, runFix } from '../fixRun'
import { EVERY_KIND } from './fixFixtures'

const WALKS = 300
const STEPS = 25
const FIRST_SEED = 34500
const GOOD = 10
const AT = 50 // where `edge` is; 2 is on the edge of the board
const IDS = ['s0', 's1', 's2', 's3', 's4', 's5']

afterEach(() => { abandonAll(); delete globalThis.penpot })

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const pick = (r, list) => list[Math.floor(r() * list.length)]
const flush = () => new Promise((resolve) => setImmediate(resolve))

/**
 * The made-up lint: a warning for each shape whose x is not GOOD. s4 needs two moves, and the first one alone makes
 * nothing better. s3 is ignored by the user, s5 carries a token.
 */
function makeLint(onLint) {
  return (tree) => {
    onLint()
    const idx = indexTree(tree)
    const findings = []
    if (idx.get(onLint.edge)?.node.x === AT) findings.push({ key: 'k-edge', rule: 'B-2', level: 'warning', excess: 3, message: 'edge', fix: { action: 'move', shapeId: onLint.edge, dx: 2 - AT } })
    for (const [name, id] of onLint.ids) {
      const node = idx.get(id)?.node
      if (!node || node.scope || node.x === GOOD) continue
      const to = name === 's4' && node.x !== 15 ? 15 : GOOD
      findings.push({ key: `k-${name}`, rule: 'B-2', level: 'warning', excess: name === 's5' ? 2 : 1, message: name, fix: { action: 'move', shapeId: id, dx: to - node.x } })
    }
    return { findings }
  }
}

function makeWorld(r) {
  const fake = createFakePenpot10()
  globalThis.penpot = fake.penpot
  configureUndoSession({ refs: { setTimeout: () => 0, clearTimeout: () => {} }, getPenpot: () => fake.penpot })
  configurePlanWrite({ begin: beginSession, end: endSession, busy: openSessionCount, open: hasSession })
  const board = fake.penpot.createBoard()
  Object.assign(fake.record(board.id), { x: 0, y: 0, width: 400, height: 400 })
  // a layout board with absolute children: Penpot's layout may move any of them
  fake.record(board.id).flex = {}
  const ids = new Map()
  const off = r() < 0.15 ? [] : IDS.filter(() => r() < 0.7)
  IDS.forEach((name, i) => {
    const s = fake.penpot.createRectangle()
    Object.assign(fake.record(s.id), { x: off.includes(name) ? GOOD + 3 : GOOD, y: 10 + i * 60, width: 100, height: 40 })
    board.appendChild(s)
    fake.record(s.id).layoutChild = { absolute: true }
    ids.set(name, s.id)
  })
  fake.record(ids.get('s5')).tokens = { x: 'a' }
  const edge = fake.penpot.createRectangle()
  Object.assign(fake.record(edge.id), { x: AT, y: 370, width: 100, height: 20 })
  board.appendChild(edge)
  fake.record(edge.id).layoutChild = { absolute: true }
  return { fake, board: board.id, ids, edge: edge.id }
}

/** One walk: one request, with the messages handed over one at a time. */
async function walk(seed, reached) {
  const r = rng(seed)
  const { fake, board, ids, edge } = makeWorld(r)
  const onEdge = () => fake.record(edge).x - fake.record(board).x === 2
  const rec = (name) => fake.record(ids.get(name))
  // as the shape is seen from the board: a board that the user moves takes its shapes with it
  const relative = (name) => [rec(name).x - fake.record(board).x, rec(name).y - fake.record(board).y]
  const places = () => Object.fromEntries(IDS.map((n) => [n, relative(n)]))
  const kind = r() < 0.6 ? 'fix' : 'goal'
  const stopChance = pick(r, [0, 0, 0.15, 0.4])
  const layoutChance = pick(r, [0, 0.5, 1])
  const userChance = pick(r, [0, 0.15, 0.4])
  const controller = new AbortController()
  const at = `seed ${seed}, ${kind}`
  const queue = []
  let writing = false
  let written = null // the writes of the run that is on the page
  let before = null // positions just before that write
  let refusals = 0
  const userSet = new Map() // values the user set after the write
  // fixRun catches what a message throws, so a broken invariant is noted and asserted at the end
  const broken = []
  const hold = (ok, what) => { if (!ok) broken.push(what) }
  const kept = { s3: relative('s3'), s5: relative('s5') }

  fake.penpot.waitForLayoutUpdate = async () => {
    if (!writing || r() >= layoutChance) return
    // Penpot moves something the copy does not model, written by the plan or not
    const free = ['s0', 's1', 's2'].filter((n) => !userSet.has(n))
    if (free.length) rec(pick(r, free)).x = GOOD + 7
    if (r() < 0.3) fake.record(edge).x = fake.record(board).x + 2
  }

  const execute = async (type, payload) => {
    if (type === T.PLAN_WRITE) {
      const now = payload.expects.map((e) => fake.record(e.id))
      const stale = payload.expects.some((e, i) => now[i].x !== e.x || now[i].y !== e.y)
      before = places()
      written = payload.writes
      writing = true
      const reply = await dispatchClientQuery(type, payload)
      writing = false
      // inv_fresh: nothing is written when a value read has changed
      if (stale) hold(reply.payload.status !== 'written', 'stale')
      if (reply.payload.status === 'refused') refusals += 1
      if (reply.payload.status !== 'written') written = null
      else hold(fake.history.open === 1, 'inv_undo: the block is open until the check')
      return reply
    }
    if (type === T.PLAN_SETTLE) hold(fake.history.open === 1, 'inv_undo: the block is open until the settle')
    return dispatchClientQuery(type, payload)
  }

  const send = (type, payload) => {
    if (type === T.PLAN_WRITE) {
      // inv_stop
      hold(!controller.signal.aborted, 'inv_stop: a write after Stop')
      // inv_protected
      for (const w of payload.writes) {
        // inv_safe, on the copy
        hold(w.id !== edge, 'inv_safe: a step that harms a shape')
        hold(w.id !== ids.get('s5'), 'inv_protected: the token shape')
        if (kind === 'fix') hold(w.id !== ids.get('s3'), 'inv_protected: the ignored shape')
      }
    }
    return new Promise((resolve, reject) => queue.push(() => execute(type, payload).then(resolve, reject)))
  }

  const onLint = () => { if (r() < stopChance / 8) controller.abort() }
  onLint.ids = ids
  onLint.edge = edge
  const planOptions = { lint: makeLint(onLint), layout: () => ({ issues: [] }), maxSteps: 2, budgetMs: 60000, kinds: EVERY_KIND }
  const request = { signal: controller.signal, skipKeys: new Set(['k-s3']) }
  let result = null
  // startPlan
  const running = (kind === 'fix'
    ? runFix(request, { send, planOptions })
    : runAdjust({ ...request, shapeIds: (r() < 0.2 ? ['s0', 's5'] : ['s0', 's1', 's2']).map((n) => ids.get(n)), goal: 'line-up' }, { send, planOptions: { lint: planOptions.lint, layout: planOptions.layout, budgetMs: 60000, kinds: EVERY_KIND } }))
    .then((res) => { result = res })

  const userEdits = () => {
    const name = pick(r, ['s0', 's1', 's2', 's4', 'board'])
    if (name === 'board') [fake.record(board), ...IDS.map(rec)].forEach((shape) => { shape.y += 7 })
    else {
      rec(name).y += 7
      if (written) userSet.set(name, relative(name)[1])
    }
  }

  for (let step = 0; step < STEPS && !result; step += 1) {
    await flush()
    const roll = r()
    if (roll < userChance) userEdits()
    else if (roll < userChance + stopChance / 4) controller.abort()
    else if (queue.length) await queue.shift()()
  }
  while (!result) {
    await flush()
    if (queue.length) await queue.shift()()
  }
  await running
  expect(broken, at).toEqual([])

  // inv_undo
  expect(fake.history.open, `${at}: open block`).toBe(0)
  expect(fake.history.begun, `${at}: one block`).toBeLessThanOrEqual(1)
  // inv_protected
  expect(relative('s5'), `${at}: token shape moved`).toEqual(kept.s5)
  if (kind === 'fix') expect(relative('s3'), `${at}: ignored shape moved`).toEqual(kept.s3)
  // inv_mine
  for (const [name, y] of userSet) expect(relative(name)[1], `${at}: the user's change of ${name}`).toBe(y)
  // inv_bounded and inv_better, on the plan
  expect(result.steps.length, `${at}: steps`).toBeLessThanOrEqual(2)
  if (kind === 'fix' && result.steps.length) {
    let last = result.before
    for (const s of result.steps) {
      expect(better(s.score, last), `${at}: a step that is not better`).toBe(true)
      last = s.score
    }
  }
  // inv_real
  if (result.status === 'applied' && !userSet.size && !result.unchecked) {
    if (kind === 'fix') expect(better(result.real, result.before), `${at}: kept, not better`).toBe(true)
    else expect(result.real[1], `${at}: kept, worse`).toBeLessThanOrEqual(result.before[1])
  }
  // inv_safe, on the real page
  if (result.status === 'applied' && !userSet.size && !result.unchecked) expect(onEdge(), `${at}: kept with harm`).toBe(false)
  if (result.why === 'not-better' || result.why === 'harm') {
    for (const w of written) {
      const name = IDS.find((n) => ids.get(n) === w.id)
      // a change the user made after the block was closed
      if (userSet.has(name)) continue
      // only what the plan wrote is put back
      for (const [i, key] of ['parentX', 'parentY'].entries()) if (w[key] !== undefined) expect(relative(name)[i], `${at}: put back`).toBe(before[name][i])
    }
  }

  if (result.status === 'applied') reached.add('applied')
  if (result.why === 'not-better') reached.add('put back')
  if (result.why === 'harm') reached.add('harm put back')
  if (result.status === 'applied' && refusals) reached.add('read again and applied')
  if (result.why === 'user-changed') reached.add("a user's change kept")
  if (result.steps.length === 2) reached.add('a full plan')
  if (result.status === 'stopped') reached.add('stopped')
  if (result.why === 'nothing-helps') reached.add('nothing helps')
  abandonAll()
}

describe('SRS-34 model srs34_fast_edit on the real code', () => {
  it(`SRS-34 AC-21: the invariants of the fix model hold on ${WALKS} seeded walks`, async () => {
    const reached = new Set()
    for (let seed = FIRST_SEED; seed < FIRST_SEED + WALKS; seed += 1) await walk(seed, reached)
    expect([...reached].sort()).toEqual(['a full plan', "a user's change kept", 'applied', 'harm put back', 'nothing helps', 'put back', 'read again and applied', 'stopped'])
  }, 60000)
})
