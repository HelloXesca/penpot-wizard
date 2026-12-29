// SRS-24 FR-10: the AI reviews of the chats. A record is made where a run starts (runJudge) and completed on every way
// out of it. It waits in $pendingReviews until an assistant message of its chat takes it, and is stored on that message
// as `aiReviews` (FR-10.13), never in a tool payload, so what a model reads does not change (FR-12.6).
// This module must not import judgeStore, beautyReview or conversationActionsStore (import cycles).
import { atom, computed } from 'nanostores';
import { newRecord, finishRecord, isFinished, sameScreen } from '@/utils/aiReview';
import { $beautyFile, $designWatch } from '@/stores/beautyLintStore';
import {
  $activeConversationId, $activeConversationMessages, setReviewClaimer, patchMessageReviews,
} from '@/stores/activeConversationStore';
import { loadMessagesFromStorage } from '@/utils/messagesStorageUtils';

export const REVIEW_SESSION = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`; // one per load

export const $pendingReviews = atom([]); // records on no message yet, of any conversation, in start order
export const $reviewInfo = atom({}); // { [reviewId]: string[] } memory only
export const $reviewToggles = atom({}); // { [reviewId]: boolean } memory only (FR-10.5)
export const $reviewFocus = atom(null); // { id, n }, set by showInChat
export const $reviewAnnouncement = atom(null); // { n, id, status }, set when a run of this session ends

// the ids of `running`: a record reads "running" only while its run is going, also when its end could not be stored
export const $runningReviews = atom([]);

export const $reviewWatch = computed([$designWatch, $beautyFile, $runningReviews], (design, file, runningIds) => ({
  session: REVIEW_SESSION, epoch: design.epoch, fileId: file.fileId, lastEditAt: design.lastEditAt, running: runningIds,
}));

/** The reviews of the chat on screen, in chat order: [{ record, messageId|null }]. */
export const $chatReviews = computed([$activeConversationMessages, $pendingReviews, $activeConversationId], (messages, pending, id) => [
  ...messages.flatMap((m) => (m.aiReviews ?? []).map((record) => ({ record, messageId: m.id }))),
  ...pending.filter((r) => r.conversationId === id).map((record) => ({ record, messageId: null })),
]);

const running = new Map(); // id -> { record, messageId|null }
let seq = 0;
let focusSeq = 0;
let announceSeq = 0;

const replaceIn = (list, record) => list.map((r) => (r.id === record.id ? record : r));

/** Keeps the order the reviews started in. */
const insertByStart = (list, record) => {
  const at = list.findIndex((r) => r.startedAt > record.startedAt);
  return at < 0 ? [...list, record] : [...list.slice(0, at), record, ...list.slice(at)];
};
/** The last write also adds a record whose start could not be stored (FR-10.13). */
const upsert = (list, record) => (list.some((r) => r.id === record.id) ? replaceIn(list, record) : insertByStart(list, record));

/** Writes the record where it is now: on its message, or among the pending ones. `final`: the run is over. */
function write(record, messageId, { final = false } = {}) {
  const change = final ? upsert : replaceIn;
  if (messageId) patchMessageReviews(record.conversationId, messageId, (list) => change(list, record), { final });
  else $pendingReviews.set(replaceIn($pendingReviews.get(), record));
}

/** The records of a conversation, stored and pending. */
export function reviewsOf(conversationId) {
  const messages = conversationId == null ? []
    : conversationId === $activeConversationId.get() ? $activeConversationMessages.get()
      : loadMessagesFromStorage(conversationId);
  return [...messages.flatMap((m) => m.aiReviews ?? []), ...$pendingReviews.get().filter((r) => r.conversationId === conversationId)];
}

/** One step of taking a record back. A step that fails does not stop the next one. */
const quietly = (step) => {
  try { step(); } catch { /* a card never breaks a run */ }
};

/**
 * A run starts. A review that runs by itself goes on the last visible message at once; any other waits for the next
 * assistant message. Never throws; null on error, and then nothing of it is left: the run goes on without a card.
 * No other way leaves a run "running": runJudge has nothing that can throw between this and the `try` whose `finally`
 * calls endReview, endReview removes the id whatever its write did, and a reload empties `running`.
 */
export function beginReview({ conversationId = null, toolCallId = null, auto = false, screenId, screenName, target }) {
  let id = null;
  let last;
  try {
    seq += 1;
    id = `rv_${Date.now().toString(36)}_${seq}_${Math.random().toString(36).slice(2, 6)}`;
    const record = newRecord({ id, toolCallId, auto, conversationId, session: REVIEW_SESSION, target, screenId, screenName, now: Date.now() });
    last = auto && conversationId != null && conversationId === $activeConversationId.get()
      ? [...$activeConversationMessages.get()].reverse().find((m) => !m.hidden)
      : undefined;
    running.set(id, { record, messageId: last?.id ?? null });
    $runningReviews.set([...running.keys()]); // before the record can be drawn
    if (last) patchMessageReviews(conversationId, last.id, (list) => [...list, record]);
    else $pendingReviews.set([...$pendingReviews.get(), record]);
    return id;
  } catch {
    if (id !== null) {
      running.delete(id);
      quietly(() => $runningReviews.set([...running.keys()]));
      quietly(() => $pendingReviews.set($pendingReviews.get().filter((r) => r.id !== id)));
      if (last) quietly(() => patchMessageReviews(conversationId, last.id, (list) => list.filter((r) => r.id !== id)));
    }
    return null;
  }
}

/** The picture of review `id` is being made: an edit from now on tags its card, also while it runs (FR-10.7). */
export function markPicture(id, pictureAt) {
  try {
    const open = running.get(id);
    if (!open) return;
    open.record = { ...open.record, pictureAt };
    write(open.record, open.messageId);
  } catch { /* a card never breaks a run */ }
}

/** The run of review `id` is over, however it ended. Unknown id: nothing. Never throws. */
export function endReview(id, { run, delivered = null, dropped = false, pictureAt = null, cut = false } = {}) {
  const open = running.get(id);
  if (!open) return;
  let status = null;
  try {
    const list = reviewsOf(open.record.conversationId);
    const at = list.findIndex((r) => r.id === id);
    // a record that is not in the list (its start was not stored) has only the reviews that started earlier before it
    const before = at < 0 ? list.filter((r) => r.startedAt < open.record.startedAt) : list.slice(0, at);
    const prev = before.reverse().find((r) => isFinished(r) && sameScreen(r, open.record)) ?? null;
    const { record, info } = finishRecord(open.record, prev, { run, delivered, dropped, pictureAt, cut, now: Date.now() });
    if (info.length) $reviewInfo.set({ ...$reviewInfo.get(), [id]: info });
    write(record, open.messageId, { final: true });
    status = record.status;
  } catch { /* a card never breaks a run */ }
  try {
    running.delete(id);
    $runningReviews.set([...running.keys()]); // after the final record is where the card reads it
    if (status === null) return;
    announceSeq += 1;
    $reviewAnnouncement.set({ n: announceSeq, id, status });
  } catch { /* a card never breaks a run */ }
}

/** The next assistant message of a chat takes its pending reviews, also those of a message a handoff discarded. */
function claim(conversationId, messageId) {
  const pending = $pendingReviews.get();
  const taken = pending.filter((r) => r.conversationId === conversationId);
  if (!taken.length) return [];
  for (const r of taken) {
    const open = running.get(r.id);
    if (open) open.messageId = messageId;
  }
  $pendingReviews.set(pending.filter((r) => r.conversationId !== conversationId));
  return taken;
}
setReviewClaimer(claim);

// The first file id can arrive after a run started (the panel has just opened): those records belong to that file.
// Any other change of file leaves them as they are, so they read "may have changed" and are read only.
let fileBefore = $beautyFile.get().fileId;
$beautyFile.listen(({ fileId }) => {
  const was = fileBefore;
  fileBefore = fileId;
  if (was !== null || fileId === null || $designWatch.get().epoch !== 1) return;
  const orphan = (r) => r.session === REVIEW_SESSION && r.fileId === null && r.epoch === 0;
  const adopt = (r) => ({ ...r, fileId, epoch: 1 });
  for (const open of running.values()) if (orphan(open.record)) open.record = adopt(open.record);
  $pendingReviews.set($pendingReviews.get().map((r) => (orphan(r) ? adopt(r) : r)));
  for (const m of $activeConversationMessages.get()) {
    if (m.aiReviews?.some(orphan)) patchMessageReviews($activeConversationId.get(), m.id, (list) => list.map((r) => (orphan(r) ? adopt(r) : r)));
  }
});

export function setReviewOpen(id, open) {
  $reviewToggles.set({ ...$reviewToggles.get(), [id]: !!open });
}

/** FR-11.6: opens the card and asks it to scroll into view and take the focus. */
export function showInChat(id) {
  setReviewOpen(id, true);
  focusSeq += 1;
  $reviewFocus.set({ id, n: focusSeq });
}

export const clearReviewFocus = () => $reviewFocus.set(null);

export function __resetAiReviews() {
  running.clear();
  $runningReviews.set([]);
  $pendingReviews.set([]);
  $reviewInfo.set({});
  $reviewToggles.set({});
  $reviewFocus.set(null);
  $reviewAnnouncement.set(null);
}
