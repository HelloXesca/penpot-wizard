import { useEffect, useRef, useState } from 'react'
import { useStore } from '@nanostores/react'
import {
  $projectIndex,
  $projectPrivacy,
  closePrivacyNotice,
  markPrivacyShown,
  retryIndex,
  warmProjectIndex,
} from '@/stores/projectIndexStore'
import { projectSearchOn } from '@/projectSearch/switch'
import { PRIVACY_TEXT, PRIVACY_TEXTS, PROGRESS_TEXTS } from '@/projectSearch/uiTexts'
import styles from './ProjectSearchBar.module.css'

/** A first build shorter than this shows no line, so that nothing flickers. */
export const PROGRESS_DELAY_MS = 300

const STATUS_ID = 'project-search-status'

/** A button that goes away leaves the focus on the message box, or on the status while the box is off. */
function focusBack() {
  const box = document.querySelector('textarea')
  if (box && !box.disabled) box.focus()
  else document.getElementById(STATUS_ID)?.focus()
}

const nameOf = (source) => (source.kind === 'file' ? PROGRESS_TEXTS.thisFile : source.name)

/**
 * SRS-23 FR-5.1, FR-5.4: above the message box, the privacy text (once) and the progress or failure
 * of the first index build. `covered`: a panel lies over the chat, so nothing here is seen.
 */
function ProjectSearchBar({ covered = false }) {
  const on = projectSearchOn()
  useEffect(() => {
    if (on) warmProjectIndex()
  }, [on])
  if (!on) return null
  return (
    <>
      <PrivacyNotice covered={covered} />
      <Progress />
    </>
  )
}

/** After the browser has painted, so that a panel opened in the same commit is already over the chat. */
function afterPaint(run) {
  let timer = null
  const frame = requestAnimationFrame(() => {
    timer = setTimeout(run, 0)
  })
  return () => {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
}

/**
 * The text counts as shown once it is painted, on a visible page with nothing over it (FR-5.4). It lies
 * in an area that scrolls, so its end, the button, must also have been in view.
 */
function PrivacyNotice({ covered }) {
  const value = useStore($projectPrivacy)
  const closed = value === 'closed-1'
  const end = useRef(null)
  useEffect(() => {
    if (closed || covered) return undefined
    let cancel = () => {}
    let inView = typeof IntersectionObserver === 'undefined' // then only the paint can be checked
    const seen = () => {
      cancel()
      cancel = afterPaint(() => {
        if (inView && document.visibilityState === 'visible') markPrivacyShown()
      })
    }
    let observer = null
    if (!inView) {
      // clipping by the scrolling area counts: an entry is in view only where it can be seen
      observer = new IntersectionObserver((entries) => {
        inView = entries.at(-1).intersectionRatio >= 0.9
        if (inView) seen()
      }, { threshold: [0, 0.9] })
      observer.observe(end.current)
    }
    seen()
    document.addEventListener('visibilitychange', seen)
    return () => {
      cancel()
      observer?.disconnect()
      document.removeEventListener('visibilitychange', seen)
    }
  }, [closed, covered])
  if (closed) return null

  const close = () => {
    closePrivacyNotice()
    focusBack()
  }
  return (
    <section className={styles.privacy} role="region" aria-labelledby="project-search-privacy">
      <h2 id="project-search-privacy" className={styles.title}>{PRIVACY_TEXTS.heading}</h2>
      <p className={styles.line}>{PRIVACY_TEXT}</p>
      <p className={styles.line}>{PRIVACY_TEXTS.again}</p>
      <button ref={end} type="button" className={styles.button} onClick={close}>{PRIVACY_TEXTS.button}</button>
    </section>
  )
}

/** Short catch-ups after an edit show nothing. */
function Progress() {
  const { sources } = useStore($projectIndex)
  const building = sources.filter((s) => s.phase === 'indexing' && !s.indexed)
  // while a retry is pending there is nothing for the user to do
  const failed = sources.filter((s) => s.phase === 'failed' && !s.retrying)
  const busy = building.length > 0
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!busy) return undefined
    const timer = setTimeout(() => setSlow(true), PROGRESS_DELAY_MS)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [busy])

  return (
    <div className={styles.status} id={STATUS_ID} tabIndex={-1}>
      {/* always present, so that a screen reader announces what appears in it */}
      <div role="status">
        {busy && slow && building.map((s) => (
          <p key={s.key} className={styles.progress}>{PROGRESS_TEXTS.indexing(nameOf(s), s.progress)}</p>
        ))}
        {failed.map((s) => (
          <p key={s.key} className={styles.progress}>
            {s.indexed ? PROGRESS_TEXTS.failedAgain(nameOf(s)) : PROGRESS_TEXTS.failed(nameOf(s))}
          </p>
        ))}
      </div>
      {failed.map((s) => (
        <button
          key={s.key}
          type="button"
          className={styles.button}
          aria-label={`${PROGRESS_TEXTS.retry}: ${nameOf(s)}`}
          onClick={() => {
            retryIndex(s.key)
            focusBack()
          }}
        >
          {PROGRESS_TEXTS.retry}
        </button>
      ))}
    </div>
  )
}

export default ProjectSearchBar
