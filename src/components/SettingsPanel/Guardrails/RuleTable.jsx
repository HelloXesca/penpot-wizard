import { useStore } from '@nanostores/react'
import { BEAUTY_RULES } from '@/utils/beautyRulesInfo'
import { $guardrails, setRuleSwitch, ruleSwitches, resetGuardrailRules } from '@/stores/settingsStore'
import Switch from './Switch'
import styles from './Guardrails.module.css'

const levelText = (levels) => (levels.length > 1 ? 'Warning and hint' : levels[0] === 'hint' ? 'Hint' : 'Warning')

function RuleRows({ rules, g, testId }) {
  return rules.map((r) => {
    const sw = ruleSwitches(r.id, g)
    return (
      <tr key={r.id} className={styles.ruleRow} data-testid={testId}>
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
  })
}

function RuleHead() {
  return (
    <thead>
      <tr>
        <th scope="col">Rule</th>
        <th scope="col">Level</th>
        <th scope="col">Show</th>
        <th scope="col">Suggest</th>
      </tr>
    </thead>
  )
}

/** SRS-15 FR-23.4, SRS-17 FR-12.2: one row per rule with its Show and Suggest switches; the Q rules sit under "Quality". */
function RuleTable() {
  const g = useStore($guardrails)
  return (
    <>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Beauty rules</caption>
        <RuleHead />
        <tbody>
          <RuleRows rules={BEAUTY_RULES.filter((r) => r.group !== 'quality')} g={g} testId="rule-row" />
        </tbody>
      </table>
      <h4 id="guardrails-quality">Quality</h4>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Quality rules</caption>
        <RuleHead />
        <tbody>
          <RuleRows rules={BEAUTY_RULES.filter((r) => r.group === 'quality')} g={g} testId="quality-rule-row" />
        </tbody>
      </table>
      <button type="button" className={styles.button} onClick={resetGuardrailRules}>Reset to defaults</button>
    </>
  )
}

export default RuleTable
