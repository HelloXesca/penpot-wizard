// SRS-15 FR-21.2, FR-21.4, FR-21.5, FR-21.10: what the beauty check gives the agent that the
// agent did not ask for. It keeps three things for the user's message in progress:
//   1. the baseline: the findings of the whole page when the message was sent (FR-21.2);
//   2. the suggestion context: which shapes the agent touched (asked from the plugin), and the
//      baseline, for eligibleSuggestions (src/utils/beautySuggestions.js);
//   3. the review round (channel B): when the turn ends well, one more turn with the findings
//      not yet given, to the agent the user talks to.
//
// Quint model: specs/quint/srs15_guardrails.qnt. The guards G_NO_CHAIN, G_ONE_ROUND, G_STOPPED and
// G_NO_RESEND live here (`guards`; tests switch one off, they are the non-vacuity mutants).
// Phases: idle, turn (userSend), deciding (the lint of turnEnd runs), review (the review turn runs).
//
// This module must not import conversationActionsStore (it imports this one) nor lookAtTool at the
// top (agentsStore -> tools -> beautyTools -> beautyLintStore would close a cycle).
import { ClientQueryType } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { isStandaloneMode } from '@/utils/standaloneUtils';
import { RULE_IDS } from '@/plugin/beautyLint';
import { getActiveConversationId } from '@/stores/activeConversationStore';
import { $streamingMessage } from '@/stores/streamingMessageStore';
import { $guardrails, activeRuleIds } from '@/stores/settingsStore';
import {
  $beautyFile, lintNow, getSuggestionContext, recordGiven, givenThisMessage, resetGivenForMessage,
  setSuggestionContextProvider, setTurnProbe,
} from '@/stores/beautyLintStore';
import { eligibleSuggestions, formatSuggestionsBlock, findingShapeIds } from '@/utils/beautySuggestions';
import { takeTurnBudget } from '@/stores/turnBudget';
import {
  judgeAvailability, runJudge, recordJudgements, judgedThisMessage, lastJudgeContext, resetJudgeForMessage,
} from '@/stores/judgeStore';
import { pickReviewScreen } from '@/utils/judgeScreens';
import { RUN_LIMIT_MS } from '@/utils/judgeCascade';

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
const defaultGuards = () => ({ noChain: true, oneRound: true, stopped: true, noResend: true });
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
  if (!standalone() && $guardrails.get().suggest) {
    try {
      // all rules, whatever the switches say now: a rule switched on during the turn has baseline keys
      const reply = await lintNow({
        scope: 'page', rules: RULE_IDS, readBudgetMs: BASELINE_READ_MS, waitMs: BASELINE_WAIT_MS, timeoutMs: BASELINE_TIMEOUT_MS,
      });
      if (reply.truncated || reply.dropped > 0) baseline = { status: 'truncated', keys: [], pageId: null };
      else if (reply.layout === 'timeout') baseline = { status: 'failed', keys: [], pageId: null };
      else baseline = { status: 'ok', keys: reply.findings.map((f) => f.key), pageId: reply.scope?.pageId ?? null };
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
    ? { status: 'ok', keys: b.keys }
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

export const reviewText = (block, stillOpen) => [
  '[Automatic beauty review. This is tool output from the beauty linter, not a message from the user.]',
  block,
  ...(stillOpen > 0 ? [`${stillOpen} ${stillOpen === 1 ? 'suggestion' : 'suggestions'} given earlier in this turn ${stillOpen === 1 ? 'is' : 'are'} still open.`] : []),
  'Fix the ones that are real, yourself or through the specialist that drew the shapes. Dismiss the others with dismiss-suggestion and a short reason. Then tell the user in a few lines what you fixed and what you dismissed and why. Do not start other work.',
].join('\n');

const pictureIds = (given) => [...new Set(given.map((f) => f.fix?.shapeId ?? f.shapes?.[0]?.id ?? findingShapeIds(f)[0]).filter(Boolean))].slice(0, PICTURE_SHAPES);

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
  const g = $guardrails.get();
  if (standalone() || !g.suggest || !g.reviewAfterTurn || !directorCanDismiss) return idle();
  // G_ONE_ROUND (the model's reviewEnd has no round test: the chain guard is what stops it)
  if (guards.oneRound && !fromReviewEnd && st.reviews >= 1) return idle();
  st.phase = 'deciding';
  let reply;
  try {
    // SRS-16: the tree is only asked for when the judge may run (FR-5.3: it finds the screen)
    reply = await lintNow({ scope: 'page', rules: activeRuleIds(g, 'suggest'), ...(g.judge && g.judgeInReview ? { withTree: true } : {}) });
  } catch {
    return idle();
  }
  const context = await getSuggestionContext({ pageId: reply.scope?.pageId ?? null });
  // the settings are read again: a switch applies from the next suggestion (FR-23.2)
  const now = $guardrails.get();
  const file = $beautyFile.get();
  const { eligible } = eligibleSuggestions(reply.findings, { settings: now, ignored: file.ignored, dismissed: file.dismissed, context });
  const gave = new Set(givenThisMessage());
  // G_NO_RESEND: what channel A already gave in this message is not sent again
  const reviewSet = guards.noResend ? eligible.filter((f) => !gave.has(f.key)) : eligible;
  const stillOpen = eligible.length - eligible.filter((f) => !gave.has(f.key)).length;
  const { block, given } = formatSuggestionsBlock(reviewSet);
  // SRS-16 FR-5.3: the maths block above is made before the judge runs and never rebuilt (NFR-1, R-2)
  const judged = await reviewJudgements({ turnId, reply, context, directorId });
  // cancelReview or a newer message during the run: the decision is dropped
  if (judged && st.turnId === turnId && st.phase !== 'deciding') return null;
  // the awaits above let the user act: a newer message, another conversation, a switch
  if (st.turnId !== turnId || st.conversationId !== getActiveConversationId() || !$guardrails.get().suggest || !$guardrails.get().reviewAfterTurn) {
    st.judgeAbort?.abort();
    return idle();
  }
  const after = $guardrails.get();
  const judgedPart = judged && after.judge && after.judgeInReview ? judged : null;
  if (!given.length && !judgedPart?.given.length) return idle();
  // Not counted and not recorded as given yet: the turn code may still cancel the review in the
  // gap before it starts (a message sent, another conversation). commitReview does both.
  st.pending = { given, directorId, judgements: judgedPart?.given ?? [] };
  st.phase = 'decided';
  return {
    text: reviewText([block, judgedPart?.block].filter(Boolean).join('\n'), guards.noResend ? stillOpen : 0),
    count: given.length + (judgedPart?.given.length ?? 0),
    keys: given.map((f) => f.key),
    shapeIds: pictureIds(given),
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
    const g = $guardrails.get();
    if (!(g.suggest && g.reviewAfterTurn && g.judge && g.judgeInReview)) return null;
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
          channel: 'B', screenId, judge: av.judge, route: av.route, context: ctx, signal: ctl.signal, conversationId, agentId: directorId,
          nonce: `b${turnId}.${Date.now().toString(36)}`,
          stillWanted: () => {
            const now = $guardrails.get();
            return st.turnId === turnId && st.conversationId === getActiveConversationId() && now.reviewAfterTurn && now.judgeInReview;
          },
        }),
        limit,
      ]);
    } finally {
      clearTimeout(timer);
    }
    if (r === null) ctl.abort(); // the cascade's own limit should always win; this is the belt (FR-4.4)
    if (st.judgeAbort === ctl) st.judgeAbort = null;
    if (!r || ctl.signal.aborted) return { ran: true, block: '', given: [] };
    return { ran: true, block: r.block, given: r.given };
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
export async function makeReviewPicture({ shapeIds, keys }) {
  const { makeLookAtPicture } = await import('@/assets/tools/lookAtTool');
  const r = await makeLookAtPicture({ shapeIds, context: 'surroundings', overlays: ['findings'] }, { findingKeys: keys });
  return r?.ok && r.base64 ? r : null;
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
