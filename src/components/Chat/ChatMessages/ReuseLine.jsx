import { XMarkIcon } from '@heroicons/react/24/outline'
import { REUSE_LINE } from '@/assets/reviewTexts'
import { closeReuseLine, openPageCheck } from '@/stores/reuseLineStore'
import styles from './ReuseLine.module.css'

/** SRS-26 FR-4.3: what this reply left that does not use the library, until the user closes it. */
function ReuseLine({ messageId, line }) {
  if (!line || line.closed) return null
  return (
    <p role="note" className={styles.line}>
      <span>{REUSE_LINE.text(line.count)}</span>
      <button type="button" className={styles.open} onClick={() => openPageCheck(line.keys)}>{REUSE_LINE.open}</button>
      <button type="button" className={styles.close} aria-label={REUSE_LINE.close} onClick={() => closeReuseLine(messageId)}>
        <XMarkIcon className={styles.icon} aria-hidden="true" />
      </button>
    </p>
  )
}

export default ReuseLine
