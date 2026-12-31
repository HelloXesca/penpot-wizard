// E2E-only (SRS-25 section 7.3, plan part 6.9): the panel's side of the log of a move. It keeps the entries the plugin
// sends in the sessionStorage of the test origin, so that they outlive a reload, and runs one try of the test.
// Reached through the `trial` command: { op: 'ds-move-diag', step: 'run'|'after-reload'|'read'|'clear'|'state'|'signal' }.
import { sendMessageToPlugin } from '@/utils/pluginUtils.js'
import { isFromPluginHost } from '@/utils/messageSource.js'
import { $dsMove, __setDsMoveTransport, approve, makePlan, startRun, toggleUnit } from '@/stores/dsMoveStore.js'
import { ClientQueryType } from '@/types/types'
import { relocationTrial } from './moveTrial.js'

const KEY = 'e2e-move-log:'
const FULL = `${KEY}full`
// set while a run is on: it stays when the tab is reloaded in the middle of one
const RUNNING = 'e2e-move-run'
const LATE_WAIT_MS = 2200

export const trial = async (op, args = {}, options) => {
  const res = await sendMessageToPlugin('E2E_TRIALS', { op, ...args }, options)
  if (!res?.success) throw new Error(res?.message ?? `The trial op ${op} failed.`)
  return res.payload
}

const numbers = () => Array.from({ length: sessionStorage.length }, (_, i) => sessionStorage.key(i))
  .filter((k) => k.startsWith(KEY) && k !== FULL)
  .map((k) => Number(k.slice(KEY.length)))
  .sort((a, b) => a - b)

export const readLog = () => numbers().map((n) => JSON.parse(sessionStorage.getItem(KEY + n)))
const isFull = () => !!sessionStorage.getItem(FULL)

export function clearLog() {
  for (const n of numbers()) sessionStorage.removeItem(KEY + n)
  sessionStorage.removeItem(FULL)
  sessionStorage.removeItem(RUNNING)
}

// once the storage is full nothing more is kept, so that the log has no holes in the middle
function store(entry) {
  if (isFull()) return
  try {
    sessionStorage.setItem(KEY + ((numbers().at(-1) ?? -1) + 1), JSON.stringify(entry))
  } catch {
    try {
      sessionStorage.setItem(FULL, '1')
    } catch {
      // not even that fits
    }
  }
}

// the tester's listener in the Penpot page reloads or clicks a page when it gets this
const signal = () => window.parent.postMessage({ type: 'E2E_MOVE_NOW' }, '*')

/** Keeps what the plugin logs, from the start of the panel on. Returns how to stop. */
export function startMoveLogSink() {
  const listen = (event) => {
    if (!isFromPluginHost(event) || event.data?.type !== 'E2E_MOVE_LOG') return
    store(event.data.payload)
    if (event.data.payload?.signal) signal()
  }
  window.addEventListener('message', listen)
  return () => window.removeEventListener('message', listen)
}

/** One run of the store per round; a round names the units it moves, null all of them. */
export async function run({ mode = 'places', rounds = [null], arm }) {
  await trial('ds-testfile')
  // a panel that was reloaded can be given the same command again: it must not move twice, nor lose what is kept
  if (sessionStorage.getItem(RUNNING) || numbers().length || isFull()) throw new Error("a log is kept or a run did not end: take it, then send step 'clear'")
  sessionStorage.setItem(RUNNING, '1')
  let sent = []
  const out = []
  try {
    await trial('ds-move-log', { mode, arm })
    await relocationTrial({ on: true })
    __setDsMoveTransport(async (type, payload) => {
      const t = performance.now()
      const res = await sendMessageToPlugin(type, payload)
      const { fixed, skipped, failed, unknown, why } = res?.payload ?? {}
      const outcome = Object.entries({ fixed, skipped, failed, unknown }).find(([, ids]) => ids?.length)?.[0]
      if (type === ClientQueryType.MOVE_UNIT) sent.push({ unit: payload.target.id, ms: Math.round(performance.now() - t), outcome, why: why ?? res?.payload?.reason })
      return res
    })
    for (const names of rounds) {
      sent = []
      await makePlan()
      const { plan } = $dsMove.get()
      if (names) for (const u of plan?.units ?? []) if (u.on !== names.includes(u.name)) toggleUnit(u.id)
      approve()
      await startRun()
      const { state, notice } = $dsMove.get()
      const waits = readLog().filter((e) => e.at === 'wait')
      for (const s of sent) s.waits = waits.filter((e) => e.u === s.unit).map(({ k, result, ms }) => ({ k, result, ms }))
      out.push({ state, notice: notice?.kind ?? null, units: sent })
    }
    // the late reads are timers of the plugin
    if (mode === 'late') await new Promise((r) => setTimeout(r, LATE_WAIT_MS))
  } finally {
    __setDsMoveTransport(null)
    sessionStorage.removeItem(RUNNING)
    await trial('ds-move-log', { mode: 'off' })
  }
  return { mode, rounds: out, log: readLog(), full: isFull() }
}

/** What a record kept in the browser would have known, from the entries stored before the reload. */
export function browserSide() {
  // a late read belongs to the unit before the one in progress
  const kept = readLog().filter((e) => e.at !== 'reload' && e.at !== 'late')
  const last = kept.at(-1) ?? null
  // the entry of a failed check holds its layers under `measured`
  const seen = kept.map((e) => ({ ...e, ...e.measured })).filter((e) => 'main' in e).at(-1)
  const before = kept.find((e) => e.at === 'before' && e.n === last?.n)
  return {
    last,
    ids: seen ? { copy: seen.copy?.id, main: seen.main?.id, parent: seen.parent?.id, home: seen.home?.id } : {},
    known: before ? {
      unit: before.u, name: before.name, copyId: seen?.n === last.n ? seen.copy?.id ?? null : null,
      box: before.main && { x: before.main.x, y: before.main.y, w: before.main.w, h: before.main.h },
      parent: before.main?.p, cell: before.main?.cell,
    } : null,
  }
}

/** Without a record the layers are asked for by the ids of the log; null is "not there". */
async function lookFor(ids) {
  const wanted = Object.entries(ids).filter(([, id]) => id)
  const found = wanted.length ? (await trial('ds-move-state', { ids: wanted.map(([, id]) => id) })).layers : []
  return Object.fromEntries(['copy', 'main', 'parent', 'home'].map((key) => {
    const i = wanted.findIndex(([k]) => k === key)
    return [key, i < 0 ? 'not looked for' : found[i].at]
  }))
}

/** LOG-4: what the record held after a reload, where the copy stood and which action the store chose. */
async function afterReload() {
  await trial('ds-testfile')
  const state0 = await trial('ds-move-state')
  const browser = browserSide()
  const layers = state0.record ? null : await lookFor(browser.ids)
  let back = false
  __setDsMoveTransport((type, payload) => {
    back ||= type === ClientQueryType.MOVE_BACK
    return sendMessageToPlugin(type, payload)
  })
  let notice
  try {
    // it looks for an interrupted move, as opening the plugin would
    notice = (await relocationTrial({ on: true })).notice
  } finally {
    __setDsMoveTransport(null)
  }
  const action = (notice === 'other' && 'other') || (notice === 'interrupted' && 'ask') || (back ? 'clear' : 'none')
  const entry = {
    at: 'reload', record: state0.record, copy: layers ? layers.copy : state0.copy, action, notice, layers,
    browser: { last: browser.last, ...browser.known }, state0, state1: await trial('ds-move-state'),
  }
  store(entry)
  // in the reply also when the storage had no room for it
  return { entry, log: readLog(), full: isFull() }
}

const STEPS = {
  run,
  'after-reload': afterReload,
  read: () => ({ log: readLog(), full: isFull() }),
  clear: () => {
    clearLog()
    return { log: [] }
  },
  state: ({ ids }) => trial('ds-move-state', { ids }),
  signal: () => {
    signal()
    return { sent: true }
  },
}

export async function moveDiag({ step, ...args }) {
  if (!Object.hasOwn(STEPS, String(step))) throw new Error(`step must be one of ${Object.keys(STEPS).join(', ')}`)
  return STEPS[step](args)
}
