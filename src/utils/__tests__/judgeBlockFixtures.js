// Hand-made RunResults for the SRS-16 block tests (plan-p3 section 4.4 shape). No store, no deps.
import { QUESTION_SET } from '@/assets/judgeQuestions';
import { mathsOf } from '../judgeCombine';
import { v2Old } from '@/stores/__tests__/guardrailsTestKit';

let seq = 0;
const CHECK_OF = Object.fromEntries(QUESTION_SET.checks.map((c) => [c.rule, c]));

// SRS-20: the old settings through the real migration (Opinion on, End of turn on, as the old review round with the judge)
export const v2Of = (patch = {}) => v2Old(null, { judge: true, reviewAfterTurn: true, ...patch });
export const V2 = v2Of();
// u1 is created (unit-level rules need it) and x is touched (the finding's shape)
export const CONTEXT = { touchedIds: ['u1', 'x'], createdIds: ['u1'], baseline: { status: 'ok', keys: [] } };
export const SCREEN = { id: 'screen', name: 'Home' };

/** A finding in the real shape, with a key the SRS-15 key test accepts. */
export function fnd(rule, over = {}) {
  seq += 1;
  const { name = 'Pricing', unitId = 'u1', ...rest } = over;
  return {
    rule, level: 'warning', owner: { id: unitId, name, role: 'card', path: ['Home', name] },
    measured: {}, excess: 0.5, key: `kf${seq.toString(36)}a`, shapes: [{ id: 'x', name: 'x' }],
    message: `${rule} is off by 3 px.`, ...rest,
  };
}

const answerFor = (row, flags, p) => {
  if (row.type === 'choice') return { type: 'choice', value: flags ? 'heavy_left' : 'balanced', confidence: p ?? 0.86 };
  const yes = row.yes === (flags ? 'flags' : 'fine');
  return { type: 'noul', p: p ?? (yes ? 0.9 : 0.05) };
};

/**
 * One judged maths finding: the finding, its RunResult row and its unit check.
 * { rule, level, outcome: 'confirmed'|'probablyIntended'|'mathsOnly', answer, confirm, over }
 */
export function judged({ rule = 'B-7', level = 'warning', outcome = 'confirmed', answer, confirm = null, over = {} } = {}) {
  const f = fnd(rule, { level, ...over });
  const row = CHECK_OF[rule];
  const flags = outcome === 'confirmed';
  const ans = answer === undefined ? answerFor(row, flags) : answer;
  const judge = outcome === 'confirmed' ? 'flags' : outcome === 'probablyIntended' ? 'fine' : 'unsure';
  const x = {
    key: f.key, rule, level, unitId: f.owner.id, finding: f, maths: mathsOf(f), checkId: row.id,
    judge0: judge, judge, asked: judge, outcome, why: null,
  };
  const chk = { id: row.id, rule, type: row.type, answer: ans, companion: undefined, confirm, findings: [{ key: f.key, judge0: judge, judge }] };
  return { x, f, unit: { unitId: f.owner.id, name: f.owner.name, checks: [chk] } };
}

export const breakerRow = (id, p, outcome = 'breaker', confirm = null) => ({
  id, answer: { type: 'noul', p }, verdict: 'yes', judge0: 'flags', confirm, judge: 'flags', outcome,
});

export const pairRow = (id, q, t, outcome = 'perceptual', confirm = null) => {
  const main = QUESTION_SET.main.find((m) => m.id === id);
  return {
    id, twinId: `${id}_twin`, type: main.type, group: main.group,
    answer: main.type === 'score' ? { type: 'score', score: q, confidence: 0.9 } : { type: 'noul', p: q },
    twinAnswer: { type: 'noul', p: t }, verdict: 'no', twinVerdict: 'yes', pair0: 'fail', confirm, judge: 'flags', outcome,
  };
};

/** A RunResult. `entries` are judged() results. */
export function runOf({ entries = [], breakers = [], pairs = [], profile = [], ...over } = {}) {
  const units = entries.map((e) => e.unit);
  return {
    status: 'done', judge: 'luna', route: 'openrouter', version: QUESTION_SET.version, screenId: 'screen',
    context: { text: 'Medium: other.', medium: 'other', category: '', mood: '' },
    stages: ['J-0', 'J-1', 'J-2'], breakerStopped: false, failure: null,
    lint: { ok: true, reason: null, truncated: false, dropped: 0, findings: entries.length },
    picture: { name: 'Home', width: 1440, height: 900, cut: true, shown: { width: 1440, height: 900 }, full: { width: 1440, height: 3200 }, text: 'first 1,440 \u00d7 900 px of 1,440 \u00d7 3,200' },
    breakers, pairs, profile, units, findings: entries.map((e) => e.x),
    leftOut: { units: 0, tooSmall: 0, pictureFailed: 0, confirmItems: 0, confirmChecks: 0 },
    requests: 4, cached: 0, requestLog: [], tokens: { input: 0, output: 0 }, cost: { reported: 0.0008, unknown: 0 }, ms: 0,
    ...over,
  };
}

export const collectOpts = (over = {}) => ({
  channel: 'B', v2: V2, ignored: {}, dismissed: {}, context: CONTEXT, givenThisMessage: [], screen: SCREEN, fingerprint: 'fp1', ...over,
});
