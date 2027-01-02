// SRS-3 FR-5.6: whether the wizard has been changing the file for a while, so that the panel warns against undo.
import { atom } from 'nanostores'
import { PluginMessageType } from '@/types/types'
import { isFromPluginHost } from '@/utils/messageSource'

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
