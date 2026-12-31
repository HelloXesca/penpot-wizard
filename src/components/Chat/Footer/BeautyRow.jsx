import { useState, useRef, useEffect } from 'react'
import { useStore } from '@nanostores/react'
import { $beautyLint, $beautyView, $beautyPage, checkAgain } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { showListEnabled } from '@/utils/guardrailRouting'
import { isStandaloneMode } from '@/utils/standaloneUtils'
import { PAGE } from '@/assets/reviewTexts'
import { $pageCheckRequest } from '@/stores/reuseLineStore'
import BeautyList from './BeautyList'
import { useAiBox } from './useAiBox'
import styles from './BeautyRow.module.css'

/** SRS-15 FR-5.1, SRS-24 FR-11.2: the Page check row under the message box. */
function BeautyRow({ focusMessageBox }) {
  const lint = useStore($beautyLint)
  const view = useStore($beautyView)
  const page = useStore($beautyPage)
  const v2 = useStore($guardrailsV2)
  const box = useAiBox()
  const [open, setOpen] = useState(false)
  const [asked, setAsked] = useState(null) // SRS-26 FR-4.3: what the line under a reply wants to see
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
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => $pageCheckRequest.listen((request) => {
    setAsked(request)
    setOpen(true)
  }), [])

  useEffect(() => {
    if (!open) return
    const list = listRef.current
    const first = asked && [...list?.querySelectorAll('[data-keys]') ?? []]
      .find((el) => el.dataset.keys.split(' ').some((k) => asked.keys.includes(k)))
    ;(first ?? list)?.querySelector('button, input')?.focus()
  }, [open, asked])

  // SRS-24 FR-11.1: the row needs a lint rule with Show me
  if (!showListEnabled(v2) || isStandaloneMode) return null

  const hasResult = !!lint.result
  const anyHidden = view.ignored.length + view.ignoredGroups.length + view.dismissed.length > 0
  const hasBox = box.lines.length > 0
  const noFindings = view.issues.length + view.warnings.length + view.hints.length === 0
  const listable = hasResult || anyHidden || hasBox
  const at = {
    selection: (lint.result?.scope.kind ?? lint.scope) === 'selection',
    pageName: lint.result?.scope.pageName || page.name,
    cut: view.scope.dropped > 0, // the lint keeps at most 300 findings
  }
  // SRS-24 FR-11.3: after a check that was cut off, the row says so and always opens the list
  const partial = !!view.scope.truncated
  const full = noFindings ? PAGE.none(at) : PAGE.row({ ...at, counts: view.counts })
  const part = noFindings ? PAGE.partNone(at) : PAGE.partRow({ ...at, counts: view.counts })
  const summary = partial ? part : full

  const toggle = (text) => (
    <button
      type="button"
      ref={buttonRef}
      className={styles.rowButton}
      aria-expanded={open}
      aria-controls="beauty-list"
      aria-label={PAGE.openList(text)}
      title={text}
      onClick={() => { setAsked(null); setOpen(!open) }}
    >
      {text}
    </button>
  )
  const again = (text = PAGE.checkAgain) => (
    <button type="button" className={styles.linkButton} onClick={() => checkAgain()}>{text}</button>
  )
  // a state text with the old counts next to it; with no result the state text itself opens the list, so that
  // nothing says "no findings" about a page that was not measured
  const muted = (text) => <span className={styles.muted} title={text}>{text}</span>
  const state = (text, action = null) => {
    if (!listable) return <>{muted(text)}{action}</>
    if (!hasResult) return <>{toggle(text)}{action}</>
    return <>{muted(text)}{action}{toggle(summary)}</>
  }

  let content
  if (lint.status === 'waiting') {
    content = state(PAGE.waiting)
  } else if (lint.status === 'failed') {
    content = state(PAGE.failed(at), again(PAGE.tryAgain))
  } else if (!hasResult) {
    content = state(PAGE.checking(at))
  } else if (noFindings) {
    content = (
      <>
        {anyHidden || hasBox || partial ? toggle(summary) : muted(summary)}
        {again()}
      </>
    )
  } else content = toggle(summary)

  return (
    <div
      className={styles.row}
      data-testid="beauty-row"
      ref={rowRef}
      aria-busy={lint.status === 'checking' && hasResult ? 'true' : undefined}
      onKeyDown={(e) => { if (open && e.key === 'Escape') { e.preventDefault(); close() } }}
    >
      {content}
      {open && listable && (
        <BeautyList
          key={asked?.n ?? 0}
          ref={listRef}
          focusKeys={asked?.keys}
          onClose={close}
          onAsk={() => { setOpen(false); focusMessageBox?.() }}
          // the card takes the focus, so it is not moved back to the row
          onShowInChat={() => setOpen(false)}
        />
      )}
    </div>
  )
}

export default BeautyRow
