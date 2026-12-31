// SRS-36 FR-3: the question after an interrupted move, above the message box and on top of the design system view.
// Closing it keeps the locks, so it returns. While the view is not on screen, the message box also gets what a run has to say.
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '@nanostores/react'
import { $dsMove, closeNotice, continueMove, goBack, ignoreMove } from '@/stores/dsMoveStore'
import { $isFileTreePanelOpen } from '@/stores/fileTreePanelStore'
import { $fileTreeView } from '@/stores/fileTreeStore'
import { continueInView } from '@/components/FileTreePanel/planTheMove'
import RestoreAsk from '@/components/FileTreePanel/RestoreAsk'
import { resultText } from '@/utils/dsMove'
import { MOVE_TEXTS as T } from '@/assets/moveTexts'
import styles from './Footer.module.css'

const OF_A_LOCK = ['interrupted', 'other']
const OF_A_RUN = ['rollback', 'kept', 'unchecked', 'refused', 'read', 'restore', 'restored']

/** A focus the message had when it goes away goes to `next`. `said`: a live region reads the text already. */
function Message({ text, why, said, children, onClose, next }) {
  const box = useRef(null)
  useLayoutEffect(() => {
    const own = box.current
    return () => { if (own.contains(document.activeElement)) next()?.focus() }
  }, [next])
  return (
    <div ref={box} className={styles.skillNotice}>
      <span aria-hidden={said}>{text}</span>
      {why && <span aria-hidden={said}>{why}</span>}
      {children}
      {onClose && <button type="button" className={styles.noticeButton} aria-label={T.closeMessage} onClick={onClose}>{T.close}</button>}
    </div>
  )
}

/** FR-3.2 to FR-3.4. `stays` is what Ignore leaves missing, said before the click. */
function Answers({ stays, busy, next, inPanel }) {
  const id = useId()
  const button = (label, onClick, describedBy) => (
    <button type="button" className={styles.noticeButton} aria-disabled={busy} aria-describedby={describedBy} onClick={() => { if (!busy) onClick() }}>{label}</button>
  )
  return (
    <>
      {button(T.continue, inPanel ? continueMove : continueInView)}
      {button(T.ignore, ignoreMove, stays ? id : undefined)}
      {stays && <span id={id}>{stays}</span>}
      <RestoreAsk label={T.goBack} onRestore={goBack} next={next} busy={busy} className={`${styles.noticeButton} ${styles.noticeQuiet}`} />
    </>
  )
}

export default function MoveNotice({ next, inPanel }) {
  const move = useStore($dsMove)
  const { notice, state, run } = move
  const open = useStore($isFileTreePanelOpen)
  const view = useStore($fileTreeView)
  const [closedRun, setClosedRun] = useState(null)
  const away = !inPanel && !(open && view === 'system')
  const locked = OF_A_LOCK.includes(notice?.kind) && state !== 'running'
  const note = away && OF_A_RUN.includes(notice?.kind)
  // a choice of the home that was not saved stops the run too, and nothing else says it while the panel is away
  const stopped = state === 'failed' || (state === 'paused' && run.reason === 'home')
  const failed = away && stopped && run !== closedRun
  const busy = state === 'reading' || state === 'approved'
  return (
    <>
      {/* one live region for both places, with the text and no button: the one above the message box (NFR-3) */}
      {!inPanel && <div role="status" className={styles.srOnly}>{locked || note ? [notice.text, locked && notice.why].filter(Boolean).join(' ') : ''}</div>}
      <div className={locked || note ? styles.skillNotices : styles.idle}>
        {locked && (
          <Message text={notice.text} why={notice.why} said={!inPanel} onClose={closeNotice} next={next}>
            {notice.kind === 'interrupted' && <Answers stays={notice.stays} busy={busy} next={next} inPanel={inPanel} />}
          </Message>
        )}
        {/* a copy that waits is told again until it is gone, so it has no Close */}
        {note && <Message text={notice.text} said={!inPanel} onClose={notice.kind === 'rollback' ? null : closeNotice} next={next} />}
      </div>
      {!inPanel && (
        <div role="alert" className={failed ? styles.skillNotices : styles.idle}>
          {failed && <Message text={resultText(move)} onClose={() => setClosedRun(run)} next={next} />}
        </div>
      )}
    </>
  )
}
