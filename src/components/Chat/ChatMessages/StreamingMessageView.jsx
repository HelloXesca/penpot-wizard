import { useStore } from '@nanostores/react'
import SafeMarkdown from './SafeMarkdown'
import { $pendingReviews } from '@/stores/aiReviewStore'
import { $activeConversationId } from '@/stores/activeConversationStore'
import { ExclamationTriangleIcon } from '@heroicons/react/24/outline'
import ToolCallsWithReviews from './MessageReviews'
import AgentBadge from './AgentBadge/AgentBadge'
import styles from './ChatMessages.module.css'

/**
 * StreamingMessageView Component (V2)
 * Displays the currently streaming message
 * This component re-renders with each chunk, but it's just ONE message
 * Much more efficient than re-rendering the entire message history
 */
function StreamingMessageView({ message }) {
  // SRS-24 FR-10.1: while streaming, the card takes the place of the running beauty-judge box
  const pending = useStore($pendingReviews)
  const conversationId = useStore($activeConversationId)
  if (!message) return null
  const asked = pending.filter((r) => r.conversationId === conversationId && !r.auto)

  // Generate a temporary timestamp for display
  const timestamp = new Date().toLocaleTimeString()

  return (
    <div className={`${styles.message} ${styles.assistant}`}>
      {/* Show agent badge for streaming assistant messages */}
      {message.agentId && <AgentBadge agentId={message.agentId} level={message.level} modelId={message.modelId} />}
      {/* Show tool calls above the message */}
      <ToolCallsWithReviews toolCalls={message.toolCalls} reviews={asked} />
      
      <div className={styles.messageContent}>
        {message.error ? (
          <div className={styles.errorMessage} role="alert">
            <ExclamationTriangleIcon className={styles.errorIcon} aria-hidden />
            <span>{message.error}</span>
          </div>
        ) : (
          <>
            <SafeMarkdown streaming={message.isStreaming}>{message.content}</SafeMarkdown>
            {message.isStreaming && <span className={styles.cursor}>|</span>}
          </>
        )}
      </div>
      <div className={styles.timestamp}>{timestamp}</div>
    </div>
  )
}

export default StreamingMessageView

