import { useEffect, useRef } from 'react'
import { useStore } from '@nanostores/react'
import { $pendingApprovals, respondToApproval } from '@/stores/approvalStore'
import styles from './ToolApproval.module.css'

/**
 * PYA VULN-004, VULN-005: actions the agent may not take on its own. Each card waits for the
 * user's answer; the agent continues once it is given. Stopping the turn declines them. A new card
 * is scrolled into view, as the notices area of a small panel may hide it.
 * SRS-23 FR-2.12: a card with three answers takes the focus, on the card itself, so that no key
 * press that was meant for something else answers it.
 */
function ToolApproval() {
  const pending = useStore($pendingApprovals)
  if (!pending.length) return null

  return (
    <div className={styles.wrapper} role="region" aria-label="Actions waiting for your approval">
      {pending.map((request) => (
        <ApprovalCard key={request.id} request={request} />
      ))}
    </div>
  )
}

function ApprovalCard({ request }) {
  const cardRef = useRef(null)
  const before = useRef(null)
  const threeWay = Boolean(request.alwaysLabel)
  useEffect(() => {
    cardRef.current?.scrollIntoView?.({ block: 'start' })
    if (!threeWay) return
    before.current = document.activeElement
    cardRef.current?.focus({ preventScroll: true })
  }, [threeWay])

  const answer = (value) => {
    respondToApproval(request.id, value)
    if (!threeWay) return
    // Back to where the user was; the message box when that is gone.
    const was = before.current
    const back = was && was !== document.body && was.isConnected && !was.disabled ? was : document.querySelector('textarea')
    back?.focus()
  }

  return (
    <div
      ref={cardRef}
      tabIndex={threeWay ? -1 : undefined}
      className={styles.card}
      role="alertdialog"
      aria-labelledby={`${request.id}-title`}
      aria-describedby={`${request.id}-summary`}
    >
      <p id={`${request.id}-title`} className={styles.title}>
        {request.title ?? 'The agent wants to make a change that is hard to undo'}
      </p>
      <p id={`${request.id}-summary`} className={styles.summary}>{request.summary}</p>
      <div className={`${styles.buttons} ${threeWay ? styles.three : ''}`}>
        <button type="button" className={`${styles.button} ${styles.deny}`} onClick={() => answer(false)}>
          {request.denyLabel ?? 'Don’t allow'}
        </button>
        <button type="button" className={`${styles.button} ${styles.approve}`} onClick={() => answer(true)}>
          {request.approveLabel ?? 'Allow'}
        </button>
        {threeWay && (
          <button type="button" className={`${styles.button} ${styles.deny}`} onClick={() => answer('always')}>
            {request.alwaysLabel}
          </button>
        )}
      </div>
    </div>
  )
}

export default ToolApproval
