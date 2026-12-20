import { memo } from 'react'
import SafeMarkdown from './SafeMarkdown'
import ToolCallDetails from './ToolCallDetails/ToolCallDetails'
import AgentBadge from './AgentBadge/AgentBadge'
import styles from './ChatMessages.module.css'
import { selectionLabel, selectionTooltip } from '@/utils/selectionContext'

/**
 * MessageHistory Component (V2)
 * Displays the static message history (non-streaming messages)
 * This component is memoized to prevent re-renders during streaming
 * Only re-renders when the messages array actually changes
 */
const MessageHistory = memo(({ messages }) => {
  return (
    <>
      {messages.map((message) => {
        // SRS-15 FR-21.4: the automatic review is hidden as a message; one muted line says it happened
        if (message.beautyReview && message.role === 'system') {
          const n = message.reviewCount ?? 0
          return (
            <div key={message.id} className={styles.reviewLine} role="note">
              Beauty review: {n} {n === 1 ? 'suggestion' : 'suggestions'} sent to the agent
            </div>
          )
        }
        return !message.hidden && (
          <div
            key={message.id}
            className={`${styles.message} ${styles[message.role]}`}
          >
            {/* Show agent badge for assistant messages */}
            {message.role === 'assistant' && message.agentId && (
              <AgentBadge agentId={message.agentId} level={message.level} modelId={message.modelId} costKey={message.costKey} />
            )}
            {/* Show tool calls above the message */}
            {message.toolCalls && message.toolCalls.length > 0 && (
              <div className={styles.toolCallsContainer}>
                {message.toolCalls.map((toolCall, index) => (
                  <ToolCallDetails 
                    key={toolCall.toolCallId || index} 
                    toolCall={toolCall} 
                  />
                ))}
              </div>
            )}
            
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
      })}
    </>
  )
})

MessageHistory.displayName = 'MessageHistory'

export default MessageHistory

