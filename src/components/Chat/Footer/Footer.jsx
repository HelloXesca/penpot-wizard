import { useState, useRef, useEffect } from 'react'
import { useStore } from '@nanostores/react'
import { PaperAirplaneIcon, StopIcon } from '@heroicons/react/24/outline'
import { $activeConversationFull } from '@/stores/activeConversationStore'
import { $streamingMessage, abortCurrentStream } from '@/stores/streamingMessageStore'
import { sendUserMessage } from '@/stores/conversationActionsStore'
import LevelPicker from './LevelPicker'
import styles from './Footer.module.css'

/**
 * Footer Component
 * Input area for sending messages
 */
function Footer() {
  const [message, setMessage] = useState('')
  const textareaRef = useRef(null)
  
  const activeConversation = useStore($activeConversationFull)
  const streamingMessage = useStore($streamingMessage)
  
  // Check if streaming is active
  const isStreaming = streamingMessage?.isStreaming || false
  
  const handleInputChange = (e) => {
    setMessage(e.target.value)
  }

  const handleSend = async () => {
    if (!message.trim() || isStreaming || !activeConversation) {
      return
    }
    
    const userMessage = message.trim()
    setMessage('')
    
    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
    
    // Send message
    await sendUserMessage(userMessage)
  }

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleStop = () => {
    abortCurrentStream()
  }

  // Auto-resize textarea to fit its content, up to half the panel height
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const borders = textarea.offsetHeight - textarea.clientHeight
    const contentHeight = textarea.scrollHeight + borders
    const maxHeight = Math.round(window.innerHeight * 0.5)
    textarea.style.height = Math.min(contentHeight, maxHeight) + 'px'
    textarea.style.overflowY = contentHeight > maxHeight ? 'auto' : 'hidden'
  }, [message])

  // Focus textarea when agent finishes talking (streaming ends)
  const prevIsStreamingRef = useRef(null)
  useEffect(() => {
    const wasStreaming = prevIsStreamingRef.current
    prevIsStreamingRef.current = isStreaming

    if (wasStreaming === true && !isStreaming && textareaRef.current) {
      // Use requestAnimationFrame to ensure the textarea is enabled before focusing
      const id = requestAnimationFrame(() => {
        textareaRef.current?.focus()
      })
      return () => cancelAnimationFrame(id)
    }
  }, [isStreaming])

  // Don't render if no active conversation
  if (!activeConversation) {
    return null
  }

  return (
    <footer className={styles.footer}>
      <div className={styles.inputContainer}>
        <textarea
          ref={textareaRef}
          value={message}
          onChange={handleInputChange}
          onKeyPress={handleKeyPress}
          placeholder={isStreaming ? "AI is responding..." : "Type your message here... (Press Enter to send, Shift+Enter for new line)"}
          className={styles.textarea}
          rows={1}
          disabled={isStreaming}
        />
        <LevelPicker disabled={isStreaming} onChange={() => textareaRef.current?.focus()} />
        {isStreaming ? (
          <button 
            onClick={handleStop}
            className={styles.stopButton}
            title="Stop generating"
            aria-label="Stop generating"
          >
            <StopIcon className={styles.stopIcon} />
          </button>
        ) : (
          <button 
            onClick={handleSend}
            disabled={!message.trim()}
            className={styles.sendButton}
            title="Send message"
            aria-label="Send message"
          >
            <PaperAirplaneIcon className={styles.sendIcon} />
          </button>
        )}
      </div>
    </footer>
  )
}

export default Footer

