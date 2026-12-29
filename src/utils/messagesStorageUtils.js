import { deleteUsageFromStorage } from './usageStorage';
import { deleteConversationMetadata } from '@/stores/conversationsMetadataStore';
import { noteNotSaved } from '@/stores/storageNoticeStore';
import { MESSAGES_PREFIX, writeWithRoom } from './chatRoom';

/**
 * Utilities for managing messages in localStorage
 * V2 stores messages separately from conversation metadata
 * This allows loading conversation lists without loading all messages
 */

/**
 * Deletes both messages and metadata for a conversation
 * @param conversationId - The conversation ID
 */
export const deleteConversationData = (conversationId) => {
  deleteMessagesFromStorage(conversationId);
  deleteUsageFromStorage(conversationId); // SRS-14 FR-6.1
  deleteConversationMetadata(conversationId);
};

/**
 * Saves all messages for a conversation to localStorage. When the storage is full, the oldest chats are removed one
 * at a time until it fits, never this one or one of `keep`; if it cannot fit, none is removed (SRS-33).
 * @param conversationId - The conversation ID
 * @param messages - Array of messages to save
 * @returns true when it was written
 */
export const saveMessagesToStorage = (conversationId, messages, { keep = [] } = {}) => {
  try {
    const key = `${MESSAGES_PREFIX}${conversationId}`;
    const serialized = JSON.stringify(
      messages.map(msg => ({
        ...msg,
        timestamp: msg.timestamp.toISOString()
      }))
    );
    const { ok } = writeWithRoom(() => localStorage.setItem(key, serialized), { keep: [conversationId, ...keep] });
    if (!ok) noteNotSaved();
    return ok;
  } catch (error) {
    console.error('Error saving messages to storage:', error);
    return false;
  }
};

/**
 * Loads all messages for a conversation from localStorage
 * @param conversationId - The conversation ID
 * @returns Array of messages, or empty array if not found
 */
export const loadMessagesFromStorage = (conversationId) => {
  try {
    const key = `${MESSAGES_PREFIX}${conversationId}`;
    const serialized = localStorage.getItem(key);
    
    if (!serialized) {
      return [];
    }
    
    const parsed = JSON.parse(serialized);
    
    // Deserialize and reconstruct Date objects
    return parsed.map((msg) => ({
      ...msg,
      timestamp: new Date(msg.timestamp)
    }));
  } catch (error) {
    console.error('Error loading messages from storage:', error);
    return [];
  }
};

/**
 * Deletes all messages for a conversation from localStorage
 * @param conversationId - The conversation ID
 */
export const deleteMessagesFromStorage = (conversationId) => {
  try {
    const key = `${MESSAGES_PREFIX}${conversationId}`;
    localStorage.removeItem(key);
  } catch (error) {
    console.error('Error deleting messages from storage:', error);
  }
};

/**
 * Adds a single message to the end of a conversation in localStorage
 * This is more efficient than loading all messages, adding one, and saving all
 * @param conversationId - The conversation ID
 * @param message - The message to add
 * @param options.keep - conversation ids a full storage never removes (SRS-33)
 */
export const addMessageToStorage = (conversationId, message, { keep = [] } = {}) => {
  try {
    const messages = loadMessagesFromStorage(conversationId);
    messages.push(message);
    saveMessagesToStorage(conversationId, messages, { keep });
  } catch (error) {
    console.error('Error adding message to storage:', error);
  }
};

/**
 * Applies `fn` to one stored message. Writes nothing when no message has that id, so a deleted chat does not come back.
 * A write that succeeds cleans up nothing. When storage is full and `cleanup` is off, nothing is written and no chat is
 * removed. With `cleanup` on, the oldest chats are removed one at a time until it fits, never the written one or one of
 * `keep` (the open one and the last two opened); if it cannot fit, none is removed and the stored message stays as it was (SRS-33).
 * @returns true when it was written
 */
export const patchMessageInStorage = (conversationId, messageId, fn, { keep = [], cleanup = false } = {}) => {
  try {
    const messages = loadMessagesFromStorage(conversationId);
    if (!messages.some(msg => msg.id === messageId)) return false;
    const key = `${MESSAGES_PREFIX}${conversationId}`;
    const serialized = JSON.stringify(
      messages.map(msg => (msg.id === messageId ? fn(msg) : msg))
        .map(msg => ({ ...msg, timestamp: msg.timestamp.toISOString() }))
    );
    return writeWithRoom(() => localStorage.setItem(key, serialized), { keep: [conversationId, ...keep], cleanup }).ok;
  } catch (error) {
    console.error('Error patching message in storage:', error);
    return false;
  }
};

/**
 * Updates a specific message in localStorage
 * @param conversationId - The conversation ID
 * @param messageId - The ID of the message to update
 * @param content - The new content
 * @param isStreaming - Optional streaming flag
 */
export const updateMessageInStorage = (
  conversationId,
  messageId,
  content,
  isStreaming,
  { keep = [] } = {}
) => {
  try {
    const messages = loadMessagesFromStorage(conversationId);
    const updatedMessages = messages.map(msg =>
      msg.id === messageId
        ? {
            ...msg,
            content,
            ...(isStreaming !== undefined && { isStreaming })
          }
        : msg
    );
    saveMessagesToStorage(conversationId, updatedMessages, { keep });
  } catch (error) {
    console.error('Error updating message in storage:', error);
  }
};
