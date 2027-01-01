import { useState, useEffect, forwardRef } from 'react'
import { useStore } from '@nanostores/react'
import BeautyUnitTree from './BeautyUnitTree'
import { Section, IgnoredGroups, Collapsible } from './FindingSections'
import { $beautyLint, $beautyView, $beautyPage, checkAgain } from '@/stores/beautyLintStore'
import { $fix, $moveRunning, FIX_NOW_ID, clearFixResult, fixNow, refusalOf, refusalOfText } from '@/stores/fixStore'
import { fixNowBuilt } from '@/utils/fixNowSwitch'
import { FIX_ACTIONS } from '@/utils/fixPlan'
import { notComparedText } from '@/utils/reuseAssets'
import { routeShow } from '@/utils/guardrailRouting'
import { $isStreaming } from '@/stores/streamingMessageStore'
import { requestDraft } from '@/stores/messageDraftStore'
import { setFileTreeView } from '@/stores/fileTreeStore'
import { openFileTreePanel } from '@/stores/fileTreePanelStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { lintWanted } from '@/utils/guardrailRouting'
import { fixRequest } from '@/utils/beautySuggestions'
import { placesText } from '@/utils/fixActions'
import { requestCards } from '@/utils/findingGroups'
import { FIX_NOW, PAGE, scopeText } from '@/assets/reviewTexts'
import { refreshLibraryLists } from '@/stores/reuseSource'
import { showInChat } from '@/stores/aiReviewStore'
import { useAiBox } from './useAiBox'
import styles from './BeautyRow.module.css'

/** SRS-15 FR-5.2 to FR-5.6: the findings list above the row. */
const BeautyList = forwardRef(function BeautyList({ onClose, onKeyDown, onAsk, onShowInChat, focusKeys }, ref) {
  const lint = useStore($beautyLint)
  const view = useStore($beautyView)
  const streaming = useStore($isStreaming)
  const v2 = useStore($guardrailsV2)
  const page = useStore($beautyPage)
  const box = useAiBox()
  const fix = useStore($fix)
  const moving = useStore($moveRunning)
  // SRS-26 FR-4.6: opening the list sees a library connected or disconnected since; a change starts a check
  useEffect(() => { refreshLibraryLists() }, [])
  const [unitSwitch, setByUnit] = useState(false)
  const result = lintWanted(v2) ? lint.result : null
  const byUnit = unitSwitch && !!result
  const checking = lint.status === 'checking'

  // SRS-24 FR-11.7: the number on the button and its text come from the same call, in the order of the grouped list
  // SRS-25 FR-6.5: the health Warnings are asked for too; fixRequest leaves H-1 out and puts them last
  const request = fixRequest([...requestCards(view), ...view.health.warnings], 'page')
  const health = [...view.health.warnings, ...view.health.hints]

  // SRS-34 FR-9.1: offered when an open finding names a fix that code knows
  const fixable = fixNowBuilt() && [...view.issues, ...view.warnings, ...view.hints].some((f) => FIX_ACTIONS.includes(f.fix?.action))
  const fixing = fix.running === FIX_NOW_ID
  const refused = fixing ? null : refusalOf({ pageId: null }, { streaming, running: fix.running, moving })
  const refusedText = refused ? refusalOfText({}, refused) : undefined

  const openReport = () => {
    setFileTreeView('system')
    openFileTreePanel()
    onClose()
  }

  const ask = () => {
    if (streaming) return
    requestDraft(request.text)
    onAsk?.()
  }

  const openCard = (id) => {
    showInChat(id)
    onShowInChat?.()
  }

  // SRS-26 FR-4.3: the hints are open when the first finding asked for is one of them
  const wanted = (items) => !!focusKeys && items.some((f) => focusKeys.includes(f.key))
  const hintAsked = wanted(view.hints) && !wanted(view.issues) && !wanted(view.warnings)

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
      {result && notComparedText(result.reuse) && (routeShow(v2, 'R-1', 'warning') || routeShow(v2, 'R-3', 'warning')) && (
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
          {view.issues.length > 0 && <Section title="Issues" items={view.issues} wanted={focusKeys} />}
          {view.warnings.length > 0 && <Section title="Warnings" items={view.warnings} wanted={focusKeys} />}
          {view.hints.length > 0 && (
            <Collapsible label={`Show ${placesText(view.hints)} ${view.hints.length === 1 ? 'hint' : 'hints'}`} hideLabel="Hide hints" startOpen={hintAsked}>
              <Section title="Hints" items={view.hints} wanted={focusKeys} />
            </Collapsible>
          )}
        </>
      )}
      {result && empty && !byUnit && <p className={styles.note}>{truncated ? 'No findings in the part that was read.' : 'No findings here.'}</p>}

      {health.length > 0 && (
        <Section title={PAGE.healthHeading} items={health}>
          <button type="button" className={styles.linkButton} onClick={openReport}>{PAGE.openReport}</button>
        </Section>
      )}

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
      {(request.list.length > 0 || fixable) && (
        <div className={styles.footerBar}>
          {fixable && (
            <button
              type="button"
              className={styles.smallButton}
              aria-disabled={!!refused || fixing}
              aria-busy={fixing}
              title={refusedText}
              onClick={() => { if (!refused && !fixing) fixNow() }}
            >
              {fixing ? FIX_NOW.running : FIX_NOW.label}
            </button>
          )}
          {request.list.length > 0 && (
            <button
              type="button"
              className={styles.smallButton}
              aria-disabled={streaming}
              title={streaming ? 'Wait for the agent to finish' : undefined}
              onClick={ask}
            >
              {request.label}
            </button>
          )}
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
