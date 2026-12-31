import { useRef, useEffect, useState } from 'react'
import { useStore } from '@nanostores/react'
import { $activeConversationMessages, $activeConversationId } from '@/stores/activeConversationStore'
import { $streamingMessage } from '@/stores/streamingMessageStore'
import { $pendingApprovals } from '@/stores/approvalStore'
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
  // SRS-34 FR-4: the chat follows the end only while the reader is there. Known from the reader's scrolls,
  // before the content or the box changes height; measuring after it is too late.
  const atEnd = useRef(true)
  const lastUser = useRef(null)
  const approvals = useStore($pendingApprovals)
  const seenApprovals = useRef(new Set())
  const [announcement, setAnnouncement] = useState({ n: 0, text: '' })

  useEffect(() => $reviewFocus.listen((focus) => { if (focus) hold.current = true }), [])
  // listen, not subscribe: nothing is said again when the chat is drawn
  useEffect(() => $reviewAnnouncement.listen((a) => { if (a) setAnnouncement({ n: a.n, text: announcementOf(a) }) }), [])
  useEffect(() => {
    hold.current = false
    atEnd.current = true // another chat is opened at its end
    lastTop.current = 0
    setAnnouncement({ n: 0, text: '' })
  }, [conversationId])

  // a jump to the end: smooth, as the stylesheet says
  const jumpToEnd = () => {
    const box = messagesContainerRef.current
    if (!box) return
    box.scrollTop = box.scrollHeight
    atEnd.current = true
  }

  // staying at the end is at once: a smooth scroll still under way would undo a small scroll up of the reader
  const stayAtEnd = () => {
    const box = messagesContainerRef.current
    if (!box || !atEnd.current || hold.current) return
    if (box.scrollTo) box.scrollTo({ top: box.scrollHeight, behavior: 'instant' })
    else box.scrollTop = box.scrollHeight
    lastTop.current = Math.min(box.scrollTop, box.scrollHeight - box.clientHeight)
  }

  // Follow the end when messages change or the answer grows; the user's own new message always goes there
  useEffect(() => {
    const user = messages.filter((m) => m.role === 'user' && !m.hidden).at(-1)?.id ?? null
    if (user !== lastUser.current) {
      lastUser.current = user
      hold.current = false
      jumpToEnd()
      return
    }
    // the reader may have moved up and the scroll event not have come yet
    const box = messagesContainerRef.current
    if (box && box.scrollTop < lastTop.current && box.scrollHeight - box.scrollTop - box.clientHeight > 1) {
      atEnd.current = false
    }
    stayAtEnd()
  }, [messages, streamingMessage, pending])

  // a new approval card waits for the user: the chat goes to the end, where the turn is
  useEffect(() => {
    const isNew = approvals.some((a) => !seenApprovals.current.has(a.id))
    seenApprovals.current = new Set(approvals.map((a) => a.id))
    if (!isNew) return
    hold.current = false
    jumpToEnd()
  }, [approvals])

  // SRS-24 FR-12.4: the note changes the height of the box. Only a reader who was at the end is taken there again
  useEffect(stayAtEnd, [noteShown])

  // The End key, from inside the chat or with nothing focused (a click on a message leaves the focus on the
  // page), unless a panel covers the chat. The browser's own scroll stops where the end was at the key press.
  useEffect(() => {
    const onEnd = (e) => {
      const box = messagesContainerRef.current
      if (e.key !== 'End' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !box || box.closest('[inert]')) return
      const inChat = box.contains(e.target) && !e.target.closest('input, textarea, select, [contenteditable]')
      if (!inChat && e.target !== document.body) return
      e.preventDefault()
      hold.current = false
      atEnd.current = true
      stayAtEnd()
    }
    document.addEventListener('keydown', onEnd)
    return () => document.removeEventListener('keydown', onEnd)
  }, [])

  // only a scroll down to the end lets go; the jump to the card goes up
  const onScroll = (e) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget
    const below = scrollHeight - scrollTop - clientHeight
    if (scrollTop > lastTop.current && below <= NEAR_BOTTOM) hold.current = false
    // Any move up leaves the end, also a small one, or the next piece of the answer would pull the reader
    // back. Not one the browser makes when the content gets shorter: that one ends at the end. Growth moves
    // nothing, and a scroll down that has not arrived yet (the smooth scroll) changes nothing. Nor does the
    // event of the chat's own move to the end, which may come after a wheel move up.
    if (scrollTop < lastTop.current && below > 1) atEnd.current = false
    else if ((below <= 1 && scrollTop !== lastTop.current) || (scrollTop > lastTop.current && below <= NEAR_BOTTOM)) atEnd.current = true
    lastTop.current = scrollTop
  }

  // A wheel or trackpad move up leaves the end before the box has moved: the next piece of the answer
  // would otherwise cancel that smooth scroll before its first step. Not one that a box inside the chat takes.
  const onWheel = (e) => {
    if (e.ctrlKey) return // pinch or Ctrl zoom
    if (e.deltaY >= 0 || Math.abs(e.deltaX) > -e.deltaY || e.currentTarget.scrollTop <= 0) return
    for (let el = e.target; el && el !== e.currentTarget; el = el.parentElement) if (el.scrollTop > 0) return
    atEnd.current = false
  }

  // the reviews no message holds yet and the streaming message does not draw
  const waiting = pending.filter((r) => r.conversationId === conversationId && (!streamingMessage || r.auto))

  return (
    <div className={styles.chatMessages} ref={messagesContainerRef} onScroll={onScroll} onWheel={onWheel}>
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
