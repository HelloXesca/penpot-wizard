import { useEffect, useId, useState } from 'react'
import { useStore } from '@nanostores/react'
import { ChevronDownIcon, ChevronRightIcon } from '@heroicons/react/24/outline'
import { Section, IgnoredGroups, Collapsible } from '@/components/Chat/Footer/FindingSections'
import { $beautyLint, $beautyView, $beautyPage, checkAgain } from '@/stores/beautyLintStore'
import { $fix, clearFixResult, onLayersChanged } from '@/stores/fixStore'
import { refreshFileTree } from '@/stores/fileTreeStore'
import { $reuseSectionOpen } from '@/stores/fileTreeStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { retryIndex } from '@/stores/projectIndexStore'
import { indexForReuse } from '@/stores/reuseSource'
import { $reuseMains, readMains } from '@/stores/reuseMainsStore'
import { isReuseRule } from '@/utils/beautyRulesInfo'
import { GUARDRAIL_RULES } from '@/utils/guardrailRules'
import { routeShow } from '@/utils/guardrailRouting'
import { typeOn } from '@/utils/guardrailSettings'
import { comparedText, componentsAgeText, reuseEmptyText, REUSE_TEXTS } from '@/utils/reuseAssets'
import { isStandaloneMode } from '@/utils/standaloneUtils'
import { placesText } from '@/utils/fixActions'
import { WORDS } from '@/projectSearch/status'
import { countsText, PAGE, scopeText } from '@/assets/reviewTexts'
import findingStyles from '@/components/Chat/Footer/BeautyRow.module.css'
import styles from './ReuseSection.module.css'

/** FR-4.9: a section needs a Reuse rule with "Show me" on for a level it reports. */
const wanted = (v2) => typeOn(v2, 'lint')
  && GUARDRAIL_RULES.some((r) => isReuseRule(r.id) && r.reports.some((level) => routeShow(v2, r.id, level)))

/** FR-4.6: the libraries that may be out of date are read again, then the page is checked again. */
function tryAgain(e) {
  // the button goes away with the text it belongs to, so the focus moves to Check again first
  e.currentTarget.closest('section').querySelector('[data-check]').focus()
  for (const s of indexForReuse()?.sources ?? []) if (s.state === WORDS.stale) retryIndex(`lib:${s.id}`)
  readMains({ force: true })
  checkAgain({ freshLibraries: true })
}

/** SRS-26 FR-4.1: the Reuse findings of the open page, the same as Page check lists, in the Diagnosis panel. */
function ReuseSection() {
  const lint = useStore($beautyLint)
  const view = useStore($beautyView)
  const page = useStore($beautyPage)
  const v2 = useStore($guardrailsV2)
  const fix = useStore($fix)
  const chosen = useStore($reuseSectionOpen)
  const mains = useStore($reuseMains)
  const headingId = useId()
  const warnings = view.warnings.filter((f) => isReuseRule(f.rule))
  const hints = view.hints.filter((f) => isReuseRule(f.rule))
  // open at first when it has Warnings, and not closed by itself when the last one is fixed
  const [hadWarnings, setHadWarnings] = useState(false)
  // a replacement changes the layers this panel lists
  useEffect(() => onLayersChanged(refreshFileTree), [])
  if (warnings.length && !hadWarnings) setHadWarnings(true)

  if (isStandaloneMode || !wanted(v2)) return null

  const open = chosen ?? hadWarnings
  const result = lint.result
  const checking = lint.status === 'checking'
  const comparison = result?.reuse ?? null
  const ignored = view.ignored.filter((f) => isReuseRule(f.rule))
  const hidden = ignored.length + view.ignoredGroups.length
  const counts = countsText({ warnings: placesText(warnings), hints: placesText(hints) })
  const empty = warnings.length + hints.length === 0 && comparison
    ? reuseEmptyText(comparison, { hasAssets: comparison.assets > 0 })
    : null
  const check = () => {
    if (checking) return
    clearFixResult()
    // FR-1.10: without the index only this reads the components again
    if (!indexForReuse()) readMains({ force: true })
    checkAgain({ freshLibraries: true })
  }
  const checkButton = (
    <button type="button" data-check className={findingStyles.smallButton} aria-disabled={checking} onClick={check}>
      {checking ? REUSE_TEXTS.checking : PAGE.checkAgain}
    </button>
  )
  const Chevron = open ? ChevronDownIcon : ChevronRightIcon

  return (
    <section className={styles.section} aria-labelledby={headingId}>
      <h3 className={styles.heading} id={headingId} tabIndex={-1}>
        <button type="button" className={styles.disclosure} aria-expanded={open} onClick={() => $reuseSectionOpen.set(!open)}>
          <Chevron className={styles.chevron} aria-hidden="true" />
          <span>{REUSE_TEXTS.heading(result?.scope.pageName || page.name)}</span>
          {counts && <span className={styles.counts}>{counts}</span>}
        </button>
      </h3>
      {open && (
        <>
          {comparison && <p className={findingStyles.note}>{comparedText(comparison)}</p>}
          {comparison && !indexForReuse() && Object.values(mains.libraries).filter((l) => l.status === 'done' && l.total).map((l) => (
            <p key={l.id} className={findingStyles.note}>{componentsAgeText(l)}</p>
          ))}
          <p className={findingStyles.note}>{REUSE_TEXTS.openPageOnly}</p>
          {result?.scope.kind === 'selection' && <p className={findingStyles.note}>{scopeText({ ...view.scope, hasResult: true })}</p>}
          {result && lint.old && <span className={findingStyles.tag}>Old result</span>}
          {/* one button in one place, so that it keeps the focus whatever the check does */}
          <div>{checkButton}</div>
          {/* FR-3.10: always here so that the result of a fix is announced */}
          <div role="status" className={findingStyles.note}>{[fix.result, lint.notice].filter(Boolean).join(' ')}</div>
          {!result && !checking && <p className={findingStyles.note}>{REUSE_TEXTS.notChecked}</p>}
          {warnings.length > 0 && <Section title="Warnings" items={warnings} />}
          {hints.length > 0 && (
            <Collapsible label={`Show ${placesText(hints)} ${hints.length === 1 ? 'hint' : 'hints'}`} hideLabel="Hide hints">
              <Section title="Hints" items={hints} />
            </Collapsible>
          )}
          {empty && (
            <p className={findingStyles.note}>
              {empty.text}
              {empty.retry && <> <button type="button" className={findingStyles.smallButton} onClick={tryAgain}>{REUSE_TEXTS.tryAgain}</button></>}
            </p>
          )}
          {hidden > 0 && (
            <Collapsible prefix={`${hidden} ignored`} label="Show ignored" hideLabel="Hide ignored">
              <IgnoredGroups rows={view.ignoredGroups} />
              {ignored.length > 0 && <Section title="Ignored" items={ignored} mode="ignored" />}
            </Collapsible>
          )}
        </>
      )}
    </section>
  )
}

export default ReuseSection
