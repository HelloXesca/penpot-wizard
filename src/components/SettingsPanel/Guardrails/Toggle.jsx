import styles from './Guardrails.module.css'
import { ariaChecked } from '@/utils/guardrailTableView'

/**
 * SRS-20 NFR-3, FR-3.4, FR-3.6: one switch. kind 'switch' is a role="switch" (on or off); kind 'checkbox' is a
 * role="checkbox" that can also read "mixed". A disabled control keeps focus (aria-disabled, never `disabled`)
 * and reads off.
 */
function Toggle({ kind = 'switch', state, label, disabled = false, title, describedBy, onToggle }) {
  const shown = disabled ? 'off' : state
  const checked = kind === 'switch' && shown === 'mixed' ? 'false' : ariaChecked(shown)
  return (
    <button
      type="button"
      role={kind}
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled ? 'true' : undefined}
      aria-describedby={describedBy}
      title={title}
      className={`${styles.toggle} ${shown === 'on' ? styles.toggleOn : ''} ${shown === 'mixed' && kind === 'checkbox' ? styles.toggleMixed : ''}`}
      onClick={() => { if (!disabled) onToggle() }}
    >
      <span className={styles.knob} aria-hidden="true" />
    </button>
  )
}

export default Toggle
