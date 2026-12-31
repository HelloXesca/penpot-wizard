import { useEffect, useId, useRef } from 'react'
import { useStore } from '@nanostores/react'
import FixPreview from './FixPreview'
import { focusAfterRemoval } from './focusAfter'
import { $fix, openPreview, refusalOf, refusalOfText, runFix } from '@/stores/fixStore'
import { $beautyPage } from '@/stores/beautyLintStore'
import { $isStreaming } from '@/stores/streamingMessageStore'
import { accessibleName, actionId, needsPreview, textsOf } from '@/utils/fixActions'
import styles from './BeautyRow.module.css'

const MAX_ASSET_NAME = 32

/** A long asset name is cut in the visible label only; the accessible name has it whole. */
const visible = (label, name = '') => (name.length > MAX_ASSET_NAME ? label.replace(name, `${name.slice(0, MAX_ASSET_NAME - 1)}…`) : label)

/**
 * SRS-26 FR-3: one fix button, with its preview when it has one. `item` is the list item it belongs to (the focus goes
 * on from there when the fix takes it away); `label` replaces the action's own.
 */
function FixButton({ action, item, layerName, label }) {
  const fix = useStore($fix)
  const streaming = useStore($isStreaming)
  const page = useStore($beautyPage)
  const reasonId = useId()
  const button = useRef(null)
  const id = actionId(action)
  const running = fix.running === id
  const why = running ? null : refusalOf(action, { streaming, running: fix.running, page })
  const reason = why ? refusalOfText(action, why) : null
  const open = fix.preview?.id === id

  // a preview goes away with its button: the next one is read anew (FR-3.4)
  useEffect(() => () => {
    if ($fix.get().preview?.id === id) $fix.set({ ...$fix.get(), preview: null })
  }, [id])

  const apply = async (options) => {
    const back = focusAfterRemoval(item.current, { heading: true })
    await runFix(action, options)
    back()
  }
  const click = () => {
    if (why || running) return
    if (needsPreview(action)) openPreview(action)
    else apply()
  }

  return (
    <>
      <button
        type="button"
        ref={button}
        data-fix
        className={styles.smallButton}
        aria-label={label ?? accessibleName(action, { layerName })}
        aria-disabled={!!why || running}
        aria-busy={running}
        aria-describedby={reason ? reasonId : undefined}
        title={reason ?? undefined}
        onClick={click}
      >
        {running ? textsOf(action).progress : visible(label ?? action.label, action.asset?.name)}
      </button>
      {reason && <span id={reasonId} className={styles.visuallyHidden}>{reason}</span>}
      {open && (
        <FixPreview
          action={action}
          preview={fix.preview}
          onApply={(choice) => apply({ choice, fromPreview: true })}
          onClose={() => requestAnimationFrame(() => button.current?.focus())}
          disabled={!!why || running}
        />
      )}
    </>
  )
}

export default FixButton
