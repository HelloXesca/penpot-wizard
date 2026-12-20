// SRS-14 FR-2, FR-5, FR-6: the usage ledger of the active conversation, and the totals the panel shows.
//
// The ledger is the single source of truth (FR-5.3): totals are always computed from it, so they
// match what is saved, after reloads and late costs too (the Quint model's inv_matchesLedger).
// Entries are written to the conversation they started in, even if the user switched since.
import { atom, computed } from 'nanostores';
import { $activeConversationId } from './activeConversationStore';
import { loadMessagesFromStorage } from '@/utils/messagesStorageUtils';
import { loadUsageFromStorage, saveUsageToStorage } from '@/utils/usageStorage';
import { foldLedger, summarizeUsage } from '@/utils/usageLedger';

/** { conversationId, entries, legacy } for the active conversation. */
export const $usageLedger = atom({ conversationId: null, entries: [], legacy: false });

/** FR-5: totals per agent and per session, from the ledger. */
export const $usageSummary = computed($usageLedger, (l) => summarizeUsage(l.entries));

// Calls running in this page: their 'pending' entries are not stale.
const liveIds = new Set();
export const markLive = (id) => liveIds.add(id);
export const markDone = (id) => liveIds.delete(id);

/**
 * FR-2.4, FR-6.2: an entry still 'pending' in storage that no call in this page is running was cut
 * (reload, crash): it becomes 'unknown', so the total says it is partial.
 */
const settleStale = (entries) => entries.map((e) => (
  e.costSource === 'pending' && !liveIds.has(e.id) ? { ...e, costSource: 'unknown', cost: null } : e
));

function readLedger(conversationId) {
  const active = $usageLedger.get();
  if (active.conversationId === conversationId) return active;
  const saved = loadUsageFromStorage(conversationId);
  return { conversationId, entries: settleStale(saved?.entries || []), legacy: !!saved?.legacy };
}

function writeLedger(ledger) {
  saveUsageToStorage(ledger.conversationId, { entries: ledger.entries, ...(ledger.legacy ? { legacy: true } : {}) });
  if ($usageLedger.get().conversationId === ledger.conversationId) $usageLedger.set(ledger);
}

/**
 * FR-6.2: load a conversation's ledger. A conversation with messages but no ledger was made before
 * SRS-14: it is marked legacy ("No cost data for earlier messages").
 */
export function loadUsage(conversationId) {
  if (!conversationId) {
    $usageLedger.set({ conversationId: null, entries: [], legacy: false });
    return;
  }
  const saved = loadUsageFromStorage(conversationId);
  if (saved) {
    const entries = settleStale(saved.entries);
    $usageLedger.set({ conversationId, entries, legacy: !!saved.legacy });
    if (entries.some((e, i) => e !== saved.entries[i])) saveUsageToStorage(conversationId, { ...saved, entries });
    return;
  }
  const legacy = loadMessagesFromStorage(conversationId).length > 0;
  $usageLedger.set({ conversationId, entries: [], legacy });
  if (legacy) saveUsageToStorage(conversationId, { entries: [], legacy: true });
}

/**
 * FR-2.1 to FR-2.3: add an entry, or replace the entry with the same id (a call is written once:
 * a running entry is replaced by its result, never added twice).
 */
export function recordUsage(conversationId, entry) {
  if (!conversationId || !entry?.id) return;
  const ledger = readLedger(conversationId);
  const i = ledger.entries.findIndex((e) => e.id === entry.id);
  const entries = i >= 0
    ? ledger.entries.map((e, k) => (k === i ? entry : e))
    : foldLedger([...ledger.entries, entry]);
  writeLedger({ ...ledger, entries });
}

/** FR-4.2 and the price refresh: change an entry that is already in the ledger. */
export function updateUsageEntry(conversationId, id, patch) {
  if (!conversationId || !id) return false;
  const ledger = readLedger(conversationId);
  if (!ledger.entries.some((e) => e.id === id)) return false;
  writeLedger({ ...ledger, entries: ledger.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  return true;
}

export const getUsageEntry = (conversationId, id) => readLedger(conversationId).entries.find((e) => e.id === id);

// D-2: the answer whose calls are being recorded (the assistant message's cost key), and the
// SRS-15 review mark. One top-level stream runs at a time; sub-agents read it.
let costContext = { costKey: null, tag: null };
export const setCostContext = (ctx) => { costContext = { costKey: ctx?.costKey ?? null, tag: ctx?.tag ?? null }; };
export const getCostContext = () => costContext;

let started = false;
/** Follow the active conversation. Called from main.jsx (and tests). */
export function initUsageStore() {
  if (started) return;
  started = true;
  $activeConversationId.subscribe((id) => {
    if ($usageLedger.get().conversationId !== (id ?? null)) loadUsage(id ?? null);
  });
}

/** Tests only. */
export function resetUsageStoreForTests() {
  liveIds.clear();
  costContext = { costKey: null, tag: null };
  $usageLedger.set({ conversationId: null, entries: [], legacy: false });
}
