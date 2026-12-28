import { useState, forwardRef } from 'react'
import { useStore } from '@nanostores/react'
import BeautyFinding from './BeautyFinding'
import BeautyUnitTree from './BeautyUnitTree'
import { $beautyLint, $beautyView, checkAgain } from '@/stores/beautyLintStore'
import { $streamingMessage } from '@/stores/streamingMessageStore'
import { requestDraft } from '@/stores/messageDraftStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { lintWanted } from '@/utils/guardrailRouting'
import { buildFixRequest, fixRequestCards } from '@/utils/beautySuggestions'
import styles from './BeautyRow.module.css'

const LIMIT = 20

function Section({ title, items, mode = 'open' }) {
  return (
    <>
      <h3 className={styles.heading}>{title} ({items.length})</h3>
      <ul className={styles.items}>
        {items.slice(0, LIMIT).map((f) => <BeautyFinding key={mode === 'ignored' ? f.ignoreKey ?? f.key : f.key} finding={f} mode={mode} />)}
      </ul>
      {items.length > LIMIT && <p className={styles.note}>and {items.length - LIMIT} more</p>}
    </>
  )
}

/** Collapsed until opened: a button, then the section. */
function Collapsible({ label, hideLabel, prefix, children }) {
  const [open, setOpen] = useState(false)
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

/** SRS-15 FR-5.2 to FR-5.6: the findings list above the row. */
const BeautyList = forwardRef(function BeautyList({ onClose: _onClose, onKeyDown, onAsk }, ref) {
  const lint = useStore($beautyLint)
  const view = useStore($beautyView)
  const streaming = !!useStore($streamingMessage)?.isStreaming
  const v2 = useStore($guardrailsV2)
  const [unitSwitch, setByUnit] = useState(false)
  const result = lintWanted(v2) ? lint.result : null
  const byUnit = unitSwitch && !!result
  const checking = lint.status === 'checking'

  // SRS-24 FR-6.5, D-16: the button and its text come from the same cards
  const fixable = fixRequestCards([...view.issues, ...view.warnings])

  const ask = () => {
    if (streaming) return
    requestDraft(buildFixRequest(fixable))
    onAsk?.()
  }

  const empty = view.issues.length + view.warnings.length + view.hints.length === 0

  return (
    <div id="beauty-list" role="dialog" aria-label="Beauty check findings" className={styles.list} ref={ref} onKeyDown={onKeyDown}>
      <div className={styles.listHeader}>
        <span className={styles.scopeLine}>{view.scopeLine}</span>
        {result && lint.old && <span className={styles.tag}>Old result</span>}
        {lintWanted(v2) && (
          <button type="button" className={styles.smallButton} aria-disabled={checking} onClick={() => { if (!checking) checkAgain() }}>
            {checking ? 'Checking…' : 'Check again'}
          </button>
        )}
        {result && (
          <label className={styles.switchLabel}>
            <input type="checkbox" role="switch" checked={byUnit} onChange={(e) => setByUnit(e.target.checked)} /> By unit
          </label>
        )}
      </div>
      {result?.truncated && result.truncatedReason === 'cap' && <p className={styles.note}>Checked the first 4,000 shapes only. Select a board to check the rest.</p>}
      {result?.truncated && result.truncatedReason === 'time' && <p className={styles.note}>Stopped early to stay fast. Select a board to check the rest.</p>}
      {result?.dropped > 0 && <p className={styles.note}>{result.dropped} more findings are not listed.</p>}
      {lint.notice && <p className={styles.note} role="status">{lint.notice}</p>}

      {/* SRS-24 FR-9.5, FR-9.13: what the judge took the screen for; no level and no card */}
      {view.info.flatMap((r) => r.lines.map((line, i) => <p key={`${r.screenId}-${i}`} className={styles.note}>{r.screenName}: {line}</p>))}

      {byUnit ? (
        <>
          <BeautyUnitTree tree={view.tree} />
          {view.loose.length > 0 && <Section title="Opinion" items={view.loose} />}
        </>
      ) : (
        <>
          {view.issues.length > 0 && <Section title="Issues" items={view.issues} />}
          {view.warnings.length > 0 && <Section title="Warnings" items={view.warnings} />}
          {view.hints.length > 0 && (
            <Collapsible label={`Show ${view.hints.length} ${view.hints.length === 1 ? 'hint' : 'hints'}`} hideLabel="Hide hints">
              <Section title="Hints" items={view.hints} />
            </Collapsible>
          )}
        </>
      )}
      {empty && !byUnit && <p className={styles.note}>No findings here.</p>}

      {view.dismissed.length > 0 && (
        <Collapsible label={`Dismissed by the agent (${view.dismissed.length})`} hideLabel={`Hide dismissed by the agent (${view.dismissed.length})`}>
          <Section title="Dismissed by the agent" items={view.dismissed} mode="dismissed" />
        </Collapsible>
      )}
      {view.ignored.length > 0 && (
        <Collapsible prefix={`${view.ignored.length} ignored`} label="Show ignored" hideLabel="Hide ignored">
          <Section title="Ignored" items={view.ignored} mode="ignored" />
        </Collapsible>
      )}
      {fixable.length > 0 && (
        <div className={styles.footerBar}>
          <button
            type="button"
            className={styles.smallButton}
            aria-disabled={streaming}
            title={streaming ? 'Wait for the agent to finish' : undefined}
            onClick={ask}
          >
            Ask the agent to fix these
          </button>
        </div>
      )}
    </div>
  )
})

export default BeautyList
