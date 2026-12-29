import { useStore } from '@nanostores/react'
import { CalculatorIcon, EyeIcon } from '@heroicons/react/24/outline'
import {
  $guardrailsV2, $decisionsEnabled, $decisionModel, $primaryProvider, $openaiApiKey, $openrouterApiKey,
  $isValidatedOpenai, $isValidatedOpenrouter, $describeSeen,
} from '@/stores/settingsStore'
import { opinionGateNow } from '@/stores/guardrailRoutingStore'
import { RULE_TYPES } from '@/utils/guardrailRules'
import { typeOn, withTypeOn } from '@/utils/guardrailSettings'
import { typeCount, opinionStatus } from '@/utils/guardrailTableView'
import Toggle from './Toggle'
import styles from './Guardrails.module.css'

/** Subscribes to every store the Opinion gate reads, so the status line follows Models without a reload. */
function useOpinionGate() {
  useStore($guardrailsV2); useStore($decisionsEnabled); useStore($decisionModel); useStore($primaryProvider)
  useStore($openaiApiKey); useStore($openrouterApiKey); useStore($isValidatedOpenai); useStore($isValidatedOpenrouter)
  return opinionGateNow()
}

/** SRS-20 FR-2.2 to FR-2.6: one card per rule type, with one On switch. */
function RuleTypes({ onOpenModels }) {
  const v2 = useStore($guardrailsV2)
  const gate = useOpinionGate()
  const describe = useStore($describeSeen)
  return (
    <section aria-labelledby="gr-types-h" className={styles.section}>
      <h4 id="gr-types-h" className={styles.sectionTitle}>Rule types</h4>
      <div className={styles.cards}>
        {RULE_TYPES.map((type) => {
          const on = typeOn(v2, type.id)
          const status = type.id === 'opinion' && on ? opinionStatus(gate) : null
          return (
            <div key={type.id} className={styles.card} data-type={type.id}>
              <div className={styles.cardHead}>
                <span className={styles.typeTitle}>
                  {type.id === 'lint' ? <CalculatorIcon className={styles.typeIcon} aria-hidden="true" /> : <EyeIcon className={styles.typeIcon} aria-hidden="true" />}
                  <span className={styles.badge}>{type.name}</span>
                </span>
                <span className={styles.count}>{typeCount(type.id)} rules</span>
              </div>
              <p className={styles.cardText}>{type.purpose}</p>
              <p className={styles.cardFacts}>{type.facts}</p>
              {type.price && <p className={styles.cardFacts}>{type.price}</p>}
              {/* SRS-24 FR-9.14: a stored choice, so it is there also while the type is off */}
              {type.id === 'opinion' && (
                <>
                  <div className={styles.describe}>
                    <Toggle
                      state={describe ? 'on' : 'off'}
                      label="Describe what the reviewer sees"
                      describedBy="gr-describe-note"
                      onToggle={() => $describeSeen.set(!describe)}
                    />
                    <span aria-hidden="true">Describe what the reviewer sees</span>
                  </div>
                  <p id="gr-describe-note" className={styles.cardFacts}>Adds what is seen and what seems to be missing. Off makes the first request of a run about two thirds smaller.</p>
                </>
              )}
              {type.id === 'opinion' && (
                <p role="status" className={styles.status}>
                  {status && (
                    <>
                      {status.before}
                      <button type="button" className={styles.linkButton} onClick={onOpenModels}>Models</button>
                      {status.after}
                    </>
                  )}
                </p>
              )}
              <div className={styles.cardSwitch}>
                <Toggle
                  state={on ? 'on' : 'off'}
                  label={`${type.name} rules on`}
                  onToggle={() => $guardrailsV2.set(withTypeOn($guardrailsV2.get(), type.id, !on))}
                />
                <span aria-hidden="true">{on ? 'On' : 'Off'}</span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export default RuleTypes
