// SRS-16 FR-5, FR-9.5, FR-9.6, FR-11.2: the one place a judge run starts, for both channels (the
// beauty-judge tool, channel A, and the review round in beautyReview.js, channel B). It lints the
// screen (with the tree), runs the cascade, and turns the answers into judgements. It records
// nothing as given: the caller does (the tool at once, the review at commitReview).
//
// P5 hooks in `runJudge` (the log, the cost ledger) and `recordJudgements`; `run.requestLog` has
// the usage per request.
//
// This module must not import beautyReview, conversationActionsStore or lookAtTool (import cycles;
// judgePicture imports lookAtTool late).
import { $guardrails, activeRuleIds, judgeEnabled } from '@/stores/settingsStore';
import { $beautyFile, lintNow, getSuggestionContext, recordGiven, givenThisMessage } from '@/stores/beautyLintStore';
import { runCascade } from '@/utils/judgeCascade';
import { currentJudgeRoute } from '@/utils/decisionClient';
import {
  collectJudgements, formatJudgementsBlock, unitFingerprint, givenRecord, judgeResultText, summaryLine,
} from '@/utils/judgeBlock';
import { screenOfInspect } from '@/utils/judgeScreens';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { ClientQueryType } from '@/types/types';

const judged = new Set(); // screen ids for which a run started in this message, any channel (R-10)
const lastContext = new Map(); // conversation id -> { medium, category, mood } of the last channel A run
let deps = {}; // test overrides for decide, picture, now, cache, route
let transport = sendMessageToPlugin;

/** A new user message: no screen is judged yet (beginSuggestionTurn calls this). */
export function resetJudgeForMessage() { judged.clear(); }
export const judgedThisMessage = () => new Set(judged);
export const lastJudgeContext = (conversationId) => lastContext.get(conversationId ?? 'none') ?? null;

/** FR-5.2, R-8: the screen of a shape, from look-at's inspect step. Never throws. */
export async function resolveScreen(shapeId) {
  try {
    return screenOfInspect(await transport(ClientQueryType.LOOK_AT, { step: 'inspect', shapeIds: [shapeId] }));
  } catch {
    return { ok: false, reason: 'error' };
  }
}

/**
 * FR-11.2, FR-2.3: is the judge on, and with which judge and route? Read once, passed to the run.
 * @returns {Promise<{ ok: true, judge: string, route: string } | { ok: false, why: 'off' } | { ok: false, why: 'key', provider: string }>}
 */
export async function judgeAvailability() {
  const g = $guardrails.get();
  if (!judgeEnabled(g)) return { ok: false, why: 'off' };
  let r;
  try {
    r = await (deps.route ?? currentJudgeRoute)(g.judgeModel);
  } catch {
    r = null;
  }
  if (!r?.available) {
    const provider = r?.needs === 'openrouter' ? 'OpenRouter' : r?.needs === 'openai' ? 'OpenAI' : 'provider';
    return { ok: false, why: 'key', provider };
  }
  return { ok: true, judge: g.judgeModel, route: r.route };
}

const none = (run, text) => ({ run, items: [], given: [], block: '', more: 0, text, summary: summaryLine(run, 0), records: [] });

/**
 * One run and its judgements. Never throws. The budget is NOT taken here (the callers do, R-1).
 * @param {{ channel: 'A'|'B', screenId: string, screenName?: string, judge: string, route: string, context?: object,
 *           signal?: AbortSignal, conversationId?: string|null, agentId?: string|null, stillWanted?: () => boolean, nonce: string }} a
 * @returns {Promise<{ run: object, items: object[], given: object[], block: string, more: number, text: string, summary: string, records: object[] }>}
 */
export async function runJudge(a) {
  const { channel, screenId, judge, route, signal, conversationId = null, nonce } = a;
  const wanted = () => a.stillWanted?.() ?? true;
  judged.add(screenId);
  const key = conversationId ?? 'none';
  if (channel === 'A' && a.context) lastContext.set(key, { medium: a.context.medium, category: a.context.category, mood: a.context.mood });
  let lintReply = null;
  const lint = async (id) => {
    lintReply = await lintNow({ shapeIds: [id], rules: activeRuleIds($guardrails.get(), 'suggest'), withTree: true });
    return lintReply;
  };
  let run;
  try {
    run = await runCascade({
      screenId, judge, route, context: a.context, signal,
      deps: { ...deps, lint, isEnabled: () => judgeEnabled() && wanted() },
    });
  } catch {
    run = { status: 'failed', judge, route, screenId, requests: 0, cached: 0, cost: { reported: 0, unknown: 0 }, failure: { stage: 'start', kind: 'error', status: null }, findings: [], breakers: [], pairs: [], profile: [], leftOut: {}, requestLog: [] };
  }
  if (channel === 'A' && run.context) lastContext.set(key, { medium: run.context.medium, category: run.context.category, mood: run.context.mood });
  if (run.status === 'aborted' || run.status === 'off') return none(run, judgeResultText({ run, block: '' }));
  try {
    // a switch applies from the next thing given: with the judge off now, nothing is given (Quint deliver)
    if (!judgeEnabled() || !wanted() || signal?.aborted) {
      const dropped = { ...run, status: signal?.aborted ? 'aborted' : 'off' };
      return none(dropped, judgeResultText({ run: dropped, block: '' }));
    }
    const suggestionContext = await getSuggestionContext({ pageId: lintReply?.scope?.pageId ?? null });
    if (!judgeEnabled() || !wanted() || signal?.aborted) {
      const dropped = { ...run, status: signal?.aborted ? 'aborted' : 'off' };
      return none(dropped, judgeResultText({ run: dropped, block: '' }));
    }
    const settings = $guardrails.get();
    const file = $beautyFile.get();
    const fingerprint = unitFingerprint(lintReply?.tree, screenId) ?? `r${nonce}`; // R-7: no tree, a per-run key
    const screen = { id: screenId, name: lintReply?.units?.find((u) => u.id === screenId)?.name ?? run.picture?.name ?? a.screenName ?? 'Screen' };
    const { items } = collectJudgements(run, {
      channel, settings, ignored: file.ignored, dismissed: file.dismissed, context: suggestionContext,
      givenThisMessage: givenThisMessage(), screen, fingerprint,
    });
    const { block, given, more } = formatJudgementsBlock(items, { run, screenName: screen.name, channel });
    return {
      run, items, given, block, more,
      text: judgeResultText({ run, block }), summary: summaryLine(run, given.length), records: given.map(givenRecord),
    };
  } catch {
    return none(run, judgeResultText({ run, block: '' }));
  }
}

/** Records what a block gave. Own items as given; notes on maths findings as notes (R-2). */
export function recordJudgements(conversationId, given, { agentId = null, channel } = {}) {
  const own = given.filter((i) => i.own).map(givenRecord);
  const notes = given.filter((i) => !i.own).map(givenRecord);
  if (own.length) recordGiven(conversationId, own, { agentId, channel });
  if (notes.length) recordGiven(conversationId, notes, { agentId, channel, asNote: true });
}

export function __setJudgeDeps(d) { deps = d ?? {}; }
export function __setJudgeTransport(fn) { transport = fn ?? sendMessageToPlugin; }
export function __resetJudgeStore() {
  judged.clear();
  lastContext.clear();
  deps = {};
  transport = sendMessageToPlugin;
}
