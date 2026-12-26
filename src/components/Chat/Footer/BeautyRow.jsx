import { useState, useRef, useEffect } from 'react'
import { useStore } from '@nanostores/react'
import { $beautyLint, $beautyView, checkAgain } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { showListEnabled, showWanted } from '@/utils/guardrailRouting'
import { isStandaloneMode } from '@/utils/standaloneUtils'
import BeautyList from './BeautyList'
import styles from './BeautyRow.module.css'

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

/** SRS-15 FR-5.1, SRS-24 FR-6.8: the beauty check row under the message box. */
function BeautyRow({ focusMessageBox }) {
  const lint = useStore($beautyLint)
  const view = useStore($beautyView)
  const v2 = useStore($guardrailsV2)
  const [open, setOpen] = useState(false)
  const rowRef = useRef(null)
  const buttonRef = useRef(null)
  const listRef = useRef(null)

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }

  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => {
      if (rowRef.current && !rowRef.current.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    listRef.current?.querySelector('button, input')?.focus()
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  if (!showListEnabled(v2) || isStandaloneMode) return null

  const { issues = 0, warnings, hints } = view.counts
  // SRS-24 FR-6.8: with Lint off the row holds Opinion findings only, and no lint state
  const lintShown = showWanted(v2, 'lint')
  const hasResult = !!lint.result
  // SRS-24 FR-9.5: the lines of the judge are in the list, so they open it too
  const anyHidden = view.ignored.length + view.dismissed.length + view.info.length > 0
  const noFindings = issues + warnings + hints === 0
  // with no lint result (failed or still waiting) there may be Opinion cards to open
  const listable = hasResult || !lintShown || !noFindings || anyHidden
  const counts = `${issues > 0 ? `${plural(issues, 'issue')}, ` : ''}${plural(warnings, 'warning')}, ${plural(hints, 'hint')}`
  const summary = noFindings ? 'Beauty check: no findings' : `Beauty check: ${counts}`
  const label = noFindings
    ? 'Beauty check, no findings, open the list'
    : `Beauty check, ${counts}, open the list`

  const toggleButton = (
    <button
      type="button"
      ref={buttonRef}
      className={styles.rowButton}
      aria-expanded={open}
      aria-controls="beauty-list"
      aria-label={label}
      onClick={() => setOpen(!open)}
    >
      {summary}
    </button>
  )
  const again = (text = 'Check again') => (
    <button type="button" className={styles.linkButton} onClick={() => checkAgain()}>{text}</button>
  )

  let content
  if (!lintShown) {
    content = noFindings && !anyHidden ? <span className={styles.muted}>{summary}</span> : toggleButton
  } else if (lint.status === 'waiting') {
    // the button stays, so the open list keeps a focus target for Escape (FR-5.5)
    content = (
      <>
        <span className={styles.muted}>Checking after the agent finishes</span>
        {listable && toggleButton}
      </>
    )
  } else if (lint.status === 'failed') {
    content = (
      <>
        <span className={styles.muted}>Beauty check failed</span>
        {again()}
        {listable && toggleButton}
      </>
    )
  } else if (!hasResult) {
    content = (
      <>
        <span className={styles.muted}>Checking…</span>
        {listable && toggleButton}
      </>
    )
  }
  else if (noFindings && !anyHidden) {
    content = (
      <>
        <span className={styles.muted}>{summary}</span>
        {again()}
      </>
    )
  } else content = toggleButton

  return (
    <div
      className={styles.row}
      data-testid="beauty-row"
      ref={rowRef}
      aria-busy={lintShown && lint.status === 'checking' && hasResult ? 'true' : undefined}
      onKeyDown={(e) => { if (open && e.key === 'Escape') { e.preventDefault(); close() } }}
    >
      {content}
      {open && listable && (
        <BeautyList ref={listRef} onClose={close} onAsk={() => { setOpen(false); focusMessageBox?.() }} />
      )}
    </div>
  )
}

export default BeautyRow
