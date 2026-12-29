// SRS-16 FR-6, FR-7, FR-8.1, FR-8.3, FR-9.1, FR-9.2, FR-3.6, FR-13: pure functions that read one
// answer of the decision-model judge, settle the confirm stage, combine it with the SRS-15 lint and
// say what goes to the agent (since SRS-20 guardrailRouting.js decides what is delivered; toAgent is not used for delivery). No network, no store, no Date, no random.
//
// Maps to the Lean model in specs/lean/srs16/Srs16/:
//   classify, flip, scoreVerdict            Classify.lean (classify, flip, scoreVerdict)
//   pair, mirror, needsConfirm, settle      Twins.lean (pair, mirror, needsConfirm, settle)
//   combine, hasQuestion, asked, toAgent    Combine.lean (combine, hasQuestion, asked, toAgent)
//   MAX_*, requestBudget, j3Units           Budget.lean (max*, requests, runRequests, maxFollow, j3Units)
// Not in the Lean model: readNoul, readScore, readChoice, readCheck (the choice reading, the balance
// side), checkFor (the B-5 and B-9 variants), flaggedMeasurements (stale findings, ordering),
// judgeOfVerdict, settleJudge.
// agreeChoice (SRS-24 FR-2.4) and weakAgreeChoice (FR-9.8) are in the Lean model of SRS-24:
// specs/lean/srs24/Srs24/FirstLook.lean (agree, weak).
//
// Encoding: probabilities, scores and confidences are floats (0..1, 0..3, 0..1) where Lean has whole
// percents and hundredths (p = k / 100). Deliberate difference: Lean takes any Nat; here a value
// outside its range, or not a finite number, reads as 'unsure' (FR-1.3: a malformed answer is
// unsure). On the valid range the code equals the model.
//
// How the confirm stage uses these (P3): a twin pair is re-asked as two new pairs,
// a = pair(q reworded 1, twin reworded 1), b = pair(q reworded 2, twin reworded 2), then
// settle(p, a, b). A single question (breaker, check) is re-asked as two new Judges, then
// settleJudge(j, a, b).
import { QUESTION_SET, WEAK_CHOICE_CONFIDENCE } from '../assets/judgeQuestions';

const T = QUESTION_SET.thresholds;

export const VERDICTS = Object.freeze(['yes', 'no', 'unsure']);
export const PAIRS = Object.freeze(['pass', 'fail', 'contradictory', 'unsure']);
export const JUDGES = Object.freeze(['flags', 'fine', 'unsure']);
export const MATHS = Object.freeze(['warning', 'hint', 'fine']);
export const NOT_ASKED = 'notAsked';
export const ASKED = Object.freeze([...JUDGES, NOT_ASKED]);
export const OUTCOMES = Object.freeze(['confirmed', 'probablyIntended', 'mathsOnly', 'perceptual', 'unsureItem', 'nothing']);

/** FR-3.6, NFR-2 (Budget.lean). Not part of the question set: changing a cap must not change `version`. */
export const MAX_CHECKS = 4;
export const MAX_IMPACT_UNITS = 2; // SRS-24 FR-4.3
export const MAX_IMPACT_RULES = 4; // SRS-24 FR-4.2: impact questions per unit
export const MAX_CONFIRM = 2;
export const MAX_FOLLOW = 2; // SRS-24 FR-1.4: the screen request and one zoom
export const MAX_STAGE_REQUESTS = 8; // the SRS-16 stages
export const MAX_REQUESTS = MAX_STAGE_REQUESTS + MAX_FOLLOW;
export const MAX_RUNS = 2;

const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const inRange = (x, lo, hi) => isNum(x) && x >= lo && x <= hi;

// ---------------------------------------------------------------- reading one answer (FR-6)

/** FR-6.1: yes from 80%, no up to 20%, otherwise unsure. Unrounded comparison (FR-6.5). */
export function classify(p) {
  if (!inRange(p, 0, 1)) return 'unsure';
  if (p >= T.yes) return 'yes';
  if (p <= T.no) return 'no';
  return 'unsure';
}

export function flip(v) {
  return v === 'yes' ? 'no' : v === 'no' ? 'yes' : 'unsure';
}

/** FR-6.2: good from level 2, poor up to level 1, nothing without 80% confidence. */
export function scoreVerdict(score, conf) {
  if (!inRange(score, 0, 3) || !inRange(conf, 0, 1)) return 'unsure';
  if (conf < T.confidence) return 'unsure';
  if (score >= T.good) return 'yes';
  if (score <= T.poor) return 'no';
  return 'unsure';
}

/** FR-1.3: no answer, or the wrong type, is unsure. */
export function readNoul(answer) {
  return answer?.type === 'noul' ? classify(answer.p) : 'unsure';
}

export function readScore(answer) {
  return answer?.type === 'score' ? scoreVerdict(answer.score, answer.confidence) : 'unsure';
}

/**
 * FR-6.4, FR-9.9: an option key of `question.criteria`, or 'unsure'. `companion === undefined` means
 * the route has no companion question (Luna); otherwise it must read as a confident yes (Jev).
 */
export function readChoice(answer, question, companion) {
  if (answer?.type !== 'choice') return 'unsure';
  if (!inRange(answer.confidence, 0, 1) || answer.confidence < T.choiceConfidence) return 'unsure';
  if (answer.value === 'other') return 'unsure';
  if (typeof answer.value !== 'string' || !Object.hasOwn(question?.criteria ?? {}, answer.value)) return 'unsure';
  if (companion !== undefined && readNoul(companion) !== 'yes') return 'unsure';
  return answer.value;
}

/**
 * SRS-24 FR-2.4: the option both readings chose, or null. One confidence of at least 0.8 is enough, the other may be
 * low or missing; `other` is never known.
 */
export function agreeChoice(a, b, question) {
  if (a?.type !== 'choice' || b?.type !== 'choice' || a.value !== b.value) return null;
  if (typeof a.value !== 'string' || a.value === 'other' || !Object.hasOwn(question?.criteria ?? {}, a.value)) return null;
  const sure = (x) => inRange(x.confidence, 0, 1) && x.confidence >= T.choiceConfidence;
  return sure(a) || sure(b) ? a.value : null;
}

/** SRS-24 FR-9.8, D-15: the option both readings chose when both confidences are valid, at least 0.5 and below 0.8, or null. */
export function weakAgreeChoice(a, b, question) {
  if (a?.type !== 'choice' || b?.type !== 'choice' || a.value !== b.value) return null;
  if (typeof a.value !== 'string' || a.value === 'other' || !Object.hasOwn(question?.criteria ?? {}, a.value)) return null;
  const middle = (x) => inRange(x.confidence, 0, 1) && x.confidence >= WEAK_CHOICE_CONFIDENCE && x.confidence < T.choiceConfidence;
  return middle(a) && middle(b) ? a.value : null;
}

/** A verdict on a single question as a Judge. `yesMeans` is 'flags' or 'fine'. */
export function judgeOfVerdict(verdict, yesMeans) {
  if (yesMeans !== 'flags' && yesMeans !== 'fine') throw new TypeError(`yesMeans: ${yesMeans}`);
  if (verdict === 'yes') return yesMeans;
  if (verdict === 'no') return yesMeans === 'flags' ? 'fine' : 'flags';
  return 'unsure';
}

// ---------------------------------------------------------------- twins and confirm (FR-6.3, FR-8)

/** `q` is the verdict on the positive question, `t` on its reverse twin. */
export function pair(q, t) {
  if (q === 'yes' && t === 'no') return 'pass';
  if (q === 'no' && t === 'yes') return 'fail';
  if ((q === 'yes' && t === 'yes') || (q === 'no' && t === 'no')) return 'contradictory';
  return 'unsure';
}

export function mirror(p) {
  return p === 'pass' ? 'fail' : p === 'fail' ? 'pass' : p;
}

/** FR-8.1: is the pair asked again? */
export function needsConfirm(p) {
  return p === 'contradictory' || p === 'unsure';
}

export function judgeOfPair(p) {
  return p === 'pass' ? 'fine' : p === 'fail' ? 'flags' : 'unsure';
}

export function pairOfJudge(j) {
  return j === 'fine' ? 'pass' : j === 'flags' ? 'fail' : 'unsure';
}

/** FR-8.3: a clear first reading stands; otherwise the two new readings count only when they agree and are a signal. */
export function settle(p, a, b) {
  if (p === 'pass') return 'fine';
  if (p === 'fail') return 'flags';
  if (a === b) return judgeOfPair(a);
  return 'unsure';
}

/** The same for a single question (breaker, check): its Judge stands unless unsure. */
export function settleJudge(j, a, b) {
  return settle(pairOfJudge(j), pairOfJudge(a), pairOfJudge(b));
}

// ---------------------------------------------------------------- combining (FR-7.3, FR-9)

const isMaths = (m) => MATHS.includes(m);

export function combine(maths, asked) {
  if (!isMaths(maths)) throw new TypeError(`maths: ${maths}`);
  const a = JUDGES.includes(asked) ? asked : NOT_ASKED;
  if (maths === 'fine') return a === 'flags' ? 'perceptual' : a === 'unsure' ? 'unsureItem' : 'nothing';
  return a === 'flags' ? 'confirmed' : a === 'fine' ? 'probablyIntended' : 'mathsOnly';
}

const RULES_WITH_QUESTION = new Set(['B-5', 'B-6', 'B-7', 'B-8', 'B-9', 'B-10']);

/**
 * FR-7.3: does the rule have a question? With a finding, also the variant test (FR-7.2: B-5 only
 * for sizes that are too close, B-9 only for too many values).
 */
export function hasQuestion(ruleId, finding) {
  if (typeof ruleId !== 'string' || !RULES_WITH_QUESTION.has(ruleId)) return false;
  if (finding === undefined) return true;
  return finding?.rule === ruleId && checkFor(finding) !== null;
}

export function asked(ruleId, judge, finding) {
  return hasQuestion(ruleId, finding) ? judge : NOT_ASKED;
}

/** FR-9.2: does the item go to the agent? Same argument order as Lean. */
export function toAgent(hints, unsureOn, maths, outcome) {
  if (!isMaths(maths)) throw new TypeError(`maths: ${maths}`);
  if (!OUTCOMES.includes(outcome)) throw new TypeError(`outcome: ${outcome}`);
  if (maths === 'warning') return true;
  if (maths === 'hint') return outcome === 'confirmed' ? true : !!hints;
  if (outcome === 'perceptual') return true;
  if (outcome === 'unsureItem') return !!unsureOn;
  return false;
}

/** An unknown level is a warning: the side that never suppresses. */
export function mathsOf(finding) {
  return finding?.level === 'hint' ? 'hint' : 'warning';
}

// ---------------------------------------------------------------- the FR-7.2 table

// Findings carry no `variant` field, so it is read from `measured` (b5TypeScale.js 'close',
// b9Consistency.js 'many'; the other variants hold arrays or other fields).
const VARIANT = {
  close: (f) => isNum(f.measured?.ratio) && isNum(f.measured?.step),
  many: (f) => isNum(f.measured?.colours) || isNum(f.measured?.strokes),
};

/** FR-7.2: the check of a finding, or null (no question for it). Does not look at `stale`. */
export function checkFor(finding) {
  const row = QUESTION_SET.checks.find((c) => c.rule === finding?.rule);
  if (!row) return null;
  if (row.variant && !VARIANT[row.variant]?.(finding)) return null;
  return row;
}

/** One finding's Judge from the answer to its check's question. */
export function readCheck(check, answer, finding, companion) {
  if (check.type !== 'choice') return judgeOfVerdict(readNoul(answer), check.yes);
  const opt = readChoice(answer, check, companion);
  if (opt === 'unsure') return 'unsure';
  if (Object.hasOwn(check.reading, opt)) return check.reading[opt];
  const side = finding?.measured?.side;
  if (typeof side === 'string' && Object.hasOwn(check.sides, side) && opt === check.sides[side]) return 'flags';
  return 'unsure';
}

/**
 * FR-7.1, FR-3.5: the design units that have a flagged measurement with a question, with their
 * checks. Warnings first, then the larger excess, then input order. No cap here (FR-3.6).
 */
export function flaggedMeasurements(lintResult) {
  const findings = Array.isArray(lintResult?.findings) ? lintResult.findings : [];
  const byUnit = new Map();
  findings.forEach((f, i) => {
    const check = checkFor(f);
    const id = f?.owner?.id;
    if (!check || f.stale === true || typeof id !== 'string' || id === '') return;
    let u = byUnit.get(id);
    if (!u) {
      u = { unitId: id, name: f.owner.name, role: f.owner.role, path: f.owner.path, level: 'hint', excess: 0, first: i, byCheck: new Map() };
      byUnit.set(id, u);
    }
    if (mathsOf(f) === 'warning') u.level = 'warning';
    if (isNum(f.excess) && f.excess > u.excess) u.excess = f.excess;
    if (!u.byCheck.has(check.id)) u.byCheck.set(check.id, []);
    u.byCheck.get(check.id).push(f);
  });
  const units = [...byUnit.values()]
    .sort((a, b) => (a.level === b.level ? 0 : a.level === 'warning' ? -1 : 1) || b.excess - a.excess || a.first - b.first)
    .map((u) => ({
      unitId: u.unitId, name: u.name, role: u.role, path: u.path, level: u.level, excess: u.excess,
      checks: QUESTION_SET.checks.filter((c) => u.byCheck.has(c.id)).map((c) => ({ id: c.id, rule: c.rule, findings: u.byCheck.get(c.id) })),
    }));
  return { units };
}

// ---------------------------------------------------------------- budget (FR-3.6, NFR-2)

const n = (x) => (Number.isFinite(x) ? Math.max(0, Math.floor(x)) : 0);

/**
 * Requests of one cascade: a breaker stops the SRS-16 stages after one; otherwise two, one per flagged unit (at most
 * 4) and at most 2 to confirm. SRS-24 FR-1: `follow` requests of the follow-up stage come on top, at most 2.
 */
export function requestBudget(breaker, units, confirms, follow = 0) {
  return (breaker ? 1 : 2 + Math.min(n(units), MAX_CHECKS) + Math.min(n(confirms), MAX_CONFIRM)) + Math.min(n(follow), MAX_FOLLOW);
}

/** SRS-24 FR-4.3: the units pictured in J-3. `checks` units have a check; `warns` more have a lint Warning and none. */
export function j3Units(checks, warns, opinion) {
  const n = (x) => (Number.isInteger(x) && x > 0 ? x : 0);
  const c = Math.min(n(checks), MAX_CHECKS);
  return c + (opinion ? Math.min(Math.min(n(warns), MAX_IMPACT_UNITS), MAX_CHECKS - c) : 0);
}
