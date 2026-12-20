import { useStore } from '@nanostores/react'
import {
  $guardrails, $primaryProvider, $imageProvider, $openaiApiKey, $openrouterApiKey,
  $isValidatedOpenai, $isValidatedOpenrouter, $levelModelIds, setGuardrail, setJudgeModel,
} from '@/stores/settingsStore'
import { judgeGroupView } from '@/utils/judgeSettingsView'
import KeyField from '@/components/LeftSidebar/SettingsForm/KeyField'
import Switch from './Switch'
import styles from './Guardrails.module.css'

/** SRS-16 FR-11: the "Design judge" group of the Guardrails tab. */
function JudgeGroup() {
  const g = useStore($guardrails)
  const primaryProvider = useStore($primaryProvider)
  const imageProvider = useStore($imageProvider)
  const openaiKey = useStore($openaiApiKey)
  const openrouterKey = useStore($openrouterApiKey)
  const openaiValid = useStore($isValidatedOpenai)
  const openrouterValid = useStore($isValidatedOpenrouter)
  const levelModelIds = useStore($levelModelIds)
  const v = judgeGroupView({
    g,
    primaryProvider,
    keys: { openai: openaiKey, openrouter: openrouterKey },
    valid: { openai: openaiValid, openrouter: openrouterValid },
    levelModelIds,
    openrouterInUse: primaryProvider === 'openrouter' || imageProvider === 'openrouter',
  })
  return (
    <section aria-labelledby="guardrails-judge">
      <h3 id="guardrails-judge">Design judge</h3>
      <Switch id="gr-judge" label="Use a design judge" help={v.masterHelp} checked={g.judge} disabled={v.masterDisabled} onChange={(x) => setGuardrail('judge', x)} />
      <div className={styles.indent}>
        <div role="radiogroup" aria-labelledby="gr-judge-model-label" className={styles.radioGroup}>
          <span id="gr-judge-model-label" className={styles.groupLabel}>Judge</span>
          {v.options.map((o) => (
            <div key={o.id} className={`${styles.switchRow} ${o.disabled ? styles.dim : ''}`} data-testid="judge-option">
              <input
                type="radio"
                name="gr-judge-model"
                id={`gr-judge-${o.id}`}
                checked={o.checked}
                aria-disabled={o.disabled ? 'true' : undefined}
                aria-describedby={`gr-judge-${o.id}-help${o.reason ? ` gr-judge-${o.id}-reason` : ''}`}
                onChange={() => { if (!o.disabled) setJudgeModel(o.id) }}
              />
              <label htmlFor={`gr-judge-${o.id}`}>{o.label}</label>
              <p id={`gr-judge-${o.id}-help`} className={styles.help}>{o.line}</p>
              {o.reason && <p id={`gr-judge-${o.id}-reason`} className={`${styles.help} ${styles.reason}`}>{o.reason}</p>}
            </div>
          ))}
        </div>
        {v.notice && <p id="gr-judge-unavailable" role="status" className={styles.notice}>{v.notice}</p>}
        {v.keyHint && <p className={styles.help}>{v.keyHint}</p>}
        {v.showKeyField && (
          <>
            {v.keyNeeded && <p className={styles.help}>To use Jev, add an OpenRouter key. It is used for the judge only.</p>}
            <KeyField provider="openrouter" />
          </>
        )}
        <Switch id="gr-judge-review" label="Judge in the review" help={v.reviewHelp} checked={g.judgeInReview} disabled={v.subDisabled} onChange={(x) => setGuardrail('judgeInReview', x)} />
        <Switch id="gr-judge-unsure" label="Include unsure judgements" help={v.unsureHelp} checked={g.judgeIncludeUnsure} disabled={v.subDisabled} onChange={(x) => setGuardrail('judgeIncludeUnsure', x)} />
        {v.familyNote && <p id="gr-judge-family" className={styles.note}>{v.familyNote}</p>}
      </div>
    </section>
  )
}

export default JudgeGroup
