// SRS-16 FR-12.1, FR-12.3, FR-12.4: what one judge run adds to the log, what a run costs, and the
// rows and report lines of the log. Pure: no store, no request.
import { QUESTION_SET, questionVersion } from '../assets/judgeQuestions';
import { judgeOfPair } from './judgeCombine';
import { PAIR_TEXT, judgeRuleId, judgementKey, costText } from './judgeBlock';
import { ruleName } from './beautyRulesInfo';
import { NEED_LINES } from './judgeInventory';
import { ruleById } from './guardrailRules';

// ---------------------------------------------------------------- the cost of a run (FR-12.1)

/**
 * The cost of one run from the cost fields of its requests (what recordDecisionCall returned). Pure.
 * @param {Array<{ cost: number|null, costSource: string, priceSource?: string, priceDate?: string }>} priced
 * @returns {{ usd: number|null, source: 'provider'|'estimate'|'unknown'|'none', reported: number, estimated: number,
 *             unknown: number, priceSource: null|string, priceDate: null|string }}
 */
export function judgeRunCost(priced) {
  const list = Array.isArray(priced) ? priced : [];
  let usd = 0;
  let known = 0;
  let reported = 0;
  let estimated = 0;
  let unknown = 0;
  let priceSource = null;
  let priceDate = null;
  for (const p of list) {
    if (Number.isFinite(p?.cost) && (p.costSource === 'provider' || p.costSource === 'estimate')) {
      usd += p.cost;
      known += 1;
      if (p.costSource === 'provider') reported += 1;
      else {
        estimated += 1;
        priceSource = p.priceSource ?? priceSource;
        priceDate = p.priceDate ?? priceDate;
      }
    } else unknown += 1;
  }
  const source = !list.length ? 'none' : unknown > 0 ? 'unknown' : estimated > 0 ? 'estimate' : 'provider';
  return { usd: known ? usd : null, source, reported, estimated, unknown, priceSource, priceDate };
}

export { costText };

// ---------------------------------------------------------------- the counts of a run (FR-12.3)

export const J_RUN = 'J:run';
export const J_Q_FIELDS = ['asked', 'signal', 'rechecked', 'settled',
  'oBreaker', 'oConfirmed', 'oPerceptual', 'oProbablyIntended', 'oMathsOnly', 'oUnsureItem', 'oNothing'];
export const J_RUN_FIELDS = ['runs', 'runsJev', 'runsLuna', 'requests', 'cachedRequests', 'fromCache',
  'stageJ0', 'stageJ1', 'stageJ2', 'stageJ3', 'stageJ4', 'noJ3', 'breakerStops', 'breakers',
  'blankStops', 'failures', 'stopped', 'switchedOff', 'ms', 'tokensIn', 'tokensOut',
  'costMicro', 'costReportedRuns', 'costEstimatedRuns', 'costUnknownRuns', 'stageJ5', 'followFailed', 'zooms', 'zoomFailed'];

/** SRS-24 FR-8.1: per Opinion question, how often it was followed up, with a known cause and place, and zoomed. */
export const J_FOLLOW_FIELDS = ['followed', 'causeKnown', 'placeKnown', 'placeSharper'];

/** SRS-24 FR-8.3: what the first look adds, under J:<question>, J:<question>=<option> or J:needs=<part>. */
export const J_LOOK_FIELDS = ['aYes', 'aUnsure', 'aFine', 'seen', 'notSeen', 'unclear', 'chosen', 'lineShown'];

/** Question ids that may be counted: breakers, finding questions, main questions (not their twins), checks. */
export const JUDGE_QUESTION_IDS = Object.freeze([
  ...QUESTION_SET.breakers.map((b) => b.id),
  ...QUESTION_SET.firstLook.findings.map((f) => f.id),
  ...QUESTION_SET.main.map((q) => q.id),
  ...QUESTION_SET.checks.map((c) => c.id),
]);
const KNOWN = new Set(JUDGE_QUESTION_IDS);

/** SRS-24 FR-8.1: per lint rule and level, how often its impact was High, Medium, Low or not judged. */
export const IMPACT_FIELDS = ['impactHigh', 'impactMedium', 'impactLow', 'impactNone'];
const IMPACT_FIELD = { high: 'impactHigh', medium: 'impactMedium', low: 'impactLow' };

/** A question served from the cache is not counted again (SRS-16 R-5), nor one whose request failed. */
const freshIn = (log) => (unitId, name) => log.some((e) => e?.ok === true && e.cached === false
  && (e.unitId ?? null) === (unitId ?? null) && Array.isArray(e.names) && e.names.includes(name));

/** What the impact questions of a run add to the log: [[ruleId, 'warning' | 'hint', field, 1], …]. Pure. */
export function impactRunCounts(run) {
  if (!run || run.status === 'aborted' || run.status === 'off') return [];
  const fresh = freshIn(Array.isArray(run.requestLog) ? run.requestLog : []);
  return (run.impacts ?? []).filter((q) => fresh(q.unitId, q.name))
    .map((q) => [q.rule, q.warning ? 'warning' : 'hint', IMPACT_FIELD[q.level] ?? 'impactNone', 1]);
}

const OUTCOME_FIELD = {
  breaker: 'oBreaker', confirmed: 'oConfirmed', perceptual: 'oPerceptual', probablyIntended: 'oProbablyIntended',
  mathsOnly: 'oMathsOnly', unsureItem: 'oUnsureItem', nothing: 'oNothing',
};
const int = (x) => (Number.isFinite(x) && x > 0 ? Math.round(x) : 0);

const ANSWER_FIELD = { flags: 'aYes', yes: 'aYes', unsure: 'aUnsure', fine: 'aFine', no: 'aFine' };

/**
 * SRS-24 FR-8.3: what the first look of a run adds, [[ruleId, field, 1], …]; [] unless its first request was
 * answered now (not from the cache). Only counts and the names of the options. Pure.
 */
export function firstLookCounts(run) {
  const look = run?.firstLook;
  if (!look || run.status === 'aborted' || run.status === 'off') return [];
  if (!freshIn(Array.isArray(run.requestLog) ? run.requestLog : [])(null, 'blank')) return [];
  const out = [];
  const add = (id, field) => { if (field) out.push([judgeRuleId(id), field, 1]); };
  for (const f of run.findingQuestions ?? []) {
    add(f.id, ANSWER_FIELD[f.judge0]);
    if (f.id === 'main_action') add(`main_action=${look.mainAction ?? 'none'}`, 'chosen');
  }
  add('blank', ANSWER_FIELD[look.blankVerdict]);
  add('wireframe', ANSWER_FIELD[look.wireframeVerdict]);
  add(`screen_kind=${look.kind ?? 'none'}`, 'chosen');
  for (const field of ['seen', 'notSeen', 'unclear']) for (const id of look[field] ?? []) add(id, field);
  // a comparison counts only when its line survived the cut
  for (const [part, line] of Object.entries(NEED_LINES)) if (look.lines?.includes(line)) add(`needs=${part}`, 'lineShown');
  return out;
}

/**
 * SRS-24 FR-8.1: what the follow-up of a run adds, [[ruleId, field, 1], …], and the impact of each problem row whose
 * impact question was answered now (FR-4.2). Nothing from the cache. Only counts: no cause, place or text. Pure.
 */
export function followUpCounts(run) {
  if (!run || run.status === 'aborted' || run.status === 'off') return [];
  const log = Array.isArray(run.requestLog) ? run.requestLog : [];
  const fresh = freshIn(log);
  const rows = [...(run.breakers ?? []), ...(run.pairs ?? []), ...(run.findingQuestions ?? [])];
  const out = [];
  const add = (id, field) => out.push([judgeRuleId(id), field, 1]);
  for (const row of rows) {
    const name = row.id === 'main_action' ? `impact_main_action_${row.option}` : `impact_${row.id}`;
    if ((row.outcome !== 'breaker' && row.outcome !== 'perceptual') || !fresh(null, name)) continue;
    add(row.id, IMPACT_FIELD[row.detail?.impact] ?? 'impactNone');
  }
  if (!log.some((e) => e?.ok === true && e.cached === false && e.stage === 'J-5' && (e.unitId ?? null) === null)) return out;
  for (const id of run.followUp?.asked ?? []) {
    const d = rows.find((r) => r.id === id)?.detail;
    add(id, 'followed');
    if (d?.cause) add(id, 'causeKnown');
    if (d?.place || d?.whole) add(id, 'placeKnown');
    if (d?.sharper) add(id, 'placeSharper');
  }
  return out;
}

/** What one finished run adds to the log: [[ruleId, field, n], …], n a positive integer. Pure. */
export function judgeRunCounts(run, cost = judgeRunCost([])) {
  const out = [];
  const add = (rule, field, n = 1) => { const v = int(n); if (v > 0) out.push([rule, field, v]); };
  if (!run || typeof run !== 'object') return out;
  const log = Array.isArray(run.requestLog) ? run.requestLog : [];
  const runRule = (field, n = 1) => add(J_RUN, field, n);

  runRule('runs');
  runRule(run.judge === 'jev' ? 'runsJev' : 'runsLuna');
  runRule('requests', run.requests);
  runRule('cachedRequests', run.cached);
  if (!(run.requests > 0) && run.cached > 0) runRule('fromCache');
  const stages = Array.isArray(run.stages) ? run.stages : [];
  for (const n of [0, 1, 2, 3, 4, 5]) if (stages.includes(`J-${n}`)) runRule(`stageJ${n}`);
  const steps = run.followUp?.steps ?? [];
  if (steps.some((s) => s.kind === 'screen' && s.why === 'failed')) runRule('followFailed');
  if (run.followUp?.zoom) runRule(run.followUp.zoom.ok ? 'zooms' : 'zoomFailed');
  if (run.status === 'done' && !run.breakerStopped && !run.notJudged && !stages.includes('J-3')) runRule('noJ3');
  if (run.notJudged) runRule('blankStops');
  if (run.breakerStopped) runRule('breakerStops');
  runRule('breakers', (run.breakers ?? []).filter((b) => b?.outcome === 'breaker').length);
  if (run.status === 'failed') runRule('failures');
  if (run.status === 'aborted') runRule('stopped');
  if (run.status === 'off') runRule('switchedOff');
  runRule('ms', run.ms);
  runRule('tokensIn', run.tokens?.input);
  runRule('tokensOut', run.tokens?.output);
  runRule('costMicro', Math.round((cost?.usd ?? 0) * 1e6));
  if (cost?.source && cost.source !== 'none') {
    runRule(cost.source === 'provider' ? 'costReportedRuns' : cost.source === 'estimate' ? 'costEstimatedRuns' : 'costUnknownRuns');
  }
  if (run.status === 'aborted' || run.status === 'off') return out;

  const fresh = freshIn(log);
  const question = (id, field, n = 1) => { if (KNOWN.has(id)) add(judgeRuleId(id), field, n); };
  const outcome = (id, o) => { if (OUTCOME_FIELD[o]) question(id, OUTCOME_FIELD[o]); };

  // SRS-24 FR-9: a finding question is counted as a breaker is
  for (const b of [...(run.breakers ?? []), ...(run.findingQuestions ?? [])]) {
    if (!b || !fresh(null, b.id)) continue;
    question(b.id, 'asked');
    if (b.judge0 !== 'unsure') question(b.id, 'signal');
    if (b.confirm) {
      question(b.id, 'rechecked');
      if (b.judge !== 'unsure') question(b.id, 'settled');
    }
    outcome(b.id, b.outcome);
  }
  const pairIds = new Set();
  for (const p of run.pairs ?? []) {
    if (!p) continue;
    pairIds.add(p.id);
    if (!fresh(null, p.id)) continue;
    question(p.id, 'asked');
    if (judgeOfPair(p.pair0) !== 'unsure') question(p.id, 'signal');
    if (p.confirm) {
      question(p.id, 'rechecked');
      if (p.judge !== 'unsure') question(p.id, 'settled');
    }
    outcome(p.id, p.outcome);
  }
  for (const s of run.profile ?? []) {
    if (!s || pairIds.has(s.id) || !fresh(null, s.id)) continue;
    question(s.id, 'asked');
    if (s.verdict !== 'unsure') question(s.id, 'signal');
  }
  for (const u of run.units ?? []) {
    if (!u || u.status !== 'checked') continue;
    for (const c of u.checks ?? []) {
      if (!c || !fresh(u.unitId, c.id)) continue;
      const fs = Array.isArray(c.findings) ? c.findings : [];
      question(c.id, 'asked');
      if (fs.some((f) => f?.judge0 === 'flags' || f?.judge0 === 'fine')) question(c.id, 'signal');
      if (c.confirm) {
        question(c.id, 'rechecked');
        if (fs.some((f) => f?.judge !== 'unsure')) question(c.id, 'settled');
      }
      for (const f of run.findings ?? []) {
        if (f?.checkId === c.id && f.unitId === u.unitId && f.asked !== 'notAsked') outcome(c.id, f.outcome);
      }
    }
  }
  return out;
}

/**
 * Own judgements that a later run no longer sees. open: Map<`${screenId}|${question}`, { key, outcome }>. Pure.
 * @returns {{ fixed: string[], closed: string[] }}
 */
export function fixedJudgements(open, run, { screenId, fingerprint, dismissed = {} } = {}) {
  const fixed = [];
  const closed = [];
  // SRS-24 FR-9.4: a picture that was not judged fixes nothing
  if (!(open instanceof Map) || !run || run.notJudged) return { fixed, closed };
  const log = Array.isArray(run.requestLog) ? run.requestLog : [];
  const fresh = (id) => log.some((e) => e?.ok === true && e.cached === false && (e.unitId ?? null) === null && e.names?.includes(id));
  const real = typeof fingerprint === 'string' && fingerprint !== '' && !fingerprint.startsWith('r');
  for (const [mapKey, entry] of open) {
    if (!mapKey.startsWith(`${screenId}|`)) continue;
    const question = mapKey.slice(screenId.length + 1);
    if (Object.hasOwn(dismissed, entry.key)) { closed.push(mapKey); continue; }
    const looked = (run.findingQuestions ?? []).find((x) => x?.id === question);
    // a finding question is fixed only when the answer says so, not when a route or a stopped run dropped it
    if (looked && looked.judge !== 'fine') continue;
    const item = looked ?? [...(run.breakers ?? []), ...(run.pairs ?? [])].find((x) => x?.id === question);
    if (!item || !fresh(question) || item.outcome !== 'nothing' || !real) continue;
    const now = judgementKey({ question, unitId: screenId, outcome: entry.outcome, version: questionVersion(question), fingerprint });
    if (now !== entry.key) { fixed.push(question); closed.push(mapKey); }
  }
  return { fixed, closed };
}

// ---------------------------------------------------------------- rows and report (FR-12.3, FR-12.4)

export const isJudgeRuleId = (rule) => typeof rule === 'string' && rule.startsWith('J:');

const Q_ONLY = ['shown', 'ignoredNotProblem', 'ignoredHide', 'fixed', 'opened', 'suggested', 'fixedByAgent', 'dismissedByAgent', 'restoredByUser'];
const zero = (fields) => Object.fromEntries(fields.map((f) => [f, 0]));

export function judgeQuestionLabel(question) {
  if (PAIR_TEXT[question]) return PAIR_TEXT[question].name;
  if (QUESTION_SET.breakers.some((b) => b.id === question)) return `breaker: ${question.replace(/_/g, ' ')}`;
  if (QUESTION_SET.firstLook.findings.some((f) => f.id === question)) return ruleById(judgeRuleId(question)).name;
  const check = QUESTION_SET.checks.find((c) => c.id === question);
  if (check) return `${ruleName({ rule: check.rule })} (${question})`;
  if (question === 'calm' || question === 'typicality') return question;
  return question;
}

const ratio = (a, b) => (b > 0 ? a / b : null);

export function judgeShares(c) {
  return {
    unsure: ratio((c.asked ?? 0) - (c.signal ?? 0), c.asked ?? 0),
    dismissed: ratio(c.dismissedByAgent ?? 0, c.suggested ?? 0),
    settled: ratio(c.settled ?? 0, c.rechecked ?? 0),
  };
}

/** FR-12.4: only printed, never acted on. The floor of 50 is the one of SRS-15 FR-8.4 (R-7). */
export function dropCandidate(c) {
  const s = judgeShares(c);
  return ((c.asked ?? 0) >= 50 && s.unsure > 0.5) || ((c.suggested ?? 0) >= 50 && s.dismissed > 0.5);
}

const ORDER = new Map(JUDGE_QUESTION_IDS.map((id, i) => [id, i]));

/** One row per J:<question> with any count, in question-set order, unknown ids last. */
export function judgeLogRows(counts) {
  const rows = [];
  for (const [rule, levels] of Object.entries(counts ?? {})) {
    if (!isJudgeRuleId(rule) || rule === J_RUN) continue;
    const raw = levels?.judge;
    if (!raw) continue;
    const c = { ...zero(J_Q_FIELDS), ...zero(Q_ONLY), ...zero(J_FOLLOW_FIELDS), ...zero(IMPACT_FIELDS), ...raw };
    if (![...J_Q_FIELDS, ...Q_ONLY].some((f) => c[f] > 0)) continue;
    const question = rule.slice(2);
    rows.push({ rule, question, name: judgeQuestionLabel(question), c, shares: judgeShares(c), candidate: dropCandidate(c) });
  }
  const at = (r) => ORDER.get(r.question) ?? Infinity;
  return rows.sort((a, b) => (at(a) === at(b) ? a.question.localeCompare(b.question) : at(a) - at(b)));
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** null when no run was counted; else { c, lines } */
export function judgeRunSummary(counts) {
  const raw = counts?.[J_RUN]?.judge;
  const c = { ...zero(J_RUN_FIELDS), ...(raw ?? {}) };
  if (!(c.runs > 0)) return null;
  const lines = [`Runs: ${c.runs} (Luna ${c.runsLuna}, Jev ${c.runsJev}).`];
  const any = (...f) => f.some((k) => c[k] > 0);
  if (any('requests', 'cachedRequests')) lines.push(`Requests: ${c.requests}, and ${c.cachedRequests} served from the cache.`);
  if (any('stageJ1', 'stageJ2', 'stageJ3', 'stageJ4', 'noJ3')) {
    lines.push(`Stages reached: J-1 ${c.stageJ1}, J-2 ${c.stageJ2}, J-3 ${c.stageJ3}, J-4 ${c.stageJ4}. Runs with nothing to check in J-3: ${c.noJ3}.`);
  }
  if (any('stageJ5', 'followFailed')) lines.push(`Followed up: ${c.stageJ5} ${c.stageJ5 === 1 ? 'run' : 'runs'}, failed ${c.followFailed}.`);
  if (any('zooms', 'zoomFailed')) lines.push(`Zoomed into a part: ${c.zooms}, failed ${c.zoomFailed}.`);
  if (any('breakerStops', 'breakers')) lines.push(`Stopped by a breaker: ${c.breakerStops}. Breakers found: ${c.breakers}.`);
  if (c.blankStops > 0) lines.push(`Not judged, the picture almost empty: ${c.blankStops}.`);
  if (any('failures', 'stopped', 'switchedOff')) lines.push(`Failed: ${c.failures}. Stopped: ${c.stopped}. Switched off during the run: ${c.switchedOff}.`);
  if (c.ms > 0) lines.push(`Average time: ${(c.ms / c.runs / 1000).toFixed(1)} s.`);
  if (any('costMicro', 'costEstimatedRuns', 'costUnknownRuns')) {
    lines.push(`Cost: $${(c.costMicro / 1e6).toFixed(4)}`
      + `${c.costEstimatedRuns ? `, estimated for ${plural(c.costEstimatedRuns, 'run', 'runs')}` : ''}`
      + `${c.costUnknownRuns ? `, unknown for ${plural(c.costUnknownRuns, 'run', 'runs')}` : ''}.`);
  }
  return { c, lines };
}

const pctText = (x) => (x === null || x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);
const OUTCOME_WORDS = [['oBreaker', 'breaker'], ['oConfirmed', 'confirmed'], ['oPerceptual', 'looks wrong'],
  ['oProbablyIntended', 'probably intended'], ['oMathsOnly', 'maths only'], ['oUnsureItem', 'unsure'], ['oNothing', 'nothing']];

const LOOK_WORDS = [['aYes', 'yes'], ['aUnsure', 'unsure'], ['aFine', 'fine'], ['seen', 'seen'], ['notSeen', 'not seen'],
  ['unclear', 'unclear'], ['chosen', 'chosen'], ['lineShown', 'line shown']];

/** SRS-24 FR-8.3: one line per id of the first look that has a count. */
function lookLines(counts) {
  const lines = Object.entries(counts ?? {}).flatMap(([rule, levels]) => {
    const c = levels?.judge;
    const parts = LOOK_WORDS.filter(([f]) => c?.[f] > 0).map(([f, w]) => `${w} ${c[f]}`);
    return isJudgeRuleId(rule) && parts.length ? [`    ${rule}: ${parts.join(', ')}`] : [];
  }).sort();
  return lines.length ? ['  First look:', ...lines] : [];
}

/** Lines for Copy report; [] when nothing is counted. No shape, screen or file name, no key, no context value. */
export function judgeReportLines(counts) {
  const summary = judgeRunSummary(counts);
  const rows = judgeLogRows(counts);
  const lines = [];
  if (summary) lines.push(`  Design judge runs: ${summary.lines.join(' ')}`);
  for (const r of rows) {
    const c = r.c;
    const outcomes = OUTCOME_WORDS.filter(([f]) => c[f] > 0).map(([f, w]) => `${w} ${c[f]}`).join(', ');
    lines.push(
      `  ${r.rule} ${r.name}: asked ${c.asked}, signal ${c.signal}, asked again ${c.rechecked}, settled ${c.settled}, `
      + `given ${c.suggested}, fixed by the agent ${c.fixedByAgent}, dismissed by the agent ${c.dismissedByAgent}, `
      + `restored by you ${c.restoredByUser}${outcomes ? `; outcomes: ${outcomes}` : ''}; `
      + `unsure ${pctText(r.shares.unsure)}, dismissed ${pctText(r.shares.dismissed)}`
      + `${r.candidate ? '; candidate to drop from the question set' : ''}`
      // SRS-24 FR-8.2: what the follow-up found; with "fixed by the agent" and "dismissed by the agent" above
      + (c.followed ? `; followed up ${c.followed}, cause known ${c.causeKnown}, place known ${c.placeKnown}`
        + `${c.placeSharper ? `, placed closer ${c.placeSharper}` : ''}` : '')
      + (IMPACT_FIELDS.some((f) => c[f] > 0) ? `; impact: high ${c.impactHigh}, medium ${c.impactMedium}, low ${c.impactLow}, not judged ${c.impactNone}` : ''),
    );
  }
  return [...lines, ...lookLines(counts)];
}
