import { useRef, useEffect, useState } from 'react'
import { useStore } from '@nanostores/react'
import { $activeConversationMessages, $activeConversationId } from '@/stores/activeConversationStore'
import { $streamingMessage } from '@/stores/streamingMessageStore'
import { $pendingReviews, $reviewFocus, $reviewAnnouncement, $chatReviews, $reviewWatch } from '@/stores/aiReviewStore'
import { $beautyFile } from '@/stores/beautyLintStore'
import { $guardrailsV2 } from '@/stores/settingsStore'
import { $checksNoteShown } from '@/stores/checksNoteStore'
import { reviewCardView } from '@/utils/aiReviewView'
import { REVIEW } from '@/assets/reviewTexts'
import MessageHistory from './MessageHistory'
import StreamingMessageView from './StreamingMessageView'
import AiReviewCard from './AiReviewCard'
import styles from './ChatMessages.module.css'

const NEAR_BOTTOM = 24

/** SRS-24 FR-12.5: what is said when a review ends; '' for a review of another chat. */
function announcementOf({ id }) {
  const record = $chatReviews.get().find((c) => c.record.id === id)?.record
  if (!record) return ''
  const view = reviewCardView(record, {
    latest: true, lastOfScreen: true, watch: $reviewWatch.get(), file: $beautyFile.get(), v2: $guardrailsV2.get(),
  })
  const { screenName } = record
  if (view.state === 'failed') return REVIEW.announceFailed(screenName)
  if (view.state === 'stopped') return REVIEW.announceStopped(screenName)
  if (view.emptyText === REVIEW.emptyOpen) return REVIEW.announceFinished(screenName, 'no open issues or warnings')
  // never "no issues or warnings" for a screen that was not judged or whose findings are hidden
  if (view.emptyText && view.emptyText !== REVIEW.empty) return `AI review of ${screenName} finished. ${view.emptyText}`
  return REVIEW.announceFinished(screenName, view.countText)
}

/**
 * ChatMessages Component
 * Optimized version that separates static history from streaming message
 * 
 * Performance benefits:
 * - MessageHistory is memoized and doesn't re-render during streaming
 * - Only StreamingMessageView re-renders with each chunk
 */
function ChatMessages() {
  const messages = useStore($activeConversationMessages)
  const conversationId = useStore($activeConversationId)
  const streamingMessage = useStore($streamingMessage)
  const pending = useStore($pendingReviews)
  const noteShown = useStore($checksNoteShown) // the note takes height from the chat
  const messagesContainerRef = useRef(null)
  const hold = useRef(false) // SRS-24 FR-11.6: "Show in chat" keeps the card in view
  const lastTop = useRef(0)
  const atEnd = useRef(true) // known before the box changes height; measuring after it is too late
  const lastUser = useRef(null)
  const [announcement, setAnnouncement] = useState({ n: 0, text: '' })

  useEffect(() => $reviewFocus.listen((focus) => { if (focus) hold.current = true }), [])
  // listen, not subscribe: nothing is said again when the chat is drawn
  useEffect(() => $reviewAnnouncement.listen((a) => { if (a) setAnnouncement({ n: a.n, text: announcementOf(a) }) }), [])
  useEffect(() => {
    hold.current = false
    setAnnouncement({ n: 0, text: '' })
  }, [conversationId])

  const scrollToEnd = () => {
    const box = messagesContainerRef.current
    if (!box) return
    box.scrollTop = box.scrollHeight
    atEnd.current = true
  }

  // Auto-scroll to bottom when messages change or streaming updates
  useEffect(() => {
    const user = messages.filter((m) => m.role === 'user' && !m.hidden).at(-1)?.id ?? null
    if (user !== lastUser.current) hold.current = false
    lastUser.current = user
    if (!hold.current) scrollToEnd()
  }, [messages, streamingMessage, pending])

  // SRS-24 FR-12.4: the note changes the height of the box. Only a reader who was at the end is taken there again
  useEffect(() => {
    if (atEnd.current && !hold.current) scrollToEnd()
  }, [noteShown])

  // only a scroll down to the end lets go; the jump to the card goes up
  const onScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget
    if (scrollTop > lastTop.current && scrollHeight - scrollTop - clientHeight <= NEAR_BOTTOM) hold.current = false
    // a scroll down that has not arrived yet (the smooth scroll to the end) does not change what was known
    if (scrollHeight - scrollTop - clientHeight <= NEAR_BOTTOM) atEnd.current = true
    else if (scrollTop < lastTop.current) atEnd.current = false
    lastTop.current = scrollTop
  }

  // the reviews no message holds yet and the streaming message does not draw
  const waiting = pending.filter((r) => r.conversationId === conversationId && (!streamingMessage || r.auto))

  return (
    <div className={styles.chatMessages} ref={messagesContainerRef} onScroll={onScroll}>
      {/* Static message history - doesn't re-render during streaming */}
      <MessageHistory messages={messages} />
      
      {waiting.map((review) => <AiReviewCard key={review.id} review={review} />)}

      {/* Streaming message - only this re-renders during streaming */}
      <StreamingMessageView message={streamingMessage} />

      <div role="status" className={styles.srOnly}>
        {/* keyed, so the same words are said again for another review */}
        <span key={announcement.n}>{announcement.text}</span>
      </div>
    </div>
  )
}

export default ChatMessages
