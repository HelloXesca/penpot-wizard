import { XMarkIcon } from '@heroicons/react/24/outline'
import { REUSE_LINE } from '@/assets/reviewTexts'
import { closeReuseLine, openPageCheck } from '@/stores/reuseLineStore'
import styles from './ReuseLine.module.css'

/** SRS-26 FR-4.3: what this reply left that does not use the library, until the user closes it. */
function ReuseLine({ messageId, line }) {
  if (!line || line.closed) return null
  // the line goes away with the focus, so the focus moves first: to the message box, or to the reply while it is off
  const dismiss = (e) => {
    let to = document.querySelector('[data-message-box]:not(:disabled)')
    if (!to) {
      to = e.currentTarget.closest('p').parentElement
      to.tabIndex = -1
    }
    to.focus()
    closeReuseLine(messageId)
  }
  return (
    <p role="note" className={styles.line}>
      <span>{REUSE_LINE.text(line.count)}</span>
      <button type="button" className={styles.open} onClick={() => openPageCheck(line.keys)}>{REUSE_LINE.open}</button>
      <button type="button" className={styles.close} aria-label={REUSE_LINE.close} onClick={dismiss}>
        <XMarkIcon className={styles.icon} aria-hidden="true" />
      </button>
    </p>
  )
}

export default ReuseLine
