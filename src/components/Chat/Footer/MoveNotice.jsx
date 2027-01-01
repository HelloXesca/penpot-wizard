// SRS-36 FR-3: the question after an interrupted move, above the message box and on top of the design system view.
// On the start page it stands where the message box would be, and `bar` puts it on top of Settings and the history,
// which cover the page: it is on screen once.
// Closing it keeps the locks, so it returns. While the view is not on screen, the message box also gets what a run has to say.
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { useStore } from '@nanostores/react'
import { $dsMove, closeNotice, continueMove, goBack, ignoreMove, putBack } from '@/stores/dsMoveStore'
import { $isFileTreePanelOpen } from '@/stores/fileTreePanelStore'
import { $fileTreeView } from '@/stores/fileTreeStore'
import { $isSettingsPanelOpen } from '@/stores/settingsPanelStore'
import { $isConversationHistoryPanelOpen } from '@/stores/conversationHistoryPanelStore'
import { continueInView } from '@/components/FileTreePanel/planTheMove'
import RestoreAsk from '@/components/FileTreePanel/RestoreAsk'
import { resultText } from '@/utils/dsMove'
import { relocationBuilt } from '@/utils/relocationSwitch'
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

/** A focus on the button when it goes away, and not the whole message, goes to the first button left. */
function Leaving({ children }) {
  const span = useRef(null)
  useLayoutEffect(() => {
    const own = span.current
    return () => {
      const box = own.parentElement
      if (own.contains(document.activeElement)) queueMicrotask(() => box.querySelector('button')?.focus())
    }
  }, [])
  return <span ref={span} style={{ display: 'contents' }}>{children}</span>
}

/** FR-3.2 to FR-3.4. `stays` is what Ignore leaves, said before the click; `note` is about going back. */
function Answers({ can, stays, note, busy, next, inPanel }) {
  const id = useId()
  const [staysId, noteId] = [`${id}stays`, `${id}note`]
  const button = (label, onClick, describedBy) => (
    <button type="button" className={styles.noticeButton} aria-disabled={busy} aria-describedby={describedBy} onClick={() => { if (!busy) onClick() }}>{label}</button>
  )
  return (
    <>
      {can.go && <Leaving>{button(T.continue, inPanel ? continueMove : continueInView)}</Leaving>}
      {can.back && button(T.putBack, putBack, noteId)}
      {button(T.ignore, ignoreMove, stays ? staysId : undefined)}
      {stays && <span id={staysId}>{stays}</span>}
      {note && <span id={noteId}>{note}</span>}
      {can.restore && <RestoreAsk label={T.goBack} again={T.restoreAgain} onRestore={goBack} next={next} busy={busy} className={`${styles.noticeButton} ${styles.noticeQuiet}`} />}
    </>
  )
}

const inDialog = () => document.querySelector('[role="dialog"] :is([role="tab"][aria-selected="true"], [data-list])')

/** The question on top of a header panel: nothing of it while relocation is switched off. */
export function MoveBar() {
  return relocationBuilt() ? <div className={styles.barNotice}><MoveNotice bar next={inDialog} /></div> : null
}

export default function MoveNotice({ next, inPanel, bar }) {
  const move = useStore($dsMove)
  const { notice, state, run } = move
  const open = useStore($isFileTreePanelOpen)
  const view = useStore($fileTreeView)
  const [closedRun, setClosedRun] = useState(null)
  const settings = useStore($isSettingsPanelOpen)
  const history = useStore($isConversationHistoryPanelOpen)
  // the bar has only the question
  const away = !inPanel && !bar && !(open && view === 'system')
  const covered = !bar && !inPanel && (settings || history)
  const locked = OF_A_LOCK.includes(notice?.kind) && state !== 'running' && !covered
  const note = away && OF_A_RUN.includes(notice?.kind)
  // a choice of the home that was not saved stops the run too, and nothing else says it while the panel is away
  const stopped = state === 'failed' || (state === 'paused' && run.reason === 'home')
  const failed = away && stopped && run !== closedRun
  const busy = state === 'reading' || state === 'approved'
  return (
    <>
      {/* one live region at a time, with the text and no button: above the message box, or of the bar (NFR-3) */}
      {!inPanel && <div role="status" className={styles.srOnly}>{locked || note ? [notice.text, locked && notice.why].filter(Boolean).join(' ') : ''}</div>}
      <div className={locked || note ? styles.skillNotices : styles.idle}>
        {locked && (
          <Message text={notice.text} why={notice.why} said={!inPanel} onClose={closeNotice} next={next}>
            {notice.kind === 'interrupted' && <Answers can={notice.can} stays={notice.stays} note={notice.note} busy={busy} next={next} inPanel={inPanel} />}
          </Message>
        )}
        {/* a copy that waits is told again until it is gone, so it has no Close */}
        {note && <Message text={notice.text} said={!inPanel} onClose={notice.kind === 'rollback' ? null : closeNotice} next={next} />}
      </div>
      {!inPanel && !bar && (
        <div role="alert" className={failed ? styles.skillNotices : styles.idle}>
          {failed && <Message text={resultText(move)} onClose={() => setClosedRun(run)} next={next} />}
        </div>
      )}
    </>
  )
}
