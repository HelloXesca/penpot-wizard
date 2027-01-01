import { useState, useRef, useEffect, useId, useContext } from 'react'
import { ExclamationCircleIcon, ExclamationTriangleIcon, LightBulbIcon } from '@heroicons/react/24/outline'
import BeautyFinding from './BeautyFinding'
import { focusAfterRemoval } from './focusAfter'
import FixButton from './FixButton'
import { useStore } from '@nanostores/react'
import { requestDraft } from '@/stores/messageDraftStore'
import { $isStreaming } from '@/stores/streamingMessageStore'
import { bulkAction } from '@/utils/fixActions'
import { singleFixRequest } from '@/utils/beautySuggestions'
import { asksAgent } from '@/utils/beautyRulesInfo'
import { askHealth } from './askHealth'
import { planTheMove } from '@/components/FileTreePanel/planTheMove'
import { MOVE_TEXTS } from '@/assets/moveTexts'
import { relocationBuilt } from '@/utils/relocationSwitch'
import { ShowNotice, useOpenPageId } from './findingContext'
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
  const titleId = useId()
  const item = useRef(null)
  const firstChoice = useRef(null)
  const ignoreButton = useRef(null)
  const v = groupView(group)
  const streaming = useStore($isStreaming)
  const openPageId = useOpenPageId()
  const notify = useContext(ShowNotice)
  // SRS-25 FR-6.5: a health group shows all only when every main is on the open page
  const health = !!group.findings[0].area // it counts assets, not places
  const showable = !health || (!!v.showPageId && v.showPageId === openPageId)
  const bulk = mode === 'open' && (v.ignoreOnPage || health) ? bulkAction(group.findings) : null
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
    <li className={styles.finding} data-testid="beauty-group" data-keys={group.findings.map((f) => f.key).join(' ')} aria-labelledby={titleId} ref={item}>
      <div className={styles.findingTop} id={titleId}>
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
      {bulk?.unavailable && <p className={styles.note}>{bulk.unavailable}</p>}
      <div className={styles.actions}>
        {mode === 'open' && !asking && (
          <>
            {group.findings[0].rule === 'H-1' && relocationBuilt() && (
              <button type="button" className={styles.smallButton} aria-label={`${MOVE_TEXTS.planMove}: ${v.title}`} onClick={(e) => planTheMove(e.currentTarget)}>{MOVE_TEXTS.planMove}</button>
            )}
            {bulk && !bulk.unavailable && <FixButton action={bulk} item={item} />}
            {bulk?.unavailable && !asksAgent(group.findings[0]) && (
              <button type="button" className={styles.smallButton} aria-disabled={streaming} aria-label={`Ask the agent about ${v.name}`} onClick={() => { if (!streaming) requestDraft(singleFixRequest(group.findings)) }}>
                Ask the agent
              </button>
            )}
            {asksAgent(group.findings[0]) && (
              <button type="button" className={styles.smallButton} aria-disabled={streaming} aria-label={`Ask the agent about ${v.name}`} onClick={() => { if (!streaming) askHealth(group.findings, notify) }}>
                Ask the agent
              </button>
            )}
            {bulk?.other && !bulk.other.unavailable && <FixButton action={bulk.other} item={item} label={bulk.otherLabel} />}
            {showable && (
              <button type="button" className={styles.smallButton} aria-label={health ? `Show all ${v.countText}: ${v.name}` : PAGE.showAllLabel(v.name, v.countText)} onClick={() => showFindings(group.findings, notify ? { notify } : undefined)}>
                {health ? `Show all ${v.countText}` : PAGE.showAll(v.countText)}
              </button>
            )}
            <button type="button" ref={ignoreButton} className={styles.smallButton} aria-label={v.ignoreOnPage ? `${PAGE.ignoreOnPage}: ${v.name}, ${v.countText} places` : health ? `Ignore ${v.title}` : PAGE.ignoreGroupLabel(v.name, v.count)} onClick={() => setAsking(true)}>{v.ignoreOnPage ? PAGE.ignoreOnPage : 'Ignore'}</button>
          </>
        )}
        {mode === 'open' && asking && (
          <div role="group" aria-label={ask} className={styles.actions} onKeyDown={onChoiceKeyDown}>
            {v.ignoreOnPage && <p className={styles.note}>{ask}</p>}
            <button type="button" ref={v.ignoreOnPage ? null : firstChoice} className={styles.choice} onClick={() => ignore('not-a-problem')}>Not a problem</button>
            <button type="button" className={styles.choice} onClick={() => ignore('hide')}>Hide for now</button>
            <button type="button" ref={v.ignoreOnPage ? firstChoice : null} className={styles.choice} onClick={cancel}>Cancel</button>
          </div>
        )}
        {mode === 'ignored' && (
          <button type="button" className={styles.smallButton} onClick={() => change(() => restoreIgnoredMany(group.findings.map(keyOf)))}>
            {health ? 'Restore all' : PAGE.restoreAll(v.count)}
          </button>
        )}
        <button type="button" className={styles.linkButton} aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => setOpen(!open)}>
          {health ? (open ? 'Hide the list' : v.listLabel) : (open ? PAGE.hidePlaces : PAGE.listPlaces(v.countText))}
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
