import { useStore } from '@nanostores/react'
import { $undoWarning } from '@/stores/fileChangeStore'
import styles from './UndoWarning.module.css'

export const UNDO_WARNING = "Please don't press undo in Penpot until the wizard is done. It would take back the change before this one, for good."

/** SRS-3 FR-5.6. The element stays, so that a screen reader announces the line when it appears. */
function UndoWarning() {
  const warn = useStore($undoWarning)
  return (
    <div role="status" className={warn ? styles.note : undefined} data-testid="undo-warning">
      {warn ? UNDO_WARNING : null}
    </div>
  )
}

export default UndoWarning
