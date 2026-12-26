import { useState, useRef, useEffect } from 'react'
import { ExclamationTriangleIcon, LightBulbIcon, EyeIcon } from '@heroicons/react/24/outline'
import { ruleName } from '@/utils/beautyRulesInfo'
import { effectOf } from '@/assets/findingTexts'
import { showFinding, ignoreFinding, restoreIgnored, restoreDismissed } from '@/stores/beautyLintStore'
import styles from './BeautyRow.module.css'

/** SRS-15 FR-5.3, FR-7, FR-22.2, SRS-24 FR-6.1: one finding. mode: 'open' | 'ignored' | 'dismissed'. */
function BeautyFinding({ finding, mode = 'open' }) {
  const [asking, setAsking] = useState(false)
  const firstChoice = useRef(null)
  const ignoreButton = useRef(null)
  const name = ruleName(finding)
  const path = (finding.owner?.path ?? []).join(' \u203a ')
  const warning = finding.level === 'warning'
  const judgement = finding.level === 'judge' // SRS-16: a judgement of the design judge
  const effect = effectOf(finding)
  const Icon = judgement ? EyeIcon : warning ? ExclamationTriangleIcon : LightBulbIcon

  useEffect(() => {
    if (asking) firstChoice.current?.focus()
  }, [asking])

  const cancel = () => {
    setAsking(false)
    requestAnimationFrame(() => ignoreButton.current?.focus())
  }

  const onGroupKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      cancel()
    }
  }

  return (
    <li className={styles.finding} data-testid="beauty-finding">
      <div className={styles.findingTop}>
        <Icon className={`${styles.icon} ${warning && !judgement ? styles.warnIcon : styles.hintIcon}`} aria-hidden="true" />
        <span className={styles.visuallyHidden}>{judgement ? 'Judgement' : warning ? 'Warning' : 'Hint'}</span>
        <span>{name}</span>
        {finding.copies > 1 && <span className={styles.note}>in {finding.copies} copies</span>}
      </div>
      <div className={styles.path} title={path}><bdi>{path}</bdi></div>
      <p className={styles.findingText}><b>What:</b> {finding.message}.</p>
      {effect && <p className={styles.findingText}><b>Why it matters:</b> {effect}</p>}
      {finding.fix?.text && <p className={styles.findingText}><b>Try:</b> {finding.fix.text}.</p>}
      {!judgement && <p className={styles.note}><span className={styles.visuallyHidden}>Source: </span>Measured</p>}
      {finding.stale && <span className={styles.tag}>May be out of date</span>}
      {mode === 'dismissed' && <p className={styles.note}>Reason: {finding.dismissReason}</p>}
      {mode === 'ignored' && <p className={styles.note}>{finding.ignoredReason === 'hide' ? 'Hidden for now' : 'Not a problem'}</p>}
      <div className={styles.actions}>
        {mode === 'open' && !asking && (
          <>
            <button type="button" className={styles.smallButton} aria-label={`Show ${name} in Penpot`} onClick={() => showFinding(finding)}>Show</button>
            <button type="button" ref={ignoreButton} className={styles.smallButton} onClick={() => setAsking(true)}>Ignore</button>
          </>
        )}
        {mode === 'open' && asking && (
          <div role="group" aria-label="Why ignore this finding?" className={styles.actions} onKeyDown={onGroupKeyDown}>
            <button type="button" ref={firstChoice} className={styles.choice} onClick={() => ignoreFinding(finding, 'not-a-problem')}>Not a problem</button>
            <button type="button" className={styles.choice} onClick={() => ignoreFinding(finding, 'hide')}>Hide for now</button>
            <button type="button" className={styles.choice} onClick={cancel}>Cancel</button>
          </div>
        )}
        {mode === 'ignored' && (
          <button type="button" className={styles.smallButton} onClick={() => restoreIgnored(finding.key)}>Restore</button>
        )}
        {mode === 'dismissed' && (
          <button type="button" className={styles.smallButton} onClick={() => restoreDismissed(finding.key)}>Restore</button>
        )}
      </div>
    </li>
  )
}

export default BeautyFinding
