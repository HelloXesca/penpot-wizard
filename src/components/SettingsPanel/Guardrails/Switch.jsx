import styles from './Guardrails.module.css'

/** A labelled switch. A disabled switch stays in the page and keeps its value (FR-23.3). */
function Switch({ id, label, help, checked, disabled = false, onChange, ariaLabel }) {
  return (
    <div className={`${styles.switchRow} ${disabled ? styles.dim : ''}`}>
      <input
        type="checkbox"
        role="switch"
        id={id}
        checked={checked}
        aria-disabled={disabled ? 'true' : undefined}
        aria-label={ariaLabel}
        aria-describedby={help ? `${id}-help` : undefined}
        onChange={(e) => { if (!disabled) onChange(e.target.checked) }}
      />
      {label && <label htmlFor={id}>{label}</label>}
      {help && <p id={`${id}-help`} className={styles.help}>{help}</p>}
    </div>
  )
}

export default Switch
