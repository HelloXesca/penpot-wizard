// SRS-16 FR-5, FR-9.5, FR-9.6, FR-11.2: the one place a judge run starts, for both channels (the
// beauty-judge tool, channel A, and the review round in beautyReview.js, channel B). It lints the
// screen (with the tree), runs the cascade, and turns the answers into judgements. It records
// nothing as given: the caller does (the tool at once, the review at commitReview).
//
// SRS-16 FR-12.1, FR-12.3: `runJudge` is the one place a run is priced (one ledger entry per answered,
// non-cached request, under Background) and counted in the log, for both channels, once per run.
//
// This module must not import beautyReview, conversationActionsStore or lookAtTool (import cycles;
// judgePicture imports lookAtTool late).
import { $guardrailsV2, $describeSeen } from '@/stores/settingsStore';
import { opinionGateNow, opinionRunsNow } from '@/stores/guardrailRoutingStore';
import { $beautyFile, lintNow, getSuggestionContext, recordGiven, givenThisMessage, countJudge, countImpact, recordOpinionRun, opinionRunTarget, opinionRunCurrent } from '@/stores/beautyLintStore';
import { runCascade, categoryIsName } from '@/utils/judgeCascade';
import { lintRuleIds, askSet, rulesOffNames, JUDGE_CHANNEL_ROUTE } from '@/utils/guardrailRouting';
import {
  collectJudgements, formatJudgementsBlock, impactSection, unitFingerprint, givenRecord, judgeResultText, summaryLine, judgeRuleId,
} from '@/utils/judgeBlock';
import { judgeRunCost, judgeRunCounts, firstLookCounts, followUpCounts, impactRunCounts, fixedJudgements, JUDGE_QUESTION_IDS } from '@/utils/judgeLog';
import { recordDecisionCall } from '@/utils/usageRecorder';
import { ensurePrices } from '@/utils/usagePricing';
import { screenOfInspect } from '@/utils/judgeScreens';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { makeJudgePicture } from '@/utils/judgePicture';
import { beginReview, endReview, markPicture } from '@/stores/aiReviewStore';
import { ClientQueryType } from '@/types/types';
import { effectiveIgnored } from '@/utils/reuseIgnore';

const judged = new Set(); // screen ids for which a run started in this message, any channel (R-10)
const lastContext = new Map(); // conversation id -> { medium, category, mood } of the last channel A run
const open = new Map(); // `${screenId}|${question}` -> { key, outcome }: own judgements given and not yet fixed or dismissed (R-6, memory only)
const noted = new Set(); // `${conversationId}|${key}` of notes already counted as given
let runSeq = 0; // makes the ledger ids of two runs with the same nonce (same millisecond) differ
const OPEN_MAX = 200;
const NOTED_MAX = 500;
const KNOWN = new Set(JUDGE_QUESTION_IDS);
let deps = {}; // test overrides for decide, picture, now, cache
let transport = sendMessageToPlugin;

/** A new user message: no screen is judged yet (beginSuggestionTurn calls this). */
export function resetJudgeForMessage() { judged.clear(); }
export const judgedThisMessage = () => new Set(judged);
export const lastJudgeContext = (conversationId) => lastContext.get(conversationId ?? 'none') ?? null;

/** FR-5.2, R-8: the screen of a shape, from look-at's inspect step. Never throws. */
export async function resolveScreen(shapeId) {
  try {
    return screenOfInspect(await transport(ClientQueryType.LOOK_AT, { step: 'inspect', shapeIds: [shapeId], fromPanel: true }));
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/**
 * SRS-20 FR-6.1: may Opinion rules run, and with which judge and route? Read once, passed to the run.
 * @returns {Promise<{ ok: true, judge: string, route: string } | { ok: false, why: 'off' | 'decisions-off' } | { ok: false, why: 'key', provider: string }>}
 */
export async function judgeAvailability() {
  const g = opinionGateNow();
  if (!g.ok) return { ok: false, why: g.reason, ...(g.provider ? { provider: g.provider } : {}) };
  return { ok: true, judge: g.judge, route: g.route };
}

const none = (run, text, cost) => ({ run, items: [], given: [], block: '', more: 0, text, summary: summaryLine(run, 0, cost), records: [], impactGiven: [], cost });

/**
 * One run and its judgements. Never throws. The budget is NOT taken here (the callers do, R-1).
 * @param {{ channel: 'A'|'B', screenId: string, screenName?: string, judge: string, route: string, context?: object,
 *           signal?: AbortSignal, conversationId?: string|null, agentId?: string|null, stillWanted?: () => boolean, nonce: string,
 *           toolCallId?: string, reviewName?: string }} a `reviewName`: the screen's name for the AI review card only
 * @returns {Promise<{ run: object, items: object[], given: object[], block: string, more: number, text: string, summary: string, records: object[] }>}
 */
export async function runJudge(a) {
  const { channel, screenId, judge, route, signal, conversationId = null, nonce } = a;
  const wanted = () => a.stillWanted?.() ?? true;
  const startedAt = Date.now(); // SRS-24 FR-6.6: a change of the design after this makes the run's findings out of date
  const target = opinionRunTarget(); // FR-6.6: the list gets this run only while this file is open
  judged.add(screenId);
  // SRS-24 FR-10: one AI review card for every run that starts; the `finally` below ends it on every way out
  const reviewId = beginReview({
    conversationId, toolCallId: channel === 'A' ? (a.toolCallId ?? null) : null, auto: channel === 'B',
    screenId, screenName: a.screenName ?? a.reviewName ?? 'Screen', target,
  });
  let pictureAt = null; // FR-10.7: taken before the picture is asked for, so an edit while it is made counts
  let cut = false;
  const picture = async (arg) => {
    const screenPicture = arg?.kind === 'screen';
    if (screenPicture && pictureAt === null) {
      pictureAt = Date.now();
      markPicture(reviewId, pictureAt);
    }
    const p = await (deps.picture ?? makeJudgePicture)(arg);
    if (screenPicture && p?.ok) cut = !!p.cut;
    return p;
  };
  let run;
  let delivered = null;
  let dropped = false;
  try {
    const key = conversationId ?? 'none';
    // SRS-24 FR-9.15: a category that is the screen's name is not kept for channel B
    if (channel === 'A' && a.context) lastContext.set(key, { medium: a.context.medium, category: categoryIsName(a.context.category, [a.screenName]) ? undefined : a.context.category, mood: a.context.mood });
    let lintReply = null;
    const lint = async (id) => {
      const reply = await lintNow({ shapeIds: [id], rules: lintRuleIds($guardrailsV2.get()), withTree: true });
      lintReply ??= reply; // the run is judged as of its first read; the zoom reads again (SRS-24 FR-3.3)
      return reply;
    };
    // FR-6.3, SRS-24 FR-9.14: read once, before the first await
    const ask = { ...askSet($guardrailsV2.get(), JUDGE_CHANNEL_ROUTE[channel]), inventory: $describeSeen.get() };
    if (route === 'openai') ensurePrices().catch(() => {}); // as UsageRecorder does: the list is usually there when the run ends
    try {
      run = await runCascade({
        screenId, screenName: a.screenName, judge, route, context: a.context, signal, ask,
        // SRS-24 FR-1: the follow-up stops when the file the run started on is gone
        deps: { ...deps, lint, picture, isEnabled: () => opinionRunsNow() && wanted(), followWanted: () => opinionRunCurrent(target) },
      });
    } catch {
      run = { status: 'failed', judge, route, screenId, requests: 0, cached: 0, cost: { reported: 0, unknown: 0 }, failure: { stage: 'start', kind: 'error', status: null }, findings: [], breakers: [], pairs: [], findingQuestions: [], firstLook: null, followUp: null, notJudged: false, profile: [], leftOut: {}, requestLog: [] };
    }
    if (channel === 'A' && run.context) lastContext.set(key, { medium: run.context.medium, category: run.context.category, mood: run.context.mood });
    // FR-12.1, FR-12.3: priced and counted here, before any early return (a stopped run spent money too)
    let cost;
    runSeq += 1;
    try {
      const priced = run.requestLog.map((e, i) => [e, i]).filter(([e]) => e.ok === true && e.cached === false)
        .map(([e, i]) => recordDecisionCall({
          conversationId, id: `judge_${nonce}_${runSeq}_${i}`, judge, route, usage: e.usage, tag: channel === 'B' ? 'beauty-review' : null,
        }));
      cost = judgeRunCost(priced);
      countJudge([...judgeRunCounts(run, cost), ...firstLookCounts(run), ...followUpCounts(run)]);
      countImpact(impactRunCounts(run));
    } catch {
      cost ??= { ...judgeRunCost([]), source: run?.requests > 0 ? 'unknown' : 'none' };
    }
    if (run.status === 'aborted' || run.status === 'off') {
      const g = run.status === 'off' ? opinionGateNow() : { ok: true };
      const shown = g.ok ? (run.status === 'off' ? { ...run, offReason: 'none-asked' } : run) : { ...run, offReason: g.reason, offProvider: g.provider };
      return none(shown, judgeResultText({ run: shown, block: '' }), cost);
    }
    try {
      // a switch applies from the next thing given: with Opinion rules off now, nothing is given (Quint deliver)
      const droppedRun = () => {
        const g = opinionGateNow();
        return { ...run, status: signal?.aborted ? 'aborted' : 'off', ...(g.ok ? (signal?.aborted ? {} : { offReason: 'none-asked' }) : { offReason: g.reason, offProvider: g.provider }) };
      };
      if (!opinionRunsNow() || !wanted() || signal?.aborted) {
        dropped = true;
        const gone = droppedRun();
        return none(gone, judgeResultText({ run: gone, block: '' }), cost);
      }
      const suggestionContext = await getSuggestionContext({ pageId: lintReply?.scope?.pageId ?? null });
      if (!opinionRunsNow() || !wanted() || signal?.aborted) {
        dropped = true;
        const gone = droppedRun();
        return none(gone, judgeResultText({ run: gone, block: '' }), cost);
      }
      const v2 = $guardrailsV2.get();
      const file = $beautyFile.get();
      const ignored = effectiveIgnored(file.ignored, lintReply?.findings ?? [], lintReply?.scope?.pageId); // SRS-26 FR-4.5
      const fingerprint = unitFingerprint(lintReply?.tree, screenId) ?? `r${nonce}`; // R-7: no tree, a per-run key
      try {
        const { fixed, closed } = fixedJudgements(open, run, { screenId, fingerprint, dismissed: file.dismissed });
        for (const k of closed) open.delete(k);
        countJudge(fixed.map((q) => [judgeRuleId(q), 'fixedByAgent', 1]));
      } catch { /* the log never breaks a run */ }
      const screen = { id: screenId, name: lintReply?.units?.find((u) => u.id === screenId)?.name ?? run.picture?.name ?? a.screenName ?? 'Screen' };
      // SRS-24 FR-6.6: the list gets the run whatever Send and End say; Show me decides in the view (FR-6.9: no run of its own)
      delivered = { screen, pageId: lintReply?.scope?.pageId ?? target.pageId ?? null, fingerprint };
      recordOpinionRun({ run, screen, pageId: lintReply?.scope?.pageId ?? null, fingerprint, startedAt, target });
      const { items, leftOut } = collectJudgements(run, {
        channel, v2, ignored, dismissed: file.dismissed, context: suggestionContext,
        givenThisMessage: givenThisMessage(), screen, fingerprint,
      });
      // SRS-24 FR-4.9, FR-7.4: on request the impacts of the other lint findings follow the block, laid out with it
      const impacts = (listed, room) => impactSection(run, { v2, ignored, dismissed: file.dismissed, listed, room });
      const { block, given, more, absorbed = [], section = { text: '', given: [] } } = formatJudgementsBlock(items, {
        run, screenName: screen.name, channel, section: channel === 'A' ? impacts : null,
      });
      return {
        run, items, given, absorbed, block, more, leftOut, screenName: screen.name,
        text: judgeResultText({ run, block, rulesOff: channel === 'A' ? rulesOffNames(v2, 'opinion') : [], impact: section.text }),
        summary: summaryLine(run, given.length, cost), records: given.map(givenRecord), impactGiven: section.given, cost,
      };
    } catch {
      return none(run, judgeResultText({ run, block: '' }), cost);
    }
  } finally {
    endReview(reviewId, { run, delivered, dropped, pictureAt, cut });
  }
}

/** SRS-24 FR-4.9: the lines of "Measured, by impact" are notes: their keys can be dismissed, and count for nothing else. */
export function recordImpactNotes(conversationId, findings, { agentId = null } = {}) {
  recordGiven(conversationId, findings, { agentId, channel: 'A', asNote: true });
}

/** Records what a block gave. Own items as given; notes on maths findings as notes (R-2). */
export function recordJudgements(conversationId, given, { agentId = null, channel } = {}) {
  const own = given.filter((i) => i.own).map(givenRecord);
  const notes = given.filter((i) => !i.own).map(givenRecord);
  if (own.length) recordGiven(conversationId, own, { agentId, channel });
  if (notes.length) recordGiven(conversationId, notes, { agentId, channel, asNote: true });
  // FR-12.3: an own judgement stays open until a later run no longer raises it (fixed) or it is dismissed
  for (const item of given) {
    if (item.own) {
      const k = `${item.unitId}|${item.question}`;
      open.delete(k);
      open.set(k, { key: item.key, outcome: item.outcome });
      if (open.size > OPEN_MAX) open.delete(open.keys().next().value);
    } else if (KNOWN.has(item.question)) {
      // a note's key is the maths finding's: its dismissal, fix and restore are counted under the maths rule (R-4)
      const nk = `${conversationId ?? 'none'}|${item.key}`;
      if (noted.has(nk)) continue;
      noted.add(nk);
      if (noted.size > NOTED_MAX) noted.delete(noted.values().next().value);
      countJudge([[judgeRuleId(item.question), 'suggested', 1]]);
    }
  }
}

export function __setJudgeDeps(d) { deps = d ?? {}; }
export function __setJudgeTransport(fn) { transport = fn ?? sendMessageToPlugin; }
export function __resetJudgeStore() {
  judged.clear();
  lastContext.clear();
  open.clear();
  noted.clear();
  deps = {};
  transport = sendMessageToPlugin;
}
