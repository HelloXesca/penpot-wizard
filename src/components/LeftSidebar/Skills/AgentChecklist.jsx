import { MAX_LISTED } from '@/skills/resolve'
import styles from './Skills.module.css'

/**
 * SRS-8 FR-4.2, FR-4.3: which of this user's agents use a skill. At MAX_LISTED skills an agent gets
 * a hint, and its box stays enabled.
 * @param {{ agents: {id:string,name:string}[], value: string[], onChange: (ids:string[]) => void,
 *           legend: string, listedCount?: Record<string,number>, idPrefix: string }} props
 */
export default function AgentChecklist({ agents, value, onChange, legend, listedCount = {}, idPrefix }) {
  const toggle = (id, checked) => onChange(checked ? [...new Set([...value, id])] : value.filter((v) => v !== id))
  const full = agents.filter((a) => !value.includes(a.id) && (listedCount[a.id] ?? 0) >= MAX_LISTED)
  return (
    <fieldset className={styles.checklist}>
      <legend className={styles.legend}>{legend}</legend>
      {agents.map((a) => {
        const id = `${idPrefix}-${a.id}`
        return (
          <label key={a.id} htmlFor={id} className={styles.checkItem}>
            <input id={id} type="checkbox" checked={value.includes(a.id)} onChange={(e) => toggle(a.id, e.target.checked)} />
            {a.name}
          </label>
        )
      })}
      {full.length > 0 && (
        <p className={styles.hint}>
          {full.map((a) => a.name).join(', ')} already {full.length === 1 ? 'has' : 'have'} {MAX_LISTED} skills. A skill
          added now won't be listed until one is removed.
        </p>
      )}
    </fieldset>
  )
}
