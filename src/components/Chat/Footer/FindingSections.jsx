import { useId, useState } from 'react'
import BeautyFinding from './BeautyFinding'
import FindingGroup from './FindingGroup'
import { focusAfterRemoval } from './focusAfter'
import { restoreGroupOnPage } from '@/stores/beautyLintStore'
import { groupFindings } from '@/utils/findingGroups'
import { PAGE } from '@/assets/reviewTexts'
import { placesText } from '@/utils/fixActions'
import styles from './BeautyRow.module.css'

const LIMIT = 20

/**
 * SRS-24 FR-11.4: the heading counts places; the limit is one of rows, and a group is one row. A row that holds one of
 * `wanted` (finding keys, SRS-26 FR-4.3) is drawn past the limit too.
 */
export function Section({ title, items, mode = 'open', grouped = true, wanted, children }) {
  const rows = grouped ? groupFindings(items) : items.map((f) => ({ id: f.key, findings: [f] }))
  const drawn = rows.filter((row, i) => i < LIMIT || (wanted && row.findings.some((f) => wanted.includes(f.key))))
  const rest = items.length - drawn.reduce((n, row) => n + row.findings.length, 0)
  return (
    <>
      <h3 className={styles.heading} tabIndex={-1}>{title} ({placesText(items)})</h3>
      {children}
      <ul className={styles.items}>
        {drawn.map(({ id, findings }) => {
          if (findings.length > 1) return <FindingGroup key={id} group={{ id, findings }} mode={mode} />
          const [f] = findings
          return <BeautyFinding key={mode === 'ignored' ? f.ignoreKey ?? f.key : f.key} finding={f} mode={mode} keepFocus />
        })}
      </ul>
      {rest > 0 && <p className={styles.note}>{PAGE.moreRows(rest)}</p>}
    </>
  )
}

/** SRS-26 FR-4.5: one row for each "Ignore on this page" of this page. */
export function IgnoredGroups({ rows }) {
  const id = useId()
  if (!rows.length) return null
  const restore = (e, key) => {
    const back = focusAfterRemoval(e.currentTarget.closest('li'))
    restoreGroupOnPage(key)
    back()
  }
  return (
    <ul className={styles.items}>
      {rows.map((r) => (
        <li key={r.key} className={styles.finding} data-testid="ignored-group" aria-labelledby={`${id}${r.key}`}>
          <span id={`${id}${r.key}`} className={styles.findingText}>{PAGE.ignoredGroupRow(r.label, r.count)}</span>
          <div className={styles.actions}>
            <button type="button" className={styles.smallButton} aria-label={`${PAGE.restoreOnPage}: ${r.label}`} onClick={(e) => restore(e, r.key)}>{PAGE.restoreOnPage}</button>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Collapsed until opened: a button, then the section. */
export function Collapsible({ label, hideLabel, prefix, startOpen = false, children }) {
  const [open, setOpen] = useState(startOpen)
  // it may be asked for after it was drawn: the finding wanted arrives with a later check
  const [asked, setAsked] = useState(startOpen)
  if (startOpen && !asked) {
    setAsked(true)
    setOpen(true)
  }
  return (
    <>
      {prefix && <span className={styles.note}>{prefix}</span>}
      <button type="button" className={styles.linkButton} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? hideLabel : label}
      </button>
      {open && children}
    </>
  )
}
