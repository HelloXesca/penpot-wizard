import { persistentAtom } from '@nanostores/persistent';
import { mergeSticky } from '@/skills/sticky';
import { isQuotaError } from '@/utils/storageQuota';

/**
 * Store for conversation metadata (V2)
 * Stores only metadata without messages, reducing memory footprint
 * Messages are stored separately in localStorage via messagesStorageUtils
 */

export const $conversationsMetadata = persistentAtom(
  'conversationsMetadata',
  [],
  {
    encode: (metadata) =>
      JSON.stringify(
        metadata.map((conv) => ({
          ...conv,
          createdAt: conv.createdAt.toISOString()
        }))
      ),
    decode: (value) => {
      try {
        const parsed = JSON.parse(value);
        return parsed.map((conv) => ({
          ...conv,
          createdAt: new Date(conv.createdAt)
        }));
      } catch {
        return [];
      }
    }
  }
);

/** The name of a conversation as the interface shows it. */
export const conversationLabel = (c) => c?.title || c?.summary || 'New conversation';

/**
 * SRS-33 FR-6: a list write that a full storage refuses is skipped, not thrown. A title or a count is not worth
 * removing a chat, and a throw at the end of a turn would leave the chat stuck.
 * @returns true when it was written
 */
const saveList = (next) => {
  try {
    $conversationsMetadata.set(next);
    return true;
  } catch (error) {
    if (!isQuotaError(error)) throw error;
    console.warn('Storage is full: the conversation list was not updated', error);
    return false;
  }
};

/**
 * Creates new conversation metadata
 * Note: This only creates metadata, not the actual messages store
 * Throws when the storage is full: the caller runs it through writeWithRoom (SRS-33).
 * @param agentId - The agent ID
 * @returns The new conversation ID
 */
export const createConversationMetadata = (agentId) => {
  const conversationId = `conv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

  const newMetadata = {
    id: conversationId,
    agentId,
    title: null,
    summary: null,
    createdAt: new Date(),
    messageCount: 0
  };

  const currentMetadata = $conversationsMetadata.get();
  $conversationsMetadata.set([newMetadata, ...currentMetadata]);

  return conversationId;
};

/**
 * Updates conversation metadata
 * @param conversationId - The conversation ID
 * @param updates - Partial updates to apply
 */
export const updateConversationMetadata = (
  conversationId,
  updates
) => {
  const metadata = $conversationsMetadata.get();
  const updatedMetadata = metadata.map(conv =>
    conv.id === conversationId ? { ...conv, ...updates } : conv
  );
  saveList(updatedMetadata);
};

/**
 * Deletes conversation metadata
 * Note: This doesn't delete the messages from storage
 * Use deleteMessagesFromStorage() separately if needed
 * @param conversationId - The conversation ID
 */
export const deleteConversationMetadata = (conversationId) => {
  const metadata = $conversationsMetadata.get();
  const updatedMetadata = metadata.filter(conv => conv.id !== conversationId);
  saveList(updatedMetadata);
};

/**
 * Gets metadata for a specific conversation
 * @param conversationId - The conversation ID
 * @returns Metadata or undefined if not found
 */
export const getMetadataById = (conversationId) => {
  const metadata = $conversationsMetadata.get();
  return metadata.find(conv => conv.id === conversationId);
};

/**
 * Gets all metadata for a specific agent
 * @param agentId - The agent ID
 * @returns Array of metadata sorted by date (newest first)
 */
export const getMetadataByAgent = (agentId) => {
  const metadata = $conversationsMetadata.get();
  return metadata
    .filter(conv => conv.agentId === agentId)
    .sort((a, b) => (b.createdAt?.getTime?.() ?? 0) - (a.createdAt?.getTime?.() ?? 0));
};

/**
 * Increments the message count for a conversation
 * Useful when adding messages
 * @param conversationId - The conversation ID
 */
export const incrementMessageCount = (conversationId) => {
  const metadata = $conversationsMetadata.get();
  const updatedMetadata = metadata.map(conv =>
    conv.id === conversationId
      ? { ...conv, messageCount: conv.messageCount + 1 }
      : conv
  );
  saveList(updatedMetadata);
};

/**
 * Updates the summary for a conversation
 * @param conversationId - The conversation ID
 * @param summary - The summary text
 */
export const updateSummary = (conversationId, summary) => {
  updateConversationMetadata(conversationId, { summary });
};

/**
 * Updates the title and summary for a conversation
 * @param conversationId - The conversation ID
 * @param title - The title text (short, max ~6 words)
 * @param summary - The summary text
 */
export const updateTitleAndSummary = (conversationId, title, summary) => {
  updateConversationMetadata(conversationId, { title, summary });
};


/**
 * SRS-8 FR-7.3: merges a turn's skill uses into the conversation's sticky skills. Uses the
 * conversation id captured when the turn started, so switching conversations mid-turn is safe.
 * @param conversationId - The conversation ID captured at send
 * @param uses - [{ agentId, skillId, by, seq }]
 */
export const mergeStickySkills = (conversationId, uses) => {
  if (!conversationId || !uses?.length) return;
  const conv = getMetadataById(conversationId);
  if (!conv) return;
  updateConversationMetadata(conversationId, { stickySkills: mergeSticky(conv.stickySkills, uses) });
};

/** SRS-8 FR-6.7: the conversation's sticky skills ([] for a new conversation). */
export const getStickySkills = (conversationId) => getMetadataById(conversationId)?.stickySkills ?? [];

/** SRS-23 FR-2.12: "do not ask again in this chat" before creating. It ends with the chat. */
export const setCreateWithoutAsking = (conversationId) => {
  if (conversationId) updateConversationMetadata(conversationId, { createWithoutAsking: true });
};

export const getCreateWithoutAsking = (conversationId) =>
  !!conversationId && getMetadataById(conversationId)?.createWithoutAsking === true;
