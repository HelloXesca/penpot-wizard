import { useStore } from '@nanostores/react'
import {
  TrashIcon,
  ClockIcon,
  CalendarIcon,
  ChatBubbleLeftRightIcon,
  UserGroupIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline'
import { 
  tryCreateNewConversation,
  trySetActiveConversation,
  deleteConversation
} from '@/stores/conversationActionsStore'
import { $activeAgent, $combinedAgents } from '@/stores/agentsStore'
import { $conversationsMetadata } from '@/stores/conversationsMetadataStore'
import { isStreaming, setPendingAction } from '@/stores/streamingMessageStore'
import { getAgentIconComponent } from '@/utils/agentIcons'
import wizardIcon from '@/assets/wizard-hat-buddy.svg'
import styles from './StartPage.module.css'

/**
 * StartPage Component
 * 1. Title: "Choose an agent"
 * 2. Full list of agents (name + description) - click to start conversation
 * 3. On agent click: create conversation, hidden system message asking it to greet and introduce itself, stream response
 */
function StartPage() {
  const activeAgentId = useStore($activeAgent)
  const agentsData = useStore($combinedAgents)
  const conversationsMetadata = useStore($conversationsMetadata)
  const agentConversations = activeAgentId
    ? conversationsMetadata
        .filter(conversation => conversation.agentId === activeAgentId)
        .sort((a, b) => (b.createdAt?.getTime?.() ?? 0) - (a.createdAt?.getTime?.() ?? 0))
    : []

  const handleAgentClick = async (agentId) => {
    await tryCreateNewConversation(agentId)
  }
  
  const handleLoadConversation = (conversationId) => {
    trySetActiveConversation(conversationId)
  }

  const handleDeleteConversation = (conversationId, e) => {
    e.stopPropagation()
    if (isStreaming()) {
      setPendingAction({
        type: 'delete_conversation',
        data: { conversationId }
      })
      return
    }
    deleteConversation(conversationId)
  }

  return (
    <div className={styles.startPageContainer}>
      <div className={styles.mainContent}>
        <div className={styles.pageHeading}>
          <img className={styles.pageLogo} src={wizardIcon} alt="" aria-hidden="true" width="56" height="56" />
          <h2 className={styles.pageTitle}>Choose an agent</h2>
        </div>
        <p className={styles.sectionLabel}>
          <UserGroupIcon className={styles.sectionLabelIcon} aria-hidden />
          Available agents
        </p>
        <div className={styles.agentsGrid}>
          {agentsData.map((agent) => {
            const AgentIcon = getAgentIconComponent(agent.icon)
            return (
              <button
                key={agent.id}
                className={styles.agentCard}
                onClick={() => handleAgentClick(agent.id)}
              >
                <AgentIcon className={styles.agentCardIcon} aria-hidden />
                <div className={styles.agentCardContent}>
                  <h3 className={styles.agentCardName}>{agent.name}</h3>
                  <p className={styles.agentCardDescription}>
                    {agent.description}
                  </p>
                </div>
                <ChevronRightIcon className={styles.agentCardArrow} aria-hidden />
              </button>
            )
          })}
        </div>
      </div>
      
      {/* Conversation History */}
      {agentConversations.length > 0 && (
        <div className={styles.historySection}>
          <h3 className={styles.historyTitle}>
            <ClockIcon className={styles.historyTitleIcon} aria-hidden />
            Recent conversations
          </h3>
          <div className={styles.conversationGrid}>
            {agentConversations.map((conversation) => (
              <div 
                key={conversation.id}
                className={styles.conversationCard}
                onClick={() => handleLoadConversation(conversation.id)}
              >
                <button
                  className={styles.deleteConversationButton}
                  onClick={(e) => handleDeleteConversation(conversation.id, e)}
                  title="Delete conversation"
                  aria-label="Delete conversation"
                >
                  <TrashIcon className={styles.deleteConversationIcon} />
                </button>
                <div className={styles.conversationSummary} title={conversation.summary || undefined}>
                  {conversation.title || conversation.summary || 'New conversation'}
                </div>
                <div className={styles.conversationDate}>
                  <CalendarIcon className={styles.metaIcon} aria-hidden />
                  {conversation.createdAt.toLocaleDateString()}
                </div>
                <div className={styles.conversationMessages}>
                  <ChatBubbleLeftRightIcon className={styles.metaIcon} aria-hidden />
                  {conversation.messageCount} {conversation.messageCount === 1 ? 'message' : 'messages'}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export default StartPage
