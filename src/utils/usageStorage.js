// SRS-14 FR-6: the usage ledger in localStorage, one key per conversation.
// No store imports here, so messagesStorageUtils can delete a ledger without an import cycle.

export const USAGE_PREFIX = 'usage_v1_';

const storage = () => globalThis.localStorage;

/**
 * @returns {{ entries: Array, legacy?: boolean } | null} null when the conversation has no ledger
 */
export function loadUsageFromStorage(conversationId) {
  if (!conversationId) return null;
  try {
    const raw = storage()?.getItem(`${USAGE_PREFIX}${conversationId}`);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.entries)) return null;
    return data;
  } catch {
    return null;
  }
}

export function saveUsageToStorage(conversationId, ledger) {
  if (!conversationId) return;
  try {
    storage()?.setItem(`${USAGE_PREFIX}${conversationId}`, JSON.stringify(ledger));
  } catch (error) {
    console.warn('SRS-14: could not save the usage ledger', error);
  }
}

/** FR-6.1: deleting a conversation deletes its ledger. */
export function deleteUsageFromStorage(conversationId) {
  if (!conversationId) return;
  try {
    storage()?.removeItem(`${USAGE_PREFIX}${conversationId}`);
  } catch {
    // nothing to do
  }
}
