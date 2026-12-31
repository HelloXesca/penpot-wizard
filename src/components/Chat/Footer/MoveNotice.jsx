// SRS-25 FR-5.16: an interrupted move, above the message box and on top of the design system view. Closing it
// keeps the record, so it returns. While the view is not on screen, the message box also gets what a run has to say.
import { useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '@nanostores/react'
import { $dsMove, closeNotice, finishMove, removeCopy } from '@/stores/dsMoveStore'
import { $isFileTreePanelOpen } from '@/stores/fileTreePanelStore'
import { $fileTreeView } from '@/stores/fileTreeStore'
import { finishInView } from '@/components/FileTreePanel/planTheMove'
import { resultText } from '@/utils/dsMove'
import { MOVE_TEXTS as T } from '@/assets/moveTexts'
import styles from './Footer.module.css'

const RECORD = ['interrupted', 'other']
const OF_A_RUN = ['rollback', 'kept', 'unchecked', 'refused', 'read', 'restore']

/** A focus the message had when it goes away goes to `next`. */
function Message({ text, why, actions = [], busy, onClose, next }) {
  const box = useRef(null)
  useLayoutEffect(() => {
    const own = box.current
    return () => { if (own.contains(document.activeElement)) next()?.focus() }
  }, [next])
  return (
    <div ref={box} className={styles.skillNotice}>
      <span>{text}</span>
      {why && <span>{why}</span>}
      {actions.map(([label, onClick]) => (
        <button key={label} type="button" className={styles.noticeButton} aria-disabled={busy} onClick={() => { if (!busy) onClick() }}>{label}</button>
      ))}
      {onClose && <button type="button" className={styles.noticeButton} aria-label={T.closeMessage} onClick={onClose}>{T.close}</button>}
    </div>
  )
}

export default function MoveNotice({ next, inPanel }) {
  const move = useStore($dsMove)
  const { notice, state, run } = move
  const open = useStore($isFileTreePanelOpen)
  const view = useStore($fileTreeView)
  const [closedRun, setClosedRun] = useState(null)
  const away = !inPanel && !(open && view === 'system')
  const record = RECORD.includes(notice?.kind) && state !== 'running'
  const note = away && OF_A_RUN.includes(notice?.kind)
  // a choice of the home that was not saved stops the run too, and nothing else says it while the panel is away
  const stopped = state === 'failed' || (state === 'paused' && run.reason === 'home')
  const failed = away && stopped && run !== closedRun
  const busy = state === 'reading' || state === 'approved'
  const interrupted = [[T.finish, inPanel ? finishMove : finishInView], [T.removeCopy, removeCopy]]
  return (
    <>
      <div role="status" className={record || note ? styles.skillNotices : styles.idle}>
        {record && (
          <Message text={notice.text} why={notice.why} busy={busy} onClose={closeNotice} next={next}
            actions={notice.kind === 'interrupted' ? interrupted : []} />
        )}
        {/* a copy that waits is told again until it is gone, so it has no Close */}
        {note && <Message text={notice.text} onClose={notice.kind === 'rollback' ? null : closeNotice} next={next} />}
      </div>
      {!inPanel && (
        <div role="alert" className={failed ? styles.skillNotices : styles.idle}>
          {failed && <Message text={resultText(move)} onClose={() => setClosedRun(run)} next={next} />}
        </div>
      )}
    </>
  )
}
