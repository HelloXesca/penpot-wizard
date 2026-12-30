import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '@nanostores/react';
import { $conversationsMetadata, conversationLabel } from '@/stores/conversationsMetadataStore';
import { $activeConversationId } from '@/stores/activeConversationStore';
import { $penpotTheme } from '@/stores/penpotStore';
import {
  $isConversationHistoryPanelClosing,
  requestCloseConversationHistoryPanel,
} from '@/stores/conversationHistoryPanelStore';
import { getAgentById } from '@/stores/agentsStore';
import { trySetActiveConversation } from '@/stores/conversationActionsStore';
import DeleteConversationButton from './DeleteConversationButton';
import styles from './ConversationHistoryPanel.module.css';

function ConversationHistoryPanel({ isOpen, onClose }) {
  const penpotTheme = useStore($penpotTheme);
  const isClosing = useStore($isConversationHistoryPanelClosing);
  const conversationsMetadata = useStore($conversationsMetadata);
  const activeConversationId = useStore($activeConversationId);

  const sortedConversations = [...conversationsMetadata].sort(
    (a, b) => (b.createdAt?.getTime?.() ?? 0) - (a.createdAt?.getTime?.() ?? 0)
  );

  // SRS-29 FR-3.3: the opened row goes away with the panel, so the focus moves to the message box
  const focusMessageBox = useRef(false);

  const handleAnimationEnd = () => {
    if (isClosing) {
      onClose();
      if (focusMessageBox.current) {
        focusMessageBox.current = false;
        // a frame later: the page behind the panel is inert until the panel is gone
        requestAnimationFrame(() => document.querySelector('[data-message-box]')?.focus());
      }
    }
  };

  const handleConversationSelect = (conversationId) => {
    const switched = trySetActiveConversation(conversationId);
    if (switched) {
      focusMessageBox.current = true;
      requestCloseConversationHistoryPanel();
    }
  };

  const shouldRender = isOpen || isClosing;
  if (!shouldRender) return null;

  return createPortal(
    <div data-theme={penpotTheme} className={styles.themeWrapper}>
      <div
        className={`${styles.panel} ${isClosing ? styles.closing : ''}`}
        role="dialog"
        aria-label="Conversation history"
        onAnimationEnd={handleAnimationEnd}
      >
        <div className={styles.list} data-list tabIndex={-1}>
          {sortedConversations.length === 0 ? (
            <p className={styles.empty}>No recent conversations</p>
          ) : (
            sortedConversations.map((conversation) => {
              const agent = getAgentById(conversation.agentId);
              const isActive = conversation.id === activeConversationId;

              return (
                <div
                  key={conversation.id}
                  className={`${styles.item} ${isActive ? styles.active : ''}`}
                  data-conversation
                >
                  <button
                    type="button"
                    className={styles.itemContent}
                    onClick={() => handleConversationSelect(conversation.id)}
                    aria-current={isActive ? 'true' : undefined}
                  >
                    <span className={styles.itemSummary} title={conversation.summary || undefined}>
                      {conversationLabel(conversation)}
                      {conversation.title && conversation.summary && (
                        <span className={styles.itemSummarySubtitle}> — {conversation.summary}</span>
                      )}
                    </span>
                    <span className={styles.itemMeta}>
                      <span className={styles.itemAgent}>
                        {agent?.name ?? 'Agente'}
                      </span>
                      <span className={styles.itemDate}>
                        {conversation.createdAt.toLocaleDateString()}
                      </span>
                    </span>
                  </button>
                  <DeleteConversationButton
                    conversationId={conversation.id}
                    className={styles.deleteBtn}
                    iconClassName={styles.deleteIcon}
                  />
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

export default ConversationHistoryPanel;
