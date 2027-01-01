import { useStore } from '@nanostores/react'
import { $textFitLines } from '@/stores/textFitLineStore'
import styles from './ReuseLine.module.css'

/** SRS-40 FR-3.2: the texts this turn left that do not fit. */
function TextFitLine({ messageId }) {
  const line = useStore($textFitLines)[messageId]
  return line ? <p role="note" className={styles.line}>{line}</p> : null
}

export default TextFitLine
