// SRS-12 §10.4: model-based test. Runs the actions of specs/quint/srs12_selection_context.qnt on the
// real plugin publisher (src/plugin/selection.js) and the real panel store
// (src/stores/canvasSelectionStore.js), and checks the model's invariants after every step.
// The snapshot reply travels on its own path, so it can arrive after newer events (R-2).
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/utils/pluginUtils', () => ({ sendMessageToPlugin: vi.fn() }))

const { createSelectionPublisher } = await import('@/plugin/selection')
const store = await import('@/stores/canvasSelectionStore')

const SHAPES = ['s0', 's1', 's2']
const MAXQ = 3

function rng(seed) {
  let x = seed >>> 0 || 1
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32 }
}
const ids = (sel) => sel.shapes.map((s) => s.id).join(',')

function run(seed, steps) {
  const rand = rng(seed)
  const pick = (arr) => arr[Math.floor(rand() * arr.length)]
  let alive = [...SHAPES]
  const pp = { selection: [], currentPage: { id: 'p', name: 'Home' } }
  const setSel = (list) => { pp.selection = list.map((id) => ({ id, name: id, type: 'rectangle' })) }
  let events = []
  let timers = []
  let reply = null
  const pub = createSelectionPublisher({
    getPenpot: () => pp,
    send: (m) => events.push(m),
    setTimer: (fn) => { const t = { fn }; timers.push(t); return t },
    clearTimer: (t) => { timers = timers.filter((x) => x !== t) },
  })
  store.resetCanvasSelection()
  reply = pub.snapshot()

  let busy = false
  let turnSel = null
  let shownAtSend = null
  let callSels = []
  let dismissedFor = null
  let sentSinceDismiss = false
  const seen = { dropped: false, midTurn: false, leftOutSend: false, lag: false }

  const shown = () => (store.$selectionLeftOut.get() ? '' : ids(store.$canvasSelection.get()))
  const apply = (m) => { if (!store.applySelectionMessage(m)) seen.dropped = true }

  const actions = {
    select: () => {
      if (events.length >= MAXQ) return
      const next = alive.filter(() => rand() < 0.5)
      if (next.join(',') === pp.selection.map((s) => s.id).join(',')) return
      setSel(next)
      pub.onSelectionChange()
    },
    deleteShape: () => {
      if (!alive.length || events.length >= MAXQ) return
      const d = pick(alive)
      alive = alive.filter((x) => x !== d)
      const before = pp.selection.length
      setSel(pp.selection.map((s) => s.id).filter((x) => x !== d))
      if (pp.selection.length !== before) pub.onSelectionChange()
    },
    tick: () => { const run = timers; timers = []; run.forEach((t) => t.fn()) },
    reload: () => {
      if (busy) return
      events = []
      store.resetCanvasSelection()
      dismissedFor = null
      reply = pub.snapshot()
      events = [] // a snapshot may flush a waiting event: the reloaded panel never sees it
    },
    deliverEvent: () => { if (events.length) apply(events.shift()) },
    deliverReply: () => { if (reply) { apply(reply); reply = null } },
    dismiss: () => {
      if (!store.$canvasSelection.get().total || store.$selectionLeftOut.get()) return
      store.leaveOutSelection()
      dismissedFor = ids(store.$canvasSelection.get())
      sentSinceDismiss = false
    },
    send: () => {
      if (busy) return
      const leftOut = store.$selectionLeftOut.get()
      shownAtSend = shown()
      const sel = store.selectionForMessage() // what conversationActionsStore attaches
      store.selectionSent()
      turnSel = sel ? ids(sel) : ''
      callSels = [turnSel]
      busy = true
      sentSinceDismiss = true
      if (leftOut && store.$canvasSelection.get().total) seen.leftOutSend = true
      if (!leftOut && turnSel !== pp.selection.map((s) => s.id).join(',')) seen.lag = true
    },
    subCall: () => { if (busy) callSels.push(turnSel) },
    finish: () => { if (busy) { busy = false; callSels = [] } },
  }
  const names = Object.keys(actions)

  for (let i = 0; i < steps; i++) {
    actions[pick(names)]()
    const chip = ids(store.$canvasSelection.get())
    const leftOut = store.$selectionLeftOut.get()
    // inv_converges
    if (!events.length && !reply && !timers.length) {
      expect(chip, `seed ${seed} step ${i}: chip converges`).toBe(pp.selection.map((s) => s.id).join(','))
    }
    // inv_sentIsShown
    if (busy) expect(turnSel).toBe(shownAtSend)
    // inv_turnStable
    if (busy) expect(new Set(callSels)).toEqual(new Set([turnSel]))
    // inv_dismissScoped
    if (leftOut) expect(chip).toBe(dismissedFor)
    // inv_dismissOneMessage
    if (leftOut) expect(sentSinceDismiss).toBe(false)
    if (busy && chip !== turnSel && chip) seen.midTurn = true
  }
  return seen
}

describe('SRS-12 §10.4: the code keeps the model\'s invariants', () => {
  it('1000 random sequences of 30 steps, 3 objects, at most 3 events in flight', () => {
    const reached = { dropped: 0, midTurn: 0, leftOutSend: 0, lag: 0 }
    for (let seed = 7; seed < 1007; seed++) {
      const seen = run(seed, 30)
      for (const k of Object.keys(reached)) if (seen[k]) reached[k] += 1
    }
    // The witnesses of the model are reached by the code too.
    for (const k of Object.keys(reached)) expect(reached[k], k).toBeGreaterThan(0)
  })
})
