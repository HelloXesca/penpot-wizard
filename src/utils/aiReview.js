// SRS-24 FR-10: the record of one AI review, as the card shows it and the chat stores it (FR-10.13). Pure: no store,
// no clock. Nothing of the picture or of the model's answers goes into a record (FR-6.2).
// Mirrors specs/quint/srs24_two_places.qnt (finish, specLatest).
import { emptyOpinionList, mergeRun } from './opinionList';

export const RECORD_VERSION = 1;

/** A review that is running. `target` is opinionRunTarget() of beautyLintStore. */
export function newRecord({ id, toolCallId = null, auto, conversationId = null, session, target, screenId, screenName, now }) {
  return {
    v: RECORD_VERSION, id, toolCallId, auto: !!auto, conversationId,
    session, epoch: target?.epoch ?? 0, fileId: target?.fileId ?? null, pageId: target?.pageId ?? null, screenId, screenName,
    startedAt: now, pictureAt: null, cut: false,
    status: 'running', failure: null, reason: null, provider: null, notJudged: false, items: [],
  };
}

/** The record's findings as entries of the opinion list (the shape opinionCard takes). */
export const entriesOf = (record) => (record.items ?? []).map((item) => ({
  ...item,
  id: `${record.screenId}|${item.question}`,
  screenId: record.screenId,
  screenName: record.screenName,
  pageId: record.pageId,
  stale: false,
}));

export const isFinished = (r) => r.status === 'finished' || r.status === 'partial';

export const sameScreen = (a, b) => a.screenId === b.screenId && (a.fileId === b.fileId || a.fileId === null || b.fileId === null);

/** FR-10.6, FR-10.8: the ids of the last finished review of each screen. `list` is in chat order. */
export function latestIds(list) {
  return new Set(list.filter((r, i) => isFinished(r) && !list.slice(i + 1).some((s) => isFinished(s) && sameScreen(r, s))).map((r) => r.id));
}

/** The ids with no later review of the same screen, whatever its status ("Try again"). */
export function lastOfScreenIds(list) {
  return new Set(list.filter((r, i) => !list.slice(i + 1).some((s) => sameScreen(r, s))).map((r) => r.id));
}

// one fixed key per failure text, never a message of the provider
function failureKey(run) {
  if (run?.failure?.limit ?? run?.limit) return 'limit';
  if (run?.failure?.kind === 'timeout' || run?.failure?.kind === 'run-limit') return 'timeout';
  if (run?.failure?.stage === 'picture') return 'picture';
  return 'error';
}

const stopped = (reason) => ({ status: 'stopped', reason, failure: null });
const failed = (failure) => ({ status: 'failed', reason: null, failure });

/**
 * How a run ended. `delivered` is null when the run was dropped after it ended, or threw before the list got it.
 * A failed run with no answered request gave no answer at all (FR-10.8); with one it counts as finished, in part.
 */
export function statusOf(run, delivered, dropped = false) {
  if (run?.status === 'aborted') return stopped('stopped');
  if (run?.status === 'off') return stopped(run.offReason === 'none-asked' ? 'none-asked' : 'off');
  if (dropped) return stopped('stopped');
  if (!delivered) return failed('error');
  if (run.status === 'failed') {
    return (run.requestLog ?? []).some((e) => e?.ok === true) ? { status: 'partial', reason: null, failure: null } : failed(failureKey(run));
  }
  // nothing to ask, so no picture was made: not "nothing found"
  if (run.picture == null && !run.notJudged) return stopped('none-asked');
  return { status: 'finished', reason: null, failure: null };
}

// what a record keeps of an entry: the key and the whole detail too, the next review of the screen reads them (FR-6.1)
function itemOf(e, carried) {
  return {
    rule: e.rule, question: e.question, outcome: e.outcome, level: e.level, key: e.key, ignoreKey: e.ignoreKey, at: e.at,
    ...(e.option ? { option: e.option } : {}),
    ...(e.detail ? { detail: e.detail } : {}),
    ...(e.unconfirmed ? { unconfirmed: true } : {}),
    ...(carried ? { carried: true } : {}),
  };
}

/**
 * A run of one screen ends. `prev` is the latest finished record of that screen before this one, or null: the findings
 * are mergeRun of its items with this run (FR-10.9). A failed or stopped review has no items and replaces nothing.
 * Never throws.
 * @param {{ run: object, delivered: { screen: {id, name}, pageId: string|null, fingerprint: string }|null,
 *           dropped?: boolean, pictureAt?: number|null, cut?: boolean, now: number }} o
 * @returns {{ record: object, info: string[] }} `info`: the lines of the first look, kept in memory only
 */
export function finishRecord(record, prev, { run, delivered, dropped = false, pictureAt = null, cut = false, now }) {
  const base = { ...record, pictureAt, cut: !!cut, items: [], notJudged: false };
  try {
    const status = statusOf(run, delivered, dropped);
    const done = {
      ...base, ...status, provider: run?.route ?? null,
      screenName: delivered?.screen?.name ?? record.screenName,
      pageId: delivered?.pageId ?? record.pageId,
    };
    if (!isFinished(done)) return { record: done, info: [] };

    const screen = { id: record.screenId, name: done.screenName };
    // `carried` is about one review: it is taken off and derived again
    const before = prev ? entriesOf({ ...prev, screenId: screen.id, screenName: screen.name }) : [];
    const items = Object.fromEntries(before.map((e) => {
      const entry = { ...e };
      delete entry.carried;
      return [entry.id, entry];
    }));
    const state = { ...emptyOpinionList(), items };
    const next = mergeRun(state, run, { screen, pageId: done.pageId, fingerprint: delivered.fingerprint, at: now, stale: false });
    // an entry that is still the same object was not touched by this run: not asked (an unconfirmed one stays that)
    const found = Object.values(next.items)
      .filter((e) => e.screenId === screen.id)
      .map((e) => itemOf(e, state.items[e.id] === e && !e.unconfirmed));
    return { record: { ...done, items: found, notJudged: !!run.notJudged }, info: run.firstLook?.lines ?? [] };
  } catch {
    return { record: { ...base, ...failed('error') }, info: [] };
  }
}

/** FR-10.7: derived, never stored. `watch` = { session, epoch, fileId, lastEditAt }. */
export function changedTag(record, watch) {
  const here = record.session === watch.session && record.epoch === watch.epoch && record.fileId === watch.fileId;
  if (!here) return 'maybe';
  return record.pictureAt != null && watch.lastEditAt >= record.pictureAt ? 'changed' : null;
}

/** Is the record about the file that is open? Without a file id, only the run that made it can tell. */
export const sameFile = (record, watch) => (record.fileId != null
  ? record.fileId === watch.fileId
  : record.session === watch.session && record.epoch === watch.epoch);

/**
 * A record stored as running whose run is not going (cut by a reload, or its end did not fit in storage) reads as
 * stopped. `watch.running` = the ids of the runs that are going.
 */
export const shownStatus = (record, watch) => (record.status === 'running' && !watch.running?.includes(record.id) ? 'stopped' : record.status);

/**
 * Which tool call each record belongs to. Each record is used once: a provider's call id can repeat across messages
 * and between an agent and its sub-agent. A refused run has no record.
 * @returns {{ byCall: Map<object, object>, loose: object[] }}
 */
export function placeReviews(toolCalls, records) {
  const byCall = new Map();
  const left = [...(records ?? [])];
  const walk = (calls) => {
    for (const tc of calls ?? []) {
      if (tc.toolName === 'beauty-judge' && tc.toolCallId) {
        const i = left.findIndex((r) => r.toolCallId === tc.toolCallId);
        if (i >= 0) byCall.set(tc, left.splice(i, 1)[0]);
      }
      walk(tc.toolCalls);
    }
  };
  walk(toolCalls);
  return { byCall, loose: left };
}
