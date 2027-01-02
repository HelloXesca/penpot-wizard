import { useEffect } from 'react'
import ChatMessages from './ChatMessages/ChatMessages'
import Footer from './Footer/Footer'
import { MoveBar } from './Footer/MoveNotice'
import CodeModeNotice from './CodeModeNotice/CodeModeNotice'
import ToolApproval from './ToolApproval/ToolApproval'
import StartPage from './StartPage/StartPage'
import ChecksNote from './ChecksNote/ChecksNote'
import StorageNotice from './StorageNotice/StorageNotice'
import UndoWarning from './UndoWarning/UndoWarning'
import ProjectSearchBar from './ProjectSearch/ProjectSearchBar'
import SettingsPanel from '@/components/SettingsPanel/SettingsPanel'
import ConversationHistoryPanel from '@/components/ConversationHistoryPanel/ConversationHistoryPanel'
import FileTreePanel from '@/components/FileTreePanel/FileTreePanel'
import StreamingCancelDialog from '@/components/StreamingCancelDialog/StreamingCancelDialog'
import { $activeConversationId, loadActiveConversation } from '@/stores/activeConversationStore'
import { $isSettingsPanelOpen, closeSettingsPanel, openSettingsPanel } from '@/stores/settingsPanelStore'
import { $isConversationHistoryPanelOpen, closeConversationHistoryPanel } from '@/stores/conversationHistoryPanelStore'
import { $isFileTreePanelOpen, closeFileTreePanel } from '@/stores/fileTreePanelStore'
import { $isConnected } from '@/stores/settingsStore'
import { $showCancelDialog, $streamingMessage, isStreaming, setPendingAction } from '@/stores/streamingMessageStore'
import { handleContinueStreaming, handleCancelStreaming } from '@/stores/conversationActionsStore'
import { useStore } from '@nanostores/react'
import styles from './Chat.module.css'

/**
 * Chat Component
 * Optimized chat interface
 * 
 * Performance improvements:
 * - Only active conversation messages in memory
 * - Streaming message separated from history
 * - Minimal re-renders during streaming
 * - Lightweight metadata for conversation list
 */
function Chat() {
  const activeConversationId = useStore($activeConversationId)
  const showCancelDialog = useStore($showCancelDialog)
  const streamingMessage = useStore($streamingMessage)
  const isSettingsPanelOpen = useStore($isSettingsPanelOpen)
  const isConversationHistoryPanelOpen = useStore($isConversationHistoryPanelOpen)
  const isFileTreePanelOpen = useStore($isFileTreePanelOpen)
  const isConnected = useStore($isConnected)

  // Load messages when component mounts if there's an active conversation ID
  useEffect(() => {
    if (activeConversationId) {
      loadActiveConversation(activeConversationId)
    }
  }, [activeConversationId])

  // Auto-open settings panel when config is not complete (no valid API connection)
  useEffect(() => {
    if (!isConnected) {
      openSettingsPanel()
    }
  }, [isConnected])

  useEffect(() => {
    if (showCancelDialog && !streamingMessage) {
      handleCancelStreaming()
    }
  }, [showCancelDialog, streamingMessage])

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isStreaming()) {
        e.preventDefault()
        e.returnValue = ''
        
        setPendingAction({
          type: 'reload'
        })
        
        return ''
      }
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [])

  // SRS-29 FR-3.1: a header panel covers the page, so the keyboard must not reach behind it
  const panelOpen = isSettingsPanelOpen || isConversationHistoryPanelOpen || isFileTreePanelOpen

  return (
    <div className={styles.chat}>
      <div className={styles.page} inert={panelOpen}>
        {!activeConversationId ? (
            <StartPage />
          ) : (
            <ChatMessages />
          )
        }
        {/* In a small panel the notices scroll on their own, so the message box never leaves the view */}
        <div className={styles.notices} data-testid="chat-notices">
          <UndoWarning />
          {/* SRS-24 FR-12.4: with an open chat only: the start page has no message box, so no Page check row */}
          {activeConversationId && <ChecksNote />}
          <StorageNotice />
          <CodeModeNotice />
          <ToolApproval />
          {/* SRS-23 FR-5.4: without a connection Settings opens over the chat, so nothing is read yet */}
          <ProjectSearchBar covered={panelOpen || !isConnected} />
        </div>
        <Footer />
      </div>
      
      {/* Settings panel */}
      <SettingsPanel
        isOpen={isSettingsPanelOpen}
        onClose={closeSettingsPanel}
        bar={<MoveBar />}
      />

      {/* Conversation history panel */}
      <ConversationHistoryPanel
        isOpen={isConversationHistoryPanelOpen}
        onClose={closeConversationHistoryPanel}
        bar={<MoveBar />}
      />

      {/* File hierarchy panel (SRS-19) */}
      <FileTreePanel
        isOpen={isFileTreePanelOpen}
        onClose={closeFileTreePanel}
      />

      {/* Streaming cancellation dialog */}
      {showCancelDialog && (
        <StreamingCancelDialog
          onContinue={handleContinueStreaming}
          onCancel={handleCancelStreaming}
        />
      )}
    </div>
  )
}

export default Chat

