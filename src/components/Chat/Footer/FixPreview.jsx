import { useEffect, useId, useRef } from 'react'
import { useStore } from '@nanostores/react'
import { $beautyLint } from '@/stores/beautyLintStore'
import { closePreview, openPreview } from '@/stores/fixStore'
import { requestDraft } from '@/stores/messageDraftStore'
import { $isStreaming } from '@/stores/streamingMessageStore'
import { textsOf } from '@/utils/fixActions'
import { singleFixRequest } from '@/utils/beautySuggestions'
import { assetLabel } from '@/utils/reuseIgnore'
import styles from './BeautyRow.module.css'

const lines = (value) => [].concat(value ?? []).map((text, i) => <p key={i} className={styles.findingText}>{text}</p>)

/** SRS-26 FR-3.4: what a fix would do, read fresh when it opens. It changes nothing until its button is used. */
function FixPreview({ action, preview, onApply, onClose, disabled }) {
  const heading = useRef(null)
  const headingId = useId()
  const radioName = useId()
  const { choice, parts, refusal } = preview
  const choices = action.asset?.choices?.length ? [action.asset, ...action.asset.choices] : []
  // a fix of the asset itself has no second asset to name
  const label = action.total || !choice ? action.label : textsOf(action).one(choice)

  const lint = useStore($beautyLint)
  const streaming = useStore($isStreaming)
  // FR-5.3: with no button left, the agent can be asked about the findings of these parts
  const blocked = parts?.blocked
  const findings = blocked
    ? (lint.result?.findings ?? []).filter((f) => f.action?.kind === action.kind && action.targets.some((t) => t.id === f.action.targets[0].id))
    : []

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
          {lines(parts.changes)}
          {lines(parts.stays)}
          {Array.isArray(parts.lost) && parts.lost.length > 0 && <p className={styles.findingText}><b>What is lost:</b></p>}
          {lines(parts.lost)}
          {lines(parts.count)}
          {lines(parts.effects)}
          {lines(blocked)}
        </>
      )}
      {choices.length > 0 && (
        <fieldset className={styles.choices}>
          <legend>{textsOf(action).legend}</legend>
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
          <button type="button" className={`${styles.smallButton} ${styles.main}`} aria-label={label} aria-disabled={disabled} onClick={() => { if (!disabled) onApply(choice) }}>{label}</button>
        )}
        {findings.length > 0 && (
          <button type="button" className={styles.smallButton} aria-disabled={streaming} onClick={() => { if (!streaming) requestDraft(singleFixRequest(findings)) }}>Ask the agent</button>
        )}
        <button type="button" className={styles.smallButton} onClick={close}>Cancel</button>
      </div>
    </div>
  )
}

export default FixPreview
