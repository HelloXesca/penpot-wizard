import { useState } from 'react'
import { setSkillAgents } from '@/stores/skillsStore'
import { MAX_LISTED } from '@/skills/resolve'
import useSkillsOverview from './useSkillsOverview'
import styles from './Skills.module.css'

const SCOPE_LABEL = { file: 'this file', personal: 'personal', builtin: 'built in' }

function statusNote(row) {
  if (!row.on) return 'off'
  if (row.needsReview) return 'needs your review'
  if (row.incomplete) return 'incomplete'
  if (row.notices.some((n) => n.startsWith('Hidden') || n.startsWith('A new built-in'))) return 'hidden by a skill with the same name'
  if (row.userOnly) return 'only with /' + row.name
  return null
}

/**
 * SRS-8 FR-4.2: one agent's skills, with checkboxes that edit the same assignments as the Skills
 * tab. Changes apply from the next message.
 * @param {{ agentId: string, agentName: string }} props
 */
export default function AgentSkillsChecklist({ agentId, agentName }) {
  const { overview } = useSkillsOverview()
  const [error, setError] = useState('')
  const rows = overview.groups.flatMap((g) => g.rows)
  const listed = overview.listedCount[agentId] ?? 0

  const toggle = (row, checked) => {
    const next = checked ? [...new Set([...row.agents, agentId])] : row.agents.filter((a) => a !== agentId)
    const r = setSkillAgents(row.id, next)
    setError(r.ok ? '' : r.error)
  }

  return (
    <fieldset className={styles.checklist}>
      <legend className={styles.legend}>Skills {agentName} uses</legend>
      {rows.length === 0 && <p className={styles.empty}>No skills yet. Add one in the Skills tab.</p>}
      {rows.map((row) => {
        const id = `agent-skill-${agentId}-${row.id}`
        const note = statusNote(row)
        return (
          <label key={row.id} htmlFor={id} className={styles.checkItem}>
            <input id={id} type="checkbox" checked={row.agents.includes(agentId)} onChange={(e) => toggle(row, e.target.checked)} />
            <span>
              {row.name} <span className={styles.meta}>({SCOPE_LABEL[row.scope]}{note ? `, ${note}` : ''})</span>
            </span>
          </label>
        )
      })}
      {listed >= MAX_LISTED && (
        <p className={styles.hint}>
          {agentName} already has {MAX_LISTED} skills listed. Skills added now won&apos;t be listed until one is removed.
        </p>
      )}
      {error && <p role="alert" className={styles.errorText}>{error}</p>}
    </fieldset>
  )
}
