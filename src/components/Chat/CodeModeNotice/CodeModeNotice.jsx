import { useStore } from '@nanostores/react'
import { $agentsData } from '@/stores/agentsStore'
import { $activeConversationId } from '@/stores/activeConversationStore'
import { $conversationsMetadata } from '@/stores/conversationsMetadataStore'
import { EngineFallbackNotice } from '@/components/Chat/ChatMessages/ToolCallDetails/ScriptCallDetails'
import { getAgentNotice } from '@/components/LeftSidebar/AgentsList/EditAgentForm/agentFormHelpers'
import styles from './CodeModeNotice.module.css'

/**
 * Small notice above the chat input when the active agent asked for code mode but is using the
 * classic tools (SRS-3 FR-7.3, AC-9). Renders nothing otherwise.
 */
function CodeModeNotice() {
  const agentsData = useStore($agentsData)
  const activeConversationId = useStore($activeConversationId)
  const metadata = useStore($conversationsMetadata)
  const agentId = metadata.find((m) => m.id === activeConversationId)?.agentId
  const notice = getAgentNotice(agentsData, agentId)
  if (!notice) return null
  return (
    <div className={styles.wrapper}>
      <EngineFallbackNotice message={notice} />
    </div>
  )
}

export default CodeModeNotice
