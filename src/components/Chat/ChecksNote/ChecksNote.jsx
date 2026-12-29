import { useStore } from '@nanostores/react'
import { EyeIcon, ScaleIcon } from '@heroicons/react/24/outline'
import { $checksNoteShown, closeChecksNote } from '@/stores/checksNoteStore'
import { NOTE } from '@/assets/reviewTexts'
import styles from './ChecksNote.module.css'

/** The message box; while the agent answers it is disabled, so then the Page check row under it, else Stop. */
const focusAfterClose = () => {
  const target = document.querySelector('textarea[aria-label="Message"]:not([disabled])')
    ?? document.querySelector('[data-testid="beauty-row"] button')
    ?? document.querySelector('button[aria-label="Stop generating"]')
  target?.focus()
}

/** SRS-24 FR-12.4: "Two kinds of checks", until "Got it". It stands outside the scrolling chat. */
function ChecksNote() {
  const shown = useStore($checksNoteShown)
  if (!shown) return null

  const close = () => {
    closeChecksNote()
    focusAfterClose()
  }

  return (
    <aside className={styles.note} aria-labelledby="checks-note-title" data-testid="checks-note">
      <h2 id="checks-note-title" className={styles.title}>{NOTE.title}</h2>
      <p className={styles.line}>
        <EyeIcon aria-hidden="true" className={styles.icon} />
        <span><b>{NOTE.reviewName}</b> {NOTE.review}</span>
      </p>
      <p className={styles.line}>
        <ScaleIcon aria-hidden="true" className={styles.icon} />
        <span><b>{NOTE.pageName}</b> {NOTE.page}</span>
      </p>
      <button type="button" className={styles.button} onClick={close}>{NOTE.close}</button>
    </aside>
  )
}

export default ChecksNote
