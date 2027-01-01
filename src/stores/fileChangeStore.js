// SRS-3 FR-5.6: whether the wizard has been changing the file for a while, so that the panel warns against undo.
import { atom } from 'nanostores'

export const UNDO_WARNING_AFTER_MS = 3000

export const $undoWarning = atom(false)

let running = 0
let timer = null

/** Call when a script or a long tool starts; call the returned function when it ends (again does nothing). */
export function beginFileChange() {
  running += 1
  if (running === 1) timer = setTimeout(() => $undoWarning.set(true), UNDO_WARNING_AFTER_MS)
  let open = true
  return () => {
    if (!open) return
    open = false
    running -= 1
    if (running) return
    clearTimeout(timer)
    $undoWarning.set(false)
  }
}
