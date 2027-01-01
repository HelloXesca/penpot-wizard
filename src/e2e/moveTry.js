// E2E-only (SRS-36 section 5, T-9, plan parts 6.10 and 6.11): the panel's side of the tries. It builds the screens of a
// preset, moves them case by case and judges where everything stands.
// Reached through the `trial` command: { op: 'ds-move-try', step: 'fixture'|'run'|'away'|'mend'|'save'|'state' }.
import { browserSide, clearLog, readLog, run, trial } from './moveDiag.js'

// the first reading of each screen at rest; it outlives a reload
const REST = 'e2e-move-try-rest'
const AFTER_MS = 500
// many screens, or a save that is slow: longer than the usual wait for the plugin
const SLOW = { timeoutMs: 150000 }
const SHAPES = ['g22', 'g22full', 'g13', 'g33', 'gspan', 'flexfill', 'flextext', 'plain']
const LADDER = ['wait', 'same', 'cells', 'seat', 'place', 'gap']
const BOTH = ['all', 'rev']
// flex and plain, as they were confirmed in part 6.10
const UNGRIDDED = ['flexfill', 'flextext', 'plain']

const pause = (ms) => new Promise((r) => setTimeout(r, ms))

const both = (shapes) => shapes.flatMap((shape) => BOTH.map((order) => ({ shape, order })))
const permutations = (shape) => ['abc', 'acb', 'bac', 'bca', 'cab', 'cba'].map((o) => ({ shape, order: [...o] }))

const PRESETS = {
  // one unit per round, so that the screen is read after each
  each: () => SHAPES.map((shape) => ({ shape, order: 'each' })),
  shapes: () => both(SHAPES),
  orders: () => [...['g22', 'g22full', 'gspan', 'g33'].flatMap(permutations), ...both(UNGRIDDED)],
}

/** The cases of a preset, one screen each. */
export function casesOf(set) {
  if (!Object.hasOwn(PRESETS, String(set))) throw new Error(`set must be one of ${Object.keys(PRESETS).join(', ')}`)
  return PRESETS[set]().map((c, i) => ({ screen: `S${String(i + 1).padStart(2, '0')}`, ...c }))
}

const roundsOf = (order, names) => {
  if (Array.isArray(order)) return order.map((l) => names.filter((n) => n.endsWith(`/ ${l}`)))
  if (order === 'each') return names.map((n) => [n])
  if (order === 'rev') return [names.slice(-1), names.slice(0, -1)]
  return [names]
}

const near = (a, b) => Math.abs(a - b) <= 0.5
const cellOf = (c) => (c ? [c.row, c.column, c.rowSpan ?? 1, c.columnSpan ?? 1].join() : null)
const gist = (r) => r && { x: r.x, y: r.y, w: r.w, h: r.h, cell: cellOf(r.cell), i: r.i }
const sameRow = (a, b) => ['x', 'y', 'w', 'h'].every((k) => near(a[k], b[k])) && cellOf(a.cell) === cellOf(b.cell) && a.i === b.i

/** The layers that are not where they were. By name: a copy stands for its main. */
export function shifted(was, now) {
  const names = [...new Set([...was, ...now].map((r) => r.name))]
  return names.flatMap((name) => {
    const a = was.filter((r) => r.name === name)
    const b = now.filter((r) => r.name === name)
    return a.length === 1 && b.length === 1 && sameRow(a[0], b[0]) ? [] : [{ name, from: gist(a[0]), to: b.map(gist) }]
  })
}

const inside = (r, board) => !!r && !!board && r.p === board.id && r.x >= board.x - 0.5 && r.y >= board.y - 0.5
  && r.x + r.w <= board.x + board.w + 0.5 && r.y + r.h <= board.y + board.h + 0.5

/**
 * The judge, fixed before the run. P0 the screen was untouched (else the case is void), P1 every unit fixed, P2 every
 * child of the screen as before the run, P3 every moved main inside the home.
 */
export function judge({ first, before, after, moved, units = [], states = [] }) {
  const p0 = !shifted(first.children, before.children).length
  const p1 = units.length === moved.length && units.every((u) => u.outcome === 'fixed') && states.every((s) => s === 'done')
  const off = shifted(before.children, after.children)
  const outside = moved.filter((id) => !inside(after.homeChildren.find((r) => r.id === id), after.home))
  const p2 = !off.length
  const p3 = !outside.length
  return { p0, p1, p2, p3, pass: p0 && p1 && p2 && p3, void: !p0, shifted: off, outside }
}

const read = (name) => trial('ds-move-screen', { name })
const kept = () => JSON.parse(sessionStorage.getItem(REST) ?? '{}')
function rest(screen, reading) {
  const all = kept()
  if (!all[screen]) sessionStorage.setItem(REST, JSON.stringify({ ...all, [screen]: reading }))
  return all[screen] ?? reading
}

async function fixture({ set }) {
  const shapes = casesOf(set).map((c) => c.shape)
  sessionStorage.removeItem(REST)
  return trial('ds-move-fixture', { shapes }, SLOW)
}

async function oneCase(c, mode, first) {
  const before = await read(c.screen)
  const mains = first.children.filter((r) => r.main).sort((a, b) => a.name.localeCompare(b.name))
  const names = mains.map((r) => r.name)
  const units = []
  const rounds = []
  let after
  for (const round of roundsOf(c.order, names)) {
    const out = await run({ mode, rounds: [round] })
    clearLog()
    units.push(...out.rounds[0].units)
    await pause(AFTER_MS)
    after = await read(c.screen)
    rounds.push({ names: round, state: out.rounds[0].state, notice: out.rounds[0].notice, shifted: shifted(before.children, after.children) })
  }
  const nameOf = (id) => mains.find((r) => r.id === id)?.name ?? id
  const verdict = judge({ first, before, after, moved: mains.map((r) => r.id), units, states: rounds.map((r) => r.state) })
  return {
    ...c,
    units: units.map((u) => ({ ...u, name: nameOf(u.unit) })),
    rounds,
    ...verdict,
    ...(mode === 'places' && c.order === 'each' && { atRest: first.children }),
  }
}

/** Every case of a preset, or those from `from` up to `to`. */
async function runCases({ set, from = 0, to }) {
  const all = casesOf(set)
  // the first reading, before anything of this command moves
  const firsts = {}
  for (const c of all) firsts[c.screen] = rest(c.screen, await read(c.screen))
  const cases = []
  for (const c of all.slice(from, to)) cases.push(await oneCase(c, set === 'each' ? 'places' : 'waits', firsts[c.screen]))
  return { set, cases }
}

/** H: one kick after the other on the damaged state, until the screen and the home are right. */
async function ladder({ kicks = LADDER, before, ids, box }) {
  const steps = []
  for (const kick of kicks) {
    const out = await trial('ds-move-kick', { kick, ...ids, box })
    const now = await trial('ds-move-screen', { id: ids.screenId })
    const { p2, p3, shifted: off } = judge({ first: before, before, after: now, moved: [ids.unitId] })
    steps.push({ kick, healed: p2 && p3, inside: p3, shifted: off, errors: out.errors, layout: out.layout })
    if (p2 && p3) break
  }
  return steps
}

const stateNow = (before, now, unitId) => {
  const { p2, p3, shifted: off } = judge({ first: before, before, after: now, moved: [unitId] })
  return { inside: p3, right: p2, shifted: off }
}

/** D-B: the page changes right after the write; on return the kicks. */
async function away({ unit, kicks }) {
  const screen = unit.split(' / ')[0]
  const before = rest(screen, await read(screen))
  const unitId = before.children.find((r) => r.main && r.name === unit)?.id
  if (!unitId) throw new Error('unit not found')
  const out = await run({ mode: 'waits', rounds: [[unit]], arm: { unit, at: 'written', do: 'open-page', ms: 0, pageName: 'Copies A' } })
  clearLog()
  await pause(300)
  await trial('open-page', { id: before.pageId })
  const back = await read(screen)
  const copyId = back.children.find((r) => !r.main && r.name === unit)?.id ?? null
  const ids = { unitId, copyId, homeId: back.home.id, screenId: back.screen.id }
  const box = before.children.find((r) => r.id === unitId)
  const steps = await ladder({ kicks, before, ids, box })
  await pause(2000)
  return { unit, run: out.rounds[0], onReturn: stateNow(before, back, unitId), steps, later: stateNow(before, await read(screen), unitId) }
}

/** D-C: after a reload, with what the log kept in the browser and nothing else. */
async function mend({ kicks } = {}) {
  const log = readLog()
  const { known, ids: seen, last } = browserSide()
  if (!known) throw new Error('no log of a move is kept')
  const screen = known.name.split(' / ')[0]
  const now = await read(screen)
  const entry = log.find((e) => e.at === 'before' && e.n === last.n)
  // without a reading at rest: the main and its neighbours as the log saw them before the write
  const before = kept()[screen] ?? {
    ...now,
    children: [{ ...entry.main, name: known.name }, ...entry.others.map((r) => ({ ...r, name: now.children.find((c) => c.id === r.id)?.name ?? r.id }))],
  }
  const copyId = known.copyId ?? seen.copy ?? now.children.find((r) => !r.main && r.name === known.name)?.id ?? null
  const ids = { unitId: known.unit, copyId, homeId: seen.home, screenId: now.screen.id }
  return {
    needed: { box: known.box, parent: known.parent, cell: known.cell, index: entry.main.i, copyId },
    onReturn: stateNow(before, now, known.unit),
    steps: await ladder({ kicks, before, ids, box: known.box }),
  }
}

const STEPS = {
  fixture,
  run: runCases,
  away,
  mend,
  save: ({ n }) => trial('ds-move-save', { n }, SLOW),
  state: async ({ screen }) => {
    const reading = await read(screen)
    const first = kept()[screen]
    return { reading, shifted: first ? shifted(first.children, reading.children) : null }
  },
}

export async function moveTry({ step, v, ...args }) {
  // the variants of part 6.10 are out: there is one way to move a unit
  if (Object.keys(v ?? {}).length) throw new Error('unknown variant')
  if (!Object.hasOwn(STEPS, String(step))) throw new Error(`step must be one of ${Object.keys(STEPS).join(', ')}`)
  return STEPS[step](args)
}
