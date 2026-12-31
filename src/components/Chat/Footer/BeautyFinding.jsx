import { useState, useRef, useEffect, useId, useContext } from 'react'
import { ExclamationCircleIcon, ExclamationTriangleIcon, LightBulbIcon, EyeIcon } from '@heroicons/react/24/outline'
import { ruleName } from '@/utils/beautyRulesInfo'
import { effectOf, IMPACT_TEXT } from '@/assets/findingTexts'
import { REVIEW } from '@/assets/reviewTexts'
import { showFinding, ignoreFinding, restoreIgnored, restoreDismissed } from '@/stores/beautyLintStore'
import { focusAfterRemoval } from './focusAfter'
import FixButton from './FixButton'
import { requestDraft } from '@/stores/messageDraftStore'
import { ShowNotice, useOpenPageId } from './findingContext'
import { $isStreaming } from '@/stores/streamingMessageStore'
import { useStore } from '@nanostores/react'
import { singleFixRequest } from '@/utils/beautySuggestions'
import { asksAgent, isReuseRule } from '@/utils/beautyRulesInfo'
import { askHealth } from './askHealth'
import { planTheMove } from '@/components/FileTreePanel/planTheMove'
import { MOVE_TEXTS } from '@/assets/moveTexts'
import { relocationBuilt } from '@/utils/relocationSwitch'
import { assetLabel } from '@/utils/reuseIgnore'
import styles from './BeautyRow.module.css'

// a message of the health rules ends with a full stop already
const bare = (s) => String(s ?? '').replace(/\.$/, '')

const ALL_ACTIONS = { show: true, ignore: true, restore: true }

/**
 * SRS-15 FR-5.3, FR-7, FR-22.2, SRS-24 FR-6.1: one finding. mode: 'open' | 'ignored' | 'dismissed'. SRS-24 FR-10.3,
 * FR-10.6: on the AI review card the source and "May be out of date" are left out (the card says them), `actions` says
 * which buttons it has, and `onNotice` takes what Show could not do. `keepFocus` (the list): the focus stays in the
 * list when the item goes away.
 */
function BeautyFinding({ finding, mode = 'open', actions = ALL_ACTIONS, hideSource = false, hideStale = false, onNotice, keepFocus = false }) {
  const [asking, setAsking] = useState(false)
  const firstChoice = useRef(null)
  const ignoreButton = useRef(null)
  const item = useRef(null)
  const titleId = useId()
  const name = finding.name ?? ruleName(finding)
  const openPageId = useOpenPageId()
  const notify = useContext(ShowNotice)
  const streaming = useStore($isStreaming)
  const { subject, action } = finding
  // SRS-26 FR-2.4: a finding about a library asset shows the library and the asset's folder, not a layer path
  const path = subject
    ? [subject.libraryName, ...String(subject.path ?? '').split('/').map((p) => p.trim()).filter(Boolean)].join(' \u203a ')
    : (finding.owner?.path ?? []).join(' \u203a ')
  const canShow = !subject || (subject.assetType === 'component' && !!subject.mainId)
  const otherPage = subject?.mainPageId && openPageId && subject.mainPageId !== openPageId
  const showReason = otherPage ? `Open page ${subject.mainPageName} to show this.` : null
  const layerName = finding.shapes?.[0]?.name
  const level = finding.shownLevel ?? finding.level // SRS-24 FR-6.7: a confirmed hint is listed as a Warning
  const judgement = level === 'judge' // SRS-16: a dismissed judgement of the design judge
  const effect = effectOf(finding)
  const [Icon, word, tone] = judgement ? [EyeIcon, 'Judgement', styles.hintIcon]
    : level === 'issue' ? [ExclamationCircleIcon, 'Issue', styles.warnIcon]
      : level === 'warning' ? [ExclamationTriangleIcon, 'Warning', styles.warnIcon]
        : [LightBulbIcon, 'Hint', styles.hintIcon]
  const source = finding.opinion ? 'Opinion, can be wrong'
    : finding.confirmed ? 'Measured. An AI review noticed it too.' : 'Measured'
  const tell = onNotice ?? notify
  const show = () => showFinding(finding, tell ? { notify: tell } : undefined)

  useEffect(() => {
    if (asking) firstChoice.current?.focus()
  }, [asking])

  const cancel = () => {
    setAsking(false)
    requestAnimationFrame(() => ignoreButton.current?.focus())
  }

  const change = (fn) => {
    const back = keepFocus ? focusAfterRemoval(item.current) : null
    fn()
    back?.()
  }
  const ignore = (reason) => change(() => ignoreFinding(finding, reason))

  const onGroupKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      cancel()
    }
  }

  return (
    <li className={styles.finding} data-testid="beauty-finding" data-keys={finding.key} aria-labelledby={titleId} ref={item}>
      <div className={styles.findingTop} id={titleId}>
        <Icon className={`${styles.icon} ${tone}`} aria-hidden="true" />
        <span>{name}</span>
        <span className={styles.level}>{word}</span>
        {finding.copies > 1 && <span className={styles.note}>in {finding.copies} copies</span>}
      </div>
      <div className={styles.path} title={path}><bdi>{path}</bdi></div>
      <p className={styles.findingText}><b>What:</b> {bare(finding.message)}.{finding.also?.map((s) => ` ${s}.`).join('')}</p>
      {effect && <p className={styles.findingText}><b>Why it matters:</b> {effect}</p>}
      {finding.impact && <p className={styles.findingText}><b>Impact:</b> {IMPACT_TEXT[finding.impact]}.</p>}
      {finding.fix?.text && <p className={styles.findingText}><b>Try:</b> {bare(finding.fix.text)}.</p>}
      {!judgement && !hideSource && <p className={styles.note}><span className={styles.visuallyHidden}>Source: </span>{source}</p>}
      {finding.stale && !hideStale && <span className={styles.tag}>May be out of date</span>}
      {finding.unconfirmed && <span className={styles.tag}>{REVIEW.unconfirmed}</span>}
      {finding.carried && <span className={styles.tag}>{REVIEW.carried}</span>}
      {mode === 'dismissed' && <p className={styles.note}>Reason: {finding.dismissReason}</p>}
      {mode === 'ignored' && <p className={styles.note}>{finding.ignoredReason === 'hide' ? 'Hidden for now' : 'Not a problem'}</p>}
      {mode === 'open' && action?.unavailable && <p className={styles.note}>{action.unavailable}</p>}
      {showReason && <p className={styles.note}>{showReason}</p>}
      <div className={styles.actions}>
        {mode === 'open' && !asking && (
          <>
            {finding.rule === 'H-1' && relocationBuilt() && (
              <button type="button" className={styles.smallButton} aria-label={`${MOVE_TEXTS.planMove}: ${name}`} onClick={(e) => planTheMove(e.currentTarget)}>{MOVE_TEXTS.planMove}</button>
            )}
            {action && !action.unavailable && <FixButton action={action} item={item} layerName={layerName} />}
            {(action?.unavailable || (!action && (isReuseRule(finding.rule) || asksAgent(finding)))) && (
              <button type="button" className={styles.smallButton} aria-disabled={streaming} title={streaming ? 'Wait for the agent to finish' : undefined} aria-label={`Ask the agent about ${name}`} onClick={() => { if (streaming) return; if (asksAgent(finding)) askHealth(finding, tell); else requestDraft(singleFixRequest(finding)) }}>
                Ask the agent
              </button>
            )}
            {action?.other && !action.other.unavailable && (
              <FixButton action={action.other} item={item} layerName={layerName} label={`Use ${assetLabel(action.other.asset)} instead`} />
            )}
            {actions.show && canShow && (
              <button type="button" className={styles.smallButton} aria-label={`Show ${name} in Penpot`} aria-disabled={!!showReason} title={showReason ?? undefined} onClick={() => { if (!showReason) show() }}>Show</button>
            )}
            {actions.ignore && <button type="button" ref={ignoreButton} className={styles.smallButton} aria-label={`Ignore ${name}`} onClick={() => setAsking(true)}>Ignore</button>}
          </>
        )}
        {mode === 'open' && asking && actions.ignore && (
          <div role="group" aria-label="Why ignore this finding?" className={styles.actions} onKeyDown={onGroupKeyDown}>
            <button type="button" ref={firstChoice} className={styles.choice} onClick={() => ignore('not-a-problem')}>Not a problem</button>
            <button type="button" className={styles.choice} onClick={() => ignore('hide')}>Hide for now</button>
            <button type="button" className={styles.choice} onClick={cancel}>Cancel</button>
          </div>
        )}
        {mode === 'ignored' && actions.restore && (
          <button type="button" className={styles.smallButton} onClick={() => change(() => restoreIgnored(finding.ignoreKey ?? finding.key))}>Restore</button>
        )}
        {mode === 'dismissed' && actions.restore && (
          <button type="button" className={styles.smallButton} onClick={() => change(() => restoreDismissed(finding.key))}>Restore</button>
        )}
      </div>
    </li>
  )
}

export default BeautyFinding
