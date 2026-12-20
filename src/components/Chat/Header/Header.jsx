import { useState } from 'react'
import { useStore } from '@nanostores/react'
import {
  Cog6ToothIcon,
  ClockIcon,
  PlusIcon,
  RectangleStackIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline'
import { getAgentById } from '@/stores/agentsStore'
import {
  $isSettingsPanelOpen,
  openSettingsPanel,
  requestCloseSettingsPanel,
} from '@/stores/settingsPanelStore'
import {
  $isConversationHistoryPanelOpen,
  openConversationHistoryPanel,
  requestCloseConversationHistoryPanel,
} from '@/stores/conversationHistoryPanelStore'
import {
  $isFileTreePanelOpen,
  openFileTreePanel,
  requestCloseFileTreePanel,
} from '@/stores/fileTreePanelStore'
import { $conversationsMetadata } from '@/stores/conversationsMetadataStore'
import { $activeConversationId } from '@/stores/activeConversationStore'
import { goToNewConversation } from '@/stores/conversationActionsStore'
import wizardIcon from '@/assets/wizard-hat-buddy.svg'
import SessionCost from './SessionCost'
import styles from './Header.module.css'

const HOVER_TITLES = {
  fileTree: 'File hierarchy',
  closeFileTree: 'Close file hierarchy',
  settings: 'Settings',
  history: 'Conversation history',
  new: 'New conversation',
  closeSettings: 'Close settings',
  closeHistory: 'Close history',
}

function Header() {
  const [hoveredButton, setHoveredButton] = useState(null)
  const isSettingsOpen = useStore($isSettingsPanelOpen)
  const isHistoryPanelOpen = useStore($isConversationHistoryPanelOpen)
  const isFileTreeOpen = useStore($isFileTreePanelOpen)
  const activeConversationId = useStore($activeConversationId)
  const conversationsMetadata = useStore($conversationsMetadata)

  const activeConversationMetadata = activeConversationId
    ? conversationsMetadata.find((m) => m.id === activeConversationId)
    : null

  const activeAgent = activeConversationMetadata?.agentId
    ? getAgentById(activeConversationMetadata.agentId)
    : null

  const getSectionTitle = () => {
    if (hoveredButton) return HOVER_TITLES[hoveredButton]
    if (isSettingsOpen) return 'Settings'
    if (isHistoryPanelOpen) return 'Conversation history'
    if (isFileTreeOpen) return 'File hierarchy'
    if (!activeConversationId) return 'New conversation'
    return (
      activeConversationMetadata?.title ||
      activeConversationMetadata?.summary ||
      activeAgent?.name ||
      'Conversation'
    )
  }

  return (
    <header className={styles.header}>
      <div className={styles.leftSection}>
        <img className={styles.logo} src={wizardIcon} alt="" aria-hidden="true" width="32" height="32" />
        <h1 className={styles.sectionTitle}>{getSectionTitle()}</h1>
        {/* SRS-14 FR-7.1, D-4: the conversation's cost, next to its title */}
        {!isSettingsOpen && !isHistoryPanelOpen && !isFileTreeOpen && <SessionCost />}
      </div>

      <div className={styles.rightSection}>
        {/* SRS-19 FR-1.1: File hierarchy, immediately left of Settings */}
        {isFileTreeOpen ? (
          <button
            className={styles.iconBtn}
            onClick={requestCloseFileTreePanel}
            title="Close file hierarchy"
            aria-label="Close file hierarchy"
            onMouseEnter={() => setHoveredButton('closeFileTree')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <XMarkIcon className={styles.icon} />
          </button>
        ) : (
          <button
            className={styles.iconBtn}
            onClick={openFileTreePanel}
            title="File hierarchy"
            aria-label="Open file hierarchy"
            onMouseEnter={() => setHoveredButton('fileTree')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <RectangleStackIcon className={styles.icon} />
          </button>
        )}
        {isSettingsOpen ? (
          <button
            className={styles.iconBtn}
            onClick={requestCloseSettingsPanel}
            title="Close settings"
            aria-label="Close settings"
            onMouseEnter={() => setHoveredButton('closeSettings')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <XMarkIcon className={styles.icon} />
          </button>
        ) : (
          <button
            className={styles.iconBtn}
            onClick={openSettingsPanel}
            title="Settings"
            aria-label="Open settings"
            onMouseEnter={() => setHoveredButton('settings')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <Cog6ToothIcon className={styles.icon} />
          </button>
        )}
        {isHistoryPanelOpen ? (
          <button
            className={styles.iconBtn}
            onClick={requestCloseConversationHistoryPanel}
            title="Close history"
            aria-label="Close history"
            onMouseEnter={() => setHoveredButton('closeHistory')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <XMarkIcon className={styles.icon} />
          </button>
        ) : (
          <button
            className={styles.iconBtn}
            onClick={openConversationHistoryPanel}
            title="Conversation history"
            aria-label="Open conversation history"
            onMouseEnter={() => setHoveredButton('history')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <ClockIcon className={styles.icon} />
          </button>
        )}
        <button
          className={`${styles.iconBtn} ${styles.newBtn}`}
          onClick={goToNewConversation}
          title="New conversation"
          aria-label="New conversation"
          onMouseEnter={() => setHoveredButton('new')}
          onMouseLeave={() => setHoveredButton(null)}
        >
          <PlusIcon className={styles.icon} />
        </button>
      </div>
    </header>
  )
}

export default Header
