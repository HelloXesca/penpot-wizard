import RuleTypes from './RuleTypes'
import RulesTable from './RulesTable'
import styles from './Guardrails.module.css'

/** SRS-20 FR-2, FR-3: the Guardrails tab. An intro, the two rule types, then the rules table. Reads only guardrails.v2. */
function Guardrails({ onOpenModels }) {
  return (
    <div className={styles.guardrails}>
      <header className={styles.intro}>
        <p className={styles.eyebrow}>Design harness</p>
        <h3 className={styles.title}>Guardrails</h3>
        <p className={styles.lead}>Rules that keep the agent aligned with what you want. They check what the agent draws and send it findings to fix.</p>
        <p className={styles.small}>They never block the agent. It fixes each finding or says why it left it, and you can undo what it dismissed in Page check or on the AI review card.</p>
      </header>
      <RuleTypes onOpenModels={onOpenModels} />
      <RulesTable />
    </div>
  )
}

export default Guardrails
