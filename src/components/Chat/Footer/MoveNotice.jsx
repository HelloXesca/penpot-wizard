// SRS-25 FR-5.16: an interrupted move, above the message box and on top of the design system view. Closing it
// keeps the record, so it returns.
import { useLayoutEffect, useRef } from 'react'
import { useStore } from '@nanostores/react'
import { $dsMove, closeNotice, finishMove, removeCopy } from '@/stores/dsMoveStore'
import { MOVE_TEXTS as T } from '@/assets/moveTexts'
import styles from './Footer.module.css'

/** A focus the message had when it goes away goes to `next`. */
function Message({ notice, busy, next }) {
  const box = useRef(null)
  useLayoutEffect(() => {
    const own = box.current
    return () => { if (own.contains(document.activeElement)) next()?.focus() }
  }, [next])
  const action = (label, onClick, name) => (
    <button type="button" className={styles.noticeButton} aria-label={name} aria-disabled={busy} onClick={() => { if (!busy) onClick() }}>{label}</button>
  )
  return (
    <div ref={box} className={styles.skillNotice}>
      <span>{notice.text}</span>
      {notice.why && <span>{notice.why}</span>}
      {notice.kind === 'interrupted' && (
        <>
          {action(T.finish, finishMove)}
          {action(T.removeCopy, removeCopy)}
        </>
      )}
      <button type="button" className={styles.noticeButton} aria-label={T.closeMessage} onClick={closeNotice}>{T.close}</button>
    </div>
  )
}

export default function MoveNotice({ next }) {
  const { notice, state } = useStore($dsMove)
  const shown = ['interrupted', 'other'].includes(notice?.kind) && state !== 'running'
  if (!shown) return null
  return (
    <div role="status" className={styles.skillNotices}>
      <Message notice={notice} busy={state === 'reading' || state === 'approved'} next={next} />
    </div>
  )
}
