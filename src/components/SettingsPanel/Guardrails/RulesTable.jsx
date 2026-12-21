import { useState } from 'react'
import { useStore } from '@nanostores/react'
import { ChevronRightIcon, ChevronDownIcon, InformationCircleIcon } from '@heroicons/react/24/outline'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { isLocked, ruleLinkUrl } from '@/utils/guardrailRules'
import { levelSwitch, withLevelSwitch } from '@/utils/guardrailSettings'
import {
  COLUMN_INFO, LEVEL_NAMES, CONFIRMED_NOTE, LOCK_TITLE_OPINION, filterButtons, topicGroups, liveLevels, isMultiLevel,
  ruleAgg, headerAgg, headerHasLive, clickRule, clickHeader, lockTitle, levelSwitchLabel, ruleControlLabel,
  headerControlLabel,
} from '@/utils/guardrailTableView'
import Toggle from './Toggle'
import TopicArt from './TopicArt'
import styles from './Guardrails.module.css'

const set = (fn) => $guardrailsV2.set(fn($guardrailsV2.get()))

/** SRS-20 FR-3: the filterable rules table. Every change is saved at once; only the filter and the open rows are local. */
function RulesTable() {
  const v2 = useStore($guardrailsV2)
  const [filter, setFilter] = useState('all')
  const [expanded, setExpanded] = useState(() => new Set())
  const toggleOpen = (id) => setExpanded((prev) => {
    const next = new Set(prev)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })

  return (
    <section aria-labelledby="gr-rules-h" className={styles.section}>
      <h4 id="gr-rules-h" className={styles.sectionTitle}>Rules</h4>
      <div role="group" aria-label="Filter by type" className={styles.filters}>
        {filterButtons().map((b) => (
          <button key={b.id} type="button" className={styles.button} aria-pressed={filter === b.id} onClick={() => setFilter(b.id)}>{b.label}</button>
        ))}
      </div>
      <dl className={styles.columnKey}>
        {COLUMN_INFO.map((c) => (
          <div key={c.id}>
            <dt>{c.name}</dt>
            <dd id={`gr-col-${c.id}-desc`}>{c.description}</dd>
          </div>
        ))}
      </dl>
      <table className={styles.table}>
        <caption className={styles.visuallyHidden}>Rules</caption>
        <thead>
          <tr>
            <th scope="col" className={styles.ruleCol}>Rule</th>
            <th scope="col" className={styles.typeCol}>Type</th>
            {COLUMN_INFO.map((c) => {
              const hasLive = headerHasLive(filter, c.id)
              return (
              <th key={c.id} scope="col" className={styles.switchCol}>
                <span className={styles.colName}>{c.name}</span>
                <Toggle
                  kind="checkbox"
                  state={headerAgg(v2, filter, c.id)}
                  label={headerControlLabel(c.id)}
                  disabled={!hasLive}
                  title={!hasLive ? LOCK_TITLE_OPINION : undefined}
                  describedBy={`gr-col-${c.id}-desc`}
                  onToggle={() => set((cur) => clickHeader(cur, filter, c.id))}
                />
              </th>
              )
            })}
          </tr>
        </thead>
        {topicGroups(filter).map((group) => (
          <tbody key={group.id}>
            <tr><th scope="rowgroup" colSpan={5} className={styles.topic}><span className={styles.topicHead}>{group.label}<TopicArt topic={group.id} /></span></th></tr>
            {group.rules.flatMap((rule) => {
              const multi = isMultiLevel(rule)
              const open = multi && expanded.has(rule.id)
              const rows = [
                <tr key={rule.id} data-rule={rule.id} className={styles.ruleRow}>
                  <th scope="row" className={styles.ruleCell}>
                    <div className={styles.ruleHead}>
                      {multi && (
                        <button type="button" className={styles.chevron} aria-expanded={open} aria-label={`${rule.name} levels`} onClick={() => toggleOpen(rule.id)}>
                          {open ? <ChevronDownIcon aria-hidden="true" /> : <ChevronRightIcon aria-hidden="true" />}
                        </button>
                      )}
                      {!multi && <span className={styles.chevronSpace} aria-hidden="true" />}
                      <span className={styles.ruleName}>{rule.name}</span>
                      <a
                        className={`${styles.info} ${styles[`info_${rule.type}`]}`}
                        href={ruleLinkUrl(rule.id)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`About ${rule.name}: opens the rule page in a new tab`}
                        title={rule.summary}
                      >
                        <InformationCircleIcon aria-hidden="true" />
                      </a>
                      {!multi && <span className={styles.levelTag}>{LEVEL_NAMES[rule.reports[0]]}</span>}
                    </div>
                    <span className={styles.summary}>{rule.summary}</span>
                  </th>
                  <td className={styles.typeCell}><span className={`${styles.typeDot} ${styles[`typeDot_${rule.type}`]}`} aria-hidden="true" />{rule.type === 'lint' ? 'Lint' : 'Opinion'}</td>
                  {COLUMN_INFO.map((c) => (
                    <td key={c.id} className={styles.switchCell}>
                      {multi ? (
                        <Toggle
                          kind="checkbox"
                          state={ruleAgg(v2, rule, c.id)}
                          label={ruleControlLabel(c.id, rule.name)}
                          disabled={liveLevels(rule, c.id).length === 0}
                          title={lockTitle(rule, null, c.id) ?? undefined}
                          onToggle={() => set((cur) => clickRule(cur, rule.id, c.id))}
                        />
                      ) : (
                        <Toggle
                          state={levelSwitch(v2, rule.id, rule.reports[0], c.id) ? 'on' : 'off'}
                          label={levelSwitchLabel(c.id, rule.name, rule.reports[0])}
                          disabled={isLocked(rule.id, rule.reports[0], c.id)}
                          title={lockTitle(rule, rule.reports[0], c.id) ?? undefined}
                          onToggle={() => set((cur) => withLevelSwitch(cur, rule.id, rule.reports[0], c.id, !levelSwitch(cur, rule.id, rule.reports[0], c.id)))}
                        />
                      )}
                    </td>
                  ))}
                </tr>,
              ]
              if (open) {
                for (const level of rule.reports) {
                  rows.push(
                    <tr key={`${rule.id}-${level}`} data-rule={rule.id} data-level={level} className={styles.childRow}>
                      <th scope="row" className={styles.childCell}>
                        <span className={`${styles.mark} ${styles[`mark_${level}`]}`} aria-hidden="true" />
                        {LEVEL_NAMES[level]}
                        {rule.confirmed.includes(level) && <span className={styles.note}>{CONFIRMED_NOTE}</span>}
                      </th>
                      <td />
                      {COLUMN_INFO.map((c) => (
                        <td key={c.id} className={styles.switchCell}>
                          <Toggle
                            state={levelSwitch(v2, rule.id, level, c.id) ? 'on' : 'off'}
                            label={levelSwitchLabel(c.id, rule.name, level)}
                            disabled={isLocked(rule.id, level, c.id)}
                            title={lockTitle(rule, level, c.id) ?? undefined}
                            onToggle={() => set((cur) => withLevelSwitch(cur, rule.id, level, c.id, !levelSwitch(cur, rule.id, level, c.id)))}
                          />
                        </td>
                      ))}
                    </tr>,
                  )
                }
              }
              return rows
            })}
          </tbody>
        ))}
      </table>
    </section>
  )
}

export default RulesTable
