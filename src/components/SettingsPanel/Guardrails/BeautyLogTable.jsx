import { useState } from 'react'
import { useStore } from '@nanostores/react'
import { $beautyLogView, resetLog } from '@/stores/beautyLintStore'
import { logRows, reportText, pct } from '@/stores/beautyLog'
import { judgeLogRows, judgeRunSummary } from '@/utils/judgeLog'
import styles from './Guardrails.module.css'

const count = (n, share) => (share === null || share === undefined ? `${n}` : `${n} (${pct(share)})`)

/** SRS-15 FR-8.2: what was counted, kept in this browser. */
function BeautyLogTable() {
  const view = useStore($beautyLogView)
  const [all, setAll] = useState(false)
  const [copied, setCopied] = useState(null) // 'ok' | 'failed' | null
  const [confirm, setConfirm] = useState(false)
  const counts = all ? view.total : view.file
  const rows = logRows(counts)
  const judgeRows = judgeLogRows(counts)
  const runs = judgeRunSummary(counts)
  const text = reportText({ fileCounts: view.file, totalCounts: view.total, scoresKept: view.scores, date: new Date().toISOString().slice(0, 10) })

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('ok')
      setTimeout(() => setCopied(null), 2000)
    } catch {
      setCopied('failed')
    }
  }

  return (
    <div>
      <div className={styles.actionsRow}>
        <button type="button" className={styles.button} aria-pressed={!all} onClick={() => setAll(false)}>This file</button>
        <button type="button" className={styles.button} aria-pressed={all} onClick={() => setAll(true)}>All files</button>
      </div>
      {rows.length === 0 && judgeRows.length === 0 && !runs ? (
        <p className={styles.help}>Nothing counted yet. Counts appear as findings are shown.</p>
      ) : null}
      {rows.length > 0 && (
        <table className={styles.table}>
          <caption className={styles.visuallyHidden}>Beauty check log</caption>
          <thead>
            <tr>
              <th scope="col">Rule</th>
              <th scope="col">Shown</th>
              <th scope="col">Ignored</th>
              <th scope="col">Suggested</th>
              <th scope="col">Fixed by the agent</th>
              <th scope="col">Dismissed by the agent</th>
              <th scope="col">Restored by you</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.rule}-${r.level}`} data-testid="log-row">
                <th scope="row">{r.name} ({r.level}){r.candidate ? ' - candidate to turn off by default' : ''}</th>
                <td>{r.c.shown}</td>
                <td>{count(r.c.ignoredNotProblem + r.c.ignoredHide, r.shares.ignored)}</td>
                <td>{r.c.suggested}</td>
                <td>{r.c.fixedByAgent}</td>
                <td>{count(r.c.dismissedByAgent, r.shares.dismissedByAgent)}</td>
                <td>{r.c.restoredByUser}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {(runs || judgeRows.length > 0) && (
        <>
          <h5>Design judge</h5>
          {runs && (
            <ul className={styles.runList} data-testid="judge-runs">
              {runs.lines.map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
          {judgeRows.length > 0 && (
            <table className={styles.table}>
              <caption className={styles.visuallyHidden}>Design judge log</caption>
              <thead>
                <tr>
                  <th scope="col">Question</th>
                  <th scope="col">Asked</th>
                  <th scope="col">Signal</th>
                  <th scope="col">Settled</th>
                  <th scope="col">Given</th>
                  <th scope="col">Fixed by the agent</th>
                  <th scope="col">Dismissed by the agent</th>
                  <th scope="col">Restored by you</th>
                </tr>
              </thead>
              <tbody>
                {judgeRows.map((r) => (
                  <tr key={r.rule} className={styles.judgeRow} data-testid="judge-log-row">
                    <th scope="row">{r.name}{r.candidate ? ' - candidate to drop from the question set' : ''}</th>
                    <td data-label="Asked">{r.c.asked}</td>
                    <td data-label="Signal">{count(r.c.signal, r.shares.unsure === null ? null : 1 - r.shares.unsure)}</td>
                    <td data-label="Settled">{count(r.c.settled, r.shares.settled)}</td>
                    <td data-label="Given">{r.c.suggested}</td>
                    <td data-label="Fixed by the agent">{r.c.fixedByAgent}</td>
                    <td data-label="Dismissed by the agent">{count(r.c.dismissedByAgent, r.shares.dismissed)}</td>
                    <td data-label="Restored by you">{r.c.restoredByUser}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
      <div className={styles.actionsRow}>
        <button type="button" className={styles.button} onClick={copy}>Copy report</button>
        {copied === 'ok' && <span role="status">Copied</span>}
        {!confirm ? (
          <button type="button" className={styles.button} onClick={() => setConfirm(true)}>Reset</button>
        ) : (
          <span role="group" aria-label="Reset the log for all files?">
            Reset the log for all files?{' '}
            <button type="button" className={styles.button} onClick={() => { resetLog(); setConfirm(false) }}>Reset</button>
            <button type="button" className={styles.button} onClick={() => setConfirm(false)}>Cancel</button>
          </span>
        )}
      </div>
      {copied === 'failed' && (
        <>
          <p role="status">Couldn't copy. Select the text below.</p>
          <textarea className={styles.report} readOnly value={text} aria-label="Report" />
        </>
      )}
      <p className={styles.help}>Kept in this browser only. Never sent anywhere.</p>
    </div>
  )
}

export default BeautyLogTable
