import { useEffect, useId, useRef, useState } from 'react'
import { useStore } from '@nanostores/react'
import { $usageLedger, $usageSummary } from '@/stores/usageStore'
import { $activeConversationId } from '@/stores/activeConversationStore'
import { formatCost } from '@/utils/usageLedger'
import { agentLabel, sourceLine, unknownNote } from '@/utils/usageLabels'
import styles from './SessionCost.module.css'

const tokens = (n) => new Intl.NumberFormat().format(n || 0)
/** NFR-4: calls and tokens on a second line, so the table fits 320 px. */
const details = (r) => `${r.calls} ${r.calls === 1 ? 'call' : 'calls'} · ${tokens(r.inputTokens)} in / ${tokens(r.outputTokens)} out tokens`

/**
 * SRS-14 FR-7: the conversation's cost next to the title (D-4), and a breakdown per agent.
 * Shown once the conversation has a ledger entry, or has messages from before SRS-14.
 */
function SessionCost() {
  const conversationId = useStore($activeConversationId)
  const ledger = useStore($usageLedger)
  const summary = useStore($usageSummary)
  const [open, setOpen] = useState(false)
  const buttonRef = useRef(null)
  const dialogRef = useRef(null)
  const dialogId = useId()
  const titleId = useId()

  useEffect(() => { setOpen(false) }, [conversationId])

  useEffect(() => {
    if (!open) return undefined
    dialogRef.current?.focus()
    const onDown = (e) => {
      if (!dialogRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  if (!conversationId || ledger.conversationId !== conversationId) return null
  if (summary.calls === 0 && !ledger.legacy) return null

  const opts = { estimated: summary.estimated, partial: summary.partial }
  const label = summary.calls === 0 ? '—' : formatCost(summary.cost, { ...opts, compact: true })
  const spoken = summary.calls === 0 ? 'no data' : formatCost(summary.cost, opts)
  const tooltip = summary.partial ? unknownNote(summary.unknownCalls) : 'Cost of this conversation'

  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      close()
    }
  }

  return (
    <div className={styles.wrap}>
      <button
        ref={buttonRef}
        type="button"
        className={styles.costButton}
        title={tooltip}
        aria-label={`Conversation cost: ${spoken}. Show the cost per agent`}
        aria-expanded={open}
        aria-controls={dialogId}
        onClick={() => setOpen(!open)}
      >
        {label}
      </button>
      {open && (
        <div
          id={dialogId}
          ref={dialogRef}
          role="dialog"
          aria-labelledby={titleId}
          tabIndex={-1}
          className={styles.dialog}
          onKeyDown={onKeyDown}
        >
          <h2 id={titleId} className={styles.title}>Cost of this conversation</h2>
          {summary.calls > 0 && (
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Agent</th>
                  <th scope="col" className={styles.num}>Cost</th>
                </tr>
              </thead>
              <tbody>
                {summary.agents.map((a) => (
                  <tr key={a.agentId}>
                    <th scope="row" className={styles.agent}>
                      <span>{agentLabel(a.agentId)}</span>
                      <span className={styles.rowNote}>{details(a)}</span>
                      {a.unknownCalls > 0 && <span className={styles.rowNote}>{unknownNote(a.unknownCalls)}</span>}
                    </th>
                    <td className={styles.num}>
                      {a.calls === a.unknownCalls
                        ? '—'
                        : formatCost(a.cost, { estimated: a.estimated, partial: a.unknownCalls > 0, precise: true })}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">
                    <span>Total</span>
                    <span className={styles.rowNote}>{details(summary)}</span>
                  </th>
                  <td className={styles.num}>
                    {formatCost(summary.cost, { estimated: summary.estimated, partial: summary.partial, precise: true })}
                  </td>
                </tr>
              </tfoot>
            </table>
          )}
          {summary.beautyReviewCost > 0 && (
            <p className={styles.note}>
              Agent answers to Page check: {formatCost(summary.beautyReviewCost, { precise: true })} (included above)
            </p>
          )}
          {summary.calls > 0 && sourceLine(summary) && <p className={styles.note}>{sourceLine(summary)}.</p>}
          {ledger.legacy && <p className={styles.note}>No cost data for earlier messages.</p>}
        </div>
      )}
    </div>
  )
}

export default SessionCost
