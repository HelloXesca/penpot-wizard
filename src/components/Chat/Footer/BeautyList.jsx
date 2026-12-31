import { useState, forwardRef } from 'react'
import { useStore } from '@nanostores/react'
import BeautyFinding from './BeautyFinding'
import FindingGroup from './FindingGroup'
import BeautyUnitTree from './BeautyUnitTree'
import { $beautyLint, $beautyView, $beautyPage, checkAgain, restoreGroupOnPage } from '@/stores/beautyLintStore'
import { focusAfterRemoval } from './focusAfter'
import { $fix, clearFixResult } from '@/stores/fixStore'
import { notComparedText } from '@/utils/reuseAssets'
import { routeShow } from '@/utils/guardrailRouting'
import { $isStreaming } from '@/stores/streamingMessageStore'
import { requestDraft } from '@/stores/messageDraftStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { lintWanted } from '@/utils/guardrailRouting'
import { fixRequest } from '@/utils/beautySuggestions'
import { groupFindings, requestCards } from '@/utils/findingGroups'
import { PAGE, scopeText } from '@/assets/reviewTexts'
import { showInChat } from '@/stores/aiReviewStore'
import { useAiBox } from './useAiBox'
import styles from './BeautyRow.module.css'

const LIMIT = 20

/** SRS-24 FR-11.4: the heading counts places; the limit is one of rows, and a group is one row. */
function Section({ title, items, mode = 'open', grouped = true }) {
  const rows = grouped ? groupFindings(items) : items.map((f) => ({ id: f.key, findings: [f] }))
  const rest = rows.slice(LIMIT).reduce((n, row) => n + row.findings.length, 0)
  return (
    <>
      <h3 className={styles.heading} tabIndex={-1}>{title} ({items.length})</h3>
      <ul className={styles.items}>
        {rows.slice(0, LIMIT).map(({ id, findings }) => {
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
function IgnoredGroups({ rows }) {
  if (!rows.length) return null
  const restore = (e, key) => {
    const back = focusAfterRemoval(e.currentTarget.closest('li'))
    restoreGroupOnPage(key)
    back()
  }
  return (
    <ul className={styles.items}>
      {rows.map((r) => (
        <li key={r.key} className={styles.finding} data-testid="ignored-group">
          <span className={styles.findingText}>{PAGE.ignoredGroupRow(r.label, r.count)}</span>
          <div className={styles.actions}>
            <button type="button" className={styles.smallButton} aria-label={`${PAGE.restoreOnPage}: ${r.label}`} onClick={(e) => restore(e, r.key)}>{PAGE.restoreOnPage}</button>
          </div>
        </li>
      ))}
    </ul>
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
const BeautyList = forwardRef(function BeautyList({ onClose: _onClose, onKeyDown, onAsk, onShowInChat }, ref) {
  const lint = useStore($beautyLint)
  const view = useStore($beautyView)
  const streaming = useStore($isStreaming)
  const v2 = useStore($guardrailsV2)
  const page = useStore($beautyPage)
  const box = useAiBox()
  const fix = useStore($fix)
  const [unitSwitch, setByUnit] = useState(false)
  const result = lintWanted(v2) ? lint.result : null
  const byUnit = unitSwitch && !!result
  const checking = lint.status === 'checking'

  // SRS-24 FR-11.7: the number on the button and its text come from the same call, in the order of the grouped list
  const request = fixRequest(requestCards(view), 'page')

  const ask = () => {
    if (streaming) return
    requestDraft(request.text)
    onAsk?.()
  }

  const openCard = (id) => {
    showInChat(id)
    onShowInChat?.()
  }

  const empty = view.issues.length + view.warnings.length + view.hints.length === 0
  const truncated = view.scope.truncated === 'cap' || view.scope.truncated === 'time'

  return (
    <div id="beauty-list" role="dialog" aria-label={PAGE.name} className={styles.list} ref={ref} onKeyDown={onKeyDown}>
      <div className={styles.listHeader}>
        <h2 className={styles.title}>{PAGE.heading(result?.scope.pageName || page.name)}</h2>
        {result && lint.old && <span className={styles.tag}>Old result</span>}
        {lintWanted(v2) && (
          <button type="button" className={styles.smallButton} aria-disabled={checking} onClick={() => { if (!checking) { clearFixResult(); checkAgain({ freshLibraries: true }) } }}>
            {checking ? 'Checking…' : PAGE.checkAgain}
          </button>
        )}
        {result && (
          <label className={styles.switchLabel}>
            <input type="checkbox" role="switch" checked={byUnit} onChange={(e) => setByUnit(e.target.checked)} /> By unit
          </label>
        )}
      </div>
      {/* SRS-24 FR-11.3: what the list covers */}
      <p className={styles.note} data-testid="page-scope">{scopeText({ ...view.scope, hasResult: !!result })}</p>
      {/* SRS-26 FR-4.6: a partial comparison is said */}
      {result && notComparedText(result.reuse) && routeShow(v2, 'R-1', 'warning') && (
        <p className={styles.note} data-testid="reuse-compared">{notComparedText(result.reuse)}</p>
      )}
      {/* SRS-26 FR-3.10: what the last fix did; always here so that it is announced */}
      <div role="status" className={styles.note} data-testid="fix-result">{fix.result}</div>
      {result && truncated && <p className={styles.note}>{PAGE.cutHint}</p>}
      {lint.notice && <p className={styles.note} role="status">{lint.notice}</p>}

      {byUnit ? (
        <BeautyUnitTree tree={view.tree} />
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
      {result && empty && !byUnit && <p className={styles.note}>{truncated ? 'No findings in the part that was read.' : 'No findings here.'}</p>}

      {view.dismissed.length > 0 && (
        <Collapsible label={`Dismissed by the agent (${view.dismissed.length})`} hideLabel={`Hide dismissed by the agent (${view.dismissed.length})`}>
          <Section title="Dismissed by the agent" items={view.dismissed} mode="dismissed" grouped={false} />
        </Collapsible>
      )}
      {view.ignored.length + view.ignoredGroups.length > 0 && (
        <Collapsible prefix={`${view.ignored.length + view.ignoredGroups.length} ignored`} label="Show ignored" hideLabel="Hide ignored">
          <IgnoredGroups rows={view.ignoredGroups} />
          {view.ignored.length > 0 && <Section title="Ignored" items={view.ignored} mode="ignored" />}
        </Collapsible>
      )}
      {request.list.length > 0 && (
        <div className={styles.footerBar}>
          <button
            type="button"
            className={styles.smallButton}
            aria-disabled={streaming}
            title={streaming ? 'Wait for the agent to finish' : undefined}
            onClick={ask}
          >
            {request.label}
          </button>
        </div>
      )}
      {box.lines.length > 0 && (
        <section className={styles.aiBox} data-testid="ai-box">
          <h3 className={styles.heading}>{PAGE.box}</h3>
          <p className={styles.note}>{PAGE.boxIntro(box.screens, box.findings)}</p>
          <ul className={styles.items}>
            {box.lines.map((l) => (
              <li key={l.id} className={styles.aiLine}>
                <span>{PAGE.boxLine(l.screenName, l.time)}</span>
                <button type="button" className={styles.smallButton} aria-label={PAGE.showInChatLabel(l.screenName)} onClick={() => openCard(l.id)}>
                  {PAGE.showInChat}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
})

export default BeautyList
