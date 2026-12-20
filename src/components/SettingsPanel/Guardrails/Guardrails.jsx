import { useStore } from '@nanostores/react'
import { $guardrails, setGuardrail } from '@/stores/settingsStore'
import Switch from './Switch'
import RuleTable from './RuleTable'
import BeautyLogTable from './BeautyLogTable'
import JudgeGroup from './JudgeGroup'
import styles from './Guardrails.module.css'

/** SRS-15 FR-23: the Guardrails tab. The Beauty linter group, then the Design judge group (SRS-16 FR-11). */
function Guardrails() {
  const g = useStore($guardrails)
  const off = !g.suggest
  return (
    <div className={styles.guardrails}>
      <section aria-labelledby="guardrails-beauty">
        <h3 id="guardrails-beauty">Beauty linter</h3>
        <Switch
          id="gr-suggest"
          label="Give suggestions to the agent"
          help="The agent gets measured issues about what it just drew, and every finding when it runs a beauty check. It can fix or dismiss them."
          checked={g.suggest}
          onChange={(v) => setGuardrail('suggest', v)}
        />
        <div className={styles.indent}>
          <Switch id="gr-review" label="Review after each turn" help="Costs one more agent answer per message." checked={g.reviewAfterTurn} disabled={off} onChange={(v) => setGuardrail('reviewAfterTurn', v)} />
          <Switch id="gr-hints" label="Include hints" help="Adds hints to the suggestions about what the agent just drew. A beauty check always lists hints. Off by default." checked={g.includeHints} disabled={off} onChange={(v) => setGuardrail('includeHints', v)} />
          <Switch id="gr-picture" label="Attach a picture to the review" help="Adds an image to each review, about 1,000 to 2,000 tokens." checked={g.attachPicture} disabled={off} onChange={(v) => setGuardrail('attachPicture', v)} />
        </div>
        <RuleTable />
        <Switch id="gr-row" label="Show findings under the message box" checked={g.showRow} onChange={(v) => setGuardrail('showRow', v)} />
        <Switch id="gr-showhints" label="Show hints" checked={g.showHints} onChange={(v) => setGuardrail('showHints', v)} />
        <h4>Log</h4>
        <BeautyLogTable />
      </section>
      <JudgeGroup />
    </div>
  )
}

export default Guardrails
