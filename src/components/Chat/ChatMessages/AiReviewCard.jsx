import { useState, useEffect, useRef } from 'react'
import { useStore } from '@nanostores/react'
import { computed } from 'nanostores'
import { EyeIcon } from '@heroicons/react/24/outline'
import BeautyFinding from '@/components/Chat/Footer/BeautyFinding'
import ToolCallDetails from './ToolCallDetails/ToolCallDetails'
import {
  $chatReviews, $reviewWatch, $reviewInfo, $reviewToggles, $reviewFocus, setReviewOpen, clearReviewFocus,
} from '@/stores/aiReviewStore'
import { $beautyFile } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { $isStreaming } from '@/stores/streamingMessageStore'
import { requestDraft } from '@/stores/messageDraftStore'
import { latestIds, lastOfScreenIds } from '@/utils/aiReview'
import { reviewCardView } from '@/utils/aiReviewView'
import { REVIEW } from '@/assets/reviewTexts'
import styles from './AiReviewCard.module.css'
import findingStyles from '@/components/Chat/Footer/BeautyRow.module.css'

// which review of each screen is the latest is a matter of the whole chat, so it is derived once for all cards
const $positions = computed($chatReviews, (chat) => {
  const records = chat.map((c) => c.record)
  return { latest: latestIds(records), lastOfScreen: lastOfScreenIds(records) }
})

/** A button, then what it opens. */
function Disclosure({ label, hideLabel, children }) {
  const [open, setOpen] = useState(false)
  return (
    <div className={styles.more}>
      <button type="button" className={styles.link} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? hideLabel : label}
      </button>
      {open && children}
    </div>
  )
}

/** SRS-24 FR-10: one AI review in the chat. `toolCall` gives the technical details; a review at the end of a turn has none. */
function AiReviewCard({ review, toolCall }) {
  const positions = useStore($positions)
  const watch = useStore($reviewWatch)
  const file = useStore($beautyFile)
  const v2 = useStore($guardrailsV2)
  const toggles = useStore($reviewToggles)
  const info = useStore($reviewInfo)
  const focus = useStore($reviewFocus)
  const streaming = useStore($isStreaming)
  const [notice, setNotice] = useState(null)
  const [details, setDetails] = useState(false)
  const heading = useRef(null)

  const view = reviewCardView(review, {
    latest: positions.latest.has(review.id), lastOfScreen: positions.lastOfScreen.has(review.id),
    watch, file, v2, toggle: toggles[review.id], info: info[review.id],
  })
  const showBody = view.state === 'finished' && (!view.canToggle || view.open)

  useEffect(() => {
    if (focus?.id !== review.id) return
    heading.current?.scrollIntoView?.({ block: 'start' })
    heading.current?.focus({ preventScroll: true })
    clearReviewFocus()
  }, [focus, review.id])

  // FR-12.3: a button writes in the message box and never starts a review
  const write = (text) => { if (!streaming) requestDraft(text) }
  const writeButton = (label, text) => (
    <button
      type="button"
      className={styles.primary}
      aria-disabled={streaming}
      title={streaming ? 'Wait for the agent to finish' : undefined}
      onClick={() => write(text)}
    >
      {label}
    </button>
  )
  const list = (cards, mode = 'open') => (
    <ul className={findingStyles.items}>
      {cards.map((f) => (
        <BeautyFinding
          key={mode === 'ignored' ? f.ignoreKey : f.key}
          finding={f}
          mode={mode}
          actions={view.actions}
          hideSource
          hideStale
          onNotice={setNotice}
        />
      ))}
    </ul>
  )

  return (
    <section className={styles.card} data-testid="ai-review" data-review-id={review.id}>
      <h3 className={styles.title} tabIndex={-1} ref={heading}>
        <EyeIcon className={styles.icon} aria-hidden="true" />
        <span>{view.title}</span>
      </h3>
      <p className={styles.scope}>{view.scope}</p>
      {view.tag && <p><span className={styles.tag}>{view.tag}</span></p>}
      {view.note && <p>{view.note}</p>}
      {view.older && <p className={styles.muted}>{REVIEW.older}</p>}
      {view.state === 'finished' && (
        <div className={styles.summary}>
          <span>{view.cards.length ? view.countText : view.emptyText}</span>
          {view.canToggle && (
            <button type="button" className={styles.button} aria-expanded={view.open} onClick={() => setReviewOpen(review.id, !view.open)}>
              {view.open ? REVIEW.hideFindings : REVIEW.showFindings}
            </button>
          )}
        </div>
      )}
      {showBody && (
        <>
          {view.cards.length > 0 && view.emptyText && <p>{view.emptyText}</p>}
          {view.info.map((line, i) => <p key={i} className={styles.muted}>{line}</p>)}
          {view.cards.length > 0 && list(view.cards)}
          {view.hints.length > 0 && (
            <Disclosure label={REVIEW.showUnsure(view.hints.length)} hideLabel={REVIEW.hideUnsure}>{list(view.hints)}</Disclosure>
          )}
          {view.ignored.length > 0 && (
            <Disclosure label={REVIEW.showIgnored(view.ignored.length)} hideLabel={REVIEW.hideIgnored}>{list(view.ignored, 'ignored')}</Disclosure>
          )}
          {view.dismissed.length > 0 && (
            <Disclosure label={REVIEW.showDismissed(view.dismissed.length)} hideLabel={REVIEW.hideDismissed(view.dismissed.length)}>
              {list(view.dismissed, 'dismissed')}
            </Disclosure>
          )}
        </>
      )}
      {notice && <p className={styles.muted} role="status">{notice}</p>}
      {view.confirmOnly && showBody && <p>{REVIEW.confirmOnly}</p>}
      <div className={styles.actions}>
        {view.ask && showBody && writeButton(view.ask.label, view.ask.text)}
        {view.reviewAgain && writeButton(REVIEW.reviewAgain, view.againText)}
        {view.tryAgain && writeButton(REVIEW.tryAgain, view.againText)}
        {toolCall && (
          <button type="button" className={styles.link} aria-expanded={details} onClick={() => setDetails(!details)}>
            {details ? REVIEW.hideDetails : REVIEW.showDetails}
          </button>
        )}
      </div>
      {toolCall && details && <ToolCallDetails toolCall={toolCall} isNested defaultOpen />}
    </section>
  )
}

export default AiReviewCard
