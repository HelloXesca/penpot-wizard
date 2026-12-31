import { memo, useMemo } from 'react'
import { useStore } from '@nanostores/react'
import MessageItem from './MessageItem'
import { noticesFor } from '@/projectSearch/notices'
import { $reuseLines } from '@/stores/reuseLineStore'

/**
 * MessageHistory Component (V2)
 * Displays the static message history (non-streaming messages)
 * This component is memoized to prevent re-renders during streaming
 * Only re-renders when the messages array actually changes; each MessageItem only when its message does
 */
const MessageHistory = memo(({ messages }) => {
  // SRS-23 FR-5.2, FR-5.3: what each reply's searches missed
  const notices = useMemo(() => noticesFor(messages), [messages])
  const lines = useStore($reuseLines) // SRS-26 FR-4.3
  return (
    <>
      {messages.map((message) => (
        <MessageItem key={message.id} message={message} notice={notices.get(message.id)} line={lines[message.id]} />
      ))}
    </>
  )
})

MessageHistory.displayName = 'MessageHistory'

export default MessageHistory
