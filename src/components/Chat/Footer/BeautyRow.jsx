import { useState, useRef, useEffect } from 'react'
import { useStore } from '@nanostores/react'
import { $beautyLint, $beautyView, $beautyPage, checkAgain } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { showListEnabled } from '@/utils/guardrailRouting'
import { isStandaloneMode } from '@/utils/standaloneUtils'
import { PAGE } from '@/assets/reviewTexts'
import { placesText } from '@/utils/fixActions'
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
  const toFocus = useRef(null) // 'first', or the request whose finding is not on screen yet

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

  const at = {
    selection: (lint.result?.scope.kind ?? lint.scope) === 'selection',
    pageName: lint.result?.scope.pageName || page.name,
    cut: view.scope.dropped > 0, // the lint keeps at most 300 findings
  }
  const hasResult = !!lint.result
  const counts = { issues: placesText(view.issues), warnings: placesText(view.warnings), hints: placesText(view.hints) }
  const anyHidden = view.ignored.length + view.ignoredGroups.length + view.dismissed.length > 0
  const hasBox = box.lines.length > 0
  const noFindings = view.issues.length + view.warnings.length + view.hints.length === 0
  const inSystem = view.health.warnings.length + view.health.hints.length
  const listable = hasResult || anyHidden || hasBox || inSystem > 0
  useEffect(() => $pageCheckRequest.listen((request) => {
    toFocus.current = request
    setAsked(request)
    setOpen(true)
  }), [])

  // The focus goes to the first control of the list, or (SRS-26 FR-4.3) to the finding asked for. A check may draw
  // that one later: it is awaited until the user moves the focus or closes the list.
  useEffect(() => {
    const list = listRef.current
    const wanted = toFocus.current
    if (!open || !wanted) return undefined
    if (!list) { // no result to list yet: wait, unless the user goes elsewhere meanwhile
      const drop = () => { toFocus.current = null }
      document.addEventListener('focusin', drop)
      return () => document.removeEventListener('focusin', drop)
    }
    const controls = (el) => el?.querySelector('button, input')
    // the finding itself, not its first button: that one fixes it, and a second Enter must change nothing
    const item = (el) => { el.tabIndex = -1; el.focus() }
    const found = () => [...list.querySelectorAll('[data-keys]')]
      .find((el) => el.dataset.keys.split(' ').some((k) => wanted.keys.includes(k)))
    const now = wanted === 'first' ? list : found()
    if (now) {
      toFocus.current = null
      if (now === list) controls(list)?.focus()
      else item(now)
      return undefined
    }
    controls(list)?.focus()
    const fallback = document.activeElement
    const stop = () => {
      observer.disconnect()
      document.removeEventListener('focusin', onFocusIn)
    }
    const done = () => { toFocus.current = null; stop() }
    const onFocusIn = (e) => { if (e.target !== fallback) done() }
    const observer = new MutationObserver(() => {
      const el = found()
      if (!el) return
      done()
      item(el)
    })
    observer.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-keys'] })
    document.addEventListener('focusin', onFocusIn)
    return stop
  }, [open, asked, listable])

  // SRS-24 FR-11.1: the row needs a lint rule with Show me
  if (!showListEnabled(v2) || isStandaloneMode) return null

  // SRS-24 FR-11.3: after a check that was cut off, the row says so and always opens the list
  const partial = !!view.scope.truncated
  const health = inSystem ? PAGE.healthCount(inSystem) : ''
  const full = noFindings ? PAGE.none({ ...at, health }) : `${PAGE.row({ ...at, counts })}${health}`
  const part = `${noFindings ? PAGE.partNone(at) : PAGE.partRow({ ...at, counts })}${health}`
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
      onClick={() => { toFocus.current = open ? null : 'first'; setAsked(null); setOpen(!open) }}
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
        {anyHidden || hasBox || partial || inSystem ? toggle(summary) : muted(summary)}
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
