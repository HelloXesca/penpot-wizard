import { memo, Fragment, useMemo } from 'react'
import SafeMarkdown from './SafeMarkdown'
import ToolCallsWithReviews from './MessageReviews'
import AiReviewCard from './AiReviewCard'
import AgentBadge from './AgentBadge/AgentBadge'
import styles from './ChatMessages.module.css'
import { selectionLabel, selectionTooltip } from '@/utils/selectionContext'
import { noticesFor } from '@/projectSearch/notices'
import SearchNotices from '../ProjectSearch/SearchNotices'

/**
 * MessageHistory Component (V2)
 * Displays the static message history (non-streaming messages)
 * This component is memoized to prevent re-renders during streaming
 * Only re-renders when the messages array actually changes
 */
const MessageHistory = memo(({ messages }) => {
  // SRS-23 FR-5.2, FR-5.3: what each reply's searches missed
  const notices = useMemo(() => noticesFor(messages), [messages])
  return (
    <>
      {messages.map((message) => {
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
                <AgentBadge agentId={message.agentId} level={message.level} modelId={message.modelId} costKey={message.costKey} />
              )}
              {/* Show tool calls above the message; an AI review takes the place of its call (SRS-24) */}
              <ToolCallsWithReviews toolCalls={message.toolCalls} reviews={asked} />

              {/* SRS-8 FR-6.8: a message started with /name shows the skill as a chip */}
              {message.role === 'user' && message.skill && (
                <div className={styles.skillChip}>Skill: {message.skill}</div>
              )}
              <div className={styles.messageContent}>
                {message.role === 'assistant' ? (
                  <SafeMarkdown>{message.content}</SafeMarkdown>
                ) : (
                  message.content
                )}
              </div>
              <SearchNotices notice={notices.get(message.id)} />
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
          <Fragment key={message.id}>
            {shown}
            {after}
          </Fragment>
        )
      })}
    </>
  )
})

MessageHistory.displayName = 'MessageHistory'

export default MessageHistory

