import { memo } from 'react'
import SafeMarkdown from './SafeMarkdown'
import ToolCallsWithReviews from './MessageReviews'
import AiReviewCard from './AiReviewCard'
import AgentBadge from './AgentBadge/AgentBadge'
import styles from './ChatMessages.module.css'
import { selectionLabel, selectionTooltip } from '@/utils/selectionContext'
import { shownContent } from '@/utils/stopLine'
import SearchNotices from '../ProjectSearch/SearchNotices'
import ReuseLine from './ReuseLine'
import TextFitLine from './TextFitLine'

/**
 * One stored message of the history. SRS-34 FR-4.7: memoised, so a new message draws only itself and
 * the messages that did not change are not formatted again.
 * `notice` is what this reply's searches missed (SRS-23 FR-5.2). It is a new object on every change of the
 * chat, so a message with a notice is drawn again; its text is still not formatted again.
 */
const MessageItem = memo(({ message, notice, line }) => {
  // SRS-24 FR-10.1: a review that was asked for is in its message, one that ran by itself right after it
  const reviews = message.aiReviews ?? []
  const asked = reviews.filter((r) => !r.auto)
  const after = reviews.filter((r) => r.auto).map((r) => <AiReviewCard key={r.id} review={r} />)
  let shown = null
  // SRS-15 FR-21.4: the automatic review is hidden as a message; one muted line says it happened
  if (message.beautyReview && message.role === 'system') {
    const n = message.reviewCount ?? 0
    shown = (
      <div className={styles.reviewLine} role="note">
        Page check: {n} {n === 1 ? 'suggestion' : 'suggestions'} sent to the agent
      </div>
    )
  } else if (!message.hidden) {
    shown = (
      <div className={`${styles.message} ${styles[message.role]}`}>
        {/* Show agent badge for assistant messages */}
        {message.role === 'assistant' && message.agentId && (
          <AgentBadge agentId={message.agentId} level={message.level} modelId={message.modelId} costKey={message.costKey} fastEdit={message.fastEdit} />
        )}
        {/* Show tool calls above the message; an AI review takes the place of its call (SRS-24) */}
        <ToolCallsWithReviews toolCalls={message.toolCalls} reviews={asked} />

        {/* SRS-8 FR-6.8: a message started with /name shows the skill as a chip */}
        {message.role === 'user' && message.skill && (
          <div className={styles.skillChip}>Skill: {message.skill}</div>
        )}
        <div className={styles.messageContent}>
          {message.role === 'assistant' ? (
            <SafeMarkdown>{shownContent(message.content)}</SafeMarkdown>
          ) : (
            message.content
          )}
        </div>
        <SearchNotices notice={notice} />
        <ReuseLine messageId={message.id} line={line} />
        <TextFitLine messageId={message.id} />
        {/* SRS-12 FR-4.3: what was selected in Penpot when this message was sent */}
        {message.role === 'user' && message.selection?.shapes?.length > 0 && (
          <div
            className={styles.selectionNote}
            title={selectionTooltip(message.selection)}
            aria-label={`Sent with the selection: ${selectionTooltip(message.selection).replace(/\n/g, ', ')}`}
          >
            On: {selectionLabel(message.selection)}
          </div>
        )}
        <div className={styles.timestamp}>
          {message.timestamp.toLocaleTimeString()}
        </div>
      </div>
    )
  } else if (asked.length > 0) {
    shown = <ToolCallsWithReviews reviews={asked} />
  }
  return (
    <>
      {shown}
      {after}
    </>
  )
})

MessageItem.displayName = 'MessageItem'

export default MessageItem
