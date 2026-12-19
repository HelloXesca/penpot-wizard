import styles from './Footer.module.css'

/**
 * SRS-8 FR-6.6: the `/` menu of skills the user can invoke. Controlled by Footer, which owns the
 * keyboard (the textarea is the combobox; this is its listbox).
 */
export default function SlashMenu({ id, items, activeIndex, onPick }) {
  if (!items.length) {
    return (
      <div id={id} className={styles.slashMenu} role="listbox" aria-label="Skills">
        <div className={styles.slashEmpty}>No skill matches. Add skills in the Skills tab.</div>
      </div>
    )
  }
  return (
    <ul id={id} className={styles.slashMenu} role="listbox" aria-label="Skills">
      {items.map((s, i) => (
        <li
          key={s.id}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === activeIndex}
          className={`${styles.slashItem} ${i === activeIndex ? styles.slashActive : ''}`}
          onMouseDown={(e) => {
            e.preventDefault() // keep focus in the textarea
            onPick(s)
          }}
        >
          <span className={styles.slashName}>/{s.name}</span>
          <span className={styles.slashDesc}>{s.description}</span>
        </li>
      ))}
    </ul>
  )
}
