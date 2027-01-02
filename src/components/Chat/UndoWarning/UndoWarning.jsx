import { useStore } from '@nanostores/react'
import { $cutWait, $joined, $undoWarning, $unsaved } from '@/stores/fileChangeStore'
import styles from './UndoWarning.module.css'

export const UNDO_WARNING = "Please don't press undo in Penpot until the wizard is done. It would take back the change before this one, for good."

// SRS-37 FR-5.3: `seconds` is fixed for the whole wait, so the line is announced once
export const CUT_WAIT = (seconds) => `The last run was cut off. Please wait about ${seconds} seconds, until this line goes, before you undo or draw in Penpot. The wizard waits too.`
// SRS-37 FR-5.5
export const UNDO_AND_UNSAVED = "Still working, not saved yet. Until this line goes, don't undo, and don't close or reload Penpot. Undo would take back the change before this one, for good."
export const UNSAVED = "This work is not saved yet. Please don't close or reload Penpot until this line goes."

/** SRS-3 FR-5.6, SRS-37 FR-5.3, FR-5.5: one line. The element stays, so that a screen reader announces it. */
function UndoWarning() {
  const cut = useStore($cutWait)
  const warn = useStore($undoWarning)
  const unsaved = useStore($unsaved)
  const joined = useStore($joined)
  const text = (cut && CUT_WAIT(cut))
    || (joined && UNDO_AND_UNSAVED)
    || (warn && UNDO_WARNING)
    || (unsaved && UNSAVED)
    || null
  return (
    <div role="status" className={text ? styles.note : undefined} data-testid="undo-warning">
      {text}
    </div>
  )
}

export default UndoWarning
