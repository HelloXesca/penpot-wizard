import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { $conversationsMetadata } from './conversationsMetadataStore';
import {
  loadMessagesFromStorage,
  addMessageToStorage as addMessageToStorageUtil,
  updateMessageInStorage as updateMessageInStorageUtil,
  patchMessageInStorage
} from '@/utils/messagesStorageUtils';

/**
 * Store for the active conversation (V2)
 * Only loads messages for the currently active conversation
 * This significantly reduces memory usage compared to V1
 */

/**
 * Active conversation ID (persisted)
 * This determines which conversation is currently being viewed
 */
export const $activeConversationId = persistentAtom(
  'activeConversationId',
  undefined
);

/**
 * Messages for the active conversation (NOT persisted in atom)
 * Messages are loaded from localStorage when conversation changes
 * This is a reactive atom but not persisted itself
 */
export const $activeConversationMessages = atom([]);

/**
 * Computed atom that combines metadata + messages for the active conversation
 * Returns a full Conversation object for compatibility with existing code
 * Returns null if no active conversation
 */
export const $activeConversationFull = computed(
  [$activeConversationMessages, $activeConversationId, $conversationsMetadata],
  (messages, activeId, metadata) => {
    if (!activeId) return null;

    const conversationMetadata = metadata.find(m => m.id === activeId);
    if (!conversationMetadata) return null;

    const conversation = {
      id: conversationMetadata.id,
      agentId: conversationMetadata.agentId,
      messages,
      title: conversationMetadata.title,
      summary: conversationMetadata.summary,
      createdAt: conversationMetadata.createdAt
    };

    return conversation;
  }
);

// SRS-33 FR-2.2: the conversation last opened here and the one before it, in memory only. A clean-up keeps both: the
// user may have just left one through the start page, or for a new conversation.
let current;
let previous;

const remember = (conversationId) => {
  if (!conversationId || conversationId === current) return;
  previous = current;
  current = conversationId;
};

/** SRS-33 FR-2.2: the conversations no clean-up may remove: the open one and the last two opened here. */
export const getKeptConversationIds = () => [...new Set([$activeConversationId.get(), current, previous].filter(Boolean))];

/** A conversation the user deleted is not kept any more. */
export const forgetConversation = (conversationId) => {
  if (previous === conversationId) previous = undefined;
  if (current === conversationId) {
    current = previous;
    previous = undefined;
  }
};

/** Tests only. */
export const __resetKeptConversations = () => {
  current = undefined;
  previous = undefined;
};

/**
 * Loads a conversation's messages into the active conversation atom
 * @param conversationId - The conversation ID to load
 */
export const loadActiveConversation = (conversationId) => {
  // Load messages from localStorage
  const messages = loadMessagesFromStorage(conversationId);
  
  // Update atoms
  $activeConversationId.set(conversationId);
  $activeConversationMessages.set(messages);
  remember(conversationId); // only once it is loaded: a start that fails changes nothing
};

/**
 * Clears the active conversation
 * Sets both ID and messages to empty
 */
export const clearActiveConversation = () => {
  $activeConversationId.set(undefined);
  $activeConversationMessages.set([]);
};

// SRS-24 FR-10: set by aiReviewStore (not imported here: cycle). The AI reviews an assistant message takes.
let claimReviews = null;
export const setReviewClaimer = (fn) => { claimReviews = fn ?? null; };

/**
 * Adds a message to the active conversation
 * Updates both the atom and localStorage
 * @param message - Message without id and timestamp (will be generated). Assistant messages may include agentId.
 * @returns The new message ID, or undefined if no active conversation
 */
export const addMessageToActive = (
  message
) => {
  const activeId = $activeConversationId.get();
  if (!activeId) return undefined;

  const newMessage = {
    ...message,
    id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    timestamp: new Date(),
    isStreaming: false
  };

  if (message.role === 'assistant' && claimReviews) {
    try {
      const reviews = claimReviews(activeId, newMessage.id);
      if (reviews?.length) newMessage.aiReviews = reviews;
    } catch (error) {
      console.error('Error attaching the AI reviews:', error); // never loses the message
    }
  }

  // Update atom (reactive)
  const currentMessages = $activeConversationMessages.get();
  $activeConversationMessages.set([...currentMessages, newMessage]);

  // Update localStorage (persistent)
  addMessageToStorageUtil(activeId, newMessage, { keep: getKeptConversationIds() });

  return newMessage.id;
};

/**
 * Adds a message to a conversation that may no longer be the open one. A deleted conversation does not come back.
 * @returns True if the message was added
 */
export const addMessageTo = (conversationId, message) => {
  if (!$conversationsMetadata.get().some((c) => c.id === conversationId)) return false;
  if ($activeConversationId.get() === conversationId) return Boolean(addMessageToActive(message));
  addMessageToStorageUtil(conversationId, {
    ...message,
    id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    timestamp: new Date(),
    isStreaming: false
  }, { keep: getKeptConversationIds() });
  return true;
};

/**
 * Updates a message in the active conversation
 * Updates both the atom and localStorage
 * @param messageId - The message ID to update
 * @param content - The new content
 * @param isStreaming - Optional streaming flag
 */
export const updateMessageInActive = (
  messageId,
  content,
  isStreaming
) => {
  const activeId = $activeConversationId.get();
  if (!activeId) return;

  // Update atom (reactive)
  const currentMessages = $activeConversationMessages.get();
  const updatedMessages = currentMessages.map(msg =>
    msg.id === messageId
      ? {
          ...msg,
          content,
          ...(isStreaming !== undefined && { isStreaming })
        }
      : msg
  );
  $activeConversationMessages.set(updatedMessages);

  // Update localStorage (persistent)
  updateMessageInStorageUtil(activeId, messageId, content, isStreaming, { keep: getKeptConversationIds() });
};

/**
 * SRS-24 FR-10: changes the AI reviews of a stored message, also of a conversation that is not the active one.
 * @param fn - (aiReviews[]) => aiReviews[]
 * @param options.final - the last write of a review: only it may remove old chats when storage is full (FR-10.13)
 */
export const patchMessageReviews = (conversationId, messageId, fn, { final = false } = {}) => {
  const patch = (msg) => ({ ...msg, aiReviews: fn(msg.aiReviews ?? []) });
  const messages = $activeConversationMessages.get();
  if (conversationId === $activeConversationId.get() && messages.some((msg) => msg.id === messageId)) {
    $activeConversationMessages.set(messages.map((msg) => (msg.id === messageId ? patch(msg) : msg)));
  }
  patchMessageInStorage(conversationId, messageId, patch, { keep: getKeptConversationIds(), cleanup: final });
};

/**
 * Gets the current messages of the active conversation
 * @returns Array of messages, or empty array if no active conversation
 */
export const getActiveMessages = () => {
  return $activeConversationMessages.get();
};

/**
 * Checks if there's an active conversation
 * @returns True if there's an active conversation
 */
export const hasActiveConversation = () => {
  return $activeConversationId.get() !== undefined;
};

/**
 * Gets the ID of the active conversation
 * @returns The conversation ID or undefined
 */
export const getActiveConversationId = () => {
  return $activeConversationId.get();
};
