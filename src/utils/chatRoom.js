import { $conversationsMetadata, conversationLabel } from '@/stores/conversationsMetadataStore';
import { noteRemoved } from '@/stores/storageNoticeStore';
import { USAGE_PREFIX } from './usageStorage';
import { isQuotaError } from './storageQuota';

/** SRS-33: making room in a full storage by removing the oldest chats. */

export const MESSAGES_PREFIX = 'messages_v2_';

/** Puts back the chats that were taken out, newest first. @returns the ones that no longer fit */
const putBack = (held) => {
  const lost = [];
  for (const chat of [...held].reverse()) {
    const { conv, messages, usage } = chat;
    try {
      if (messages !== null) localStorage.setItem(`${MESSAGES_PREFIX}${conv.id}`, messages);
    } catch (error) {
      console.error('A conversation could not be put back:', error);
      lost.unshift(chat);
      continue;
    }
    try {
      if (usage !== null) localStorage.setItem(`${USAGE_PREFIX}${conv.id}`, usage);
    } catch (error) {
      console.warn('The usage of a conversation could not be put back:', error);
    }
  }
  return lost;
};

/**
 * Runs `write`. Only when a full storage refuses it, takes out the oldest chats one at a time until it fits.
 * If it cannot fit, they are all put back.
 * @param write - the write; runs again after each removal, so a failed try must leave nothing behind
 * @param options.keep - conversation ids never removed
 * @param options.cleanup - false: never remove a chat
 * @returns { ok, removed: ids }. A non-quota error from `write` is thrown.
 */
export const writeWithRoom = (write, { keep = [], cleanup = true } = {}) => {
  const attempt = () => {
    try {
      write();
      return true;
    } catch (error) {
      if (!isQuotaError(error)) throw error;
      return false;
    }
  };

  if (attempt()) return { ok: true, removed: [] };
  if (!cleanup) return { ok: false, removed: [] };

  const kept = new Set(keep);
  const candidates = $conversationsMetadata.get()
    .filter((conv) => !kept.has(conv.id))
    .sort((a, b) => (a.createdAt?.getTime?.() ?? 0) - (b.createdAt?.getTime?.() ?? 0));

  const held = [];
  let ok = false;
  let failure;
  try {
    for (const conv of candidates) {
      const messages = localStorage.getItem(`${MESSAGES_PREFIX}${conv.id}`);
      const usage = localStorage.getItem(`${USAGE_PREFIX}${conv.id}`);
      if (messages === null && usage === null) continue;
      localStorage.removeItem(`${MESSAGES_PREFIX}${conv.id}`);
      localStorage.removeItem(`${USAGE_PREFIX}${conv.id}`);
      held.push({ conv, messages, usage });
      ok = attempt();
      if (ok) break;
    }
  } catch (error) {
    failure = { error };
  }

  const gone = ok ? held : putBack(held);
  if (gone.length) {
    const ids = new Set(gone.map((h) => h.conv.id));
    try {
      $conversationsMetadata.set($conversationsMetadata.get().filter((conv) => !ids.has(conv.id)));
    } catch (error) {
      console.error('The conversation list could not be updated:', error);
    }
    noteRemoved(gone.map((h) => conversationLabel(h.conv)));
  }
  if (failure) throw failure.error;
  return { ok, removed: gone.map((h) => h.conv.id) };
};
