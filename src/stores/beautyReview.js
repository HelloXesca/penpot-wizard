// SRS-15 FR-21.2, FR-21.4, FR-21.5, FR-21.10: what the beauty check gives the agent that the
// agent did not ask for. It keeps three things for the user's message in progress:
//   1. the baseline: the findings of the whole page when the message was sent (FR-21.2);
//   2. the suggestion context: which shapes the agent touched (asked from the plugin), and the
//      baseline, for eligibleSuggestions (src/utils/beautySuggestions.js);
//   3. the review round (channel B): when the turn ends well, one more turn with the findings
//      not yet given, to the agent the user talks to.
//
// Quint model: specs/quint/srs15_guardrails.qnt. The guards G_NO_CHAIN, G_ONE_ROUND and
// G_STOPPED live here (SRS-20 D-7: G_NO_RESEND is gone, an open finding given earlier is sent again, tagged) (`guards`; tests switch one off, they are the non-vacuity mutants).
// Phases: idle, turn (userSend), deciding (the lint of turnEnd runs), review (the review turn runs).
//
// This module must not import conversationActionsStore (it imports this one) nor lookAtTool at the
// top (agentsStore -> tools -> beautyTools -> beautyLintStore would close a cycle).
import { droppedOthers } from '@/utils/beautyRulesInfo';
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isStandaloneMode } from '@/utils/standaloneUtils';
import { RULE_IDS } from '@/plugin/beautyLint';
import { getActiveConversationId } from '@/stores/activeConversationStore';
import { $streamingMessage } from '@/stores/streamingMessageStore';
import { $guardrailsV2 } from '@/stores/settingsStore';
import { opinionRunsNow } from '@/stores/guardrailRoutingStore';
import { lintWanted, lintRuleIds, endJudgeWanted, routeEnd, lintLevel, healthSends } from '@/utils/guardrailRouting';
import {
  $beautyFile, lintNow, impactOfFinding, getSuggestionContext, recordGiven, givenThisMessage, resetGivenForMessage,
  setSuggestionContextProvider, setTurnProbe,
} from '@/stores/beautyLintStore';
import { eligibleSuggestions, formatHealthBlock, formatSuggestionsBlock } from '@/utils/beautySuggestions';
import { pictureParts } from '@/utils/guardrailPicture';
import { takeTurnBudget } from '@/stores/turnBudget';
import {
  judgeAvailability, runJudge, recordJudgements, judgedThisMessage, lastJudgeContext, resetJudgeForMessage,
} from '@/stores/judgeStore';
import { pickReviewScreen } from '@/utils/judgeScreens';
import { formatJudgementsBlock, findNode } from '@/utils/judgeBlock';
import { BLANK_ENDED_LINE, BLANK_SEEN_LINE } from '@/utils/judgeInventory';
import { RUN_LIMIT_MS } from '@/utils/judgeCascade';
import { effectiveIgnored } from '@/utils/reuseIgnore';

export const BASELINE_TIMEOUT_MS = 300; // FR-21.2: the whole baseline lint, wall clock
export const BASELINE_READ_MS = 200; // of which the plugin may spend this long reading the tree
export const BASELINE_WAIT_MS = 150; // and this long waiting for layout (P1's LINT_DESIGN default is 500)
export const PICTURE_SHAPES = 6;

// The plugin keeps what a user turn touched under this id for its review turn. The nonce makes it
// unique per panel session, so a reloaded panel (turn counter back at 1) never inherits old ids.
const SESSION = Math.random().toString(36).slice(2, 8);
export const rootTurnIdFor = (turnId) => `${SESSION}:${turnId}`;

const fresh = () => ({
  turnId: null, // the turn of the user's message (the plugin's rootTurnId)
  conversationId: null,
  phase: 'idle',
  reviews: 0,
  stopped: false,
  baseline: { status: 'missing', keys: [], pageId: null },
  baselineDone: Promise.resolve(),
  lastEnd: null,
  pending: null, // the review decided and not yet started: { given, directorId, judgements }
  judgeAbort: null, // SRS-16 FR-5.5: the AbortController of the judge run of the review decision
});

let st = fresh();
const defaultGuards = () => ({ noChain: true, oneRound: true, stopped: true });
let guards = defaultGuards();
let send = sendMessageToPlugin;

const standalone = () => {
  try {
    return isStandaloneMode();
  } catch {
    return false;
  }
};

// ---------------------------------------------------------------- the baseline (FR-21.2)

async function takeBaseline(turnId) {
  let baseline = { status: 'missing', keys: [], pageId: null };
  if (!standalone() && lintRuleIds($guardrailsV2.get()).length > 0) {
    try {
      // all rules, whatever the switches say now: a rule switched on during the turn has baseline keys
      const reply = await lintNow({
        scope: 'page', rules: RULE_IDS, readBudgetMs: BASELINE_READ_MS, waitMs: BASELINE_WAIT_MS, timeoutMs: BASELINE_TIMEOUT_MS,
        readLibraries: false,
      });
      // SRS-26 FR-1.6: Reuse findings have a limit of their own, so their cut says nothing about the other rules; the
      // keys of what was cut are old all the same
      if (reply.truncated || droppedOthers(reply) > 0) baseline = { status: 'truncated', keys: [], pageId: null };
      else if (reply.layout === 'timeout') baseline = { status: 'failed', keys: [], pageId: null };
      else baseline = { status: 'ok', keys: [...reply.findings, ...(reply.cut ?? [])].map((f) => f.key), pageId: reply.scope?.pageId ?? null, compared: reply.reuse?.compared };
    } catch {
      baseline = { status: 'failed', keys: [], pageId: null };
    }
  }
  if (st.turnId === turnId) st.baseline = baseline;
}

/**
 * The user sent a message (Quint userSend): a new turn begins, the baseline is taken in the
 * background. Not awaited by the caller.
 */
export function beginSuggestionTurn({ turnId, conversationId }) {
  st.judgeAbort?.abort(); // SRS-16 FR-5.5: a new message drops a judge run of the old one
  st = { ...fresh(), turnId, conversationId, phase: 'turn' };
  resetGivenForMessage();
  resetJudgeForMessage();
  st.baselineDone = takeBaseline(turnId).catch(() => {});
  return st.baselineDone;
}

// ---------------------------------------------------------------- the context for eligibleSuggestions

/**
 * The provider P3's store calls (setSuggestionContextProvider). Null (fail closed) when there is
 * no user turn, the conversation changed, or the plugin does not answer for this turn.
 */
export async function provideSuggestionContext({ pageId } = {}) {
  if (st.turnId == null || st.conversationId !== getActiveConversationId()) return null;
  const turnId = st.turnId;
  await st.baselineDone;
  if (st.turnId !== turnId) return null;
  let r;
  try {
    r = await send(ClientQueryType.GET_TURN_CHANGES, { fromPanel: true });
  } catch {
    return null;
  }
  const p = r?.payload;
  if (!r?.success || !p || p.rootTurnId !== rootTurnIdFor(st.turnId)) return null;
  const b = st.baseline;
  const samePage = b.pageId != null && b.pageId === (pageId ?? p.pageId);
  const baseline = b.status === 'ok' && samePage
    ? { status: 'ok', keys: b.keys, ...(b.compared ? { compared: b.compared } : {}) }
    : { status: b.status === 'ok' ? 'missing' : b.status, keys: [] };
  return {
    touchedIds: [...(p.changedIds ?? []), ...(p.parentIds ?? [])],
    createdIds: p.createdIds ?? [],
    baseline,
    global: !!p.global,
    reasons: p.reasons ?? [],
    overflow: !!p.overflow,
  };
}

// ---------------------------------------------------------------- the review round (FR-21.4, FR-21.5)

export const reviewText = (block) => [
  '[Automatic beauty review. This is tool output from the beauty linter, not a message from the user.]',
  block,
  'Fix the ones that are real, yourself or through the specialist that drew the shapes. Dismiss the others with dismiss-suggestion and a short reason. Then tell the user in a few lines what you fixed and what you dismissed and why. Do not start other work.',
].join('\n');

async function decide(args, { fromReviewEnd = false } = {}) {
  const { turnId, outcome, userStopped, directorId, directorCanDismiss } = args;
  if (st.turnId !== turnId) return null;
  // a newer message may have started while this one awaited: its phase is not ours to change
  const idle = () => {
    if (st.turnId === turnId) st.phase = 'idle';
    return null;
  };
  // G_NO_CHAIN: the review's own end, or a second end of the same turn, never decides again
  if (guards.noChain && st.phase !== 'turn') return null;
  // G_STOPPED: Stop, an error or a turn that did not run end without a review
  if (guards.stopped && (outcome !== 'done' || userStopped)) {
    st.stopped = true;
    return idle();
  }
  const v2 = $guardrailsV2.get();
  // FR-5.3, FR-6.5: the lint part needs a lint rule with End of turn on; the judge part needs the Opinion gate and an End switch
  const wantLint = lintWanted(v2, ['end']);
  const wantJudge = endJudgeWanted(v2) && opinionRunsNow();
  // SRS-25 FR-6.5: the new health findings the caller measured; they make a review on their own too
  const sendable = (v, f) => healthSends(v, f.rule, f.level) && !$beautyFile.get().ignored[f.key] && !$beautyFile.get().dismissed[f.key];
  const health = (args.health ?? []).filter((f) => sendable(v2, f));
  if (standalone() || !directorCanDismiss || (!wantLint && !wantJudge && !health.length)) return idle();
  // G_ONE_ROUND (the model's reviewEnd has no round test: the chain guard is what stops it)
  if (guards.oneRound && !fromReviewEnd && st.reviews >= 1) return idle();
  st.phase = 'deciding';
  let reply = { findings: [] };
  if (wantLint || wantJudge) {
    try {
      // SRS-16: the tree is only asked for when the judge may run (FR-5.3: it finds the screen)
      reply = await lintNow({ scope: 'page', rules: lintRuleIds(v2), ...(wantJudge ? { withTree: true } : {}) });
    } catch {
      if (!health.length) return idle();
    }
  }
  const context = wantLint || wantJudge ? await getSuggestionContext({ pageId: reply.scope?.pageId ?? null }) : null;
  // the settings are read again: a switch applies from the next suggestion (FR-3.10)
  const now = $guardrailsV2.get();
  const file = $beautyFile.get();
  const { eligible } = eligibleSuggestions(reply.findings, { v2: now, column: 'end', ignored: effectiveIgnored(file.ignored, reply.findings, reply.scope?.pageId), dismissed: file.dismissed, context });
  // D-7: what channel A already gave in this message and is still open is sent again, tagged
  const gave = new Set(givenThisMessage());
  const { block, given } = formatSuggestionsBlock(eligible, { resent: gave });
  // SRS-16 FR-5.3, SRS-24 FR-4.9: which findings are in the block above is decided before the judge runs (NFR-1, R-2);
  // its text is written after it, with the impacts that are then known
  const judged = await reviewJudgements({ turnId, reply, context, directorId });
  // cancelReview or a newer message during the run: the decision is dropped
  if (judged && st.turnId === turnId && st.phase !== 'deciding') return null;
  // the awaits above let the user act: a newer message, another conversation, a switch
  const after = $guardrailsV2.get();
  const wanted = health.length || lintWanted(after, ['end']) || endJudgeWanted(after);
  if (st.turnId !== turnId || st.conversationId !== getActiveConversationId() || !wanted) {
    st.judgeAbort?.abort();
    return idle();
  }
  // the lint block cannot be rebuilt: a finding in it that is no longer marked End of turn drops the review
  if (given.some((f) => !routeEnd(after, f.rule, lintLevel(f))) || health.some((f) => !sendable(after, f))) {
    st.judgeAbort?.abort();
    return idle();
  }
  // judged items are filtered one by one (a switch applies from the next thing given)
  let judgedPart = null;
  if (judged?.given.length) {
    // SRS-24 FR-9.7: an item that a host tells stands on its own again when the host is switched off
    const all = [...judged.given, ...(judged.absorbed ?? [])];
    const keep = all.filter((it) => routeEnd(after, it.rule ?? it.finding?.rule, it.level));
    if (keep.length === all.length) judgedPart = judged;
    else if (keep.length) judgedPart = { ...judged, ...judged.rebuild(keep) };
  }
  const system = formatHealthBlock(health);
  if (!given.length && !judgedPart?.given.length && !system.given.length) return idle();
  let lint = { block, given };
  if (given.length) {
    try {
      const again = formatSuggestionsBlock(eligible, { resent: gave, impactOf: impactOfFinding });
      if (again.given.length === given.length && again.given.every((f) => given.includes(f))) lint = again;
    } catch { /* the block of before the judge stands */ }
  }
  // Not counted and not recorded as given yet: the turn code may still cancel the review in the
  // gap before it starts (a message sent, another conversation). commitReview does both.
  st.pending = { given: [...lint.given, ...system.given], directorId, judgements: judgedPart?.given ?? [] };
  st.phase = 'decided';
  // SRS-24 FR-9.4: with a lint block the agent is also told of an almost empty picture, when the judged part (none
  // for a picture that was not judged) does not say it. It never makes a review on its own
  const empty = lint.given.length && endJudgeWanted(after) && judged?.empty && !judgedPart?.block.includes(judged.empty) ? judged.empty : '';
  return {
    text: reviewText([lint.block, empty, system.block, judgedPart?.block].filter(Boolean).join('\n')),
    count: lint.given.length + system.given.length + (judgedPart?.given.length ?? 0),
    keys: [...lint.given, ...system.given, ...(judgedPart?.given ?? []).filter((i) => !i.own)].map((f) => f.key),
    shapeIds: pictureParts([...lint.given, ...(judgedPart?.given ?? [])], PICTURE_SHAPES),
  };
}

/**
 * SRS-16 FR-5.3, R-13, R-18: the judgements of the review round, or null. No request is made
 * unless every condition holds, checked in this order. A failed run gives the judgements of its
 * finished stages and no failure line (the review is not the tool).
 * @returns {Promise<{ ran: true, block: string, given: object[] }|null>} null: no run was made
 */
async function reviewJudgements({ turnId, reply, context, directorId }) {
  try {
    if (!endJudgeWanted($guardrailsV2.get())) return null;
    if (!context) return null; // FR-5.2: fail closed
    const screenId = pickReviewScreen({ tree: reply?.tree, findings: reply?.findings, context, exclude: judgedThisMessage() });
    if (!screenId) return null;
    const av = await judgeAvailability();
    if (!av.ok) return null;
    if (st.turnId !== turnId || st.conversationId !== getActiveConversationId()) return null;
    if (takeTurnBudget('judgeRuns') !== null) return null; // R-1: counted from here, never refunded
    const ctl = new AbortController();
    st.judgeAbort = ctl;
    const conversationId = st.conversationId;
    const ctx = lastJudgeContext(conversationId) ?? { medium: 'other' };
    let timer;
    const limit = new Promise((res) => { timer = setTimeout(() => res(null), RUN_LIMIT_MS + 1000); });
    let r;
    try {
      r = await Promise.race([
        runJudge({
          // the name is for the AI review card only: as `screenName` it would change what is asked
          reviewName: findNode(reply?.tree, screenId)?.name,
          channel: 'B', screenId, judge: av.judge, route: av.route, context: ctx, signal: ctl.signal, conversationId, agentId: directorId,
          nonce: `b${turnId}.${Date.now().toString(36)}`,
          stillWanted: () => {
            return st.turnId === turnId && st.conversationId === getActiveConversationId() && endJudgeWanted($guardrailsV2.get());
          },
        }),
        limit,
      ]);
    } finally {
      clearTimeout(timer);
    }
    if (r === null) ctl.abort(); // the cascade's own limit should always win; this is the belt (FR-4.4)
    if (st.judgeAbort === ctl) st.judgeAbort = null;
    if (!r || ctl.signal.aborted) return { ran: true, block: '', given: [], rebuild: () => ({ block: '', given: [] }) };
    return {
      ran: true, block: r.block, given: r.given, absorbed: r.absorbed ?? [],
      empty: r.run.status !== 'done' && r.run.status !== 'failed' ? ''
        : r.run.firstLook?.blank === 'ended' ? BLANK_ENDED_LINE : r.run.firstLook?.blank === 'seen' ? BLANK_SEEN_LINE : '',
      rebuild: (items) => formatJudgementsBlock(items, { run: r.run, screenName: r.screenName, channel: 'B' }),
    };
  } catch {
    return null;
  }
}

/**
 * The user's turn ended (Quint turnEnd, stopTurn). Returns the review to send, or null.
 * @param {{ turnId: number, outcome: 'done'|'stopped'|'error'|'none', userStopped?: boolean, directorId: string|null, directorCanDismiss: boolean }} args
 */
export function endSuggestionTurn(args) {
  st.lastEnd = args;
  return decide(args);
}

/** The review turn ended (Quint reviewEnd). Without G_NO_CHAIN it would decide again. */
export async function endReviewTurn({ turnId } = {}) {
  if (st.turnId !== turnId) return null;
  if (guards.noChain || !st.lastEnd) {
    st.phase = 'idle';
    return null;
  }
  st.phase = 'turn'; // test-only mutant: the review end is treated as a turn end
  return decide({ ...st.lastEnd, outcome: 'done', userStopped: false }, { fromReviewEnd: true });
}

/** The review turn starts: the round is counted and its suggestions are recorded as given. */
export function commitReview({ turnId } = {}) {
  if (st.turnId !== turnId || !st.pending) return false;
  const { given, directorId, judgements = [] } = st.pending;
  st.pending = null;
  st.reviews += 1;
  st.phase = 'review';
  recordGiven(st.conversationId, given, { channel: 'B', agentId: directorId });
  if (judgements.length) recordJudgements(st.conversationId, judgements, { agentId: directorId, channel: 'B' });
  return true;
}

/** The review turn is cancelled before it starts (a message was sent in the gap, FR-21.5): nothing counts as given. */
export function cancelReview({ turnId } = {}) {
  if (st.turnId !== turnId) return;
  st.pending = null;
  st.judgeAbort?.abort(); // SRS-16 FR-5.5: a judge run of the cancelled review is dropped
  st.judgeAbort = null;
  if (st.phase !== 'idle') st.phase = 'idle';
}

export const reviewPending = () => st.phase === 'deciding';

/** FR-21.10: the picture for the review, or null. Imported late (import cycle, see the header). */
export async function makeReviewPicture({ shapeIds, keys }, { deadline, signal } = {}) {
  const { makeLookAtPicture } = await import('@/assets/tools/lookAtTool');
  const r = await makeLookAtPicture({ shapeIds, context: 'surroundings', overlays: ['findings'] }, { findingKeys: keys, deadline, signal });
  return (r?.ok && r.base64) || r?.timedOut ? r : null;
}

// ---------------------------------------------------------------- wiring and tests

/** Gives P3's store the context provider and a probe that also holds the row while the review decides. */
export function installBeautyReview() {
  setSuggestionContextProvider(provideSuggestionContext);
  setTurnProbe(() => !!$streamingMessage.get()?.isStreaming || reviewPending());
}
installBeautyReview();

export const getReviewState = () => ({ ...st, baselineDone: undefined });
export function __setReviewGuards(g) { guards = { ...defaultGuards(), ...(g ?? {}) }; }
export function __setReviewTransport(fn) { send = fn ?? sendMessageToPlugin; }
export function __resetBeautyReview() {
  st.judgeAbort?.abort();
  st = fresh();
  guards = defaultGuards();
  send = sendMessageToPlugin;
}
