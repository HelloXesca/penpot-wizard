import { useStore } from '@nanostores/react'
import { ChevronUpDownIcon } from '@heroicons/react/24/outline'
import { $intelligenceLevel, $levelModelIds, $levelEnabled, setIntelligenceLevel } from '@/stores/settingsStore'
import { LEVELS, LEVEL_INFO, levelOptionText, enabledLevels } from '@/stores/aiSetupLogic'
import styles from './Footer.module.css'

/**
 * SRS-7 FR-1: intelligence level of the next message. A native <select> (keyboard and screen
 * reader support for free) laid transparently over a compact label, so the closed picker shows
 * only the level's name while the open list shows the hint and model of every level.
 */
function LevelPicker({ disabled, onChange }) {
  const level = useStore($intelligenceLevel)
  const modelIds = useStore($levelModelIds)
  const enabled = useStore($levelEnabled)

  // SRS-20 FR-8.4, D-16: one level on means nothing to choose. Plain text, no select.
  const on = enabledLevels(enabled)
  if (on.length === 1 && on[0] === level) {
    return (
      <span className={styles.levelText} title="Turn on more levels in Settings > Models">
        {LEVEL_INFO[level].label}
      </span>
    )
  }

  return (
    <div
      className={`${styles.levelPicker} ${disabled ? styles.levelPickerDisabled : ''}`}
      title={levelOptionText(level, modelIds[level])}
    >
      <span className={styles.levelLabel} aria-hidden="true">
        {LEVEL_INFO[level].label}
      </span>
      <ChevronUpDownIcon className={styles.levelChevron} aria-hidden="true" />
      <select
        className={styles.levelSelect}
        aria-label="Intelligence level"
        value={level}
        disabled={disabled}
        onChange={(e) => {
          setIntelligenceLevel(e.target.value)
          onChange?.(e.target.value)
        }}
      >
        {LEVELS.filter((l) => enabled[l] || l === level).map((l) => (
          <option key={l} value={l}>
            {levelOptionText(l, modelIds[l])}
          </option>
        ))}
      </select>
    </div>
  )
}

export default LevelPicker
