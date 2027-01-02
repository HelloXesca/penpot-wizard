// SRS-3 FR-5.6: whether the wizard has been changing the file for a while, so that the panel warns against undo.
// SRS-37 FR-5.3: whether writes wait after a cut run. FR-5.5: whether the work may not be saved yet.
import { atom } from 'nanostores'
import { PluginMessageType } from '@/types/types'
import { isFromPluginHost } from '@/utils/messageSource'

export const UNDO_WARNING_AFTER_MS = 3000

export const $undoWarning = atom(false)

// SRS-37 FR-5.5: Penpot saves only after 2.5 to 3 s without changes
export const UNSAVED_AFTER_MS = 10000
export const SAVE_GAP_MS = 3000
export const SAVED_AFTER_MS = 4000
export const $unsaved = atom(false)
// Both lines were on: they stay one until the writes end, so that scripts that follow each other do not make the
// text change (and a screen reader read it) every few seconds
export const $joined = atom(false)

let running = 0
let timer = null
let streak = false // writes with no gap of SAVE_GAP_MS
let due = false // the streak is older than UNSAVED_AFTER_MS
let showTimer = null
let gapTimer = null
let hideTimer = null

function writingStarts() {
  clearTimeout(gapTimer)
  clearTimeout(hideTimer)
  if (!streak) {
    streak = true
    due = false
    $joined.set(false)
    $unsaved.set(false) // Penpot saved in the gap: the line of the writes before it is over
    // A write that has just ended in time says nothing: the line comes if another follows within the gap
    showTimer = setTimeout(() => {
      due = true
      if (running) $unsaved.set(true)
    }, UNSAVED_AFTER_MS)
  } else if (due) $unsaved.set(true)
}

function writingEnds() {
  gapTimer = setTimeout(() => {
    streak = false
    $joined.set(false)
    clearTimeout(showTimer)
  }, SAVE_GAP_MS)
  hideTimer = setTimeout(() => $unsaved.set(false), SAVED_AFTER_MS)
}

/** Call when a script or a long tool starts; call the returned function when it ends (again does nothing). */
export function beginFileChange() {
  running += 1
  if (running === 1) {
    timer = setTimeout(() => $undoWarning.set(true), UNDO_WARNING_AFTER_MS)
    writingStarts()
  }
  let open = true
  return () => {
    if (!open) return
    open = false
    running -= 1
    if (running) return
    clearTimeout(timer)
    $undoWarning.set(false)
    writingEnds()
  }
}

const join = () => {
  if ($undoWarning.get() && $unsaved.get()) $joined.set(true)
}
$undoWarning.listen(join)
$unsaved.listen(join)

// A second source beside the calls: the plugin says while an undo block of ours is open, which can be longer than
// the call that opened it (a script that timed out) and covers fixes started from the panel.
let held = null
if (typeof window !== 'undefined') {
  window.addEventListener('message', (event) => {
    if (!isFromPluginHost(event)) return // PYA VULN-010
    const { type, payload } = event.data ?? {}
    if (type !== PluginMessageType.UNDO_HELD) return
    if (payload?.held) held ??= beginFileChange()
    else {
      held?.()
      held = null
    }
  })
}

// SRS-37 FR-5.3: after a cut run no write is sent until Penpot has freed the block the stopped plugin left
export const CUT_WAIT_MS = 25000
/** The seconds the line names, fixed once; 0 when nothing waits. */
export const $cutWait = atom(0)
const waiting = new Set()
let turnStopped = false // a Stop, until the next turn starts
const resolveWaiting = (go) => {
  for (const done of [...waiting]) done(go)
}

export function beginCutWait(ms) {
  const wait = Math.min(Math.max(Number(ms) || 0, 0), CUT_WAIT_MS)
  if (!wait) return
  $cutWait.set(Math.ceil(wait / 5000) * 5)
  setTimeout(() => {
    $cutWait.set(0)
    resolveWaiting(true)
  }, wait)
}

export const writesHeld = () => $cutWait.get() > 0

/** Resolves true when the write may be sent, false when it was stopped. A write of the panel is not one of a turn. */
export function holdWrite(signal, fromPanel = false) {
  if (signal?.aborted) return Promise.resolve(false)
  if (!writesHeld()) return Promise.resolve(true)
  // A write of a stopped turn that starts only now (an image that arrives late) must not go out after the wait
  if (turnStopped && !fromPanel) return Promise.resolve(false)
  return new Promise((resolve) => {
    const done = (go) => {
      waiting.delete(done)
      signal?.removeEventListener('abort', stop)
      resolve(go)
    }
    const stop = () => done(false)
    waiting.add(done)
    signal?.addEventListener('abort', stop)
  })
}

/** Stop: what waits is dropped, and what the stopped turn starts later too. The wait goes on. */
export const stopHeldWrites = () => {
  turnStopped = true
  resolveWaiting(false)
}
/** A new turn starts. */
export const allowTurnWrites = () => {
  turnStopped = false
}

// The plugin says in the panel's address how long is left
if (typeof window !== 'undefined') beginCutWait(new URLSearchParams(window.location.search).get('cut'))
