import { useLayoutEffect, useState } from 'react'
import { useStore } from '@nanostores/react'
import {
  Cog6ToothIcon,
  ClockIcon,
  PlusIcon,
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
import StethoscopeIcon from './StethoscopeIcon'
import styles from './Header.module.css'

// SRS-29 FR-2.1: hover keys name a slot, not a button: an open button and its close button are the same
// element, so no mouseenter follows a click. The title is read from the stores at render.
// Slots of the buttons that are not rendered while Settings is open:
const HIDDEN_IN_SETTINGS = new Set(['fileTree', 'history', 'new'])

function Header() {
  const [hoveredButton, setHoveredButton] = useState(null)
  const isSettingsOpen = useStore($isSettingsPanelOpen)
  const isHistoryPanelOpen = useStore($isConversationHistoryPanelOpen)
  const isFileTreeOpen = useStore($isFileTreePanelOpen)
  const activeConversationId = useStore($activeConversationId)
  const conversationsMetadata = useStore($conversationsMetadata)

  // SRS-29 FR-2.1: a removed button reports no mouseleave, so forget its hover here. Keyed on the
  // store because Settings can also open by itself.
  useLayoutEffect(() => {
    if (isSettingsOpen) setHoveredButton((h) => (HIDDEN_IN_SETTINGS.has(h) ? null : h))
  }, [isSettingsOpen])

  const activeConversationMetadata = activeConversationId
    ? conversationsMetadata.find((m) => m.id === activeConversationId)
    : null

  const activeAgent = activeConversationMetadata?.agentId
    ? getAgentById(activeConversationMetadata.agentId)
    : null

  const hoverTitles = {
    fileTree: isFileTreeOpen ? 'Close diagnosis' : 'Diagnosis',
    settings: isSettingsOpen ? 'Close settings' : 'Settings',
    history: isHistoryPanelOpen ? 'Close history' : 'Conversation history',
    new: 'New conversation',
  }

  const getSectionTitle = () => {
    if (hoveredButton) return hoverTitles[hoveredButton]
    if (isSettingsOpen) return 'Settings'
    if (isHistoryPanelOpen) return 'Conversation history'
    if (isFileTreeOpen) return 'Diagnosis'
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
        {/* SRS-19 FR-1.1: File hierarchy, immediately left of Settings.
            SRS-29 FR-1.1: only the Settings button is rendered while Settings is open */}
        {!isSettingsOpen && (isFileTreeOpen ? (
          <button
            className={styles.iconBtn}
            onClick={requestCloseFileTreePanel}
            title="Close diagnosis"
            aria-label="Close diagnosis"
            onMouseEnter={() => setHoveredButton('fileTree')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <XMarkIcon className={styles.icon} />
          </button>
        ) : (
          <button
            className={styles.iconBtn}
            onClick={openFileTreePanel}
            title="Diagnosis"
            aria-label="Open diagnosis"
            onMouseEnter={() => setHoveredButton('fileTree')}
            onMouseLeave={() => setHoveredButton(null)}
          >
            <StethoscopeIcon className={styles.icon} />
          </button>
        ))}
        {isSettingsOpen ? (
          <button
            className={styles.iconBtn}
            onClick={requestCloseSettingsPanel}
            title="Close settings"
            aria-label="Close settings"
            onMouseEnter={() => setHoveredButton('settings')}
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
        {!isSettingsOpen && (isHistoryPanelOpen ? (
          <button
            className={styles.iconBtn}
            onClick={requestCloseConversationHistoryPanel}
            title="Close history"
            aria-label="Close history"
            onMouseEnter={() => setHoveredButton('history')}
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
        ))}
        {!isSettingsOpen && (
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
        )}
      </div>
    </header>
  )
}

export default Header
