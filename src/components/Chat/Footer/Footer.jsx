import { useState, useRef, useEffect, useMemo } from 'react'
import { useStore } from '@nanostores/react'
import { PaperAirplaneIcon, StopIcon } from '@heroicons/react/24/outline'
import { $activeConversationFull } from '@/stores/activeConversationStore'
import { $streamingMessage, requestUserStop } from '@/stores/streamingMessageStore'
import { sendUserMessage } from '@/stores/conversationActionsStore'
import { $userSkills, $skillOn, $fileSkillApprovals, currentSkillWinners, slashQuery } from '@/stores/skillsStore'
import { $fileSkills } from '@/stores/fileSkillsStore'
import LevelPicker from './LevelPicker'
import SlashMenu from './SlashMenu'
import SkillNotices from './SkillNotices'
import MoveNotice from './MoveNotice'
import { relocationBuilt } from '@/utils/relocationSwitch'
import SelectionChip from './SelectionChip'
import BeautyRow from './BeautyRow'
import { initBeautyLint } from '@/stores/beautyLintStore'
import { $draftRequest, takeDraft } from '@/stores/messageDraftStore'
import styles from './Footer.module.css'

const startList = () => document.querySelector('[data-list]')

/**
 * Footer Component
 * Input area for sending messages
 */
function Footer() {
  const [message, setMessage] = useState('')
  const textareaRef = useRef(null)
  const [messageBox] = useState(() => () => textareaRef.current)
  // SRS-8 FR-6.6: the / menu
  const [menuIndex, setMenuIndex] = useState(0)
  const [menuClosedFor, setMenuClosedFor] = useState(null)
  const userSkills = useStore($userSkills)
  const skillOn = useStore($skillOn)
  const fileSkills = useStore($fileSkills)
  const approvals = useStore($fileSkillApprovals)
  const query = slashQuery(message)
  const menuItems = useMemo(
    () => (query === null ? [] : currentSkillWinners().filter((s) => s.name.startsWith(query))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, userSkills, skillOn, fileSkills, approvals]
  )
  const menuOpen = query !== null && menuClosedFor !== message
  
  const draftRequest = useStore($draftRequest)
  const activeConversation = useStore($activeConversationFull)
  const streamingMessage = useStore($streamingMessage)
  
  // Check if streaming is active
  const isStreaming = streamingMessage?.isStreaming || false
  
  const handleInputChange = (e) => {
    setMessage(e.target.value)
    setMenuIndex(0)
  }

  const pickSkill = (skill) => {
    setMessage(`/${skill.name} `)
    textareaRef.current?.focus()
  }

  const handleKeyDown = (e) => {
    if (!menuOpen) return
    if (e.key === 'ArrowDown' && menuItems.length) {
      e.preventDefault()
      setMenuIndex((i) => (i + 1) % menuItems.length)
    } else if (e.key === 'ArrowUp' && menuItems.length) {
      e.preventDefault()
      setMenuIndex((i) => (i - 1 + menuItems.length) % menuItems.length)
    } else if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && menuItems[menuIndex]) {
      e.preventDefault()
      pickSkill(menuItems[menuIndex])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setMenuClosedFor(message)
    }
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
    requestUserStop()
  }

  // SRS-15: the beauty check row listens for file events (idempotent)
  useEffect(() => { initBeautyLint() }, [])

  // SRS-15 FR-5.6: text from "Ask the agent to fix these" goes in the box; it is never sent here
  useEffect(() => {
    if (!draftRequest || isStreaming) return
    const text = takeDraft()
    if (text) {
      setMessage((m) => (m.trim() ? `${m}\n\n${text}` : text))
      textareaRef.current?.focus()
    }
  }, [draftRequest, isStreaming])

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

  // Don't render if no active conversation, but for a question that waits (SRS-36 FR-3.1)
  if (!activeConversation) {
    return relocationBuilt()
      ? <div className={styles.startNotice}><MoveNotice next={startList} /></div>
      : null
  }

  return (
    <footer className={styles.footer}>
      <SkillNotices />
      {relocationBuilt() && <MoveNotice next={messageBox} />}
      <div className={styles.inputContainer}>
        <div className={styles.inputWrap}>
          {menuOpen && !isStreaming && (
            <SlashMenu id="slash-menu" items={menuItems} activeIndex={menuIndex} onPick={pickSkill} />
          )}
          <textarea
            ref={textareaRef}
            data-message-box
            value={message}
            onChange={handleInputChange}
            onKeyDown={handleKeyDown}
            onKeyPress={handleKeyPress}
            placeholder={isStreaming ? "AI is responding..." : "Type your message here, or / for a skill (Enter to send, Shift+Enter for new line)"}
            className={styles.textarea}
            rows={1}
            disabled={isStreaming}
            aria-label="Message"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={menuOpen && !isStreaming}
            aria-controls={menuOpen ? 'slash-menu' : undefined}
            aria-activedescendant={menuOpen && menuItems[menuIndex] ? `slash-menu-${menuIndex}` : undefined}
          />
        </div>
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
      <SelectionChip />
      <BeautyRow focusMessageBox={() => textareaRef.current?.focus()} />
    </footer>
  )
}

export default Footer

