import { useStore } from '@nanostores/react'
import { BEAUTY_RULES } from '@/utils/beautyRulesInfo'
import { $guardrails, setRuleSwitch, ruleSwitches, resetGuardrailRules } from '@/stores/settingsStore'
import Switch from './Switch'
import styles from './Guardrails.module.css'

const levelText = (levels) => (levels.length > 1 ? 'Warning and hint' : levels[0] === 'hint' ? 'Hint' : 'Warning')

/** SRS-15 FR-23.4: one row per rule with its Show and Suggest switches. */
function RuleTable() {
  const g = useStore($guardrails)
  return (
    <>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Beauty rules</caption>
        <thead>
          <tr>
            <th scope="col">Rule</th>
            <th scope="col">Level</th>
            <th scope="col">Show</th>
            <th scope="col">Suggest</th>
          </tr>
        </thead>
        <tbody>
          {BEAUTY_RULES.map((r) => {
            const sw = ruleSwitches(r.id, g)
            return (
              <tr key={r.id} className={styles.ruleRow} data-testid="rule-row">
                <th scope="row">
                  {r.name}
                  <span className={styles.help}>{r.description}</span>
                </th>
                <td data-label="Level">{levelText(r.levels)}</td>
                <td data-label="Show">
                  <Switch id={`rule-${r.id}-show`} ariaLabel={`Show ${r.name}`} checked={sw.show} onChange={(v) => setRuleSwitch(r.id, 'show', v)} />
                </td>
                <td data-label="Suggest">
                  <Switch id={`rule-${r.id}-suggest`} ariaLabel={`Suggest ${r.name}`} checked={sw.suggest} disabled={!g.suggest} onChange={(v) => setRuleSwitch(r.id, 'suggest', v)} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <button type="button" className={styles.button} onClick={resetGuardrailRules}>Reset to defaults</button>
    </>
  )
}

export default RuleTable
