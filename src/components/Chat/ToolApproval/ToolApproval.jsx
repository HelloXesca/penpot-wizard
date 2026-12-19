import { useStore } from '@nanostores/react'
import { $pendingApprovals, respondToApproval } from '@/stores/approvalStore'
import styles from './ToolApproval.module.css'

/**
 * PYA VULN-004, VULN-005: actions the agent may not take on its own. Each card waits for the
 * user's answer; the agent continues once it is given. Stopping the turn declines them.
 */
function ToolApproval() {
  const pending = useStore($pendingApprovals)
  if (!pending.length) return null

  return (
    <div className={styles.wrapper} role="region" aria-label="Actions waiting for your approval">
      {pending.map((request) => (
        <div key={request.id} className={styles.card} role="alertdialog" aria-labelledby={`${request.id}-title`}>
          <p id={`${request.id}-title`} className={styles.title}>
            {request.title ?? 'The agent wants to make a change that is hard to undo'}
          </p>
          <p className={styles.summary}>{request.summary}</p>
          <div className={styles.buttons}>
            <button
              type="button"
              className={`${styles.button} ${styles.deny}`}
              onClick={() => respondToApproval(request.id, false)}
            >
              {request.denyLabel ?? 'Don’t allow'}
            </button>
            <button
              type="button"
              className={`${styles.button} ${styles.approve}`}
              onClick={() => respondToApproval(request.id, true)}
            >
              {request.approveLabel ?? 'Allow'}
            </button>
          </div>
        </div>
      ))}
    </div>
  )
}

export default ToolApproval
