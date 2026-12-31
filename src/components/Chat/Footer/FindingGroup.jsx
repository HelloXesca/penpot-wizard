import { useState, useRef, useEffect, useId } from 'react'
import { ExclamationCircleIcon, ExclamationTriangleIcon, LightBulbIcon } from '@heroicons/react/24/outline'
import BeautyFinding from './BeautyFinding'
import { focusAfterRemoval } from './focusAfter'
import { groupView } from '@/utils/findingGroups'
import { IMPACT_TEXT } from '@/assets/findingTexts'
import { PAGE } from '@/assets/reviewTexts'
import { showFindings, ignoreFindings, ignoreGroupOnPage, restoreIgnoredMany } from '@/stores/beautyLintStore'
import styles from './BeautyRow.module.css'

/** SRS-24 FR-11.4: two or more places of one rule as one item. mode: 'open' | 'ignored'. */
function FindingGroup({ group, mode = 'open' }) {
  const [asking, setAsking] = useState(false)
  const [open, setOpen] = useState(false) // kept while the group stays in the list, so it survives a re-check
  const listId = useId()
  const item = useRef(null)
  const firstChoice = useRef(null)
  const ignoreButton = useRef(null)
  const v = groupView(group)
  const [Icon, word, tone] = v.level === 'issue' ? [ExclamationCircleIcon, 'Issue', styles.warnIcon]
    : v.level === 'warning' ? [ExclamationTriangleIcon, 'Warning', styles.warnIcon]
      : [LightBulbIcon, 'Hint', styles.hintIcon]
  const keyOf = (f) => (mode === 'ignored' ? f.ignoreKey ?? f.key : f.key)

  useEffect(() => {
    if (asking) firstChoice.current?.focus()
  }, [asking])

  const cancel = () => {
    setAsking(false)
    requestAnimationFrame(() => ignoreButton.current?.focus())
  }

  const onChoiceKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      cancel()
    }
  }

  /** A change that takes this item out of its section keeps the focus in the list. */
  const change = (fn) => {
    const back = focusAfterRemoval(item.current)
    fn()
    back()
  }
  const ignore = (reason) => change(() => (v.ignoreOnPage ? ignoreGroupOnPage(group, reason) : ignoreFindings(group.findings, reason)))
  const ask = v.ignoreOnPage ? PAGE.ignoreOnPageAsk : PAGE.ignoreGroupAsk

  return (
    <li className={styles.finding} data-testid="beauty-group" ref={item}>
      <div className={styles.findingTop}>
        <Icon className={`${styles.icon} ${tone}`} aria-hidden="true" />
        <span>{v.title}</span>
        <span className={styles.level}>{word}</span>
      </div>
      <p className={styles.findingText}><b>What:</b> {v.what}{v.range ? ` ${v.range}` : ''}</p>
      {v.effect && <p className={styles.findingText}><b>Why it matters:</b> {v.effect}</p>}
      {v.impact && <p className={styles.findingText}><b>Impact:</b> {IMPACT_TEXT[v.impact]}.</p>}
      {v.fix && <p className={styles.findingText}><b>Try:</b> {v.fix}</p>}
      <p className={styles.note}><span className={styles.visuallyHidden}>Source: </span>{v.source}</p>
      {v.stale && <span className={styles.tag}>May be out of date</span>}
      {mode === 'ignored' && <p className={styles.note}>{v.reason === 'hide' ? 'Hidden for now' : 'Not a problem'}</p>}
      <div className={styles.actions}>
        {mode === 'open' && !asking && (
          <>
            <button type="button" className={styles.smallButton} aria-label={PAGE.showAllLabel(v.name, v.countText)} onClick={() => showFindings(group.findings)}>
              {PAGE.showAll(v.countText)}
            </button>
            <button type="button" ref={ignoreButton} className={styles.smallButton} aria-label={v.ignoreOnPage ? `${PAGE.ignoreOnPage}: ${v.name}, ${v.countText} places` : PAGE.ignoreGroupLabel(v.name, v.count)} onClick={() => setAsking(true)}>{v.ignoreOnPage ? PAGE.ignoreOnPage : 'Ignore'}</button>
          </>
        )}
        {mode === 'open' && asking && (
          <div role="group" aria-label={ask} className={styles.actions} onKeyDown={onChoiceKeyDown}>
            {v.ignoreOnPage && <p className={styles.note}>{ask}</p>}
            <button type="button" ref={firstChoice} className={styles.choice} onClick={() => ignore('not-a-problem')}>Not a problem</button>
            <button type="button" className={styles.choice} onClick={() => ignore('hide')}>Hide for now</button>
            <button type="button" className={styles.choice} onClick={cancel}>Cancel</button>
          </div>
        )}
        {mode === 'ignored' && (
          <button type="button" className={styles.smallButton} onClick={() => change(() => restoreIgnoredMany(group.findings.map(keyOf)))}>
            {PAGE.restoreAll(v.count)}
          </button>
        )}
        <button type="button" className={styles.linkButton} aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => setOpen(!open)}>
          {open ? PAGE.hidePlaces : PAGE.listPlaces(v.countText)}
        </button>
      </div>
      {open && (
        <ul id={listId} className={styles.items}>
          {group.findings.map((f) => <BeautyFinding key={keyOf(f)} finding={f} mode={mode} keepFocus />)}
        </ul>
      )}
    </li>
  )
}

export default FindingGroup
