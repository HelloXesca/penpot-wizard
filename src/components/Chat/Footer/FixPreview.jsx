import { useEffect, useId, useRef } from 'react'
import { closePreview, openPreview } from '@/stores/fixStore'
import { KIND_TEXTS } from '@/utils/fixActions'
import { assetLabel } from '@/utils/reuseIgnore'
import styles from './BeautyRow.module.css'

/** SRS-26 FR-3.4: what a fix would do, read fresh when it opens. It changes nothing until its button is used. */
function FixPreview({ action, preview, onApply, onClose, disabled }) {
  const heading = useRef(null)
  const headingId = useId()
  const radioName = useId()
  const { choice, parts, refusal } = preview
  const choices = action.asset?.choices?.length ? [action.asset, ...action.asset.choices] : []
  const label = action.total ? action.label : KIND_TEXTS[action.kind].one(choice)

  useEffect(() => { heading.current?.focus() }, [])

  const close = () => {
    closePreview()
    onClose()
  }
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation() // the list stays open
      close()
    }
  }

  return (
    <div role="region" aria-labelledby={headingId} className={styles.preview} onKeyDown={onKeyDown} data-testid="fix-preview">
      <h4 id={headingId} ref={heading} tabIndex={-1} className={styles.heading}>Preview: {label}</h4>
      {refusal && <p className={styles.note}>{refusal}</p>}
      {!parts && !refusal && <p className={styles.note}>Reading…</p>}
      {parts && (
        <>
          <p className={styles.findingText}>{parts.changes}</p>
          <p className={styles.findingText}>{parts.stays}</p>
          <p className={styles.findingText}>{parts.lost}</p>
          <p className={styles.findingText}>{parts.count}</p>
          {parts.effects && <p className={styles.findingText}>{parts.effects}</p>}
        </>
      )}
      {choices.length > 0 && (
        <fieldset className={styles.choices}>
          <legend>{KIND_TEXTS[action.kind].legend}</legend>
          {choices.map((c) => (
            <label key={`${c.libraryId}:${c.id}`}>
              <input type="radio" name={radioName} checked={c.id === choice.id && c.libraryId === choice.libraryId} onChange={() => openPreview(action, c)} />
              {' '}{assetLabel(c)}
            </label>
          ))}
        </fieldset>
      )}
      <div className={styles.actions}>
        {parts?.usable > 0 && (
          <button type="button" className={styles.smallButton} aria-label={label} aria-disabled={disabled} onClick={() => { if (!disabled) onApply(choice) }}>{label}</button>
        )}
        <button type="button" className={styles.smallButton} onClick={close}>Cancel</button>
      </div>
    </div>
  )
}

export default FixPreview
