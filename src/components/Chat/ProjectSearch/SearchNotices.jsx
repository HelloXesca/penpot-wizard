import { useState } from 'react'
import { MAX_NOTICE_NAMES } from '@/projectSearch/notices'
import { NOTICE_TEXTS } from '@/projectSearch/uiTexts'
import styles from './SearchNotices.module.css'

/** SRS-23 FR-5.2, FR-5.3: what the searches of one reply missed, under its text. */
function SearchNotices({ notice }) {
  if (!notice) return null
  const { partial, checked = [], failed, unreadYet, unconnected, listsUnreadable, unreadLibraries, unreadMore } = notice
  return (
    <div className={styles.notices}>
      {partial && (
        <p role="note" className={styles.notice}>
          {[NOTICE_TEXTS.partial(partial), ...checked.map((c) => NOTICE_TEXTS.lastChecked(c.name, c.minutes))].join(' ')}
        </p>
      )}
      {failed && <p role="note" className={styles.notice}>{NOTICE_TEXTS.notRead(failed)}</p>}
      {unreadYet && <p role="note" className={styles.notice}>{NOTICE_TEXTS.unreadYet(unreadYet)}</p>}
      {unconnected && <Unconnected {...unconnected} />}
      {listsUnreadable && <p role="note" className={styles.notice}>{NOTICE_TEXTS.listsUnreadable}</p>}
      {unreadLibraries && <p role="note" className={styles.notice}>{NOTICE_TEXTS.unreadLibraries(unreadLibraries, unreadMore)}</p>}
    </div>
  )
}

/** With more than five libraries: five names, the total, and a button for the rest. */
function Unconnected({ names, total }) {
  const [all, setAll] = useState(false)
  const long = names.length > MAX_NOTICE_NAMES
  const visible = long && !all ? names.slice(0, MAX_NOTICE_NAMES) : names
  return (
    <div role="note" className={styles.notice}>
      <span>{NOTICE_TEXTS.unconnected(visible, total)}</span>
      {long && (
        <button type="button" className={styles.more} aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? NOTICE_TEXTS.showFewer : (total > names.length ? NOTICE_TEXTS.showMore : NOTICE_TEXTS.showAll)(names.length)}
        </button>
      )}
    </div>
  )
}

export default SearchNotices
